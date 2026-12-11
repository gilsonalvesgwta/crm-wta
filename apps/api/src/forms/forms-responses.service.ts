import { Inject, Injectable } from '@nestjs/common';
import { stringify } from 'csv-stringify/sync';
import { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import * as EngineModule from './engine/engine.js';
import { FormsHooksService, HOOK_EVENTS } from './forms-hooks.service.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

const Engine: any = EngineModule;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Use a data no formato AAAA-MM-DD.' });
export const responseFilter = z.object({
  filter: z.enum(['all', 'leads', 'qualified', 'not_qualified', 'scheduled', 'partial_lead', 'completed', 'no_contact']).default('all'),
  q: z.string().trim().max(120).optional(),
  from: day.optional(),
  to: day.optional(),
  utmContent: z.string().trim().max(500).optional(),
});
export const listQuery = responseFilter.extend({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export const analyticsQuery = z.object({ from: day.optional(), to: day.optional() });
export const resendBody = z.object({ event: z.enum(Object.keys(HOOK_EVENTS) as [string, ...string[]]).optional() });
type Filter = z.infer<typeof responseFilter>;

/** Condição de cada filtro da lista de respostas (mesmos do WTA Forms). */
const FILTERS: Record<string, string> = {
  all: 'true', leads: 'r.is_lead', qualified: 'r.is_lead and r.is_qualified',
  not_qualified: `r.is_lead and not r.is_qualified and r.status = 'completed'`, scheduled: 'r.scheduled_at is not null',
  partial_lead: `r.is_lead and r.status <> 'completed'`, completed: `r.status = 'completed'`, no_contact: 'not r.is_lead',
};

/** Texto de célula sem virar fórmula no Excel (=, @, +texto, -texto), mantendo telefones como +55… */
export function csvSafe(v: unknown): string {
  const s = v == null ? '' : String(v);
  return /^[=@\t\r]/.test(s) || /^[+-][^\d\s]/.test(s) ? `'${s}` : s;
}

const DIM_KEYS = ['utm_source', 'utm_campaign', 'utm_content', 'utm_term', 'utm_medium', 'device', 'state'] as const;

/**
 * Respostas dos formulários (porte do painel do WTA Forms): lista com filtros e busca,
 * detalhe de cada resposta (perguntas e respostas, origem, linha do tempo, envios),
 * reenviar às integrações, excluir, planilha (CSV) e análise do período.
 */
@Injectable()
export class FormsResponsesService {
  constructor(@Inject(Db) private readonly db: Db, @Inject(FormsHooksService) private readonly hooks: FormsHooksService) {}

  private async form(q: Q, id: string) {
    const f = (await q.query<any>(`select id, name, slug, config, published from qual_forms where id = $1 and status <> 'archived'`, [id])).rows[0];
    if (!f) throw Problem.notFound('Formulário não encontrado.');
    return { ...f, cfg: f.published ?? f.config };
  }

  private async timezone(q: Q): Promise<string> {
    return (await q.query<{ tz: string }>('select timezone as tz from tenants where id = app.tenant_id()')).rows[0]?.tz ?? 'America/Sao_Paulo';
  }

  /** WHERE da lista (filtro, busca, período no fuso da empresa e anúncio), com os parâmetros a partir de $2. */
  private where(f: Filter, tz: string, withStatus = true): { sql: string; params: unknown[] } {
    const params: unknown[] = [];
    const add = (v: unknown) => { params.push(v); return `$${params.length + 1}`; };
    const parts = [withStatus ? FILTERS[f.filter] ?? 'true' : 'true'];
    if (f.q) {
      const like = `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      const digits = f.q.replace(/\D/g, '');
      const p = add(like);
      parts.push(`(r.name ilike ${p} or r.email ilike ${p}${digits.length >= 4 ? ` or r.phone_e164 like ${add(`%${digits}%`)}` : ''})`);
    }
    if (f.from) parts.push(`r.created_at >= (${add(f.from)}::date)::timestamp at time zone ${add(tz)}`);
    if (f.to) parts.push(`r.created_at < (${add(f.to)}::date + 1)::timestamp at time zone ${add(tz)}`);
    if (f.utmContent) parts.push(`r.tracking ->> 'utm_content' = ${add(f.utmContent)}`);
    return { sql: parts.join(' and '), params };
  }

  async list(actor: Actor, id: string, opts: z.infer<typeof listQuery>) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const f = await this.form(q, id);
      const tz = await this.timezone(q);
      const qs = new Map<string, string>(((f.cfg.questions ?? []) as any[]).map((x) => [x.id, x.title]));
      const w = this.where(opts, tz);
      const total = (await q.query<{ n: number }>(`select count(*)::int as n from qual_form_responses r where r.form_id = $1 and ${w.sql}`, [id, ...w.params])).rows[0]!.n;
      const base = this.where(opts, tz, false);
      const c = (await q.query<any>(
        `select ${Object.entries(FILTERS).map(([k, cond]) => `count(*) filter (where ${cond})::int as ${k}`).join(', ')}
           from qual_form_responses r where r.form_id = $1 and ${base.sql}`, [id, ...base.params])).rows[0];
      const rows = (await q.query<any>(
        `select r.id, r.status, r.name, r.email, r.phone, r.phone_e164, r.state, r.score, r.classification, r.is_lead, r.is_qualified,
                r.last_question_id, r.scheduled_at, r.created_at, r.updated_at, r.completed_at, r.contact_id, r.deal_id,
                greatest(jsonb_array_length(r.path), (select count(*) from jsonb_object_keys(r.answers) k where k not like '%:extra'))::int as steps,
                r.tracking ->> 'utm_content' as utm_content, r.tracking ->> 'utm_campaign' as utm_campaign
           from qual_form_responses r where r.form_id = $1 and ${w.sql}
          order by r.created_at desc limit ${opts.limit} offset ${opts.offset}`, [id, ...w.params])).rows;
      const nQ = Math.max(1, ((f.cfg.questions ?? []) as any[]).filter((x) => x.type !== 'statement').length);
      return {
        total,
        counts: c,
        items: rows.map((r) => ({
          id: r.id, status: r.status, name: r.name, email: r.email, phone: r.phone, phoneE164: r.phone_e164, state: r.state, score: r.score,
          classification: r.classification, isLead: r.is_lead, isQualified: r.is_qualified, lastQuestion: r.last_question_id ? qs.get(r.last_question_id) ?? null : null,
          scheduledAt: r.scheduled_at, createdAt: r.created_at, updatedAt: r.updated_at, completedAt: r.completed_at,
          contactId: r.contact_id, dealId: r.deal_id, utmContent: r.utm_content, utmCampaign: r.utm_campaign,
          progress: r.status === 'completed' ? 100 : Math.min(99, Math.round((r.steps / nQ) * 100)),
        })),
      };
    });
  }

  /** Uma resposta: perguntas e respostas (com pontos), origem, linha do tempo e envios às integrações. */
  async get(actor: Actor, id: string, responseId: string) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const f = await this.form(q, id);
      const r = (await q.query<any>('select * from qual_form_responses where id = $1 and form_id = $2', [responseId, id])).rows[0];
      if (!r) throw Problem.notFound('Resposta não encontrada.');
      const answers = r.answers ?? {};
      const path: string[] = Array.isArray(r.path) ? r.path : [];
      const qa = ((f.cfg.questions ?? []) as any[]).filter((x) => x.type !== 'statement').map((x) => {
        const v = answers[x.id];
        const answered = Engine.isAnswered(v);
        const points = Engine.hasOptions(x) && answered
          ? (Array.isArray(v) ? v : [v]).reduce((s: number, oid: string) => s + (Number(((x.options ?? []).find((o: any) => o.id === oid) ?? {}).points) || 0), 0)
          : null;
        return { id: x.id, key: x.key ?? x.id, title: x.title, type: x.type, answered, answer: answered ? Engine.formatAnswer(x, v) : '', extra: answers[`${x.id}:extra`] || '', points, visited: path.includes(x.id) };
      });
      const events = (await q.query<{ type: string; created_at: Date }>(
        'select type, created_at from qual_form_events where response_id = $1 order by created_at, id', [r.id])).rows;
      const deliveries = (await q.query<any>(
        `select id, kind, target_name, event, status, attempts, last_code, last_error, created_at from qual_form_deliveries
          where response_id = $1 order by created_at desc limit 100`, [r.id])).rows;
      const contact = r.contact_id ? (await q.query<{ id: string }>('select id from contacts where id = $1 and deleted_at is null', [r.contact_id])).rows[0] : undefined;
      const deal = r.deal_id ? (await q.query<{ id: string; title: string }>('select id, title from deals where id = $1', [r.deal_id])).rows[0] : undefined;
      const ending = (f.cfg.endings ?? []).find((e: any) => e?.id === r.ending_id);
      return {
        id: r.id, status: r.status, name: r.name, email: r.email, phone: r.phone, phoneE164: r.phone_e164, state: r.state,
        score: r.score, classification: r.classification, isLead: r.is_lead, isQualified: r.is_qualified,
        createdAt: r.created_at, updatedAt: r.updated_at, leadAt: r.lead_at, qualifiedAt: r.qualified_at, completedAt: r.completed_at,
        scheduledAt: r.scheduled_at, abandonedAt: r.abandoned_at, meeting: r.meeting, ending: ending?.name ?? null,
        tracking: r.tracking ?? {}, device: { device: r.meta?.device ?? null, os: r.meta?.os ?? null, browser: r.meta?.browser ?? null, ip: r.meta?.ip ?? null },
        contactId: contact?.id ?? null, dealId: deal?.id ?? null, dealTitle: deal?.title ?? null,
        qa,
        events: events.map((e) => ({ type: e.type, at: e.created_at })),
        deliveries: deliveries.map((d) => ({
          id: d.id, kind: d.kind, targetName: d.target_name, event: d.event, status: d.status, attempts: d.attempts, lastCode: d.last_code, lastError: d.last_error, createdAt: d.created_at,
        })),
      };
    });
  }

  /** "Reenviar às integrações": o evento vai de novo aos webhooks e à API de Conversões (o Meta não conta duas vezes). */
  async resend(actor: Actor, id: string, responseId: string, event?: string) {
    const r = await this.db.app(tenantCtx(actor), async (q) => {
      await this.form(q, id);
      const row = (await q.query<{ status: string; is_lead: boolean }>('select status, is_lead from qual_form_responses where id = $1 and form_id = $2', [responseId, id])).rows[0];
      if (!row) throw Problem.notFound('Resposta não encontrada.');
      const ev = event ?? (row.status === 'completed' ? 'response.completed' : row.is_lead ? 'lead.created' : 'response.started');
      await audit(q, actor, 'qual_form.response_resent', 'qual_form', id, { response: responseId, event: ev });
      return ev;
    });
    const queued = await this.hooks.emitFor({ tenantId: actor.tenantId!, formId: id, responseId, events: [r] });
    return { event: r, queued };
  }

  /** Exclui a resposta (o contato e o negócio do CRM continuam). */
  async remove(actor: Actor, id: string, responseId: string) {
    await this.db.app(tenantCtx(actor), async (q) => {
      await this.form(q, id);
      const n = (await q.query('delete from qual_form_responses where id = $1 and form_id = $2', [responseId, id])).rowCount;
      if (!n) throw Problem.notFound('Resposta não encontrada.');
      await audit(q, actor, 'qual_form.response_deleted', 'qual_form', id, { response: responseId });
    });
  }

  /**
   * "Apagar todas as respostas": zera o formulário antes de uma campanha (respostas, linha do
   * tempo, histórico de envios, visitas e reuniões ligadas). Contatos, negócios e compromissos
   * do CRM continuam. Pede a palavra APAGAR.
   */
  async reset(actor: Actor, id: string, confirm: string) {
    if (confirm.trim().toUpperCase() !== 'APAGAR') throw Problem.badRequest('Confirme digitando APAGAR.', [{ field: 'confirm', message: 'Digite APAGAR para confirmar.' }]);
    return this.db.app(tenantCtx(actor), async (q) => {
      await this.form(q, id);
      const n = (await q.query<{ n: number }>('select count(*)::int as n from qual_form_responses where form_id = $1', [id])).rows[0]!.n;
      await q.query('delete from qual_form_deliveries where form_id = $1', [id]);
      await q.query('delete from calendly_bookings where form_id = $1', [id]);
      await q.query('delete from qual_form_responses where form_id = $1', [id]);
      await q.query('delete from qual_form_daily where form_id = $1', [id]);
      await audit(q, actor, 'qual_form.responses_reset', 'qual_form', id, { responses: n });
      return { deleted: n };
    });
  }

  /** Planilha (CSV com ponto e vírgula, abre direto no Excel) com os mesmos filtros da lista. */
  async csv(actor: Actor, id: string, opts: Filter): Promise<{ name: string; data: Buffer }> {
    return this.db.app(tenantCtx(actor), async (q) => {
      const f = await this.form(q, id);
      const tz = await this.timezone(q);
      const w = this.where(opts, tz);
      const rows = (await q.query<any>(
        `select r.* from qual_form_responses r where r.form_id = $1 and ${w.sql} order by r.created_at desc limit 50000`, [id, ...w.params])).rows;
      const cfg = f.cfg;
      const qs = ((cfg.questions ?? []) as any[]).filter((x) => x.type !== 'statement');
      const tkeys = [...new Set(rows.flatMap((r) => Object.keys(r.tracking ?? {})))].sort();
      const fmt = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' });
      const when = (d: unknown) => (d ? fmt.format(new Date(d as string)) : '');
      const head = ['ID', 'Data', 'Status', 'Lead', 'Qualificado', 'Pontuação', 'Classificação', 'Nome', 'WhatsApp', 'WhatsApp (E.164)', 'E-mail', 'Estado',
        'Agendou em', 'Reunião', 'Tela final', 'Última pergunta', ...qs.flatMap((x) => (x.extra?.enabled ? [x.title, `${x.title} (complemento)`] : [x.title])), ...tkeys];
      const lines = rows.map((r) => {
        const lq = qs.find((x) => x.id === r.last_question_id);
        const ending = (cfg.endings ?? []).find((e: any) => e?.id === r.ending_id);
        const a = r.answers ?? {};
        return [r.id, when(r.created_at), r.status === 'completed' ? 'Concluído' : 'Parcial', r.is_lead ? 'Sim' : 'Não', r.is_qualified ? 'Sim' : 'Não',
          r.score, r.classification ?? '', r.name ?? '', r.phone ?? '', r.phone_e164 ?? '', r.email ?? '', r.state ?? '', when(r.scheduled_at),
          r.meeting?.start_time ? when(r.meeting.start_time) : '', ending?.name ?? '', lq?.title ?? '',
          ...qs.flatMap((x) => {
            const v = Engine.isAnswered(a[x.id]) ? Engine.formatAnswer(x, a[x.id]) : '';
            return x.extra?.enabled ? [v, a[`${x.id}:extra`] ?? ''] : [v];
          }),
          ...tkeys.map((k) => r.tracking?.[k] ?? '')].map(csvSafe);
      });
      const body = stringify([head.map(csvSafe), ...lines], { delimiter: ';', record_delimiter: '\r\n' });
      return { name: `respostas-${f.slug}`, data: Buffer.concat([Buffer.from('﻿'), Buffer.from(body)]) };
    });
  }

  /** Análise do período (fuso da empresa): totais, por dia, origem, funil por pergunta e como responderam. */
  async analytics(actor: Actor, id: string, opts: z.infer<typeof analyticsQuery>) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const f = await this.form(q, id);
      const tz = await this.timezone(q);
      const today = (await q.query<{ d: string }>(`select to_char((now() at time zone $1)::date, 'YYYY-MM-DD') as d`, [tz])).rows[0]!.d;
      const to = opts.to ?? today;
      const from = opts.from ?? new Date(Date.parse(`${to}T12:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10);
      const span = (Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000;
      if (!(span >= 0)) throw Problem.badRequest('Período inválido.', [{ field: 'from', message: 'A data inicial vem antes da final.' }]);
      if (span > 366) throw Problem.badRequest('Período longo demais.', [{ field: 'from', message: 'Escolha até 1 ano.' }]);
      const cfg = f.cfg;
      const rows = (await q.query<any>(
        `select r.status, r.is_lead, r.is_qualified, r.score, r.classification, r.scheduled_at, r.path, r.answers, r.tracking, r.meta, r.state,
                to_char(r.created_at at time zone $2, 'YYYY-MM-DD') as day
           from qual_form_responses r
          where r.form_id = $1 and r.created_at >= ($3::date)::timestamp at time zone $2 and r.created_at < ($4::date + 1)::timestamp at time zone $2
          limit 100000`, [id, tz, from, to])).rows;
      const stats = (await q.query<{ day: string; views: number }>(
        `select to_char(day, 'YYYY-MM-DD') as day, views from qual_form_daily where form_id = $1 and day between $2::date and $3::date`, [id, from, to])).rows;
      const days: Record<string, { day: string; views: number; starts: number; leads: number; qualified: number; scheduled: number }> = {};
      for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86_400_000) {
        const d = new Date(t).toISOString().slice(0, 10);
        days[d] = { day: d, views: 0, starts: 0, leads: 0, qualified: 0, scheduled: 0 };
      }
      let views = 0;
      for (const s of stats) { views += s.views; if (days[s.day]) days[s.day]!.views = s.views; }
      const t = { views, starts: rows.length, leads: 0, qualified: 0, completed: 0, scheduled: 0, scoreSum: 0 };
      const reach: Record<string, number> = {};
      const answered: Record<string, number> = {};
      const dist: Record<string, Record<string, number>> = {};
      const classes: Record<string, number> = {};
      const dims: Record<string, Record<string, any>> = {};
      for (const r of rows) {
        const d = days[r.day];
        if (d) { d.starts++; if (r.is_lead) d.leads++; if (r.is_lead && r.is_qualified) d.qualified++; if (r.scheduled_at) d.scheduled++; }
        if (r.is_lead) t.leads++;
        if (r.is_lead && r.is_qualified) t.qualified++;
        if (r.status === 'completed') t.completed++;
        if (r.scheduled_at) t.scheduled++;
        t.scoreSum += r.score || 0;
        if (r.classification) classes[r.classification] = (classes[r.classification] ?? 0) + 1;
        for (const qid of Array.isArray(r.path) ? r.path : []) reach[qid] = (reach[qid] ?? 0) + 1;
        const ans = r.answers ?? {};
        for (const x of cfg.questions ?? []) {
          const v = ans[x.id];
          if (!Engine.isAnswered(v)) continue;
          answered[x.id] = (answered[x.id] ?? 0) + 1;
          if (Engine.hasOptions(x)) { const m = (dist[x.id] ??= {}); for (const oid of Array.isArray(v) ? v : [v]) m[oid] = (m[oid] ?? 0) + 1; }
          if (x.type === 'state') { const m = (dist[x.id] ??= {}); m[v] = (m[v] ?? 0) + 1; }
        }
        for (const k of DIM_KEYS) {
          const val = k === 'device' ? r.meta?.device || '—' : k === 'state' ? r.state || '—' : r.tracking?.[k] || '(sem valor)';
          const m = (dims[k] ??= {});
          const x = (m[val] ??= { value: val, starts: 0, leads: 0, qualified: 0, completed: 0, scheduled: 0 });
          x.starts++;
          if (r.is_lead) x.leads++;
          if (r.is_lead && r.is_qualified) x.qualified++;
          if (r.status === 'completed') x.completed++;
          if (r.scheduled_at) x.scheduled++;
        }
      }
      const funnel = ((cfg.questions ?? []) as any[]).map((x) => ({ id: x.id, title: x.title, type: x.type, reached: reach[x.id] ?? 0, answered: answered[x.id] ?? 0 }));
      const distribution = ((cfg.questions ?? []) as any[]).filter((x) => dist[x.id]).map((x) => ({
        id: x.id, title: x.title,
        options: Engine.hasOptions(x)
          ? (x.options ?? []).map((o: any) => ({ label: o.label, count: dist[x.id]![o.id] ?? 0 }))
          : Object.entries(dist[x.id]!).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ label: k, count: n })),
      }));
      const dimensions: Record<string, any[]> = {};
      for (const k of DIM_KEYS) {
        dimensions[k] = Object.values(dims[k] ?? {}).sort((a: any, b: any) => b.qualified - a.qualified || b.leads - a.leads || b.starts - a.starts).slice(0, 50);
      }
      // Investimento da Meta (importado por anúncio) nos anúncios, conjuntos e campanhas com o mesmo nome.
      const spend = (await q.query<{ kind: string; name: string; cents: string }>(
        `select 'utm_content' as kind, ad_name as name, sum(spend_cents)::text as cents from ad_insights where day between $1::date and $2::date and ad_name is not null group by 2
         union all select 'utm_term', adset_name, sum(spend_cents)::text from ad_insights where day between $1::date and $2::date and adset_name is not null group by 2
         union all select 'utm_campaign', campaign_name, sum(spend_cents)::text from ad_insights where day between $1::date and $2::date and campaign_name is not null group by 2`,
        [from, to])).rows;
      const spendOf = new Map(spend.map((x) => [`${x.kind}\u0000${x.name}`, Number(x.cents)]));
      for (const k of ['utm_content', 'utm_term', 'utm_campaign'] as const) {
        for (const row of dimensions[k] ?? []) {
          const c = spendOf.get(`${k}\u0000${row.value}`);
          if (c !== undefined) row.spendCents = c;
        }
      }
      const { scoreSum, ...totals } = t;
      return { from, to, totals: { ...totals, avgScore: rows.length ? Math.round(scoreSum / rows.length) : 0 }, series: Object.values(days), funnel, distribution, dimensions, classes };
    });
  }
}
