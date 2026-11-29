import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import { reachOf } from './sql.js';

/** Abre (ou fecha) a lixeira nesta transação: só aí os contatos excluídos aparecem. */
export async function showDeleted(q: Q, on: boolean): Promise<void> {
  await q.query("select set_config('app.show_deleted', $1, true)", [on ? 'on' : 'off']);
}

/**
 * Manda contatos para a lixeira: somem das telas, das campanhas e da busca por
 * número; e-mails, telefones e etiquetas ficam guardados no próprio contato
 * para voltar na restauração. Devolve quantos foram.
 */
export async function trashContacts(q: Q, ids: string[], deletionId: string): Promise<number> {
  if (!ids.length) return 0;
  // A regra de acesso só deixa gravar um contato excluído com a lixeira aberta.
  await showDeleted(q, true);
  const r = await q.query<{ id: string }>(
    `update contacts c set deleted_at = now(), deleted_batch_id = $2,
            deleted_snapshot = jsonb_build_object(
              'emails', coalesce((select jsonb_agg(jsonb_build_object('email', e.email, 'label', e.label, 'primary', e.is_primary)) from contact_emails e where e.contact_id = c.id), '[]'::jsonb),
              'phones', coalesce((select jsonb_agg(jsonb_build_object('e164', p.e164, 'label', p.label, 'primary', p.is_primary)) from contact_phones p where p.contact_id = c.id), '[]'::jsonb),
              'tags', coalesce((select jsonb_agg(t.tag_id) from contact_tags t where t.contact_id = c.id), '[]'::jsonb))
      where c.id = any($1::uuid[]) and c.deleted_at is null`, [ids, deletionId]);
  await showDeleted(q, false);
  await q.query('delete from contact_emails where contact_id = any($1::uuid[])', [ids]);
  await q.query('delete from contact_phones where contact_id = any($1::uuid[])', [ids]);
  await q.query('delete from contact_tags where contact_id = any($1::uuid[])', [ids]);
  // Mensagens de campanha que ainda iam sair para eles não saem mais.
  await q.query(
    `update campaign_recipients set status = 'skipped', reason = 'Contato excluído.' where contact_id = any($1::uuid[]) and status = 'pending'`, [ids]);
  return r.rowCount ?? 0;
}

/** Tira contatos da lixeira (com e-mails, telefones e etiquetas). Precisa da lixeira aberta. */
export async function untrashContacts(q: Q, ids: string[]): Promise<{ restored: number; sharedPhones: number }> {
  if (!ids.length) return { restored: 0, sharedPhones: 0 };
  const rows = (await q.query<{ id: string; deleted_snapshot: { emails?: { email: string; label: string; primary: boolean }[]; phones?: { e164: string; label: string; primary: boolean }[]; tags?: string[] } | null }>(
    'select id, deleted_snapshot from contacts where id = any($1::uuid[]) and deleted_at is not null for update', [ids])).rows;
  let sharedPhones = 0;
  for (const c of rows) {
    const s = c.deleted_snapshot ?? {};
    for (const e of s.emails ?? []) {
      await q.query(`insert into contact_emails (tenant_id, contact_id, email, label, is_primary) values (app.tenant_id(), $1, $2, $3, $4) on conflict do nothing`,
        [c.id, e.email, e.label, e.primary]);
    }
    for (const p of s.phones ?? []) {
      // Número que, enquanto estava na lixeira, virou outro contato: volta assim mesmo (avisamos quantos).
      const other = await q.query('select 1 from contact_phones where e164 = $1 and contact_id <> $2 limit 1', [p.e164, c.id]);
      if (other.rowCount) sharedPhones++;
      await q.query(`insert into contact_phones (tenant_id, contact_id, e164, label, is_primary) values (app.tenant_id(), $1, $2, $3, $4) on conflict do nothing`,
        [c.id, p.e164, p.label, p.primary]);
    }
    for (const t of s.tags ?? []) {
      await q.query(`insert into contact_tags (tenant_id, contact_id, tag_id) select app.tenant_id(), $1, id from tags where id = $2 on conflict do nothing`, [c.id, t]);
    }
  }
  const r = await q.query(
    'update contacts set deleted_at = null, deleted_batch_id = null, deleted_snapshot = null where id = any($1::uuid[]) and deleted_at is not null', [rows.map((x) => x.id)]);
  return { restored: r.rowCount ?? 0, sharedPhones };
}

/**
 * Gerenciar contatos em lote: excluir os contatos de uma etiqueta (todos, ou
 * só os criados por uma importação), lixeira e restauração.
 */
@Injectable()
export class ContactTrashService {
  constructor(@Inject(Db) private readonly db: Db) {}

