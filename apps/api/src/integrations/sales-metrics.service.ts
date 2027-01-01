import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import { greennMethodLabel } from '../domain/greenn.js';

export type ProductRole = 'main' | 'order_bump' | 'upsell' | 'downsell';
export const PRODUCT_ROLES: readonly ProductRole[] = ['main', 'order_bump', 'upsell', 'downsell'];

/** Compras do mesmo comprador com até 30 min de diferença contam como um pedido (produto + order bump + upsell). */
const ORDER_GAP = '30 minutes';
/** Pagamentos: produto principal e order bumps do mesmo checkout saem juntos (segundos); upsell é outro pagamento. */
const PAYMENT_GAP = '2 minutes';

type Kpis = {
  grossCents: number; refundedCents: number; netCents: number; sales: number; orders: number; transactions: number; buyers: number;
  refunds: number; chargebacks: number; avgTicketCents: number | null; refundRate: number | null;
  mainOrders: number; bumpOrders: number; upsellOrders: number; bumpRate: number | null; upsellRate: number | null;
  /** Investimento em anúncios no período (Indicadores › investimento), ROAS e custo por pedido. */
  spendCents: number; roas: number | null; cpaCents: number | null;
};

/**
 * Métricas de infoproduto a partir dos avisos de venda da Greenn: faturamento bruto e
 * líquido, pedidos, ticket médio, order bump e upsell, reembolsos, formas de pagamento,
 * carrinho abandonado e de onde veio cada venda.
 * Uma venda = o primeiro aviso "pago" de cada código de venda (assinatura: o primeiro pagamento).
 */
@Injectable()
export class SalesMetricsService {
  constructor(@Inject(Db) private readonly db: Db) {}

  async metrics(actor: Actor, f: { from: Date; to: Date; productId?: string | null }) {
    return this.metricsIn(tenantCtx(actor), f);
  }

  /** Os mesmos números para uma empresa (o painel do cliente usa sem login, pelo link). */
  async metricsIn(ctx: { tenantId: string; userId: string | null }, f: { from: Date; to: Date; productId?: string | null }) {
    if (f.to <= f.from) throw Problem.badRequest('Período inválido.');
    const span = f.to.getTime() - f.from.getTime();
    const prev = { from: new Date(f.from.getTime() - span), to: f.from };
    return this.db.app(ctx, async (q) => {
      const tz = (await q.query<{ timezone: string }>('select timezone from tenants where id = app.tenant_id()')).rows[0]?.timezone ?? 'America/Sao_Paulo';
      const product = f.productId ?? null;
      const [now, before] = [await this.kpis(q, f.from, f.to, product, tz), await this.kpis(q, prev.from, prev.to, product, tz)];
      return {
        period: { from: f.from.toISOString(), to: f.to.toISOString(), timezone: tz },
        hasData: (await q.query('select 1 from sales_events limit 1')).rowCount! > 0,
        kpis: now,
        previous: before,
        daily: await this.daily(q, f.from, f.to, tz, product),
        products: await this.products(q, f.from, f.to),
        payments: await this.payments(q, f.from, f.to, product),
        abandoned: await this.abandoned(q, f.from, f.to, product),
        origins: await this.origins(q, f.from, f.to, product),
        campaigns: await this.campaigns(q, f.from, f.to, product),
      };
    });
  }

  /** Vendas pagas no período (uma linha por venda), com o papel do produto e o reembolso, se houve. */
  private paidSql(product: string | null, p0 = 1): string {
    return `
      with ev as (
        select e.*, coalesce(e.sale_id, e.contract_id, e.id::text) as sid
          from sales_events e where e.kind like 'greenn.%' and e.event_type in ('sale', 'contract')
      ),
      first_paid as (
        select distinct on (sid) sid, product_id, product_name, amount_cents, method, customer_email, contact_id, received_at as paid_at
          from ev where status in ('paid', 'trialing') order by sid, received_at
      ),
      refund as (
        select distinct on (sid) sid, status as refund_status, received_at as refunded_at
          from ev where status in ('refunded', 'chargedback') order by sid, received_at
      )
      select fp.*, coalesce(sp.role, 'main') as role, r.refund_status, r.refunded_at,
             coalesce(fp.customer_email, fp.contact_id::text, fp.sid) as buyer
        from first_paid fp
        left join refund r on r.sid = fp.sid
        left join sales_products sp on sp.product_id = fp.product_id
       where fp.paid_at >= $${p0} and fp.paid_at < $${p0 + 1}
         ${product ? `and fp.product_id = $${p0 + 2}` : ''}`;
  }

