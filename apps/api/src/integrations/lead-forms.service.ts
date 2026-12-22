import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { CONFIG, type Config } from '../config.js';
import { normalizeEmail, normalizePhone } from '../domain/contact-data.js';
import { coerceAnswer, extractLeadForm, formKey, leadFormNote, leadFormResponseKey, type FormExtract } from '../domain/lead-form.js';
import { applyCustomFields } from '../domain/custom-fields.js';
import { fieldDefs } from '../crm/fields.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import { actorForMembership } from '../crm/system-actor.js';
import { InboundService } from './inbound.service.js';

export type LeadFormInput = {
  name: string; active?: boolean; pipelineId?: string | null; stageId?: string | null; reuseOpenDeal?: boolean;
  dealTitle?: string | null; ownerId?: string | null; tagIds?: string[]; redirectUrl?: string | null;
  /** Para onde vai cada resposta: "deal:<campo>", "contact:<campo>" ou "tag" (etiqueta com a resposta). */
  fieldMap?: FieldMapItem[];
};
export type FieldMapItem = { field: string; to: string };

type Row = {
  id: string; tenant_id: string; name: string; active: boolean; token_version: number; pipeline_id: string | null; stage_id: string | null;
  reuse_open_deal: boolean; deal_title: string | null; owner_membership_id: string | null; tag_ids: string[]; redirect_url: string | null;
  created_by: string | null; field_map: FieldMapItem[];
};

const MAX_FORMS = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Resultado do envio: o que a rota pública responde. */
export type SubmitResult = { ok: true; redirect: string | null; contactId: string; dealId: string | null } | { ok: false; status: number; message: string; redirect: string | null };

/**
 * Formulários externos: endereço exclusivo de recebimento por formulário (assinado,
 * sem chave de API e sem n8n). O envio vira contato (e negócio) com as respostas na nota.
 */
