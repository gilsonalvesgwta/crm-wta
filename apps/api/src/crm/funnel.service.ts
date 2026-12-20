import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { Db } from '../infra/db.js';
import { AdsService } from './ads.service.js';

export type FunnelLevel = 'campaign' | 'adset' | 'ad';
export type FunnelFilter = { from: string; to: string; level: FunnelLevel; campaignId?: string | null; adsetId?: string | null; adId?: string | null };

/** Anúncio conhecido (nomes mais recentes que a Meta mandou). */
export type CatalogAd = { adId: string; adName: string | null; adsetId: string | null; adsetName: string | null; campaignId: string | null; campaignName: string | null; objective: string | null };
export type Utm = { source: string | null; medium: string | null; campaign: string | null; content: string | null };
export type Attribution = { adId: string | null; adsetId: string | null; campaignId: string | null; via: 'utm' | 'whatsapp' | null };

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/**
 * De onde veio a venda pela UTM do checkout. Aceita o padrão dos parâmetros de URL da Meta
 * ({{campaign.name}}|{{campaign.id}}, {{ad.id}}, só o nome…): primeiro procura IDs (anúncio,
 * depois conjunto, depois campanha) e, sem ID, compara os nomes (utm_content = anúncio,
 * utm_medium = conjunto, utm_campaign = campanha).
 */
export function resolveUtm(utm: Utm, catalog: CatalogAd[]): Attribution | null {
  const text = [utm.content, utm.medium, utm.campaign, utm.source].filter(Boolean).join(' ');
  if (!text) return null;
  const ids = [...text.matchAll(/\d{6,30}/g)].map((m) => m[0]);
  const byAd = new Map(catalog.map((a) => [a.adId, a]));
  for (const id of ids) {
    const a = byAd.get(id);
    if (a) return { adId: a.adId, adsetId: a.adsetId, campaignId: a.campaignId, via: 'utm' };
  }
  for (const id of ids) {
    const a = catalog.find((x) => x.adsetId === id);
    if (a) return { adId: null, adsetId: a.adsetId, campaignId: a.campaignId, via: 'utm' };
  }
  for (const id of ids) {
    const a = catalog.find((x) => x.campaignId === id);
    if (a) return { adId: null, adsetId: null, campaignId: a.campaignId, via: 'utm' };
  }
  const part = (v: string | null) => norm((v ?? '').split('|')[0]);
  const content = part(utm.content), medium = part(utm.medium), campaign = part(utm.campaign);
  const camp = campaign ? catalog.filter((x) => norm(x.campaignName) === campaign) : [];
  const inCamp = (xs: CatalogAd[]) => (camp.length ? xs.filter((x) => camp.some((c) => c.campaignId === x.campaignId)) : xs);
  if (content) {
    const hits = inCamp(catalog.filter((x) => norm(x.adName) === content));
    const ad = hits.find((x) => !medium || norm(x.adsetName) === medium) ?? hits[0];
    if (ad) return { adId: ad.adId, adsetId: ad.adsetId, campaignId: ad.campaignId, via: 'utm' };
  }
  if (medium) {
    const a = inCamp(catalog.filter((x) => norm(x.adsetName) === medium))[0];
    if (a) return { adId: null, adsetId: a.adsetId, campaignId: a.campaignId, via: 'utm' };
  }
  if (camp[0]) return { adId: null, adsetId: null, campaignId: camp[0].campaignId, via: 'utm' };
  return null;
}

type MetaSums = {
  spendCents: number; impressions: number; clicks: number; landingPageViews: number; leads: number; addToCart: number;
  checkouts: number; addPaymentInfo: number; metaPurchases: number; metaPurchaseCents: number; conversations: number; videoViews: number;
};
type CrmSums = { crmLeads: number; sales: number; bumps: number; upsells: number; revenueCents: number; refundedCents: number };
export type FunnelRow = MetaSums & CrmSums & {
  id: string; name: string; objective: string | null; campaignId: string | null; campaignName: string | null; adsetId: string | null; adsetName: string | null;
};

