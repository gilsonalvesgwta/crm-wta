import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { CONFIG, type Config } from '../config.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import * as EngineModule from './engine/engine.js';
import { FormsCalendlyService } from './forms-calendly.service.js';
import { renderForm, renderMessage } from './render.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

// Motor portado do WTA Forms (JavaScript sem tipos): usado como está.
const Engine: any = EngineModule;

/** Resposta como o motor e o payload do WTA Forms esperam (mesmos nomes de campo). */
export type ResponseRow = {
  id: string; tenant_id: string; form_id: string; status: string; answers: any; path: any; last_question_id: string | null;
  score: number; classification: string | null; is_lead: boolean; is_qualified: boolean; ending_id: string | null;
  name: string | null; email: string | null; phone: string | null; phone_e164: string | null; state: string | null;
  tracking: any; meta: any; meeting: any; scheduled_at: string | null; lead_at: string | null; qualified_at: string | null;
  completed_at: string | null; abandoned_at: string | null; contact_id: string | null; deal_id: string | null; note_id: string | null;
  created_at: string; updated_at: string;
};
export type FormRow = { id: string; tenant_id: string; name: string; slug: string; short_slug: string | null; status: string; config: any; published: any; crm: any };

/** Eventos de uma resposta (lead.created, lead.updated…), entregues depois de gravar a resposta. */
export type FormEvents = { tenantId: string; formId: string; responseId: string; events: string[] };
export type FormEventListener = (e: FormEvents) => Promise<void>;
/** Visita da página publicada (PageView pela API de Conversões, com o mesmo ID do pixel). */
export type PageView = { tenantId: string; formId: string; eventId: string; pageUrl: string; fbp: string; fbc: string; ip: string; ua: string };

const RESERVED = new Set(['admin', 'api', 'assets', 'shared', 'uploads', 'f', 'preview', 'health', 'login', 'favicon.ico', 'robots.txt', 'sitemap.xml']);
const SLUG = /^[a-z0-9][a-z0-9-]{1,60}$/;

const hashToken = (t: string) => createHash('sha256').update(t).digest();

/** JSON com as chaves em ordem: o banco (jsonb) devolve as chaves em outra ordem. */
export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableJson((v as any)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

export function cleanTracking(t: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!t || typeof t !== 'object') return out;
  let n = 0;
  for (const k of Object.keys(t)) {
    if (n++ > 80) break;
    if (!/^[\w.-]{1,60}$/.test(k)) continue;
    const v = (t as any)[k];
    if (v == null) continue;
    out[k] = typeof v === 'object' ? JSON.stringify(v).slice(0, 1000) : String(v).slice(0, 1000);
  }
  return out;
}

export function deviceOf(ua: string) {
  ua = ua || '';
  const device = /iPad|Tablet/i.test(ua) ? 'tablet' : /Mobi|Android|iPhone/i.test(ua) ? 'mobile' : 'desktop';
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iOS/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : 'Outro';
  const browser = /FBAN|FBAV|FB_IAB/i.test(ua) ? 'Facebook (app)' : /Instagram/i.test(ua) ? 'Instagram (app)' : /Edg\//i.test(ua) ? 'Edge'
    : /SamsungBrowser/i.test(ua) ? 'Samsung' : /Chrome\//i.test(ua) ? 'Chrome' : /Safari\//i.test(ua) ? 'Safari' : /Firefox\//i.test(ua) ? 'Firefox' : 'Outro';
  return { device, os, browser };
}

/**
 * Página pública e envios do navegador de quem responde (porte de server/public-api.js
 * do WTA Forms). O servidor recalcula tudo com o mesmo motor do navegador e decide os
 * eventos (lead, atualização, qualificado, concluído, agendado).
 */