  /** Contatos que a exclusão vai atingir (sem excluir): total e os primeiros da lista. */
  private async target(q: Q, b: { tagId: string; importId?: string | null }) {
    const tag = (await q.query<{ id: string; name: string }>('select id, name from tags where id = $1', [b.tagId])).rows[0];
    if (!tag) throw Problem.notFound('Etiqueta não encontrada.');
    if (b.importId) {
      const imp = await q.query("select 1 from imports where id = $1 and entity = 'contacts'", [b.importId]);
      if (!imp.rowCount) throw Problem.notFound('Importação não encontrada.');
    }
    const where = `exists (select 1 from contact_tags ct where ct.contact_id = c.id and ct.tag_id = $1)
      and ($2::uuid is null or exists (select 1 from import_changes ic where ic.contact_id = c.id and ic.import_id = $2 and ic.action = 'created'))`;
    const count = Number((await q.query<{ n: string }>(`select count(*) as n from contacts c where ${where}`, [tag.id, b.importId ?? null])).rows[0]!.n);
    // Quantos com a etiqueta já existiam antes (ficam de fora no modo "só os criados pela importação").
    const all = b.importId ? Number((await q.query<{ n: string }>(
      'select count(*) as n from contacts c where exists (select 1 from contact_tags ct where ct.contact_id = c.id and ct.tag_id = $1)', [tag.id])).rows[0]!.n) : count;
    return { tag, where, count, kept: all - count };
  }

  async preview(actor: Actor, b: { tagId: string; importId?: string | null }) {
    reachOf(actor, 'contacts:delete');
    return this.db.app(tenantCtx(actor), async (q) => {
      const t = await this.target(q, b);
      const sample = (await q.query(
        `select c.id, btrim(c.first_name || coalesce(' ' || c.last_name, '')) as name,
                (select e164 from contact_phones p where p.contact_id = c.id order by is_primary desc limit 1) as phone,
                (select email from contact_emails e where e.contact_id = c.id order by is_primary desc limit 1) as email,
                (select count(*)::int from deals d where d.contact_id = c.id) as deals,
                c.created_at as "createdAt"
           from contacts c where ${t.where} order by c.created_at desc limit 50`, [t.tag.id, b.importId ?? null])).rows;
      const imports = (await q.query(
        `select i.id, i.created_at as "createdAt", (select original_name from files f where f.id = i.file_id) as "fileName", i.created_count as "createdCount"
           from imports i where i.entity = 'contacts' and i.tag_id = $1 and i.reverted_at is null order by i.created_at desc limit 20`, [t.tag.id])).rows;
      return { tag: t.tag, count: t.count, kept: t.kept, sample, imports };
    });
  }

  /** Exclui (para a lixeira) depois de digitar o nome da etiqueta. */
  async remove(actor: Actor, b: { tagId: string; importId?: string | null; confirm: string; expected: number }) {
    reachOf(actor, 'contacts:delete');
    return this.db.app(tenantCtx(actor), async (q) => {
      const t = await this.target(q, b);
      if (b.confirm.trim().toLowerCase() !== t.tag.name.trim().toLowerCase()) {
        throw Problem.badRequest('Confirmação errada.', [{ field: 'confirm', message: `Digite o nome da etiqueta (${t.tag.name}) para confirmar.` }]);
      }
      if (t.count !== b.expected) throw Problem.conflict(`A quantidade mudou (agora são ${t.count}). Confira a prévia de novo.`);
      if (!t.count) throw Problem.badRequest('Nenhum contato para excluir.');
      const ids = (await q.query<{ id: string }>(`select c.id from contacts c where ${t.where}`, [t.tag.id, b.importId ?? null])).rows.map((x) => x.id);
      const del = (await q.query<{ id: string }>(
        `insert into contact_deletions (tenant_id, kind, tag_name, import_id, created_by) values (app.tenant_id(), $1, $2, $3, $4) returning id`,
        [b.importId ? 'import' : 'tag', t.tag.name, b.importId ?? null, actor.membershipId])).rows[0]!.id;
      const n = await trashContacts(q, ids, del);
      await q.query('update contact_deletions set contact_count = $2 where id = $1', [del, n]);
      await audit(q, actor, 'contacts.bulk_deleted', 'tag', t.tag.id, { count: n, tag: t.tag.name, importId: b.importId ?? null, deletionId: del });
      return { deletionId: del, deleted: n };
    });
  }