  private args(from: Date, to: Date, product: string | null): unknown[] {
    return product ? [from, to, product] : [from, to];
  }

  private async kpis(q: Q, from: Date, to: Date, product: string | null, tz: string): Promise<Kpis> {
    const r = (await q.query<{
      gross: string; refunded: string; sales: number; buyers: number; refunds: number; chargebacks: number;
      orders: number; transactions: number; main_orders: number; bump_orders: number; upsell_orders: number;
    }>(
      `with paid as (${this.paidSql(product)}),
       ordered as (
         select *, case when lag(paid_at) over w is null or paid_at - lag(paid_at) over w > interval '${ORDER_GAP}' then 1 else 0 end as starts
           from paid window w as (partition by buyer order by paid_at)
       ),
       numbered as (select *, sum(starts) over (partition by buyer order by paid_at rows unbounded preceding) as ord from ordered),
       orders as (
         select buyer, ord, bool_or(role = 'main') as has_main, bool_or(role = 'order_bump') as has_bump,
                bool_or(role in ('upsell', 'downsell')) as has_upsell
           from numbered group by buyer, ord
       )
       select coalesce(sum(amount_cents), 0)::text as gross,
              coalesce(sum(amount_cents) filter (where refund_status is not null), 0)::text as refunded,
              count(*)::int as sales, count(distinct buyer)::int as buyers,
              count(*) filter (where refund_status = 'refunded')::int as refunds,
              count(*) filter (where refund_status = 'chargedback')::int as chargebacks,
              (select count(*) from orders)::int as orders,
              (select count(*) from paid p1 where not exists (select 1 from paid p2 where p2.buyer = p1.buyer and p2.paid_at < p1.paid_at
                                                             and p2.paid_at >= p1.paid_at - interval '${PAYMENT_GAP}'))::int as transactions,
              (select count(*) from orders where has_main)::int as main_orders,
              (select count(*) from orders where has_main and has_bump)::int as bump_orders,
              (select count(*) from orders where has_main and has_upsell)::int as upsell_orders
         from paid`, this.args(from, to, product))).rows[0]!;
    const gross = Number(r.gross), refunded = Number(r.refunded);
    const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
    const spend = (await this.spendByDay(q, from, to, tz)).reduce((n, d) => n + d.cents, 0);
    return {
      spendCents: Math.round(spend), roas: spend > 0 ? (gross - refunded) / spend : null, cpaCents: spend > 0 && r.orders ? Math.round(spend / r.orders) : null,
      grossCents: gross, refundedCents: refunded, netCents: gross - refunded, sales: r.sales, orders: r.orders, transactions: r.transactions, buyers: r.buyers,
      refunds: r.refunds, chargebacks: r.chargebacks, avgTicketCents: r.orders ? Math.round(gross / r.orders) : null,
      refundRate: ratio(r.refunds + r.chargebacks, r.sales),
      mainOrders: r.main_orders, bumpOrders: r.bump_orders, upsellOrders: r.upsell_orders,
      bumpRate: ratio(r.bump_orders, r.main_orders), upsellRate: ratio(r.upsell_orders, r.main_orders),
    };
  }

  /** Investimento por dia (o valor de um lançamento de vários dias é dividido entre eles). */
  private async spendByDay(q: Q, from: Date, to: Date, tz: string): Promise<{ day: string; cents: number }[]> {
    return (await q.query<{ day: string; cents: string }>(
      `with r as (select ($1::timestamptz at time zone $3)::date as d0, (($2::timestamptz - interval '1 millisecond') at time zone $3)::date as d1)
       select to_char(g.day, 'YYYY-MM-DD') as day, sum(s.amount_cents::numeric / (s.last_day - s.first_day + 1))::text as cents
         from ad_spend s, r
         cross join lateral generate_series(greatest(s.first_day, r.d0), least(s.last_day, r.d1), interval '1 day') g(day)
        where s.first_day <= r.d1 and s.last_day >= r.d0
        group by 1`, [from, to, tz])).rows.map((x) => ({ day: x.day, cents: Number(x.cents) }));
  }