@Injectable()
export class LeadFormsService {
  private readonly log = new Logger('formularios');
  private readonly keys: Buffer[];
  /** Limite de envios por formulário (por minuto) e por IP (por minuto): protege contra robôs. */
  private readonly hits = new Map<string, number[]>();
  /** Avisos da mesma resposta, um de cada vez (chegam quase juntos: qualificado + concluído). */
  private readonly queue = new Map<string, Promise<unknown>>();

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(InboundService) private readonly inbound: InboundService,
  ) {
    // Assina com a chave atual e aceita as anteriores (troca de chave não quebra os formulários publicados).
    const order = [cfg.currentKey, ...Object.keys(cfg.masterKeys).map(Number).filter((k) => k !== cfg.currentKey)];
    this.keys = order.map((k) => createHmac('sha256', cfg.masterKeys[k]!).update('lead-form-url-signing').digest());
  }

  private sign(id: string, version: number, key = this.keys[0]!): string {
    return createHmac('sha256', key).update(`form:${id}:${version}`).digest('base64url').slice(0, 32);
  }

  private verify(id: string, version: number, sig: string): boolean {
    const b = Buffer.from(sig);
    return this.keys.some((k) => {
      const a = Buffer.from(this.sign(id, version, k));
      return a.length === b.length && timingSafeEqual(a, b);
    });
  }

  /** Endereço de recebimento (vai no webhook da ferramenta do formulário ou no action do formulário HTML). */
  url(id: string, version: number): string {
    return `${this.cfg.APP_URL.replace(/\/+$/, '')}/api/v1/public/formularios/${id}.${this.sign(id, version)}`;
  }

  private view(r: Record<string, unknown> & { id: string; token_version: number }) {
    const { token_version: v, ...rest } = r;
    return { ...rest, url: this.url(r.id, v) };
  }

  private static readonly SELECT = `
    select f.id, f.name, f.active, f.token_version, f.pipeline_id as "pipelineId", f.stage_id as "stageId", f.reuse_open_deal as "reuseOpenDeal",
           f.deal_title as "dealTitle", f.owner_membership_id as "ownerId", f.tag_ids as "tagIds", f.redirect_url as "redirectUrl", f.field_map as "fieldMap",
           f.received_count as "receivedCount", f.last_received_at as "lastReceivedAt", f.last_error as "lastError", f.last_fields as "lastFields",
           f.created_at as "createdAt",
           (select p.name from pipelines p where p.id = f.pipeline_id) as "pipelineName",
           (select s.name from pipeline_stages s where s.id = f.stage_id) as "stageName",
           (select u.name from memberships m join users u on u.id = m.user_id where m.id = f.owner_membership_id) as "ownerName"
      from lead_forms f`;

  async list(actor: Actor) {
    return this.db.app(tenantCtx(actor), async (q) =>
      (await q.query<Record<string, unknown> & { id: string; token_version: number }>(`${LeadFormsService.SELECT} order by f.created_at`)).rows.map((r) => this.view(r)));
  }

  /** Confere funil, etapa, responsável e etiquetas da empresa. */
  private async check(q: Q, input: LeadFormInput) {
    const errors: { field: string; message: string }[] = [];
    let stageId = input.stageId ?? null;
    if (input.pipelineId) {
      const p = await q.query('select 1 from pipelines where id = $1 and archived_at is null', [input.pipelineId]);
      if (!p.rowCount) errors.push({ field: 'pipelineId', message: 'Funil não encontrado.' });
      else if (stageId) {
        const s = await q.query(`select 1 from pipeline_stages where id = $1 and pipeline_id = $2 and kind = 'open'`, [stageId, input.pipelineId]);
        if (!s.rowCount) errors.push({ field: 'stageId', message: 'Escolha uma etapa em andamento deste funil.' });
      }
    } else stageId = null;
    if (input.ownerId) {
      const m = await q.query(`select 1 from memberships where id = $1 and status = 'active'`, [input.ownerId]);
      if (!m.rowCount) errors.push({ field: 'ownerId', message: 'Responsável não encontrado.' });
    }
    const tags = [...new Set(input.tagIds ?? [])];
    if (tags.length) {
      const t = await q.query<{ n: number }>('select count(*)::int as n from tags where id = any($1::uuid[])', [tags]);
      if (t.rows[0]!.n !== tags.length) errors.push({ field: 'tagIds', message: 'Etiqueta não encontrada.' });
    }
    if (errors.length) throw Problem.badRequest('Confira o formulário.', errors);
    return { stageId, tags };
  }

  async create(actor: Actor, input: LeadFormInput) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const n = (await q.query<{ n: number }>('select count(*)::int as n from lead_forms')).rows[0]!.n;
      if (n >= MAX_FORMS) throw Problem.badRequest('Limite de formulários.', [{ field: 'name', message: `No máximo ${MAX_FORMS} formulários por empresa.` }]);
      const { stageId, tags } = await this.check(q, input);
      const id = (await q.query<{ id: string }>(
        `insert into lead_forms (tenant_id, name, active, pipeline_id, stage_id, reuse_open_deal, deal_title, owner_membership_id, tag_ids, redirect_url, created_by, field_map)
         values (app.tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb) returning id`,
        [input.name, input.active ?? true, input.pipelineId ?? null, stageId, input.reuseOpenDeal ?? true, input.dealTitle ?? null,
          input.ownerId ?? actor.membershipId, tags, input.redirectUrl ?? null, actor.membershipId, JSON.stringify(input.fieldMap ?? [])])).rows[0]!.id;
      await audit(q, actor, 'lead_form.created', 'lead_form', id, { name: input.name });
      return this.view((await q.query<Record<string, unknown> & { id: string; token_version: number }>(`${LeadFormsService.SELECT} where f.id = $1`, [id])).rows[0]!);
    });
  }

  async update(actor: Actor, id: string, input: LeadFormInput) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const { stageId, tags } = await this.check(q, input);
      const r = await q.query(
        `update lead_forms set name = $2, active = $3, pipeline_id = $4, stage_id = $5, reuse_open_deal = $6, deal_title = $7,
                owner_membership_id = $8, tag_ids = $9, redirect_url = $10, field_map = coalesce($11::jsonb, field_map) where id = $1`,
        [id, input.name, input.active ?? true, input.pipelineId ?? null, stageId, input.reuseOpenDeal ?? true, input.dealTitle ?? null,
          input.ownerId ?? null, tags, input.redirectUrl ?? null, input.fieldMap ? JSON.stringify(input.fieldMap) : null]);
      if (!r.rowCount) throw Problem.notFound('Formulário não encontrado.');
      await audit(q, actor, 'lead_form.updated', 'lead_form', id, { name: input.name });
      return this.view((await q.query<Record<string, unknown> & { id: string; token_version: number }>(`${LeadFormsService.SELECT} where f.id = $1`, [id])).rows[0]!);
    });
  }

  /** Novo endereço: o anterior para de funcionar na hora. */
  async rotate(actor: Actor, id: string) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query('update lead_forms set token_version = token_version + 1 where id = $1', [id]);
      if (!r.rowCount) throw Problem.notFound('Formulário não encontrado.');
      await audit(q, actor, 'lead_form.rotated', 'lead_form', id);
      return this.view((await q.query<Record<string, unknown> & { id: string; token_version: number }>(`${LeadFormsService.SELECT} where f.id = $1`, [id])).rows[0]!);
    });
  }

  async remove(actor: Actor, id: string) {
    await this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query('delete from lead_forms where id = $1', [id]);
      if (!r.rowCount) throw Problem.notFound('Formulário não encontrado.');
      await audit(q, actor, 'lead_form.deleted', 'lead_form', id);
    });
  }

  /** Até `max` envios por minuto para a chave. */
  private limited(key: string, max: number): boolean {
    const now = Date.now();
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < 60_000);
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (!v.some((t) => now - t < 60_000)) this.hits.delete(k);
    return list.length > max;
  }

  /** Envio do formulário (rota pública). */
  async submit(token: string, body: unknown, query: Record<string, unknown>, ip: string): Promise<SubmitResult> {
    const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{32})$/.exec(token);
    if (!m || !UUID.test(m[1]!)) throw Problem.notFound();
    const id = m[1]!;
    const found = await this.db.auth(async (q) =>
      (await q.query<{ tenant_id: string; token_version: number; active: boolean }>('select tenant_id, token_version, active from app.lead_form_lookup($1)', [id])).rows[0] ?? null);
    if (!found || !this.verify(id, found.token_version, m[2]!)) throw Problem.notFound();
    const ctx = { tenantId: found.tenant_id, userId: null };
    const form = (await this.db.app(ctx, (q) => q.query<Row>('select * from lead_forms where id = $1', [id]))).rows[0];
    if (!form) throw Problem.notFound();
    const redirect = form.redirect_url;
    if (!found.active) return { ok: false, status: 410, message: 'Este formulário não está recebendo respostas.', redirect: null };
    // Resposta enviada aos poucos (vários avisos do mesmo servidor do formulário): limite por resposta, não por IP.
    const key = leadFormResponseKey(body, query);
    if (this.limited(`f:${id}`, 300) || (key ? this.limited(`r:${id}:${key}`, 30) : this.limited(`i:${id}:${ip}`, 10))) {
      return { ok: false, status: 429, message: 'Muitos envios seguidos. Tente de novo em instantes.', redirect: null };
    }

    const x = extractLeadForm(body, query);
    const fields = x.fields.slice(0, 40).map((f) => ({ label: f.label.slice(0, 120), value: f.value.slice(0, 300), use: f.use ?? 'ignorado' }));
    // Robô (campo isca preenchido): responde como se tivesse dado certo e não cadastra.
    if (x.spam) return { ok: true, redirect, contactId: '', dealId: null };

    const fail = async (message: string, status = 422): Promise<SubmitResult> => {
      await this.db.app(ctx, (q) => q.query(
        `update lead_forms set last_error = $2, last_fields = $3, last_received_at = now() where id = $1`, [id, message.slice(0, 500), JSON.stringify(fields)]));
      return { ok: false, status, message, redirect: null };
    };
    const email = x.email ? normalizeEmail(x.email) : null;
    const phone = x.phone ? normalizePhone(x.phone) : null;
    if (!email && !phone && !x.name && !x.firstName) return fail('Não achei nome, e-mail ou telefone no envio do formulário.');

    // Age como quem criou o formulário (ou o responsável, se quem criou saiu da empresa).
    const actor = await this.db.app(ctx, async (q) =>
      (form.created_by ? await actorForMembership(q, found.tenant_id, form.created_by) : null)
      ?? (form.owner_membership_id ? await actorForMembership(q, found.tenant_id, form.owner_membership_id) : null));
    if (!actor) return fail('Quem criou o formulário não está mais ativo na empresa. Edite e salve o formulário de novo.', 409);

    // Formulário que manda a resposta aos poucos (mesmo identificador em todos os avisos): atualiza em vez de repetir.
    try {
      const r = key
        ? await this.serial(`${id}:${key}`, () => this.deliverResponse(actor, form, x, email, phone, key))
        : { ...(await this.deliver(actor, form, x, email, phone)), created: true };
      await this.db.app(ctx, (q) => q.query(
        `update lead_forms set received_count = received_count + $3, last_received_at = now(), last_error = null, last_fields = $2 where id = $1`,
        [id, JSON.stringify(fields), r.created === false ? 0 : 1]));
      return { ok: true, redirect, contactId: r.contactId, dealId: r.dealId };
    } catch (err) {
      const p = err instanceof Problem ? err : null;
      if (!p) this.log.error(`formulário ${id}: ${err instanceof Error ? err.message : String(err)}`);
      const detail = p?.errors?.map((e) => e.message).join(' ') || '';
      return fail(p ? `${p.title}${detail ? ` ${detail}` : ''}` : 'Falha inesperada ao cadastrar o lead.', p?.status ?? 500);
    }
  }

  /** Executa uma tarefa por vez para a mesma chave. */
  private async serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queue.get(key) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(fn);
    this.queue.set(key, run);
    try {
      return await run;
    } finally {
      if (this.queue.get(key) === run) this.queue.delete(key);
    }
  }

  /**
   * Resposta enviada aos poucos: o primeiro aviso cria contato, negócio e nota; os seguintes
   * completam o contato (e-mail/telefone novos, etiquetas) e atualizam a mesma nota com tudo
   * o que a pessoa respondeu até ali. Aviso atrasado com menos respostas não apaga a nota.
   */
  private async deliverResponse(actor: Actor, form: Row, x: FormExtract, email: string | null, phone: string | null, key: string) {
    const ctx = tenantCtx(actor);
    const size = x.fields.length;
    type Resp = { id: string; contact_id: string | null; deal_id: string | null; note_id: string | null; field_count: number; alive: boolean };
    const load = () => this.db.app(ctx, async (q) => (await q.query<Resp>(
      `select r.id, r.contact_id, r.deal_id, r.note_id, r.field_count,
              exists (select 1 from contacts c where c.id = r.contact_id and c.deleted_at is null) as alive
         from lead_form_responses r where r.form_id = $1 and r.response_key = $2`, [form.id, key])).rows[0] ?? null);
    const save = (rid: string, r: { contactId: string; dealId: string | null; noteId: string | null }) => this.db.app(ctx, (q) => q.query(
      `update lead_form_responses set contact_id = $2, deal_id = $3, note_id = $4, field_count = $5, updates = updates + 1 where id = $1`,
      [rid, r.contactId, r.dealId, r.noteId, size]));

    let row = await load();
    if (!row) {
      // Reserva o identificador: se outro servidor reservou primeiro, espera ele terminar.
      const claimed = await this.db.app(ctx, async (q) => (await q.query<{ id: string }>(
        `insert into lead_form_responses (tenant_id, form_id, response_key) values (app.tenant_id(), $1, $2)
         on conflict do nothing returning id`, [form.id, key])).rows[0]?.id ?? null);
      if (claimed) {
        try {
          const r = await this.deliver(actor, form, x, email, phone);
          await save(claimed, r);
          return { ...r, created: true };
        } catch (err) {
          await this.db.app(ctx, (q) => q.query('delete from lead_form_responses where id = $1 and contact_id is null', [claimed]));
          throw err;
        }
      }
      for (let i = 0; i < 20 && !row?.contact_id; i++) {
        await new Promise((ok) => setTimeout(ok, 500));
        row = await load();
      }
      if (!row?.contact_id) throw new Problem(503, 'O primeiro envio desta resposta ainda está sendo cadastrado. Tente de novo.');
    }
    // Contato excluído (ou na lixeira) depois do primeiro aviso: cadastra de novo.
    if (!row.contact_id || !row.alive) {
      const r = await this.deliver(actor, form, x, email, phone);
      await save(row.id, r);
      return { ...r, created: false };
    }

    const contactId = row.contact_id;
    let noteId = row.note_id;
    await this.db.app(ctx, async (q) => {
      // Completa o contato, sem apagar nada.
      if (email) await q.query('insert into contact_emails (tenant_id, contact_id, email) values (app.tenant_id(), $1, $2) on conflict do nothing', [contactId, email]);
      if (phone) await q.query('insert into contact_phones (tenant_id, contact_id, e164) values (app.tenant_id(), $1, $2) on conflict do nothing', [contactId, phone]);
      for (const t of form.tag_ids) {
        await q.query(`insert into contact_tags (tenant_id, contact_id, tag_id) select app.tenant_id(), $1, id from tags where id = $2
                       on conflict do nothing`, [contactId, t]);
      }
      if (size >= row!.field_count) {
        const body = leadFormNote(form.name, x);
        const upd = noteId ? await q.query('update notes set body = $2 where id = $1 returning id', [noteId, body]) : null;
        if (!upd?.rowCount) {
          const dealAlive = row!.deal_id ? (await q.query('select 1 from deals where id = $1', [row!.deal_id])).rowCount : 0;
          noteId = (await q.query<{ id: string }>(
            `insert into notes (tenant_id, body, author_membership_id, ${dealAlive ? 'deal_id' : 'contact_id'}) values (app.tenant_id(), $1, $2, $3) returning id`,
            [body, actor.membershipId, dealAlive ? row!.deal_id : contactId])).rows[0]!.id;
        }
      }
      const dealAlive = row!.deal_id ? (await q.query('select 1 from deals where id = $1', [row!.deal_id])).rowCount : 0;
      await applyFieldMap(q, form.field_map, x, contactId, dealAlive ? row!.deal_id : null);
      await q.query(
        `update lead_form_responses set note_id = $2, field_count = greatest(field_count, $3), updates = updates + 1 where id = $1`,
        [row!.id, noteId, size]);
    });
    return { contactId, dealId: row.deal_id, noteId, created: false };
  }

  /** Contato, negócio (ou nota no negócio em andamento) e etiquetas. */
  private async deliver(actor: Actor, form: Row, x: FormExtract, email: string | null, phone: string | null) {
    const ctx = tenantCtx(actor);
    const owner = form.owner_membership_id ? await this.db.app(ctx, async (q) =>
      (await q.query<{ email: string }>(`select u.email from memberships m join users u on u.id = m.user_id where m.id = $1 and m.status = 'active'`,
        [form.owner_membership_id])).rows[0]?.email ?? null) : null;
    const tagNames = form.tag_ids.length ? await this.db.app(ctx, async (q) =>
      (await q.query<{ name: string }>('select name from tags where id = any($1::uuid[])', [form.tag_ids])).rows.map((t) => t.name)) : [];
    const name = x.name ?? ([x.firstName, x.lastName].filter(Boolean).join(' ') || null);
    // Contato que já tem negócio em andamento neste funil: a nota vai para ele (sem negócio repetido).
    const existing = form.pipeline_id && form.reuse_open_deal ? await this.db.app(ctx, async (q) => (await q.query<{ id: string }>(
      `select d.id from deals d join pipeline_stages s on s.id = d.stage_id
        where d.pipeline_id = $1 and s.kind = 'open'
          and d.contact_id in (select e.contact_id from contact_emails e where e.email = $2
                               union select p.contact_id from contact_phones p where p.e164 = $3)
        order by d.updated_at desc limit 1`, [form.pipeline_id, email, phone])).rows[0]?.id ?? null) : null;
    const stage = form.stage_id && form.pipeline_id ? await this.db.app(ctx, async (q) =>
      (await q.query('select 1 from pipeline_stages where id = $1 and pipeline_id = $2', [form.stage_id, form.pipeline_id])).rowCount ? form.stage_id : null) : null;
    const answer = (k: string) => x.fields.find((f) => formKey(f.label) === formKey(k))?.value ?? '';
    const title = (form.deal_title?.replace(/\{\{\s*nome\s*\}\}/gi, name ?? '').replace(/\{\{\s*([^}]{1,80}?)\s*\}\}/g, (_m, k: string) => answer(k)).replace(/\s+/g, ' ').replace(/[\s–-]+$/, '').trim()
      || `${form.name} – ${name ?? email ?? phone ?? 'Lead'}`).slice(0, 200);
    const r = await this.inbound.receive(actor, {
      contact: {
        name: x.firstName ? null : name, firstName: x.firstName, lastName: x.firstName ? x.lastName : null,
        email, phone, tags: tagNames, ownerEmail: owner,
      },
      deal: form.pipeline_id && !existing ? { title, pipelineId: form.pipeline_id, stageId: stage, ownerEmail: owner, tags: tagNames } : null,
      note: null,
      touch: { source: x.touch.source ?? 'formulario', medium: x.touch.medium, campaign: x.touch.campaign, term: x.touch.term, content: x.touch.content,
        landingPage: x.touch.landingPage, referrer: x.touch.referrer },
    });
    // Nota com as respostas: no negócio (novo ou em andamento) ou, sem negócio, no contato.
    const dealId = r.dealId ?? existing;
    const noteId = await this.db.app(ctx, async (q) => (await q.query<{ id: string }>(
      `insert into notes (tenant_id, body, author_membership_id, ${dealId ? 'deal_id' : 'contact_id'}) values (app.tenant_id(), $1, $2, $3) returning id`,
      [leadFormNote(form.name, x), actor.membershipId, dealId ?? r.contactId])).rows[0]!.id);
    await this.db.app(ctx, (q) => applyFieldMap(q, form.field_map, x, r.contactId, dealId));
    return { contactId: r.contactId, dealId, noteId };
  }
}

