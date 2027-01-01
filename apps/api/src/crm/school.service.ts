import { isLeadContact } from './lead-rule.js';
import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { Db, type Q } from '../infra/db.js';
import { AdsService } from './ads.service.js';

export const SCHOOL_PIPELINE = 'Matrículas';
const STAGES: { name: string; color: string; probability: number; kind: 'open' | 'won' | 'lost' }[] = [
  { name: 'Novo lead', color: '#64748B', probability: 5, kind: 'open' },
  { name: 'Em atendimento', color: '#0EA5E9', probability: 15, kind: 'open' },
  { name: 'Visita agendada', color: '#8B5CF6', probability: 35, kind: 'open' },
  { name: 'Visita realizada', color: '#F59E0B', probability: 55, kind: 'open' },
  { name: 'Matrícula em negociação', color: '#F97316', probability: 75, kind: 'open' },
  { name: 'Matriculado', color: '#16A34A', probability: 100, kind: 'won' },
  { name: 'Perdido', color: '#DC2626', probability: 0, kind: 'lost' },
];
const opts = (xs: string[]) => xs.map((label) => ({ value: label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''), label }));
export const SCHOOL_GRADES = ['Berçário', 'Maternal', 'Infantil 1', 'Infantil 2', 'Infantil 3', 'Infantil 4', 'Infantil 5',
  '1º ano', '2º ano', '3º ano', '4º ano', '5º ano', '6º ano', '7º ano', '8º ano', '9º ano', '1ª série EM', '2ª série EM', '3ª série EM'];
export const SCHOOL_FIELDS = [
  { key: 'aluno_nome', label: 'Nome do aluno', type: 'text', options: [] },
  { key: 'serie_interesse', label: 'Série de interesse', type: 'select', options: opts(SCHOOL_GRADES) },
  { key: 'turno', label: 'Turno', type: 'select', options: opts(['Manhã', 'Tarde', 'Integral']) },
  { key: 'melhor_dia_visita', label: 'Melhor dia para visita', type: 'text', options: [] },
  { key: 'data_visita', label: 'Data da visita', type: 'date', options: [] },
  { key: 'escola_atual', label: 'Escola atual', type: 'text', options: [] },
  { key: 'ano_letivo', label: 'Ano letivo', type: 'select', options: opts(['2026', '2027', '2028']) },
] as const;

/**
 * Prepara a empresa para escola: funil "Matrículas" e campos do aluno no negócio.
 * Não mexe no que já existe: funil com o mesmo nome ou campo com a mesma chave ficam como estão.
 */