@Injectable()
export class FormsPublicService {
  private readonly log = new Logger('formularios');
  private readonly hits = new Map<string, number[]>();
  private readonly listeners: FormEventListener[] = [];
  private readonly viewers: ((v: PageView) => Promise<void>)[] = [];

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(FormsCalendlyService) private readonly calendly: FormsCalendlyService,
  ) {}

  /** Quem age sobre os eventos (CRM, webhooks…): roda depois de a resposta estar gravada. */
  onEvents(fn: FormEventListener) {
    this.listeners.push(fn);
  }

  /** Quem age sobre as visitas (API de Conversões). */
  onPageView(fn: (v: PageView) => Promise<void>) {
    this.viewers.push(fn);
  }

  /** Entrega os eventos aos interessados. Falha no CRM nunca desfaz a resposta: fica no registro. */
  async deliver(e: FormEvents) {
    if (!e.events.length) return;
    for (const fn of this.listeners) {
      try {
        await fn(e);
      } catch (err) {
        this.log.error(`formulário ${e.formId}, resposta ${e.responseId} (${e.events.join(', ')}): ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
      }
    }
  }

  rateLimit(key: string, max: number) {
    const now = Date.now();
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < 60_000);
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 20_000) for (const [k, v] of this.hits) if (!v.some((t) => now - t < 60_000)) this.hits.delete(k);
    if (list.length > max) throw new Problem(429, 'Muitas tentativas. Aguarde um instante.');
  }

  private ctx(tenantId: string) {
    return { tenantId, userId: null };
  }

  /** Página pública: /{empresa}/{final}, /{link curto} ou /f/{link curto}. */
  async page(path: string): Promise<{ status: number; html: string }> {
    const parts = path.split('?')[0]!.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p).toLowerCase(); } catch { return ''; } });
    const notFound = { status: 404, html: renderMessage('Formulário não encontrado', 'Confira o endereço.') };
    let tenantSlug: string | null = null;
    let slug: string | undefined;
    if (parts.length === 1) slug = parts[0];
    else if (parts.length === 2 && parts[0] === 'f') slug = parts[1];
    else if (parts.length === 2) { tenantSlug = parts[0]!; slug = parts[1]; }
    if (!slug || !SLUG.test(slug) || (tenantSlug !== null && !SLUG.test(tenantSlug) && !/^[a-z0-9]$/.test(tenantSlug))) return notFound;
    const found = await this.db.auth(async (q) => (await q.query<{ tenant_id: string; form_id: string }>(
      'select tenant_id, form_id from app.qual_form_public($1, $2)', [tenantSlug, slug])).rows[0] ?? null);
    if (!found) return notFound;
    const form = await this.loadForm(found.tenant_id, found.form_id);
    if (!form || form.status !== 'published' || !form.published) return notFound;
    if (form.published.settings?.closed) {
      return { status: 410, html: renderMessage('Formulário fechado', form.published.settings.closedMessage || 'Este formulário não está recebendo respostas no momento.') };
    }
    const url = `${this.cfg.FORMS_URL}/${parts.join('/')}`;
    return { status: 200, html: renderForm(form, form.published, { url, version: process.env.VERSAO ?? 'dev' }) };
  }

  /** Pré-visualização (rascunho), sem gravar respostas e sem disparar eventos. */
  previewHtml(form: FormRow, config: any): string {
    return renderForm(form, config, { preview: true, version: process.env.VERSAO ?? 'dev' });
  }

  private async loadForm(tenantId: string, id: string): Promise<FormRow | null> {
    return this.db.app(this.ctx(tenantId), async (q) => (await q.query<FormRow>(
      'select id, tenant_id, name, slug, short_slug, status, config, published, crm from qual_forms where id = $1', [id])).rows[0] ?? null);
  }

  async owner(formId: string | null, responseId: string | null): Promise<string> {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    if ((formId && !uuid.test(formId)) || (responseId && !uuid.test(responseId))) throw Problem.notFound('Formulário não encontrado');
    const t = await this.db.auth(async (q) => (await q.query<{ t: string | null }>('select app.qual_form_owner($1, $2) as t', [formId, responseId])).rows[0]?.t ?? null);
    if (!t) throw Problem.notFound('Formulário não encontrado');
    return t;
  }

  private live(form: FormRow | null): FormRow & { published: any } {
    if (!form || form.status !== 'published' || !form.published) throw Problem.notFound('Formulário não encontrado');
    if (form.published.settings?.closed) throw new Problem(410, 'Formulário fechado');
    return form;
  }

  /** Visita (conta uma por sessão) e PageView pela API de Conversões, com o mesmo ID do pixel do navegador. */
  async view(formId: string, body: any, ip: string, ua = '') {
    this.rateLimit(`view:${ip}`, 120);
    const tenantId = await this.owner(formId, null).catch(() => null);
    if (!tenantId) return;
    const ok = await this.db.app(this.ctx(tenantId), async (q) => {
      const live = (await q.query(`select 1 from qual_forms where id = $1 and status = 'published'`, [formId])).rowCount;
      if (live && body?.count !== false) await this.bump(q, formId, 'views');
      return !!live;
    });
    const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
    const eventId = str(body?.event_id, 80);
    if (!ok || !eventId) return;
    const v: PageView = { tenantId, formId, eventId, pageUrl: str(body?.page_url, 900), fbp: str(body?.fbp, 200), fbc: str(body?.fbc, 300), ip, ua: ua.slice(0, 400) };
    for (const fn of this.viewers) {
      void fn(v).catch((err) => this.log.warn(`PageView do formulário ${formId}: ${err instanceof Error ? err.message : String(err)}`));
    }
  }

  private async bump(q: Q, formId: string, col: 'views' | 'starts') {
    await q.query(
      `insert into qual_form_daily (tenant_id, form_id, day, ${col})
       values (app.tenant_id(), $1, (now() at time zone (select timezone from tenants where id = app.tenant_id()))::date, 1)
       on conflict (tenant_id, form_id, day) do update set ${col} = qual_form_daily.${col} + 1`, [formId]);
  }

  /** Primeira resposta: cria a resposta (com o token que só o navegador de quem responde tem). */
  async start(formId: string, body: any, req: { ip: string; ua: string; lang: string }) {
    this.rateLimit(`start:${req.ip}`, 30);
    const tenantId = await this.owner(formId, null);
    const token = randomBytes(18).toString('base64url');
    const meta = { ip: req.ip, ua: req.ua.slice(0, 400), lang: req.lang.slice(0, 60), ...deviceOf(req.ua) };
    const sink: string[] = [];
    let rid = '';
    const out = await this.db.app(this.ctx(tenantId), async (q) => {
      const form = this.live((await q.query<FormRow>(
        'select id, tenant_id, name, slug, short_slug, status, config, published, crm from qual_forms where id = $1', [formId])).rows[0] ?? null);
      const row = (await q.query<ResponseRow>(
        `insert into qual_form_responses (tenant_id, form_id, token_hash, tracking, meta) values (app.tenant_id(), $1, $2, $3, $4) returning *`,
        [form.id, hashToken(token), JSON.stringify(cleanTracking(body?.tracking)), JSON.stringify(meta)])).rows[0]!;
      rid = row.id;
      await this.bump(q, form.id, 'starts');
      const res = await this.recompute(q, form, row, body ?? {}, sink);
      await this.emit(q, 'response.started', row.id, sink);
      return { ...res, token };
    });
    await this.deliver({ tenantId, formId, responseId: rid, events: sink });
    return out;
  }

  /** Cada pergunta respondida: atualiza a mesma resposta (só com o token dela). */
  async update(responseId: string, body: any, ip: string) {
    this.rateLimit(`upd:${ip}`, 240);
    const tenantId = await this.owner(null, responseId);
    const sink: string[] = [];
    let formId = '';
    const out = await this.db.app(this.ctx(tenantId), async (q) => {
      const row = await this.lockResponse(q, responseId, body?.token);
      formId = row.form_id;
      const form = (await q.query<FormRow>(
        'select id, tenant_id, name, slug, short_slug, status, config, published, crm from qual_forms where id = $1', [row.form_id])).rows[0];
      if (!form || form.status === 'archived') throw Problem.notFound('Formulário não encontrado');
      if (body?.tracking && typeof body.tracking === 'object') {
        const merged = { ...cleanTracking(body.tracking), ...(row.tracking ?? {}) };
        row.tracking = merged;
        await q.query('update qual_form_responses set tracking = $2 where id = $1', [row.id, JSON.stringify(merged)]);
      }
      const res = await this.recompute(q, form, row, body ?? {}, sink);
      return { ...res, token: body.token };
    });
    await this.deliver({ tenantId, formId, responseId, events: sink });
    return out;
  }

  async lockResponse(q: Q, id: string, token: unknown): Promise<ResponseRow> {
    const row = (await q.query<ResponseRow & { token_hash: Buffer }>('select * from qual_form_responses where id = $1 for update', [id])).rows[0];
    const given = typeof token === 'string' && token.length <= 200 ? hashToken(token) : null;
    if (!row || !given || !timingSafeEqual(given, row.token_hash)) throw Problem.notFound('Resposta não encontrada');
    return row;
  }

  /** Agendou (Calendly, Google Agenda ou outro link). */
  async scheduled(responseId: string, body: any, ip: string) {
    this.rateLimit(`sched:${ip}`, 20);
    const tenantId = await this.owner(null, responseId);
    const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : null);
    const provider = str(body?.provider, 20) ?? 'manual';
    const eventUri = str(body?.event_uri, 300);
    // Agenda do CRM: o horário é reservado pela própria agenda (POST …/book), não por aviso do navegador.
    if (provider === 'crm') throw Problem.badRequest('Escolha o horário na agenda.');
    // Calendly: só conta como agendado com a reunião marcada de verdade (o aviso do Calendly traz o
    // endereço do evento; com o token, o CRM ainda confere no Calendly se ela existe e não foi cancelada).
    if (provider === 'calendly') {
      if (!FormsCalendlyService.isApiUri(eventUri)) throw Problem.badRequest('Agendamento não confirmado pelo Calendly.');
      const token = await this.db.app(this.ctx(tenantId), async (q) => {
        const r = (await q.query<{ form_id: string }>('select form_id from qual_form_responses where id = $1', [responseId])).rows[0];
        return r ? this.calendly.token(q, r.form_id) : null;
      });
      if (token && (await this.calendly.confirmed(token, eventUri)) === false) throw Problem.badRequest('Esta reunião não existe no Calendly (ou foi cancelada).');
    }
    const sink: string[] = [];
    let formId = '';
    const out = await this.db.app(this.ctx(tenantId), async (q) => {
      const row = await this.lockResponse(q, responseId, body?.token);
      formId = row.form_id;
      let meeting = row.meeting;
      if (!row.scheduled_at) {
        meeting = { provider, event_uri: eventUri, invitee_uri: str(body?.invitee_uri, 300), start_time: null };
        await q.query('update qual_form_responses set meeting = $2, scheduled_at = now() where id = $1', [row.id, JSON.stringify(meeting)]);
        await this.emit(q, 'meeting.scheduled', row.id, sink);
      }
      return { meeting };
    });
    await this.deliver({ tenantId, formId, responseId, events: sink });
    return out;
  }

  /** Recalcula tudo no servidor e dispara os eventos que ainda não foram disparados. */
  private async recompute(q: Q, form: FormRow, row: ResponseRow, body: any, sink: string[]) {
    const cfg = form.published ?? form.config;
    const answers = body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers) ? body.answers : row.answers;
    const ev = Engine.evaluate(cfg, answers);
    const final = !!body.final && ev.ended;
    const done = final || row.status === 'completed';
    const timing = Engine.qualifyTiming(cfg);
    const qualifiedNow = ev.qualified && (timing === 'asap' || done);
    const becameLead = ev.isLead && !row.is_lead;
    const becameQualified = ev.isLead && qualifiedNow && !row.qualified_at;
    const becameCompleted = final && row.status !== 'completed';
    const answersChanged = stableJson(answers) !== stableJson(row.answers ?? {});
    const lastQ = typeof body.last === 'string' ? body.last.slice(0, 60) : row.last_question_id;
    const clientPath = Array.isArray(body.path) ? body.path.filter((x: unknown) => typeof x === 'string').map((x: string) => x.slice(0, 60)).slice(0, 300) : row.path;
    const c = ev.contact;
    const fresh = (await q.query<ResponseRow>(
      `update qual_form_responses set answers = $2, path = $3, last_question_id = $4, score = $5, classification = $6,
              is_lead = $7, is_qualified = $8, name = coalesce($9, name), email = coalesce($10, email), phone = coalesce($11, phone),
              phone_e164 = coalesce($12, phone_e164), state = coalesce($13, state),
              status = case when $14 then 'completed' else status end, ending_id = coalesce($15, ending_id),
              lead_at = case when $16 then now() else lead_at end, qualified_at = case when $17 then now() else qualified_at end,
              completed_at = case when $14 then now() else completed_at end
        where id = $1 returning *`,
      [row.id, JSON.stringify(answers), JSON.stringify(clientPath), lastQ, ev.score, ev.classification,
        ev.isLead || row.is_lead, qualifiedNow, c.name ? String(c.name).slice(0, 300) : null, c.email ? String(c.email).slice(0, 320) : null,
        c.phone ? String(c.phone).slice(0, 40) : null, c.phone_e164 ? String(c.phone_e164).slice(0, 20) : null, c.state ? String(c.state).slice(0, 10) : null,
        becameCompleted, ev.ending ? String(ev.ending.id).slice(0, 60) : null, becameLead, becameQualified])).rows[0]!;
    if (becameLead) await this.emit(q, 'lead.created', row.id, sink);
    else if (row.is_lead && answersChanged && !becameCompleted) await this.emit(q, 'lead.updated', row.id, sink);
    if (becameQualified) await this.emit(q, 'lead.qualified', row.id, sink);
    if (becameCompleted) await this.emit(q, 'response.completed', row.id, sink);
    return {
      id: row.id, isLead: !!fresh.is_lead, qualified: qualifiedNow, score: ev.score,
      classification: ev.classification, ending: ev.ending ? ev.ending.id : null, completed: fresh.status === 'completed',
    };
  }

  /** Registra o evento na linha do tempo da resposta; os interessados recebem depois de gravar. */
  async emit(q: Q, event: string, responseId: string, sink: string[]) {
    await q.query('insert into qual_form_events (tenant_id, response_id, type, created_at) values (app.tenant_id(), $1, $2, clock_timestamp())', [responseId, event]);
    sink.push(event);
  }

  static validSlug(s: string): boolean {
    return SLUG.test(s) && !RESERVED.has(s);
  }
}
