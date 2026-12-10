import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { CONFIG, type Config } from '../config.js';
import { resolvePublicHost } from '../domain/net-guard.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import * as EngineModule from './engine/engine.js';
import { FormsCalendlyService, type FormSecrets } from './forms-calendly.service.js';
import { FormsPublicService, type FormEvents, type PageView } from './forms-public.service.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

const Engine: any = EngineModule;

/** Eventos que vão aos webhooks (os mesmos do WTA Forms). */
export const HOOK_EVENTS: Record<string, string> = {
  'response.started': 'Resposta iniciada (primeira pergunta respondida)',
  'lead.created': 'Lead identificado (informou contato)',
  'lead.updated': 'Lead respondeu mais uma pergunta (atualização)',
  'lead.qualified': 'Lead qualificado',
  'response.completed': 'Formulário concluído',
  'meeting.scheduled': 'Reunião agendada',
  'lead.abandoned': 'Lead abandonou antes de terminar',
};
export const DEFAULT_HOOK_EVENTS = ['lead.created', 'lead.updated', 'lead.qualified', 'response.completed', 'meeting.scheduled', 'lead.abandoned'];

/** Evento da resposta → evento do pixel / API de Conversões (nome escolhido no formulário). */
const KIND: Record<string, string> = { 'lead.created': 'lead', 'lead.qualified': 'qualified', 'response.completed': 'complete', 'meeting.scheduled': 'schedule' };
const eventId = (responseId: string, event: string) => `${responseId}-${KIND[event] ?? event}`;

const sha = (s: unknown) => createHash('sha256').update(String(s).trim().toLowerCase()).digest('hex');
/** Novas tentativas: 1, 5, 30, 120 e 360 minutos (até 6 tentativas em ~8 horas). */
const BACKOFF_MIN = [1, 5, 30, 120, 360];
const MAX_ATTEMPTS = 6;
const TIMEOUT_MS = 15_000;
const UA = 'WTA-Forms/1.0 (CRM WTA)';

const hookHeader = z.object({
  key: z.string().trim().min(1, { message: 'Dê um nome ao cabeçalho.' }).max(100).regex(/^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/, { message: 'Nome de cabeçalho inválido.' }),
  value: z.string().max(2000).nullable().optional(),
});
const webhookInput = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/).optional(),
  name: z.string().trim().min(1, { message: 'Dê um nome ao webhook.' }).max(120),
  url: z.string().trim().max(2000).regex(/^https?:\/\/[^\s]+$/i, { message: 'Use um endereço começando com https://' }),
  events: z.array(z.enum(Object.keys(HOOK_EVENTS) as [string, ...string[]])).max(10).default([]),
  active: z.boolean().default(true),
  headers: z.array(hookHeader).max(10).default([]),
});
export const integrationsBody = z.object({
  webhooks: z.array(webhookInput).max(10).default([]),
  metaTestCode: z.string().trim().max(60).regex(/^[A-Za-z0-9_-]*$/, { message: 'Use só letras e números (ex.: TEST12345).' }).nullable().optional(),
  /** Ausente: mantém o guardado. Vazio: apaga. */
  metaCapiToken: z.string().trim().max(1000).nullable().optional(),
});
export const testBody = z.object({
  url: z.string().trim().max(2000).regex(/^https?:\/\/[^\s]+$/i, { message: 'Informe uma URL começando com https://' }),
  event: z.enum(Object.keys(HOOK_EVENTS) as [string, ...string[]]).default('lead.created'),
  webhookId: z.string().max(40).nullable().optional(),
  headers: z.array(hookHeader).max(10).default([]),
});

/** Webhook guardado no formulário (sem os valores dos cabeçalhos, que ficam cifrados). */
type Hook = { id: string; name: string; url: string; events: string[]; active: boolean; headers: string[] };
type Hooks = { webhooks: Hook[]; metaTestCode: string | null };

