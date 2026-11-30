import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { isPlaceholderName } from '../domain/contact-info.js';
import { nameProblem } from '../domain/names.js';
import { toEvolutionNumber } from '../domain/whatsapp.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import { Evolution } from '../infra/evolution.js';
import { enrichContact } from './contact-enrich.js';
import { reachOf } from './sql.js';

/** Contato sem nome de verdade: o número no lugar do nome, "sem nome", "Cliente", só emoji. */
export const NAMELESS_SQL = `(c.first_name ~ '^[+0-9 ().-]+$'
  or lower(btrim(c.first_name)) in ('sem nome', 'sem-nome', 's/ nome', 'cliente', 'contato', 'desconhecido', 'teste', 'whatsapp', 'wpp', 'zap', 'novo contato', 'nome', 'lead', 'usuario', 'usuário')
  or c.first_name !~ '[[:alpha:]]') and coalesce(btrim(c.last_name), '') = ''`;

/** Nome de perfil que serve para o contato (nome de empresa vale; "Cliente", emoji ou número, não). */
export function usableName(raw: string): boolean {
  const why = nameProblem(raw);
  return why !== 'vazio' && why !== 'sem nome' && why !== 'sem letras' && !/^[+\d\s().-]+$/.test(raw.trim());
}

/**
 * "Buscar nomes no WhatsApp": uma vez só por empresa, bem devagar (uma consulta
 * a cada 20 segundos), completa os contatos que estão sem nome. Cada contato é
 * consultado uma única vez.
 */
@Injectable()
export class WhatsappNamesService {
  private readonly log = new Logger('NomesWhatsApp');

  constructor(@Inject(Db) private readonly db: Db, @Inject(Evolution) private readonly evo: Evolution) {}

  private async eligible(q: Q): Promise<number> {
    return Number((await q.query<{ n: string }>(
      `select count(*) as n from contacts c
        where c.anonymized_at is null and c.whatsapp_name_checked_at is null and ${NAMELESS_SQL}
          and exists (select 1 from contact_phones p where p.contact_id = c.id)`)).rows[0]!.n);
  }

  private async job(q: Q) {
    return (await q.query(
      `select j.id, j.status, j.total, j.checked, j.updated, j.interval_s as "intervalS", j.next_at as "nextAt", j.last_error as "lastError",
              j.created_at as "createdAt", j.finished_at as "finishedAt", a.name as "accountName",
              (select u.name from memberships m join users u on u.id = m.user_id where m.id = j.started_by) as "startedBy"
         from whatsapp_name_jobs j join channel_accounts a on a.id = j.channel_account_id`)).rows[0] ?? null;
  }

  async status(actor: Actor) {
    reachOf(actor, 'contacts:edit');
    return this.db.app(tenantCtx(actor), async (q) => {
      const accounts = (await q.query<{ id: string; name: string; status: string }>(
        "select id, name, status from channel_accounts where kind = 'whatsapp_evolution' order by name")).rows;
      return { job: await this.job(q), eligible: await this.eligible(q), accounts };
    });
  }

  async start(actor: Actor, accountId: string) {
    reachOf(actor, 'contacts:edit');
    return this.db.app(tenantCtx(actor), async (q) => {
      const acc = (await q.query<{ status: string; name: string }>(
        "select status, name from channel_accounts where id = $1 and kind = 'whatsapp_evolution'", [accountId])).rows[0];
      if (!acc) throw Problem.badRequest('WhatsApp inválido.', [{ field: 'accountId', message: 'Escolha um WhatsApp conectado por QR code.' }]);
      if (acc.status !== 'connected') throw Problem.conflict(`O WhatsApp "${acc.name}" não está conectado.`);
      if ((await q.query('select 1 from whatsapp_name_jobs')).rowCount) throw Problem.conflict('A busca de nomes já foi feita (ou está em andamento) nesta empresa.');
      const total = await this.eligible(q);
      if (!total) throw Problem.badRequest('Nenhum contato sem nome.', [{ field: 'accountId', message: 'Todos os contatos com telefone já têm nome.' }]);
      await q.query(
        `insert into whatsapp_name_jobs (tenant_id, channel_account_id, total, started_by) values (app.tenant_id(), $1, $2, $3)`,
        [accountId, total, actor.membershipId]);
      await audit(q, actor, 'contacts.whatsapp_names_started', 'channel_account', accountId, { total });
      return { job: await this.job(q), eligible: total };
    });
  }

