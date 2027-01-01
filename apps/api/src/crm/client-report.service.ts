import { isLeadContact } from './lead-rule.js';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { brandingView } from '../admin/admin.service.js';
import { CONFIG, type Config } from '../config.js';
import { SecretBox } from '../domain/secrets.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import { SalesMetricsService } from '../integrations/sales-metrics.service.js';
import { AdsService } from './ads.service.js';
import { FunnelService } from './funnel.service.js';

/** Blocos do painel que o gestor liga e desliga para o cliente. */
export const REPORT_BLOCKS = ['finance', 'daily', 'funnel', 'audience', 'offers', 'campaigns'] as const;
export type ReportBlock = (typeof REPORT_BLOCKS)[number];
/** Funis que o painel mostra, um por objetivo de campanha. */
export const REPORT_FUNNELS = ['sales', 'leads', 'whatsapp'] as const;
export type ReportFunnel = (typeof REPORT_FUNNELS)[number];
/** Taxa fixa por pagamento (produto principal + order bumps do mesmo checkout = 1) ou por produto vendido. */
export type FeePer = 'payment' | 'sale';
export type ReportSettings = { title: string; blocks: Record<ReportBlock, boolean>; taxPercent: number; feePercent: number; feeFixedCents: number; feeFixedPer: FeePer; funnels: ReportFunnel[] };

/** Quem vende pela Greenn começa com financeiro e venda; quem capta leads, com cadastro e WhatsApp. */
const sellsOnline = (niche: string | null) => niche === 'infoproduto';
const defaultFunnels = (niche: string | null): ReportFunnel[] => (sellsOnline(niche) ? ['sales', 'whatsapp'] : ['leads', 'whatsapp']);
function readFunnels(raw: unknown, niche: string | null): ReportFunnel[] {
  const f = (raw && typeof raw === 'object' ? (raw as Record<string, unknown>).funnels : null);
  return Array.isArray(f) ? REPORT_FUNNELS.filter((x) => f.includes(x)) : defaultFunnels(niche);
}

/** Objetivo da campanha: conversa (WhatsApp/Direct), cadastro (lead) ou venda no site. */
export function funnelOf(r: { objective: string | null; conversations: number; leads: number; name?: string | null }): ReportFunnel {
  const o = (r.objective ?? '').toUpperCase();
  const n = (r.name ?? '').toLowerCase();
  const sale = o === 'OUTCOME_SALES' || o === 'CONVERSIONS';
  // Mensagens e engajamento (anúncio que abre o WhatsApp) são funil de conversa, mesmo antes da primeira conversa.
  if (o === 'MESSAGES' || o === 'OUTCOME_ENGAGEMENT' || (r.conversations > 0 && !sale)) return 'whatsapp';
  if (o === 'OUTCOME_LEADS' || o === 'LEAD_GENERATION' || (r.leads > 0 && !sale)) return 'leads';
  // Sem objetivo claro: o nome da campanha ajuda (ex.: "[MSG WHATS]", "[CADASTRO]").
  if (!sale && /whats|msg|mensag|conversa/.test(n)) return 'whatsapp';
  if (!sale && /cadastro|lead|formul/.test(n)) return 'leads';
  return 'sales';
}

type Ctx = { tenantId: string; userId: string | null };
const hashToken = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex');
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function readBlocks(raw: unknown, niche: string | null): Record<ReportBlock, boolean> {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  // Sem escolha salva: quem não vende pela Greenn começa sem os blocos de faturamento.
  const def = (k: ReportBlock) => sellsOnline(niche) || !['finance', 'daily', 'offers'].includes(k);
  return Object.fromEntries(REPORT_BLOCKS.map((k) => [k, typeof o[k] === 'boolean' ? o[k] as boolean : def(k)])) as Record<ReportBlock, boolean>;
}

/**
 * Painel do cliente: o resultado das campanhas para o gestor mostrar ao cliente (expert).
 * Faturamento, investimento, impostos e taxas (% configuráveis), lucro e ROI; funil da Meta
 * até a venda; público (idade, gênero, dia da semana); order bumps e formas de pagamento;
 * campanhas. No CRM e por um link só de leitura, sem login, que pode ser desligado.
 */