const META_KEYS: (keyof MetaSums)[] = ['spendCents', 'impressions', 'clicks', 'landingPageViews', 'leads', 'addToCart', 'checkouts', 'addPaymentInfo', 'metaPurchases', 'metaPurchaseCents', 'conversations', 'videoViews'];
const emptyMeta = (): MetaSums => Object.fromEntries(META_KEYS.map((k) => [k, 0])) as MetaSums;
const emptyCrm = (): CrmSums => ({ crmLeads: 0, sales: 0, bumps: 0, upsells: 0, revenueCents: 0, refundedCents: 0 });

/** Compras do mesmo comprador com até 30 min de diferença são um pedido (o order bump herda a origem do pedido). */
const ORDER_GAP_MS = 30 * 60_000;
/** Clique no anúncio de WhatsApp vale para compras até 28 dias depois. */
const CLICK_WINDOW_MS = 28 * 86_400_000;

/**
 * Funil de campanhas: números da Meta por campanha, conjunto e anúncio (importados) com as
 * vendas do CRM ligadas ao anúncio: pela UTM do checkout ou pelo clique no anúncio que leva
 * ao WhatsApp (até 28 dias antes). O order bump e o upsell entram no anúncio do pedido.
 */
@Injectable()
export class FunnelService {
  constructor(@Inject(Db) private readonly db: Db) {}

  async funnel(actor: Actor, f: FunnelFilter) {
    AdsService.assertCompanyView(actor);
    return this.funnelIn(tenantCtx(actor), f);
  }