export async function setupSchool(q: Q): Promise<{ pipelineCreated: boolean; fieldsCreated: number }> {
  let fieldsCreated = 0;
  for (const [i, f] of SCHOOL_FIELDS.entries()) {
    const r = await q.query(
      `insert into custom_field_definitions (tenant_id, entity, key, label, type, options, position)
       values (app.tenant_id(), 'deal', $1, $2, $3, $4::jsonb, (select coalesce(max(position) + 1, 0) from custom_field_definitions where entity = 'deal') + $5)
       on conflict (tenant_id, entity, key) do nothing`,
      [f.key, f.label, f.type, JSON.stringify(f.options), i]);
    fieldsCreated += r.rowCount ?? 0;
  }
  const exists = (await q.query('select 1 from pipelines where lower(name) = lower($1)', [SCHOOL_PIPELINE])).rowCount;
  if (exists) return { pipelineCreated: false, fieldsCreated };
  const p = (await q.query<{ id: string }>(
    `insert into pipelines (tenant_id, name, position) values (app.tenant_id(), $1, (select coalesce(max(position) + 1, 0) from pipelines)) returning id`,
    [SCHOOL_PIPELINE])).rows[0]!.id;
  for (const [i, s] of STAGES.entries()) {
    await q.query(
      `insert into pipeline_stages (tenant_id, pipeline_id, name, position, color, probability, kind) values (app.tenant_id(), $1, $2, $3, $4, $5, $6)`,
      [p, s.name, i, s.color, s.probability, s.kind]);
  }
  return { pipelineCreated: true, fieldsCreated };
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

/**
 * Painel da escola: leads por campanha e anúncio (Meta), visitas agendadas e realizadas,
 * matrículas, conversão e tudo por série de interesse.
 */
@Injectable()
export class SchoolService {
  constructor(@Inject(Db) private readonly db: Db) {}

  async metrics(actor: Actor, f: { from: string; to: string }) {
    AdsService.assertCompanyView(actor);
    return this.db.app(tenantCtx(actor), async (q) => {
      const tz = (await q.query<{ z: string }>('select timezone as z from tenants where id = app.tenant_id()')).rows[0]?.z ?? 'America/Sao_Paulo';
      const t0 = '($1::date)::timestamp at time zone $3', t1 = '($2::date + 1)::timestamp at time zone $3';
      const lim = [f.from, f.to, tz];
      // Funil de matrículas (pelo nome); sem ele, o primeiro funil ativo.
      const pipe = (await q.query<{ id: string; name: string }>(
        `select id, name from pipelines where archived_at is null order by (lower(name) = lower($1)) desc, position limit 1`, [SCHOOL_PIPELINE])).rows[0] ?? null;
      const stages = pipe ? (await q.query<{ id: string; name: string; position: number; kind: string }>(
        'select id, name, position, kind from pipeline_stages where pipeline_id = $1 order by position', [pipe.id])).rows : [];
      const pos = (word: string) => stages.find((s) => s.kind === 'open' && norm(s.name).includes(word))?.position ?? null;
      const steps = { scheduled: pos('visita agendada') ?? pos('agendad'), visited: pos('visita realizada') ?? pos('visita feita'), proposal: pos('negocia') ?? pos('proposta') };

      // Leads novos no período e o anúncio de origem (clique no anúncio de WhatsApp ou primeiro contato com o anúncio).
      const leads = (await q.query<{ contact_id: string; ad_id: string | null; source: string | null }>(
        `with names as (select distinct on (ad_name) ad_name, ad_id from ad_insights where ad_name is not null order by ad_name, day desc)
         select c.id as contact_id,
                coalesce((select w.source_id from whatsapp_ad_clicks w where w.contact_id = c.id and w.source_id is not null order by w.clicked_at limit 1),
                         (select coalesce(nullif(t.click_ids->>'ad_id', ''), (select n.ad_id from names n where n.ad_name = t.content))
                            from attribution_touches t where t.contact_id = c.id order by (t.recorded_via = 'channel'), t.occurred_at, t.id limit 1)) as ad_id,
                (select t.source from attribution_touches t where t.contact_id = c.id order by (t.recorded_via = 'channel'), t.occurred_at, t.id limit 1) as source
           from contacts c where c.deleted_at is null and c.created_at >= ${t0} and c.created_at < ${t1} and ${isLeadContact('c')}`, lim)).rows;

      // Etapas alcançadas no período (pela história do funil) e fechamentos.
      const reached = (await q.query<{ deal_id: string; contact_id: string | null; top: number }>(
        `select h.deal_id, d.contact_id, max(s.position)::int as top
           from deal_stage_history h join deals d on d.id = h.deal_id join pipeline_stages s on s.id = h.to_stage_id
          where h.pipeline_id = $4 and s.kind = 'open' and h.moved_at >= ${t0} and h.moved_at < ${t1}
          group by h.deal_id, d.contact_id`, [...lim, pipe?.id ?? '00000000-0000-0000-0000-000000000000'])).rows;
      const won = (await q.query<{ id: string; contact_id: string | null; value_cents: string; kind: string | null }>(
        `select d.id, d.contact_id, d.value_cents::text, d.custom->>'serie_interesse' as kind
           from deals d where d.status = 'won' and d.closed_at >= ${t0} and d.closed_at < ${t1}
            and ($4::uuid is null or d.pipeline_id = $4)`, [...lim, pipe?.id ?? null])).rows;
      const lostN = (await q.query<{ n: number }>(
        `select count(*)::int as n from deals d where d.status = 'lost' and d.closed_at >= ${t0} and d.closed_at < ${t1}
            and ($4::uuid is null or d.pipeline_id = $4)`, [...lim, pipe?.id ?? null])).rows[0]?.n ?? 0;
      const reach = (p: number | null, list = reached) => (p === null ? 0 : list.filter((r) => r.top >= p).length);
      const sum = (xs: { value_cents: string }[]) => xs.reduce((n, x) => n + Number(x.value_cents), 0);
      // Por série de interesse: negócios abertos no período, visitas e matrículas.
      const grades = (await q.query<{ serie: string | null; leads: number }>(
        `select d.custom->>'serie_interesse' as serie, count(*)::int as leads from deals d
          where d.created_at >= ${t0} and d.created_at < ${t1} and ($4::uuid is null or d.pipeline_id = $4) group by 1`, [...lim, pipe?.id ?? null])).rows;
      const reachedSerie = reached.length ? (await q.query<{ id: string; serie: string | null }>(
        `select id, custom->>'serie_interesse' as serie from deals where id = any($1::uuid[])`, [reached.map((r) => r.deal_id)])).rows : [];
      const serieOf = new Map(reachedSerie.map((r) => [r.id, r.serie]));
      const gradeOpts = (await q.query<{ options: { value: string; label: string }[] }>(
        `select options from custom_field_definitions where entity = 'deal' and key = 'serie_interesse'`)).rows[0]?.options ?? [];
      const gradeLabel = (v: string | null) => (v ? gradeOpts.find((o) => o.value === v)?.label ?? v : 'Sem série');
      const byGrade = new Map<string, { grade: string; leads: number; visited: number; enrolled: number }>();
      const g = (v: string | null) => { const k = gradeLabel(v); const x = byGrade.get(k) ?? { grade: k, leads: 0, visited: 0, enrolled: 0 }; byGrade.set(k, x); return x; };
      for (const r of grades) g(r.serie).leads += r.leads;
      for (const r of reached) if (steps.visited !== null && r.top >= steps.visited) g(serieOf.get(r.deal_id) ?? null).visited++;
      for (const w of won) g(w.kind).enrolled++;
      const order = (k: string) => { const i = gradeOpts.findIndex((o) => o.label === k); return i < 0 ? 999 : i; };

      // Por anúncio: investimento, leads e o que esses leads fizeram (visita, proposta, fechado).
      const catalog = (await q.query<{ ad_id: string; ad_name: string | null; campaign_id: string | null; campaign_name: string | null; adset_name: string | null }>(
        `select distinct on (ad_id) ad_id, ad_name, campaign_id, campaign_name, adset_name from ad_insights order by ad_id, day desc`)).rows;
      const byId = new Map(catalog.map((a) => [a.ad_id, a]));
      const spend = (await q.query<{ ad_id: string; cents: string }>(
        'select ad_id, sum(spend_cents)::text as cents from ad_insights where day between $1::date and $2::date group by ad_id', [f.from, f.to])).rows;
      const adOf = new Map(leads.filter((l) => l.ad_id).map((l) => [l.contact_id, l.ad_id!]));
      type AdRow = { adId: string; adName: string; campaignId: string | null; campaignName: string | null; adsetName: string | null; spendCents: number; leads: number; scheduled: number; visited: number; proposals: number; won: number; vgvCents: number };
      const rows = new Map<string, AdRow>();
      const row = (adId: string) => {
        let r = rows.get(adId);
        if (!r) {
          const a = byId.get(adId);
          r = { adId, adName: a?.ad_name ?? `Anúncio ${adId}`, campaignId: a?.campaign_id ?? null, campaignName: a?.campaign_name ?? null, adsetName: a?.adset_name ?? null,
            spendCents: 0, leads: 0, scheduled: 0, visited: 0, proposals: 0, won: 0, vgvCents: 0 };
          rows.set(adId, r);
        }
        return r;
      };
      for (const s of spend) row(s.ad_id).spendCents += Number(s.cents);
      for (const l of leads) if (l.ad_id) row(l.ad_id).leads++;
      // Atribuição do resultado ao anúncio de origem do contato (venha ele de qualquer período).
      const extra = [...new Set([...reached, ...won].map((x) => x.contact_id).filter((c): c is string => !!c && !adOf.has(c)))];
      if (extra.length) {
        const more = (await q.query<{ contact_id: string; ad_id: string | null }>(
          `with names as (select distinct on (ad_name) ad_name, ad_id from ad_insights where ad_name is not null order by ad_name, day desc)
           select c.id as contact_id,
                  coalesce((select w.source_id from whatsapp_ad_clicks w where w.contact_id = c.id and w.source_id is not null order by w.clicked_at limit 1),
                           (select coalesce(nullif(t.click_ids->>'ad_id', ''), (select n.ad_id from names n where n.ad_name = t.content))
                              from attribution_touches t where t.contact_id = c.id order by (t.recorded_via = 'channel'), t.occurred_at, t.id limit 1)) as ad_id
             from contacts c where c.id = any($1::uuid[])`, [extra])).rows;
        for (const m of more) if (m.ad_id) adOf.set(m.contact_id, m.ad_id);
      }
      for (const r of reached) {
        const ad = r.contact_id ? adOf.get(r.contact_id) : undefined;
        if (!ad) continue;
        const x = row(ad);
        if (steps.scheduled !== null && r.top >= steps.scheduled) x.scheduled++;
        if (steps.visited !== null && r.top >= steps.visited) x.visited++;
        if (steps.proposal !== null && r.top >= steps.proposal) x.proposals++;
      }
      for (const w of won) {
        const ad = w.contact_id ? adOf.get(w.contact_id) : undefined;
        if (!ad) continue;
        const x = row(ad);
        x.won++; x.vgvCents += Number(w.value_cents);
      }
      const list = [...rows.values()].filter((r) => r.spendCents || r.leads || r.won || r.scheduled).sort((a, b) => b.leads - a.leads || b.spendCents - a.spendCents);
      const sources = new Map<string, number>();
      for (const l of leads) {
        const k = l.ad_id ? 'Anúncio (Meta)' : l.source ? l.source : 'Sem origem';
        sources.set(k, (sources.get(k) ?? 0) + 1);
      }
      const spendTotal = spend.reduce((n, s) => n + Number(s.cents), 0);
      const sync = (await q.query<{ at: Date | null }>(`select max(last_sync_at) as at from ad_accounts where platform = 'meta'`)).rows[0]?.at ?? null;
      return {
        period: { from: f.from, to: f.to, timezone: tz }, pipeline: pipe, lastSyncAt: sync,
        stagesFound: { scheduled: steps.scheduled !== null, visited: steps.visited !== null, negotiation: steps.proposal !== null },
        totals: {
          leads: leads.length, adLeads: leads.filter((l) => l.ad_id).length, spendCents: spendTotal,
          scheduled: reach(steps.scheduled), visited: reach(steps.visited), negotiating: reach(steps.proposal),
          enrolled: won.length, enrolledValueCents: sum(won), lost: lostN,
        },
        grades: [...byGrade.values()].sort((a, b) => order(a.grade) - order(b.grade) || b.leads - a.leads),
        sources: [...sources].map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count),
        ads: list,
      };
    });
  }
}