  private async daily(q: Q, from: Date, to: Date, tz: string, product: string | null) {
    const i = product ? 4 : 3;
    const rows = (await q.query<{ day: string; gross: string; refunded: string; sales: number; transactions: number }>(
      `with paid as (${this.paidSql(product)})
       select to_char((p1.paid_at at time zone $${i})::date, 'YYYY-MM-DD') as day, sum(coalesce(p1.amount_cents, 0))::text as gross,
              sum(coalesce(p1.amount_cents, 0)) filter (where p1.refund_status is not null)::text as refunded, count(*)::int as sales,
              count(*) filter (where not exists (select 1 from paid p2 where p2.buyer = p1.buyer and p2.paid_at < p1.paid_at
                                                   and p2.paid_at >= p1.paid_at - interval '${PAYMENT_GAP}'))::int as transactions
         from paid p1 group by 1 order by 1`, [...this.args(from, to, product), tz])).rows;
    const map = new Map(rows.map((r) => [r.day, r]));
    const spend = new Map((await this.spendByDay(q, from, to, tz)).map((x) => [x.day, x.cents]));
    // Todos os dias do período (dias sem venda aparecem com zero).
    const out: { day: string; grossCents: number; netCents: number; sales: number; transactions: number; spendCents: number }[] = [];
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    const last = fmt.format(new Date(to.getTime() - 1));
    for (let t = from.getTime(), n = 0; n < 400; t += 86400000, n++) {
      const day = fmt.format(new Date(t));
      if (out.at(-1)?.day === day) continue;
      if (day > last) break;
      const r = map.get(day);
      const gross = Number(r?.gross ?? 0);
      out.push({ day, grossCents: gross, netCents: gross - Number(r?.refunded ?? 0), sales: r?.sales ?? 0, transactions: r?.transactions ?? 0, spendCents: Math.round(spend.get(day) ?? 0) });
    }
    return out;
  }

  private async products(q: Q, from: Date, to: Date) {
    return (await q.query<{ id: string; name: string | null; role: ProductRole; sales: number; gross: string; refunds: number }>(
      `with paid as (${this.paidSql(null)})
       select product_id as id, max(product_name) as name, max(role) as role, count(*)::int as sales,
              sum(coalesce(amount_cents, 0))::text as gross, count(*) filter (where refund_status is not null)::int as refunds
         from paid group by product_id order by sum(coalesce(amount_cents, 0)) desc nulls last limit 30`, [from, to])).rows
      .map((r) => ({ id: r.id, name: r.name ?? r.id, role: r.role, sales: r.sales, grossCents: Number(r.gross), refunds: r.refunds }));
  }

  /** Por forma de pagamento: pedidos gerados (pagos, aguardando ou recusados) e quantos foram pagos. */
  private async payments(q: Q, from: Date, to: Date, product: string | null) {
    const rows = (await q.query<{ method: string | null; attempts: number; paid: number; gross: string }>(
      `with ev as (
         select coalesce(e.sale_id, e.contract_id, e.id::text) as sid, e.status, e.method, e.amount_cents, e.received_at
           from sales_events e
          where e.kind like 'greenn.%' and e.event_type = 'sale' ${product ? 'and e.product_id = $3' : ''}
       ),
       tried as (
         select sid, max(method) as method from ev
          where status in ('paid', 'waiting_payment', 'refused') and received_at >= $1 and received_at < $2 group by sid
       )
       select t.method, count(*)::int as attempts,
              count(*) filter (where exists (select 1 from ev p where p.sid = t.sid and p.status = 'paid'))::int as paid,
              coalesce(sum((select p.amount_cents from ev p where p.sid = t.sid and p.status = 'paid' order by p.received_at limit 1)), 0)::text as gross
         from tried t group by t.method order by count(*) desc`, this.args(from, to, product))).rows;
    return rows.map((r) => ({
      method: r.method ?? 'OUTRO', label: r.method ? greennMethodLabel(r.method).replace(/^./, (c) => c.toUpperCase()) : 'Não informado',
      attempts: r.attempts, paid: r.paid, conversion: r.attempts ? r.paid / r.attempts : null, grossCents: Number(r.gross),
    }));
  }

  /** Carrinho abandonado no período e quantos compraram depois. */
  private async abandoned(q: Q, from: Date, to: Date, product: string | null) {
    const r = (await q.query<{ total: number; recovered: number }>(
      `with ab as (
         select coalesce(customer_email, customer_phone) as who, min(received_at) as at from sales_events
          where kind = 'greenn.abandoned' and received_at >= $1 and received_at < $2 ${product ? 'and product_id = $3' : ''}
            and coalesce(customer_email, customer_phone) is not null
          group by 1
       )
       select count(*)::int as total,
              count(*) filter (where exists (
                select 1 from sales_events p where p.status = 'paid' and p.received_at > ab.at
                   and (p.customer_email = ab.who or p.customer_phone = ab.who)))::int as recovered
         from ab`, this.args(from, to, product))).rows[0]!;
    return { total: r.total, recovered: r.recovered, rate: r.total ? r.recovered / r.total : null };
  }