export function readHooks(raw: any): Hooks {
  const list = Array.isArray(raw?.webhooks) ? raw.webhooks : [];
  return {
    webhooks: list.filter((w: any) => w && typeof w.id === 'string').map((w: any) => ({
      id: w.id, name: String(w.name ?? 'Webhook'), url: String(w.url ?? ''), events: Array.isArray(w.events) ? w.events.filter((e: unknown) => typeof e === 'string') : [],
      active: w.active !== false, headers: Array.isArray(w.headers) ? w.headers.filter((h: unknown) => typeof h === 'string') : [],
    })),
    metaTestCode: typeof raw?.metaTestCode === 'string' && raw.metaTestCode ? raw.metaTestCode : null,
  };
}

type FormLite = { id: string; name: string; slug: string; cfg: any; hooks: any; secrets: Buffer | null };
type Delivery = {
  id: string; tenant_id: string; form_id: string; response_id: string | null; kind: 'webhook' | 'capi'; target_id: string | null; target_name: string;
  event: string; url: string; payload: any; status: string; attempts: number;
};

/**
 * Webhooks externos (n8n, Make, Zapier…) e API de Conversões do Meta dos formulários
 * (porte de server/integrations.js do WTA Forms): cada evento da resposta vira um envio
 * na fila, enviado na hora e repetido com espera crescente se falhar; tudo fica no
 * histórico do formulário, com "Reenviar". Os tokens e os valores dos cabeçalhos ficam
 * cifrados e só entram na hora de enviar.
 */