@Injectable()
export class ClientReportService {
  private readonly box: SecretBox;
  private readonly hits = new Map<string, number[]>();

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(SalesMetricsService) private readonly sales: SalesMetricsService,
    @Inject(FunnelService) private readonly funnel: FunnelService,
    @Inject(CONFIG) cfg: Config,
  ) {
    this.box = new SecretBox(cfg.masterKeys, cfg.currentKey);
  }

  private async settingsIn(q: Q): Promise<ReportSettings & { shared: boolean; sharedAt: Date | null; sealed: Buffer | null }> {
    const r = (await q.query<{ title: string; blocks: unknown; tax_percent: string; fee_percent: string; fee_fixed_cents: number; fee_fixed_per: FeePer;
      share_token_hash: string | null; shared_at: Date | null; share_token_sealed: Buffer | null }>(
      'select title, blocks, tax_percent::text, fee_percent::text, fee_fixed_cents, fee_fixed_per, share_token_hash, shared_at, share_token_sealed from client_reports')).rows[0];
    const niche = (await q.query<{ n: string | null }>('select niche as n from tenants where id = app.tenant_id()')).rows[0]?.n ?? null;
    return {
      title: r?.title ?? 'Resultados das campanhas', blocks: readBlocks(r?.blocks, niche), funnels: readFunnels(r?.blocks, niche), taxPercent: Number(r?.tax_percent ?? 0), feePercent: Number(r?.fee_percent ?? 0),
      feeFixedCents: r?.fee_fixed_cents ?? 0, feeFixedPer: r?.fee_fixed_per ?? 'payment',
      shared: !!r?.share_token_hash, sharedAt: r?.shared_at ?? null, sealed: r?.share_token_sealed ?? null,
    };
  }

  private link(tenantId: string, sealed: Buffer | null): string | null {
    if (!sealed) return null;
    try { return this.box.open(sealed, `report:${tenantId}`).toString('utf8'); } catch { return null; }
  }

  async settings(actor: Actor) {
    AdsService.assertCompanyView(actor);
    return this.db.app(tenantCtx(actor), async (q) => {
      const s = await this.settingsIn(q);
      return { title: s.title, blocks: s.blocks, funnels: s.funnels, taxPercent: s.taxPercent, feePercent: s.feePercent, feeFixedCents: s.feeFixedCents, feeFixedPer: s.feeFixedPer, shared: s.shared, sharedAt: s.sharedAt,
        token: s.shared ? this.link(actor.tenantId!, s.sealed) : null };
    });
  }

  async saveSettings(actor: Actor, p: Partial<ReportSettings>) {
    AdsService.assertCompanyView(actor);
    await this.db.app(tenantCtx(actor), async (q) => {
      const cur = await this.settingsIn(q);
      const next = { title: p.title?.trim() || cur.title, blocks: { ...cur.blocks, ...(p.blocks ?? {}) }, funnels: p.funnels ?? cur.funnels,
        taxPercent: p.taxPercent ?? cur.taxPercent, feePercent: p.feePercent ?? cur.feePercent,
        feeFixedCents: p.feeFixedCents ?? cur.feeFixedCents, feeFixedPer: p.feeFixedPer ?? cur.feeFixedPer };
      await q.query(
        `insert into client_reports (tenant_id, title, blocks, tax_percent, fee_percent, fee_fixed_cents, fee_fixed_per, updated_by)
         values (app.tenant_id(), $1, $2::jsonb, $3, $4, $6, $7, $5)
         on conflict (tenant_id) do update set title = excluded.title, blocks = excluded.blocks, tax_percent = excluded.tax_percent,
           fee_percent = excluded.fee_percent, fee_fixed_cents = excluded.fee_fixed_cents, fee_fixed_per = excluded.fee_fixed_per,
           updated_by = excluded.updated_by, updated_at = now()`,
        [next.title, JSON.stringify({ ...next.blocks, funnels: next.funnels }), next.taxPercent, next.feePercent, actor.userId, next.feeFixedCents, next.feeFixedPer]);
      await audit(q, actor, 'client_report.updated', 'tenant', actor.tenantId, next);
    });
    return this.settings(actor);
  }

  /** Liga o link (um novo a cada vez: o anterior para de abrir) ou desliga. */
  async share(actor: Actor, on: boolean) {
    AdsService.assertCompanyView(actor);
    await this.db.app(tenantCtx(actor), async (q) => {
      await q.query(`insert into client_reports (tenant_id, updated_by) values (app.tenant_id(), $1) on conflict (tenant_id) do nothing`, [actor.userId]);
      if (on) {
        const token = randomBytes(24).toString('base64url');
        await q.query('update client_reports set share_token_hash = $1, share_token_sealed = $2, shared_at = now(), updated_at = now()',
          [hashToken(token), this.box.seal(Buffer.from(token, 'utf8'), `report:${actor.tenantId}`)]);
      } else {
        await q.query('update client_reports set share_token_hash = null, share_token_sealed = null, shared_at = null, updated_at = now()');
      }
      await audit(q, actor, on ? 'client_report.shared' : 'client_report.unshared', 'tenant', actor.tenantId, {});
    });
    return this.settings(actor);
  }

  /** Painel no CRM: todos os blocos (o gestor vê o que está ligado para o cliente). */
  async report(actor: Actor, from: string, to: string) {
    AdsService.assertCompanyView(actor);
    const ctx = tenantCtx(actor);
    const s = await this.db.app(ctx, (q) => this.settingsIn(q));
    return this.build(ctx, s, from, to, false);
  }

  /** Painel pelo link: só os blocos ligados. Link desconhecido ou desligado = 404. */
  async publicReport(token: string, from: string, to: string) {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw Problem.notFound();
    const now = Date.now();
    const list = (this.hits.get(token) ?? []).filter((t) => now - t < 60_000);
    list.push(now);
    this.hits.set(token, list);
    if (this.hits.size > 10_000) this.hits.clear();
    if (list.length > 60) throw new Problem(429, 'Muitas consultas seguidas. Espere um minuto.', 'rate_limited');
    const h = hashToken(token);
    const tenantId = await this.db.auth(async (q) => (await q.query<{ t: string | null }>('select app.client_report_owner($1) as t', [h])).rows[0]?.t ?? null);
    if (!tenantId) throw Problem.notFound();
    const ctx = { tenantId, userId: null };
    const s = await this.db.app(ctx, async (q) => {
      const st = await this.settingsIn(q);
      const stored = (await q.query<{ h: string | null }>('select share_token_hash as h from client_reports')).rows[0]?.h ?? '';
      if (stored.length !== h.length || !timingSafeEqual(Buffer.from(stored), Buffer.from(h))) throw Problem.notFound();
      return st;
    });
    return this.build(ctx, s, from, to, true);
  }

  private async build(ctx: Ctx, s: ReportSettings, from: string, to: string, onlyOn: boolean) {
    if (!DAY.test(from) || !DAY.test(to) || to < from) throw Problem.badRequest('Período inválido.');
    const meta = await this.db.app(ctx, async (q) => {
      const t = (await q.query<{ tenant: string; timezone: string; product_name: string | null; theme: Record<string, never> | null; logo: string | null; icon: string | null;
        f0: Date; f1: Date; p0: string; p1: string; p0t: Date }>(
        `select t.name as tenant, t.timezone, b.product_name, b.theme, b.logo_file_key as logo, b.logo_compact_file_key as icon,
                ($1::date)::timestamp at time zone t.timezone as f0, ($2::date + 1)::timestamp at time zone t.timezone as f1,
                to_char($1::date - ($2::date - $1::date + 1), 'YYYY-MM-DD') as p0, to_char($1::date - 1, 'YYYY-MM-DD') as p1,
                ($1::date - ($2::date - $1::date + 1))::timestamp at time zone t.timezone as p0t
           from tenants t left join tenant_branding b on b.tenant_id = t.id where t.id = app.tenant_id()`, [from, to])).rows[0]!;
      const audience = (await q.query<{ dimension: string; value: string; spend: string; impressions: string; clicks: string; purchases: string; purchase_cents: string }>(
        `select dimension, value, sum(spend_cents)::text as spend, sum(impressions)::text as impressions, sum(clicks)::text as clicks,
                sum(meta_purchases)::text as purchases, sum(meta_purchase_cents)::text as purchase_cents
           from ad_audience where day between $1::date and $2::date group by 1, 2`, [from, to])).rows;
      const sync = (await q.query<{ at: Date | null }>(`select max(last_sync_at) as at from ad_accounts where platform = 'meta'`)).rows[0]?.at ?? null;
      // Leads novos no período: anúncio, formulário ou negócio criado (conversa comum de WhatsApp não conta).
      const nc = (await q.query<{ now: number; prev: number }>(
        `select count(*) filter (where created_at >= $1 and created_at < $2)::int as now, count(*) filter (where created_at >= $3 and created_at < $1)::int as prev
           from contacts c where deleted_at is null and created_at >= $3 and ${isLeadContact('c')}`, [t.f0, t.f1, t.p0t])).rows[0]!;
      return { t, audience, sync, newContacts: { now: nc.now, previous: nc.prev } };
    });
    const { t } = meta;
    const [sales, funnel, prevFunnel, weekdays] = [
      await this.sales.metricsIn(ctx, { from: t.f0, to: t.f1 }),
      await this.funnel.funnelIn(ctx, { from, to, level: 'campaign' }),
      await this.funnel.funnelIn(ctx, { from: t.p0, to: t.p1, level: 'campaign' }),
      await this.sales.weekdaysIn(ctx, t.f0, t.f1),
    ];
    const money = (k: typeof sales.kpis, ads: number) => {
      const spend = Math.max(k.spendCents, ads);
      const tax = Math.round((k.grossCents * s.taxPercent) / 100);
      // Taxa da plataforma: % sobre o vendido + valor fixo por pagamento (ou por produto vendido).
      const feeCount = s.feeFixedPer === 'sale' ? k.sales : k.transactions;
      const fee = Math.round((k.grossCents * s.feePercent) / 100) + s.feeFixedCents * feeCount;
      const profit = k.netCents - spend - tax - fee;
      return { grossCents: k.grossCents, netCents: k.netCents, refundedCents: k.refundedCents, spendCents: spend, taxCents: tax, feeCents: fee, feeCount,
        profitCents: profit, roi: spend > 0 ? profit / spend : null, roas: spend > 0 ? k.netCents / spend : null };
    };
    const m = funnel.totals, pm = prevFunnel.totals;
    const k = sales.kpis, pk = sales.previous;
    const bumps = sales.products.filter((p) => p.role === 'order_bump').map((p) => ({ name: p.name, sales: p.sales, grossCents: p.grossCents, rate: k.mainOrders ? p.sales / k.mainOrders : null }));
    const pick = (dim: string) => meta.audience.filter((a) => a.dimension === dim).map((a) => ({
      value: a.value, spendCents: Number(a.spend), impressions: Number(a.impressions), clicks: Number(a.clicks), purchases: Number(a.purchases), purchaseCents: Number(a.purchase_cents),
    })).sort((a, b) => a.value.localeCompare(b.value));
    const parts = {
      finance: {
        now: { ...money(k, m.spendCents), orders: k.orders, sales: k.sales, avgTicketCents: k.avgTicketCents, cpaCents: k.orders ? Math.round(Math.max(k.spendCents, m.spendCents) / k.orders) : null },
        previous: { ...money(pk, pm.spendCents), orders: pk.orders, sales: pk.sales, avgTicketCents: pk.avgTicketCents, cpaCents: pk.orders ? Math.round(Math.max(pk.spendCents, pm.spendCents) / pk.orders) : null },
        taxPercent: s.taxPercent, feePercent: s.feePercent, feeFixedCents: s.feeFixedCents, feeFixedPer: s.feeFixedPer,
      },
      daily: sales.daily.map((d) => {
        const tax = Math.round((d.grossCents * (s.taxPercent + s.feePercent)) / 100) + s.feeFixedCents * (s.feeFixedPer === 'sale' ? d.sales : d.transactions);
        return { day: d.day, grossCents: d.grossCents, spendCents: d.spendCents, sales: d.sales, profitCents: d.netCents - d.spendCents - tax };
      }),
      // Um funil por objetivo de campanha (venda no site, cadastro, conversa), cada um só com as campanhas dele.
      funnel: {
        show: s.funnels,
        now: groups(funnel.rows, k.orders, meta.newContacts.now),
        previous: groups(prevFunnel.rows, pk.orders, meta.newContacts.previous),
      },
      audience: { age: pick('age'), gender: pick('gender'), weekdays },
      offers: {
        orders: k.orders, mainOrders: k.mainOrders, bumpRate: k.bumpRate, upsellRate: k.upsellRate, refundRate: k.refundRate, refundedCents: k.refundedCents,
        bumps, payments: sales.payments.map((p) => ({ label: p.label, paid: p.paid, grossCents: p.grossCents })),
      },
      // Todas as campanhas + a linha "sem anúncio identificado": a soma bate com o total de vendas do período.
      campaigns: {
        rows: funnel.rows.map((r) => ({
          name: r.name, spendCents: r.spendCents, clicks: r.clicks, landingPageViews: r.landingPageViews, sales: r.sales, bumps: r.bumps, revenueCents: r.revenueCents,
          metaPurchases: r.metaPurchases, metaPurchaseCents: r.metaPurchaseCents, leads: r.leads, conversations: r.conversations, crmLeads: r.crmLeads, funnel: funnelOf(r),
          roas: r.spendCents ? r.revenueCents / r.spendCents : null, cpaCents: r.sales ? Math.round(r.spendCents / r.sales) : null,
        })),
        unattributed: { sales: funnel.unattributed.sales, bumps: funnel.unattributed.bumps, revenueCents: funnel.unattributed.revenueCents },
        totals: { sales: funnel.totals.sales + funnel.unattributed.sales, bumps: funnel.totals.bumps + funnel.unattributed.bumps,
          revenueCents: funnel.totals.revenueCents + funnel.unattributed.revenueCents, spendCents: funnel.totals.spendCents, clicks: funnel.totals.clicks,
          metaPurchases: funnel.totals.metaPurchases, metaPurchaseCents: funnel.totals.metaPurchaseCents,
          leads: funnel.totals.leads, conversations: funnel.totals.conversations, crmLeads: funnel.totals.crmLeads },
      },
    };
    const shown = Object.fromEntries(REPORT_BLOCKS.map((b) => [b, onlyOn && !s.blocks[b] ? null : parts[b]])) as { [K in ReportBlock]: (typeof parts)[K] | null };
    return {
      title: s.title, company: t.product_name ?? t.tenant,
      ...(() => {
        const bv = brandingView({ tenant_id: ctx.tenantId, product_name: t.product_name, theme: t.theme ?? {}, logo: t.logo, icon: t.icon });
        return { logoUrl: bv.logoUrl, brand: { primary: bv.theme.primary, primaryForeground: bv.theme.primaryForeground, accent: bv.theme.accentOnDark } };
      })(),
      period: { from, to, previousFrom: t.p0, previousTo: t.p1, timezone: t.timezone }, lastSyncAt: meta.sync,
      blocks: onlyOn ? Object.fromEntries(REPORT_BLOCKS.map((b) => [b, s.blocks[b]])) : s.blocks,
      ...shown,
    };
  }
}

type FunnelRowLite = { objective: string | null; name?: string | null; spendCents: number; impressions: number; clicks: number; landingPageViews: number; checkouts: number;
  leads: number; conversations: number; crmLeads: number; sales: number; revenueCents: number };
/** Soma das campanhas de cada objetivo. A venda do site fecha com os pedidos do período; o cadastro, com os leads da Meta. */
function groups(rows: FunnelRowLite[], orders: number, newContacts: number) {
  const zero = () => ({ campaigns: 0, spendCents: 0, impressions: 0, clicks: 0, landingPageViews: 0, checkouts: 0, leads: 0, conversations: 0, crmLeads: 0, sales: 0, revenueCents: 0 });
  const g = { sales: zero(), leads: zero(), whatsapp: zero() };
  for (const r of rows) {
    const x = g[funnelOf(r)];
    x.campaigns++;
    for (const k of ['spendCents', 'impressions', 'clicks', 'landingPageViews', 'checkouts', 'leads', 'conversations', 'crmLeads', 'sales', 'revenueCents'] as const) x[k] += r[k];
  }
  return { ...g, orders, newContacts };
}