/**
 * Leva as respostas escolhidas para o campo do negócio, o campo do contato ou uma etiqueta
 * (com o texto da resposta). Resposta que não serve para o campo (ex.: opção inexistente)
 * fica só na nota. Não apaga nada que já esteja preenchido com outra resposta vazia.
 */
export async function applyFieldMap(q: Q, map: FieldMapItem[] | null | undefined, x: FormExtract, contactId: string, dealId: string | null): Promise<void> {
  if (!map?.length) return;
  const value = (field: string) => x.fields.find((f) => formKey(f.label) === formKey(field))?.value?.trim() || null;
  const sets: Record<'deal' | 'contact', Record<string, unknown>> = { deal: {}, contact: {} };
  for (const m of map) {
    const v = value(m.field);
    if (!v) continue;
    if (m.to === 'tag') {
      const name = v.slice(0, 60);
      const t = (await q.query<{ id: string }>(
        `with ins as (insert into tags (tenant_id, name) values (app.tenant_id(), $1) on conflict do nothing returning id)
         select id from ins union all select id from tags where lower(name) = lower($1) limit 1`, [name])).rows[0];
      if (t) await q.query('insert into contact_tags (tenant_id, contact_id, tag_id) values (app.tenant_id(), $1, $2) on conflict do nothing', [contactId, t.id]);
      continue;
    }
    const mt = /^(deal|contact):([a-z0-9_]{1,60})$/.exec(m.to);
    if (!mt || (mt[1] === 'deal' && !dealId)) continue;
    sets[mt[1] as 'deal' | 'contact'][mt[2]!] = v;
  }
  for (const entity of ['deal', 'contact'] as const) {
    const input = sets[entity];
    if (!Object.keys(input).length) continue;
    const id = entity === 'deal' ? dealId! : contactId;
    const defs = await fieldDefs(q, entity);
    const table = entity === 'deal' ? 'deals' : 'contacts';
    const current = (await q.query<{ custom: Record<string, unknown> }>(`select custom from ${table} where id = $1`, [id])).rows[0]?.custom ?? {};
    const ok: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) {
      const def = defs.find((d) => d.key === k && !d.archived);
      if (!def) continue;
      const r = applyCustomFields(defs, { [k]: coerceAnswer(def, String(v)) }, current, { partial: true });
      if (!r.errors.length) ok[k] = r.value[k];
    }
    if (Object.keys(ok).length) await q.query(`update ${table} set custom = custom || $2::jsonb where id = $1`, [id, JSON.stringify(ok)]);
  }
}