  /** O mesmo funil para uma empresa (o painel do cliente usa sem login, pelo link). */
  async funnelIn(ctx: { tenantId: string; userId: string | null }, f: FunnelFilter) {
    return this.db.app(ctx, async (q) => {
      const tz = (await q.query<{ z: string }>('select timezone as z from tenants where id = app.tenant_id()')).rows[0]?.z ?? 'America/Sao_Paulo';
      const catalog = (await q.query<CatalogAd>(
        `select distinct on (ad_id) ad_id as "adId", ad_name as "adName", adset_id as "adsetId", adset_name as "adsetName",
                campaign_id as "campaignId", campaign_name as "campaignName", objective
           from ad_insights order by ad_id, day desc`)).rows;
      const byAd = new Map(catalog.map((a) => [a.adId, a]));
      const ins = (await q.query<Record<string, string>>(
        `select ad_id, sum(spend_cents)::text as "spendCents", sum(impressions)::text as impressions, sum(clicks)::text as clicks,
                sum(landing_page_views)::text as "landingPageViews", sum(leads)::text as leads, sum(add_to_cart)::text as "addToCart",
                sum(checkouts)::text as checkouts, sum(add_payment_info)::text as "addPaymentInfo", sum(meta_purchases)::text as "metaPurchases",
                sum(meta_purchase_cents)::text as "metaPurchaseCents", sum(conversations)::text as conversations, sum(video_views)::text as "videoViews"
           from ad_insights where day between $1::date and $2::date group by ad_id`, [f.from, f.to])).rows;
      const lim = [f.from, f.to, tz];
      // Início e fim do período no fuso da empresa ($1, $2 = dias; $3 = fuso).
      const t0 = '($1::date)::timestamp at time zone $3', t1 = '($2::date + 1)::timestamp at time zone $3';
      // Vendas pagas no período: o primeiro aviso "pago" de cada venda, com a UTM e o reembolso.
      const sales = (await q.query<{
        sid: string; product_id: string | null; amount_cents: string | number | null; buyer: string; contact_id: string | null; paid_at: Date; role: string;
        refunded: boolean; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; utm_content: string | null;
      }>(
        `with ev as (select e.*, coalesce(e.sale_id, e.contract_id, e.id::text) as sid from sales_events e
                      where e.kind like 'greenn.%' and e.event_type in ('sale', 'contract')),
              fp as (select distinct on (sid) sid, product_id, amount_cents, customer_email, contact_id, received_at as paid_at
                       from ev where status in ('paid', 'trialing') order by sid, received_at)
         select fp.sid, fp.product_id, fp.amount_cents, coalesce(fp.customer_email, fp.contact_id::text, fp.sid) as buyer, fp.contact_id, fp.paid_at,
                coalesce(sp.role, 'main') as role,
                exists (select 1 from ev r where r.sid = fp.sid and r.status in ('refunded', 'chargedback')) as refunded,
                u.utm_source, u.utm_medium, u.utm_campaign, u.utm_content
           from fp
           left join sales_products sp on sp.product_id = fp.product_id
           left join lateral (select x.utm_source, x.utm_medium, x.utm_campaign, x.utm_content from ev x
                               where x.sid = fp.sid and (x.utm_source is not null or x.utm_medium is not null or x.utm_campaign is not null or x.utm_content is not null)
                               order by x.received_at limit 1) u on true
          where fp.paid_at >= ${t0} and fp.paid_at < ${t1}
          order by buyer, fp.paid_at`, lim)).rows;
      // Cliques em anúncio de WhatsApp de quem comprou.
      const contactIds = [...new Set(sales.map((s) => s.contact_id).filter((x): x is string => !!x))];
      const clicks = contactIds.length ? (await q.query<{ contact_id: string; source_id: string | null; clicked_at: Date }>(
        `select contact_id, source_id, clicked_at from whatsapp_ad_clicks where contact_id = any($1::uuid[]) and source_id is not null order by clicked_at desc`,
        [contactIds])).rows : [];
      // Leads no CRM por anúncio: quem chegou pelo anúncio no período (WhatsApp ou primeiro contato com o anúncio).
      const leadRows = (await q.query<{ ad_id: string; n: number }>(
        `with names as (select distinct on (ad_name) ad_name, ad_id from ad_insights where ad_name is not null order by ad_name, day desc),
              ft as (select distinct on (t.contact_id) t.contact_id, t.occurred_at,
                            coalesce(nullif(t.click_ids->>'ad_id', ''), (select n.ad_id from names n where n.ad_name = t.content)) as ad_id
                       from attribution_touches t order by t.contact_id, t.occurred_at, t.id),
              src as (select ad_id, contact_id from ft where ad_id is not null and occurred_at >= ${t0} and occurred_at < ${t1}
                      union
                      select source_id, contact_id from whatsapp_ad_clicks
                       where source_id is not null and contact_id is not null and clicked_at >= ${t0} and clicked_at < ${t1})
         select ad_id, count(distinct contact_id)::int as n from src group by ad_id`, lim)).rows;

      // Origem de cada venda; o pedido inteiro (bump/upsell) fica com a origem da primeira venda que tiver.
      const attributed: { s: (typeof sales)[number]; at: Attribution | null }[] = sales.map((s) => {
        const utm = resolveUtm({ source: s.utm_source, medium: s.utm_medium, campaign: s.utm_campaign, content: s.utm_content }, catalog);
        if (utm) return { s, at: utm };
        const c = s.contact_id ? clicks.find((k) => k.contact_id === s.contact_id && k.clicked_at <= s.paid_at && s.paid_at.getTime() - k.clicked_at.getTime() <= CLICK_WINDOW_MS) : undefined;
        const ad = c?.source_id ? byAd.get(c.source_id) : undefined;
        if (c?.source_id) return { s, at: { adId: c.source_id, adsetId: ad?.adsetId ?? null, campaignId: ad?.campaignId ?? null, via: 'whatsapp' } };
        return { s, at: null };
      });
      for (let i = 0; i < attributed.length;) {
        let j = i + 1;
        while (j < attributed.length && attributed[j]!.s.buyer === attributed[i]!.s.buyer
          && attributed[j]!.s.paid_at.getTime() - attributed[j - 1]!.s.paid_at.getTime() <= ORDER_GAP_MS) j++;
        const at = attributed.slice(i, j).find((x) => x.at)?.at ?? null;
        for (let k = i; k < j; k++) if (!attributed[k]!.at && at) attributed[k]!.at = at;
        i = j;
      }

      // Monta as linhas no nível pedido.
      const keyOf = (a: { adId: string | null; adsetId: string | null; campaignId: string | null }) =>
        f.level === 'ad' ? a.adId : f.level === 'adset' ? a.adsetId : a.campaignId;
      const pass = (a: { adId: string | null; adsetId: string | null; campaignId: string | null }) =>
        (!f.campaignId || a.campaignId === f.campaignId) && (!f.adsetId || a.adsetId === f.adsetId) && (!f.adId || a.adId === f.adId);
      const rows = new Map<string, FunnelRow>();
      const rowFor = (key: string, ad: CatalogAd | undefined, a: { adId: string | null; adsetId: string | null; campaignId: string | null }) => {
        let r = rows.get(key);
        if (!r) {
          const name = f.level === 'ad' ? ad?.adName : f.level === 'adset' ? ad?.adsetName : ad?.campaignName;
          r = {
            id: key, name: name ?? `#${key}`, objective: ad?.objective ?? null,
            campaignId: a.campaignId, campaignName: ad?.campaignName ?? null, adsetId: f.level === 'campaign' ? null : a.adsetId, adsetName: f.level === 'campaign' ? null : ad?.adsetName ?? null,
            ...emptyMeta(), ...emptyCrm(),
          };
          rows.set(key, r);
        }
        return r;
      };
      const adInfo = (adId: string) => {
        const ad = byAd.get(adId);
        return { ad, a: { adId, adsetId: ad?.adsetId ?? null, campaignId: ad?.campaignId ?? null } };
      };
      for (const m of ins) {
        const { ad, a } = adInfo(m.ad_id!);
        if (!pass(a)) continue;
        const key = keyOf(a);
        if (!key) continue;
        const r = rowFor(key, ad, a);
        for (const k of META_KEYS) r[k] += Number(m[k] ?? 0);
      }
      for (const l of leadRows) {
        const { ad, a } = adInfo(l.ad_id);
        if (!pass(a)) continue;
        const key = keyOf(a);
        if (key) rowFor(key, ad, a).crmLeads += l.n;
      }
      const none = { ...emptyCrm(), byOrigin: { whatsapp: 0, page: 0 } };
      for (const { s, at } of attributed) {
        const add = (r: CrmSums) => {
          if (s.role === 'order_bump') r.bumps++; else if (s.role === 'upsell' || s.role === 'downsell') r.upsells++; else r.sales++;
          const cents = Number(s.amount_cents ?? 0);
          r.revenueCents += cents;
          if (s.refunded) r.refundedCents += cents;
        };
        const key = at ? keyOf(at) : null;
        if (at && key && pass(at)) {
          const ad = (at.adId ? byAd.get(at.adId) : undefined) ?? catalog.find((x) => (f.level === 'adset' ? x.adsetId === key : x.campaignId === key));
          add(rowFor(key, ad, at));
        } else if (!at && !f.campaignId && !f.adsetId && !f.adId) {
          add(none);
          if (s.contact_id && clicks.some((k) => k.contact_id === s.contact_id)) none.byOrigin.whatsapp++; else none.byOrigin.page++;
        }
      }
      const list = [...rows.values()].sort((x, y) => y.spendCents - x.spendCents || y.revenueCents - x.revenueCents);
      const totals = list.reduce((t, r) => {
        for (const k of [...META_KEYS, 'crmLeads', 'sales', 'bumps', 'upsells', 'revenueCents', 'refundedCents'] as const) t[k] += r[k];
        return t;
      }, { ...emptyMeta(), ...emptyCrm() });

      // Opções dos filtros (o que tem número no período ou venda ligada).
      const seen = new Set([...ins.map((m) => m.ad_id!), ...attributed.map((x) => x.at?.adId).filter((x): x is string => !!x)]);
      const opts = catalog.filter((a) => seen.has(a.adId));
      const uniq = <T>(xs: T[], key: (x: T) => string | null) => [...new Map(xs.filter((x) => key(x)).map((x) => [key(x)!, x])).values()];
      const sync = (await q.query<{ at: Date | null }>(`select max(last_sync_at) as at from ad_accounts where platform = 'meta'`)).rows[0]?.at ?? null;
      return {
        period: { from: f.from, to: f.to, timezone: tz }, level: f.level, lastSyncAt: sync,
        totals, rows: list, unattributed: none,
        options: {
          campaigns: uniq(opts, (a) => a.campaignId).map((a) => ({ id: a.campaignId!, name: a.campaignName ?? a.campaignId!, objective: a.objective })),
          adsets: uniq(opts, (a) => a.adsetId).map((a) => ({ id: a.adsetId!, name: a.adsetName ?? a.adsetId!, campaignId: a.campaignId })),
          ads: opts.map((a) => ({ id: a.adId, name: a.adName ?? a.adId, adsetId: a.adsetId, campaignId: a.campaignId })),
        },
      };
    });
  }
}