  async setStatus(actor: Actor, action: 'pause' | 'resume') {
    reachOf(actor, 'contacts:edit');
    return this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query(
        `update whatsapp_name_jobs set status = $1, next_at = now(), last_error = null where status = $2`,
        [action === 'pause' ? 'paused' : 'running', action === 'pause' ? 'running' : 'paused']);
      if (!r.rowCount) throw Problem.conflict(action === 'pause' ? 'A busca não está em andamento.' : 'A busca não está pausada.');
      return { job: await this.job(q), eligible: await this.eligible(q) };
    });
  }

  /** Despachante: uma consulta por empresa na vez. */
  async dispatch(): Promise<number> {
    const due = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; job_id: string }>('select tenant_id, job_id from app.whatsapp_name_due(5)')).rows);
    let n = 0;
    for (const d of due) n += await this.step(d.tenant_id, d.job_id).catch((err) => { this.log.error(`nomes do WhatsApp: ${String(err)}`); return 0; });
    return n;
  }

  private async step(tenantId: string, jobId: string): Promise<number> {
    const ctx = { tenantId, userId: null };
    // Escolhe o próximo contato e já marca como consultado (nunca repete).
    const pick = await this.db.app(ctx, async (q) => {
      const j = (await q.query<{ interval_s: number; instance: string | null; acc_status: string }>(
        `select j.interval_s, a.external_id as instance, a.status as acc_status
           from whatsapp_name_jobs j join channel_accounts a on a.id = j.channel_account_id
          where j.id = $1 and j.status = 'running' for update of j`, [jobId])).rows[0];
      if (!j) return null;
      if (j.acc_status !== 'connected' || !j.instance) {
        await q.query(`update whatsapp_name_jobs set next_at = now() + interval '5 minutes', last_error = 'WhatsApp desconectado: a busca continua quando reconectar.' where id = $1`, [jobId]);
        return null;
      }
      const c = (await q.query<{ id: string; e164: string }>(
        `select c.id, (select p.e164 from contact_phones p where p.contact_id = c.id order by p.is_primary desc limit 1) as e164
           from contacts c
          where c.anonymized_at is null and c.whatsapp_name_checked_at is null and ${NAMELESS_SQL}
            and exists (select 1 from contact_phones p where p.contact_id = c.id)
          order by c.created_at limit 1 for update skip locked`)).rows[0];
      if (!c) {
        await q.query(`update whatsapp_name_jobs set status = 'done', finished_at = now(), last_error = null where id = $1`, [jobId]);
        return null;
      }
      await q.query('update contacts set whatsapp_name_checked_at = now() where id = $1', [c.id]);
      await q.query(`update whatsapp_name_jobs set checked = checked + 1, next_at = now() + make_interval(secs => interval_s), last_error = null where id = $1`, [jobId]);
      return { contactId: c.id, e164: c.e164, instance: j.instance };
    });
    if (!pick) return 0;
    const name = await this.evo.profileName(pick.instance, toEvolutionNumber(pick.e164)).catch(() => null);
    if (!name || !usableName(name)) return 1;
    await this.db.app(ctx, async (q) => {
      const cur = (await q.query<{ first_name: string; last_name: string | null }>('select first_name, last_name from contacts where id = $1', [pick.contactId])).rows[0];
      if (!cur || !isPlaceholderName(cur.first_name, cur.last_name)) return;
      const changed = await enrichContact(q, pick.contactId, { name });
      if (!changed.length) return;
      await q.query('update whatsapp_name_jobs set updated = updated + 1 where id = $1', [jobId]);
      await q.query(`insert into timeline_entries (tenant_id, kind, contact_id, data) values (app.tenant_id(), 'contact.updated', $1, $2)`,
        [pick.contactId, JSON.stringify({ via: 'whatsapp', fields: ['firstName', 'lastName'] })]);
    });
    return 1;
  }
}