  /** Lixeira: as exclusões em lote, com quantos ainda dá para restaurar. */
  async deletions(actor: Actor) {
    reachOf(actor, 'contacts:delete');
    return this.db.app(tenantCtx(actor), async (q) => {
      await showDeleted(q, true);
      const days = (await q.query<{ days: number }>('select days from contact_trash_settings')).rows[0]?.days ?? 30;
      const rows = (await q.query(
        `select d.id, d.kind, d.tag_name as "tagName", d.import_id as "importId", d.contact_count as "contactCount", d.created_at as "createdAt",
                d.restored_at as "restoredAt", d.restored_count as "restoredCount", d.purged_at as "purgedAt",
                (select u.name from memberships m join users u on u.id = m.user_id where m.id = d.created_by) as "createdBy",
                (select u.name from memberships m join users u on u.id = m.user_id where m.id = d.restored_by) as "restoredBy",
                (select original_name from imports i join files f on f.id = i.file_id where i.id = d.import_id) as "fileName",
                (select count(*)::int from contacts c where c.deleted_batch_id = d.id) as "inTrash",
                d.created_at + make_interval(days => $1::int) as "purgeAt"
           from contact_deletions d order by d.created_at desc limit 100`, [days])).rows;
      await showDeleted(q, false);
      return { days, deletions: rows };
    });
  }

  /** Contatos de uma exclusão que ainda estão na lixeira. */
  async deletionContacts(actor: Actor, id: string) {
    reachOf(actor, 'contacts:delete');
    return this.db.app(tenantCtx(actor), async (q) => {
      await showDeleted(q, true);
      const rows = (await q.query(
        `select c.id, btrim(c.first_name || coalesce(' ' || c.last_name, '')) as name, c.deleted_at as "deletedAt",
                c.deleted_snapshot->'phones'->0->>'e164' as phone, c.deleted_snapshot->'emails'->0->>'email' as email
           from contacts c where c.deleted_batch_id = $1 order by c.first_name limit 500`, [id])).rows;
      await showDeleted(q, false);
      return rows;
    });
  }

  /** Restaura a exclusão inteira ou só alguns contatos dela. */
  async restore(actor: Actor, id: string, contactIds?: string[]) {
    reachOf(actor, 'contacts:delete');
    return this.db.app(tenantCtx(actor), async (q) => {
      const d = (await q.query<{ id: string; purged_at: Date | null }>('select id, purged_at from contact_deletions where id = $1 for update', [id])).rows[0];
      if (!d) throw Problem.notFound('Exclusão não encontrada.');
      await showDeleted(q, true);
      const ids = (await q.query<{ id: string }>(
        'select id from contacts where deleted_batch_id = $1 and ($2::uuid[] is null or id = any($2::uuid[]))', [id, contactIds?.length ? contactIds : null])).rows.map((x) => x.id);
      if (!ids.length) throw Problem.conflict(d.purged_at ? 'Passou do prazo: estes contatos já foram apagados de vez.' : 'Não há contatos desta exclusão na lixeira.');
      const r = await untrashContacts(q, ids);
      const left = Number((await q.query<{ n: string }>('select count(*) as n from contacts where deleted_batch_id = $1', [id])).rows[0]!.n);
      await showDeleted(q, false);
      await q.query(
        `update contact_deletions set restored_count = restored_count + $2, restored_by = $3, restored_at = case when $4 then now() else restored_at end where id = $1`,
        [id, r.restored, actor.membershipId, left === 0]);
      await audit(q, actor, 'contacts.restored', 'contact_deletion', id, { count: r.restored });
      return { ...r, left };
    });
  }

  /** Apaga de vez (antes do prazo) o que ainda está na lixeira desta exclusão. */
  async purge(actor: Actor, id: string, confirm: string) {
    reachOf(actor, 'contacts:delete');
    if (confirm.trim().toUpperCase() !== 'EXCLUIR DEFINITIVAMENTE') {
      throw Problem.badRequest('Confirmação errada.', [{ field: 'confirm', message: 'Digite EXCLUIR DEFINITIVAMENTE para confirmar.' }]);
    }
    return this.db.app(tenantCtx(actor), async (q) => {
      const d = await q.query('select 1 from contact_deletions where id = $1 for update', [id]);
      if (!d.rowCount) throw Problem.notFound('Exclusão não encontrada.');
      await showDeleted(q, true);
      const r = await q.query('delete from contacts where deleted_batch_id = $1 and deleted_at is not null', [id]);
      await showDeleted(q, false);
      await q.query('update contact_deletions set purged_at = now() where id = $1', [id]);
      await audit(q, actor, 'contacts.purged', 'contact_deletion', id, { count: r.rowCount ?? 0 });
      return { purged: r.rowCount ?? 0 };
    });
  }

  async setDays(actor: Actor, days: number) {
    reachOf(actor, 'contacts:delete');
    return this.db.app(tenantCtx(actor), async (q) => {
      await q.query(
        `insert into contact_trash_settings (tenant_id, days, updated_by) values (app.tenant_id(), $1, $2)
         on conflict (tenant_id) do update set days = excluded.days, updated_by = excluded.updated_by`, [days, actor.membershipId]);
      return { days };
    });
  }

  /** Despachante: apaga de vez o que passou do prazo. */
  async purgeExpired(): Promise<number> {
    return this.db.dispatch(async (q) => (await q.query<{ n: number }>('select app.purge_contact_trash(500) as n')).rows[0]?.n ?? 0);
  }
}