@Injectable()
export class FormsHooksService implements OnModuleInit {
  private readonly log = new Logger('formularios-envios');
  private readonly chains = new Map<string, Promise<unknown>>();

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(FormsPublicService) private readonly pub: FormsPublicService,
    @Inject(FormsCalendlyService) private readonly secrets: FormsCalendlyService,
  ) {}

  onModuleInit() {
    this.pub.onEvents(async (e) => { await this.emitFor(e); });
    this.pub.onPageView((v) => this.pageView(v));
  }

  private ctx(tenantId: string) {
    return { tenantId, userId: null };
  }

  private async loadForm(q: Q, id: string): Promise<FormLite | null> {
    return (await q.query<FormLite>(
      'select id, name, slug, coalesce(published, config) as cfg, hooks, secrets from qual_forms where id = $1', [id])).rows[0] ?? null;
  }

  /** Resposta no formato que o payload do WTA Forms espera (respostas limpas, contato, tela final). */
  private payloadRow(cfg: any, row: any, event: string) {
    const ev = Engine.evaluate(cfg, row.answers ?? {});
    const ending = (cfg.endings ?? []).find((e: any) => e?.id === row.ending_id);
    const out: any = { ...row, answers: ev.answers, contact: ev.contact, ending_name: ending?.name ?? null };
    if (event === 'lead.abandoned') {
      const lq = (cfg.questions ?? []).find((x: any) => x?.id === row.last_question_id);
      out.last_question_title = lq?.title ?? null;
    }
    return out;
  }

  private capiUrl(pixelId: string) {
    return `${this.cfg.META_GRAPH_URL}/${this.cfg.META_GRAPH_VERSION}/${encodeURIComponent(pixelId)}/events`;
  }

  private pixelOf(cfg: any): string | null {
    const id = String(cfg?.tracking?.metaPixelId ?? '').trim();
    return /^\d{5,25}$/.test(id) ? id : null;
  }

  /** Evento da API de Conversões (mesmo event_id do pixel no navegador: o Meta não conta duas vezes). */
  private capiEvent(form: FormLite, hooks: Hooks, row: any, event: string): { url: string; payload: any; name: string } | null {
    const pixel = this.pixelOf(form.cfg);
    const kind = KIND[event];
    const name = kind ? String(form.cfg?.tracking?.events?.[kind] ?? '').trim() : '';
    if (!pixel || !name) return null;
    const tr = row.tracking ?? {};
    const meta = row.meta ?? {};
    const c = row.contact ?? {};
    const ud: any = { client_ip_address: meta.ip || undefined, client_user_agent: meta.ua || undefined, external_id: [sha(row.id)] };
    if (c.email) ud.em = [sha(c.email)];
    if (c.phone_e164) ud.ph = [sha(String(c.phone_e164).replace(/\D/g, ''))];
    if (c.name) {
      const parts = String(c.name).trim().split(/\s+/);
      ud.fn = [sha(parts[0])];
      if (parts.length > 1) ud.ln = [sha(parts[parts.length - 1])];
    }
    if (c.state && c.state !== 'EX') { ud.st = [sha(c.state)]; ud.country = [sha('br')]; }
    if (tr.fbp) ud.fbp = tr.fbp;
    if (tr.fbc) ud.fbc = tr.fbc;
    const custom: any = { form_name: form.name, score: row.score || 0, qualified: !!row.is_qualified, classification: row.classification || undefined, content_name: form.name };
    if (tr.utm_campaign) custom.utm_campaign = tr.utm_campaign;
    if (tr.utm_content) custom.utm_content = tr.utm_content;
    const payload: any = {
      data: [{
        event_name: name, event_time: Math.floor(Date.now() / 1000), event_id: eventId(row.id, event), action_source: 'website',
        event_source_url: tr.page_url || undefined, user_data: ud, custom_data: custom,
      }],
    };
    if (hooks.metaTestCode) payload.test_event_code = hooks.metaTestCode;
    return { url: this.capiUrl(pixel), payload: JSON.parse(JSON.stringify(payload)), name };
  }

  /** Eventos da resposta → envios na fila (webhooks do formulário e API de Conversões), enviados em seguida. Devolve quantos. */
  async emitFor(e: FormEvents): Promise<number> {
    const ids = await this.db.app(this.ctx(e.tenantId), async (q) => {
      const form = await this.loadForm(q, e.formId);
      if (!form) return [];
      const hooks = readHooks(form.hooks);
      const hasCapi = !!this.secrets.open(form.id, form.secrets).metaCapiToken && !!this.pixelOf(form.cfg);
      const active = hooks.webhooks.filter((w) => w.active && w.url);
      if (!active.length && !hasCapi) return [];
      const row = (await q.query<any>('select * from qual_form_responses where id = $1', [e.responseId])).rows[0];
      if (!row) return [];
      const out: string[] = [];
      for (const event of e.events) {
        const prow = this.payloadRow(form.cfg, row, event);
        const payload = Engine.buildPayload(form.cfg, form, prow, { event, event_id: eventId(row.id, event) });
        for (const w of active) {
          if (!(w.events.length ? w.events : DEFAULT_HOOK_EVENTS).includes(event)) continue;
          out.push(await this.enqueue(q, { form_id: form.id, response_id: row.id, kind: 'webhook', target_id: w.id, target_name: w.name, event, url: w.url, payload }));
        }
        const capi = hasCapi ? this.capiEvent(form, hooks, prow, event) : null;
        if (capi) out.push(await this.enqueue(q, { form_id: form.id, response_id: row.id, kind: 'capi', target_id: null, target_name: `Meta CAPI · ${capi.name}`, event, url: capi.url, payload: capi.payload }));
      }
      return out;
    });
    if (ids.length) this.kick(e.tenantId, e.responseId, ids);
    return ids.length;
  }

  private async enqueue(q: Q, d: { form_id: string; response_id: string | null; kind: string; target_id: string | null; target_name: string; event: string; url: string; payload: any }) {
    return (await q.query<{ id: string }>(
      `insert into qual_form_deliveries (tenant_id, form_id, response_id, kind, target_id, target_name, event, url, payload)
       values (app.tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [d.form_id, d.response_id, d.kind, d.target_id, d.target_name.slice(0, 200), d.event, d.url, JSON.stringify(d.payload)])).rows[0]!.id;
  }

  /** Envia em segundo plano, em ordem dentro da mesma resposta (lead.created antes de lead.updated). */
  private kick(tenantId: string, key: string, ids: string[]) {
    const prev = this.chains.get(key) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(async () => {
      for (const id of ids) await this.sendOne(tenantId, id);
    });
    this.chains.set(key, run);
    void run.catch((err) => this.log.error(`envios ${key}: ${String(err)}`)).finally(() => {
      if (this.chains.get(key) === run) this.chains.delete(key);
    });
  }

  /** Espera os envios em andamento (testes). */
  async idle() {
    while (this.chains.size) await Promise.allSettled([...this.chains.values()]);
  }

  /** PageView pela API de Conversões: uma tentativa na hora; se falhar, vai para a fila. */
  private async pageView(v: PageView) {
    const base = await this.db.app(this.ctx(v.tenantId), async (q) => {
      const form = await this.loadForm(q, v.formId);
      if (!form) return null;
      const pixel = this.pixelOf(form.cfg);
      const token = this.secrets.open(form.id, form.secrets).metaCapiToken;
      if (!pixel || !token) return null;
      const ud: any = { client_ip_address: v.ip || undefined, client_user_agent: v.ua || undefined };
      if (v.fbp) ud.fbp = v.fbp;
      if (v.fbc) ud.fbc = v.fbc;
      const payload: any = { data: [{ event_name: 'PageView', event_time: Math.floor(Date.now() / 1000), event_id: v.eventId, action_source: 'website',
        event_source_url: v.pageUrl || undefined, user_data: ud, custom_data: { form_name: form.name } }] };
      const hooks = readHooks(form.hooks);
      if (hooks.metaTestCode) payload.test_event_code = hooks.metaTestCode;
      return { url: this.capiUrl(pixel), token, payload: JSON.parse(JSON.stringify(payload)) };
    });
    if (!base) return;
    const r = await this.post(`${base.url}?access_token=${encodeURIComponent(base.token)}`, {}, base.payload, true);
    if (r.error === null) return;
    await this.db.app(this.ctx(v.tenantId), async (q) => {
      const id = await this.enqueue(q, { form_id: v.formId, response_id: null, kind: 'capi', target_id: null, target_name: 'Meta CAPI · PageView', event: 'page_view', url: base.url, payload: base.payload });
      await this.record(q, id, 1, r);
    });
  }

  /** POST com tempo-limite, sem seguir redirecionamentos e (webhooks) só para endereços públicos. */
  private async post(url: string, headers: Record<string, string>, payload: unknown, trusted = false): Promise<{ code: number | null; error: string | null; body: string; ms: number }> {
    const t0 = Date.now();
    try {
      if (!trusted) {
        const u = new URL(url);
        try {
          await resolvePublicHost(u.hostname, this.cfg.CHANNEL_ALLOW_PRIVATE_HOSTS);
        } catch {
          return { code: null, error: 'Endereço interno ou inexistente.', body: '', ms: Date.now() - t0 };
        }
      }
      const res = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA, ...headers }, body: JSON.stringify(payload),
        signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error',
      });
      const body = (await res.text().catch(() => '')).slice(0, 2000);
      return { code: res.status, error: res.ok ? null : `HTTP ${res.status}`, body, ms: Date.now() - t0 };
    } catch (e: any) {
      const msg = e?.name === 'TimeoutError' ? 'Tempo esgotado (15s)' : e?.cause?.code ? String(e.cause.code) : 'Não foi possível conectar.';
      return { code: null, error: msg, body: '', ms: Date.now() - t0 };
    }
  }

  /** Grava o resultado: enviado, falhou de vez (4xx ou 6 tentativas) ou nova tentativa mais tarde. */
  private async record(q: Q, id: string, attempts: number, r: { code: number | null; error: string | null; body: string }, giveUp = false) {
    if (!r.error) {
      await q.query(`update qual_form_deliveries set status = 'success', attempts = $2, last_code = $3, last_error = null, last_body = $4 where id = $1`,
        [id, attempts, r.code, r.body || null]);
      return;
    }
    const permanent = giveUp || attempts >= MAX_ATTEMPTS || (r.code !== null && r.code >= 400 && r.code < 500 && r.code !== 429 && r.code !== 408);
    const wait = BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)]!;
    await q.query(
      `update qual_form_deliveries set status = $2, attempts = $3, last_code = $4, last_error = $5, last_body = $6,
              next_attempt_at = case when $2 = 'pending' then now() + make_interval(mins => $7) else next_attempt_at end where id = $1`,
      [id, permanent ? 'failed' : 'pending', attempts, r.code, r.error.slice(0, 500), r.body || null, wait]);
  }

  /** Um envio: reservado (outra réplica não pega o mesmo), enviado e registrado. */
  private async sendOne(tenantId: string, id: string) {
    const ctx = this.ctx(tenantId);
    type Prep = { d: Delivery; fail?: string; url?: string; headers?: Record<string, string>; trusted?: boolean };
    const prep = await this.db.app(ctx, async (q): Promise<Prep | null> => {
      const d = (await q.query<Delivery>(
        `update qual_form_deliveries set next_attempt_at = now() + interval '3 minutes'
          where id = $1 and status = 'pending' and next_attempt_at <= now() returning *`, [id])).rows[0];
      if (!d) return null;
      const form = await this.loadForm(q, d.form_id);
      const sec: FormSecrets = form ? this.secrets.open(form.id, form.secrets) : {};
      if (d.kind === 'capi') {
        if (!sec.metaCapiToken) return { d, fail: 'Sem o token da API de Conversões.' };
        return { d, url: `${d.url}${d.url.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(sec.metaCapiToken)}`, headers: {}, trusted: true };
      }
      const hook = form ? readHooks(form.hooks).webhooks.find((w) => w.id === d.target_id) : undefined;
      if (!hook) return { d, fail: 'Este webhook foi removido do formulário.' };
      const vals = sec.webhookHeaders?.[hook.id] ?? {};
      const headers: Record<string, string> = {};
      for (const k of hook.headers) headers[k] = vals[k] ?? '';
      return { d, url: d.url, headers, trusted: false };
    });
    if (!prep) return;
    const r = prep.fail
      ? { code: null, error: prep.fail, body: '', ms: 0 }
      : await this.post(prep.url!, prep.headers ?? {}, prep.d.payload, !!prep.trusted);
    await this.db.app(ctx, (q) => this.record(q, id, prep.d.attempts + 1, r, !!prep.fail));
  }

  /** Despachante: novas tentativas cuja hora chegou (em ordem dentro de cada resposta). */
  async dispatch(budgetMs = 25_000) {
    const started = Date.now();
    const due = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; delivery_id: string }>('select tenant_id, delivery_id from app.qual_form_deliveries_due(100)')).rows);
    if (!due.length) return 0;
    const groups = new Map<string, { tenantId: string; ids: string[] }>();
    for (const d of due) {
      const key = d.tenant_id;
      const g = groups.get(key) ?? { tenantId: d.tenant_id, ids: [] };
      g.ids.push(d.delivery_id);
      groups.set(key, g);
    }
    let sent = 0;
    await Promise.all([...groups.values()].map(async (g) => {
      for (const id of g.ids) {
        if (Date.now() - started > budgetMs) return;
        await this.sendOne(g.tenantId, id);
        sent++;
      }
    }));
    return sent;
  }

  // ---------------------------------------------------------------------------
  // Painel: aba Integrações do formulário.
  // ---------------------------------------------------------------------------

  private async formFor(q: Q, id: string, lock = false) {
    const f = (await q.query<any>(`select id, name, slug, config, published, hooks, secrets from qual_forms where id = $1 and status <> 'archived'${lock ? ' for update' : ''}`, [id])).rows[0];
    if (!f) throw Problem.notFound('Formulário não encontrado.');
    return f;
  }

  private view(f: any) {
    const hooks = readHooks(f.hooks);
    const sec = this.secrets.open(f.id, f.secrets);
    return {
      metaTestCode: hooks.metaTestCode,
      capiConfigured: !!sec.metaCapiToken,
      pixelId: this.pixelOf(f.published ?? f.config),
      draftPixelId: this.pixelOf(f.config),
      webhooks: hooks.webhooks.map((w) => ({ ...w, headers: w.headers.map((key) => ({ key, hasValue: !!sec.webhookHeaders?.[w.id]?.[key] })) })),
      events: HOOK_EVENTS,
      defaultEvents: DEFAULT_HOOK_EVENTS,
    };
  }

  async get(actor: Actor, id: string) {
    return this.db.app(tenantCtx(actor), async (q) => this.view(await this.formFor(q, id)));
  }

  /** Webhooks, token e código de teste da API de Conversões. Valor de cabeçalho em branco mantém o guardado. */
  async update(actor: Actor, id: string, body: z.infer<typeof integrationsBody>) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const f = await this.formFor(q, id, true);
      const old = readHooks(f.hooks);
      const sec = this.secrets.open(f.id, f.secrets);
      const oldVals = sec.webhookHeaders ?? {};
      const webhookHeaders: Record<string, Record<string, string>> = {};
      const webhooks: Hook[] = body.webhooks.map((w) => {
        const wid = w.id && old.webhooks.some((o) => o.id === w.id) ? w.id : w.id ?? `w_${randomBytes(6).toString('hex')}`;
        const vals: Record<string, string> = {};
        const keys: string[] = [];
        for (const h of w.headers) {
          if (keys.includes(h.key)) continue;
          keys.push(h.key);
          const v = h.value ? h.value : oldVals[wid]?.[h.key];
          if (v) vals[h.key] = v;
        }
        webhookHeaders[wid] = vals;
        return { id: wid, name: w.name, url: w.url, events: [...new Set(w.events)], active: w.active, headers: keys };
      });
      const token = body.metaCapiToken === undefined ? sec.metaCapiToken : body.metaCapiToken || undefined;
      const hooks = { webhooks, metaTestCode: body.metaTestCode === undefined ? old.metaTestCode : body.metaTestCode || null };
      await q.query('update qual_forms set hooks = $2, secrets = $3 where id = $1',
        [id, JSON.stringify(hooks), this.secrets.seal(id, { ...sec, metaCapiToken: token, webhookHeaders })]);
      await audit(q, actor, 'qual_form.integrations_updated', 'qual_form', id, {
        webhooks: webhooks.length, capi: body.metaCapiToken === undefined ? 'mantido' : body.metaCapiToken ? 'definido' : 'removido',
      });
      return this.view({ ...f, hooks, secrets: this.secrets.seal(id, { ...sec, metaCapiToken: token, webhookHeaders }) });
    });
  }

  /** Última resposta com contato deste formulário, ou respostas de exemplo. */
  private async sampleRow(q: Q, f: any, cfg: any) {
    const last = (await q.query<any>(`select * from qual_form_responses where form_id = $1 and is_lead order by created_at desc limit 1`, [f.id])).rows[0];
    if (last) return this.payloadRow(cfg, last, 'lead.created');
    const answers: any = {};
    for (const x of cfg.questions ?? []) {
      if (Engine.hasOptions(x) && x.options?.length) answers[x.id] = x.type === 'multiple' ? [x.options[0].id] : x.options[x.options.length - 1].id;
      else if (x.type === 'contact') {
        answers[x.id] = {};
        for (const fl of x.fields ?? []) answers[x.id][fl.key] = ({ name: 'Maria Teste', phone: '(48) 99999-0000', email: 'maria@exemplo.com', state: 'SC' } as any)[fl.type || fl.key] || 'Teste';
      } else if (x.type === 'state') answers[x.id] = 'SC';
      else if (x.type !== 'statement') answers[x.id] = 'Resposta de teste';
    }
    const ev = Engine.evaluate(cfg, answers);
    return {
      id: 'r_teste', status: 'completed', is_lead: true, is_qualified: !!ev.qualified, score: ev.score, classification: ev.classification,
      answers: ev.answers, contact: ev.contact, created_at: new Date().toISOString(),
      tracking: { utm_source: 'facebook', utm_medium: 'paid', utm_campaign: 'Campanha Teste', utm_content: 'Promessa 1 - A', utm_term: 'Publico Aberto' },
    };
  }

  async sample(actor: Actor, id: string) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const f = await this.formFor(q, id);
      return Engine.buildPayload(f.config, f, await this.sampleRow(q, f, f.config), { event: 'lead.created', event_id: 'exemplo' });
    });
  }

  /** "Enviar teste": a última resposta real (ou de exemplo) para o endereço informado, na hora. */
  async test(actor: Actor, id: string, body: z.infer<typeof testBody>) {
    const prep = await this.db.app(tenantCtx(actor), async (q) => {
      const f = await this.formFor(q, id);
      const payload = Engine.buildPayload(f.config, f, await this.sampleRow(q, f, f.config), { event: body.event, event_id: `teste-${Date.now()}` });
      payload.test = true;
      const stored = body.webhookId ? this.secrets.open(f.id, f.secrets).webhookHeaders?.[body.webhookId] ?? {} : {};
      const headers: Record<string, string> = {};
      for (const h of body.headers) headers[h.key] = h.value || stored[h.key] || '';
      return { payload, headers };
    });
    const r = await this.post(body.url, prep.headers, prep.payload);
    return { ok: !r.error, status: r.code ?? 0, ms: r.ms, body: r.error && !r.code ? r.error : r.body.slice(0, 1500), payload: prep.payload };
  }

  async deliveries(actor: Actor, id: string, status: string | null) {
    return this.db.app(tenantCtx(actor), async (q) => {
      await this.formFor(q, id);
      const rows = (await q.query<any>(
        `select d.id, d.kind, d.target_name, d.event, d.status, d.attempts, d.last_code, d.last_error, d.created_at, d.updated_at, d.next_attempt_at,
                d.response_id, r.name
           from qual_form_deliveries d left join qual_form_responses r on r.id = d.response_id
          where d.form_id = $1 and ($2::text is null or d.status = $2) order by d.created_at desc limit 200`, [id, status])).rows;
      const counts = (await q.query<{ status: string; n: number }>(
        'select status, count(*)::int as n from qual_form_deliveries where form_id = $1 group by status', [id])).rows;
      return {
        items: rows.map((d) => ({
          id: d.id, kind: d.kind, targetName: d.target_name, event: d.event, status: d.status, attempts: d.attempts, lastCode: d.last_code,
          lastError: d.last_error, createdAt: d.created_at, updatedAt: d.updated_at, nextAttemptAt: d.next_attempt_at, responseId: d.response_id, name: d.name,
        })),
        counts: Object.fromEntries(counts.map((c) => [c.status, c.n])),
      };
    });
  }

  async delivery(actor: Actor, id: string, deliveryId: string) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const d = (await q.query<any>('select * from qual_form_deliveries where id = $1 and form_id = $2', [deliveryId, id])).rows[0];
      if (!d) throw Problem.notFound('Envio não encontrado.');
      const f = await this.formFor(q, id);
      const hook = d.kind === 'webhook' ? readHooks(f.hooks).webhooks.find((w) => w.id === d.target_id) : undefined;
      return {
        id: d.id, kind: d.kind, targetName: d.target_name, event: d.event, url: d.url, status: d.status, attempts: d.attempts,
        lastCode: d.last_code, lastError: d.last_error, lastBody: d.last_body, createdAt: d.created_at, updatedAt: d.updated_at,
        nextAttemptAt: d.status === 'pending' ? d.next_attempt_at : null, headers: hook?.headers ?? [], payload: d.payload,
      };
    });
  }

  /** "Reenviar": volta para a fila e sai na hora. */
  async retry(actor: Actor, id: string, deliveryId: string) {
    const d = await this.db.app(tenantCtx(actor), async (q) => {
      const r = (await q.query<{ id: string; response_id: string | null }>(
        `update qual_form_deliveries set status = 'pending', next_attempt_at = now() where id = $1 and form_id = $2 returning id, response_id`, [deliveryId, id])).rows[0];
      if (!r) throw Problem.notFound('Envio não encontrado.');
      await audit(q, actor, 'qual_form.delivery_retried', 'qual_form', id, { delivery: deliveryId });
      return r;
    });
    this.kick(actor.tenantId!, d.response_id ?? d.id, [d.id]);
    return { ok: true };
  }
}