  /** De onde veio a venda: anúncio que leva ao WhatsApp, conversa no WhatsApp antes de comprar, ou direto na página. */
  private async origins(q: Q, from: Date, to: Date, product: string | null) {
    const rows = (await q.query<{ origin: string; sales: number; gross: string }>(
      `with paid as (${this.paidSql(product)})
       select case
                when contact_id is not null and exists (select 1 from whatsapp_ad_clicks c where c.contact_id = paid.contact_id and c.clicked_at <= paid.paid_at) then 'ad_whatsapp'
                when contact_id is not null and exists (select 1 from messages m where m.contact_id = paid.contact_id and m.channel = 'whatsapp'
                                                          and m.direction = 'in' and m.created_at <= paid.paid_at) then 'whatsapp'
                else 'page' end as origin,
              count(*)::int as sales, sum(coalesce(amount_cents, 0))::text as gross
         from paid group by 1`, this.args(from, to, product))).rows;
    const order = ['ad_whatsapp', 'whatsapp', 'page'];
    return order.map((o) => {
      const r = rows.find((x) => x.origin === o);
      return { origin: o, sales: r?.sales ?? 0, grossCents: Number(r?.gross ?? 0) };
    });
  }

  /** UTM que veio no aviso da venda (quando o checkout manda). */
  private async campaigns(q: Q, from: Date, to: Date, product: string | null) {
    return (await q.query<{ source: string | null; campaign: string | null; sales: number; gross: string }>(
      `with paid as (${this.paidSql(product)})
       select e.utm_source as source, e.utm_campaign as campaign, count(*)::int as sales, sum(coalesce(paid.amount_cents, 0))::text as gross
         from paid
         join lateral (select utm_source, utm_campaign from sales_events x
                        where coalesce(x.sale_id, x.contract_id, x.id::text) = paid.sid and (x.utm_source is not null or x.utm_campaign is not null)
                        order by x.received_at limit 1) e on true
        group by 1, 2 order by sum(coalesce(paid.amount_cents, 0)) desc limit 10`, this.args(from, to, product))).rows
      .map((r) => ({ source: r.source, campaign: r.campaign, sales: r.sales, grossCents: Number(r.gross) }));
  }

  // ---- Papel dos produtos -------------------------------------------------------

  /** Vendas por dia da semana (1 = segunda … 7 = domingo), no fuso da empresa. */
  async weekdaysIn(ctx: { tenantId: string; userId: string | null }, from: Date, to: Date) {
    return this.db.app(ctx, async (q) => {
      const tz = (await q.query<{ timezone: string }>('select timezone from tenants where id = app.tenant_id()')).rows[0]?.timezone ?? 'America/Sao_Paulo';
      return (await q.query<{ d: number; sales: number; gross: string }>(
        `with paid as (${this.paidSql(null)})
         select extract(isodow from paid_at at time zone $3)::int as d, count(*)::int as sales, sum(coalesce(amount_cents, 0))::text as gross
           from paid group by 1 order by 1`, [from, to, tz])).rows.map((r) => ({ weekday: r.d, sales: r.sales, grossCents: Number(r.gross) }));
    });
  }

  async productRoles(actor: Actor) {
    return this.db.app(tenantCtx(actor), async (q) => (await q.query<{ id: string; name: string | null; role: ProductRole; last: Date }>(
      `select e.product_id as id, max(e.product_name) as name, coalesce(max(sp.role), 'main') as role, max(e.received_at) as last
         from sales_events e left join sales_products sp on sp.product_id = e.product_id
        where e.product_id is not null and e.kind like 'greenn.%'
        group by e.product_id order by max(e.received_at) desc limit 100`)).rows
      .map((r) => ({ id: r.id, name: r.name ?? r.id, role: r.role, lastAt: r.last.toISOString() })));
  }

  async setProductRole(actor: Actor, productId: string, role: ProductRole) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const seen = (await q.query('select 1 from sales_events where product_id = $1 limit 1', [productId])).rowCount;
      if (!seen) throw Problem.notFound('Produto ainda sem vendas registradas.');
      await q.query(
        `insert into sales_products (tenant_id, product_id, role) values (app.tenant_id(), $1, $2)
         on conflict (tenant_id, product_id) do update set role = excluded.role`, [productId, role]);
      await audit(q, actor, 'sales_product.role', 'sales_product', null, { productId, role });
      return { id: productId, role };
    });
  }
}
