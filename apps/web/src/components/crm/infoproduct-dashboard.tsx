'use client';
import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, Ban, CircleDollarSign, Megaphone, PiggyBank, MessageCircle, MousePointerClick, PackagePlus, Receipt, ShoppingBag, Target, Undo2, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { money } from '@/lib/crm';
import { useSession } from '@/components/shell/session';
import { AdSpendPanel, MetaRefresh } from './ad-spend';
import { Panel } from '@/components/ui/panel';
import { Empty, LoadError, Loading } from '@/components/ui/states';

type Role = 'main' | 'order_bump' | 'upsell' | 'downsell';
type Kpis = {
  grossCents: number; refundedCents: number; netCents: number; sales: number; orders: number; buyers: number;
  refunds: number; chargebacks: number; avgTicketCents: number | null; refundRate: number | null;
  mainOrders: number; bumpOrders: number; upsellOrders: number; bumpRate: number | null; upsellRate: number | null;
  spendCents: number; roas: number | null; cpaCents: number | null;
};
type Metrics = {
  period: { from: string; to: string; timezone: string };
  hasData: boolean;
  kpis: Kpis; previous: Kpis;
  daily: { day: string; grossCents: number; netCents: number; sales: number; spendCents: number }[];
  products: { id: string; name: string; role: Role; sales: number; grossCents: number; refunds: number }[];
  payments: { method: string; label: string; attempts: number; paid: number; conversion: number | null; grossCents: number }[];
  abandoned: { total: number; recovered: number; rate: number | null };
  origins: { origin: 'ad_whatsapp' | 'whatsapp' | 'page'; sales: number; grossCents: number }[];
  campaigns: { source: string | null; campaign: string | null; sales: number; grossCents: number }[];
};

export const ROLE_NAME: Record<Role, string> = { main: 'Produto principal', order_bump: 'Order bump', upsell: 'Upsell', downsell: 'Downsell' };
const ROLE_COLOR: Record<Role, string> = { main: 'var(--primary)', order_bump: 'var(--ok)', upsell: 'var(--info)', downsell: 'var(--warn)' };
const ORIGIN: Record<string, { name: string; help: string; icon: ReactNode }> = {
  ad_whatsapp: { name: 'Anúncio → WhatsApp', help: 'Clicou num anúncio de “Enviar mensagem” e comprou depois.', icon: <Megaphone size={16} aria-hidden /> },
  whatsapp: { name: 'Conversa no WhatsApp', help: 'Conversou com vocês no WhatsApp antes de comprar.', icon: <MessageCircle size={16} aria-hidden /> },
  page: { name: 'Página de vendas', help: 'Comprou direto pelo checkout, sem conversa antes.', icon: <MousePointerClick size={16} aria-hidden /> },
};

export const RANGES = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['3', '3 dias'], ['7', '7 dias'], ['30', '30 dias'], ['mes', 'Este mês'], ['mes-passado', 'Mês passado'], ['90', '90 dias']] as const;

export function rangeOf(k: string): { from: Date; to: Date } {
  const now = new Date();
  const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(day0.getTime()); tomorrow.setDate(tomorrow.getDate() + 1);
  if (k === 'hoje') return { from: day0, to: tomorrow };
  if (k === 'ontem') { const y = new Date(day0.getTime()); y.setDate(y.getDate() - 1); return { from: y, to: day0 }; }
  if (k === 'mes') return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: tomorrow };
  if (k === 'mes-passado') return { from: new Date(now.getFullYear(), now.getMonth() - 1, 1), to: new Date(now.getFullYear(), now.getMonth(), 1) };
  const from = new Date(day0.getTime()); from.setDate(from.getDate() - (Number(k) - 1));
  return { from, to: tomorrow };
}
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const pct = (n: number | null, digits = 0) => (n === null ? '—' : `${(n * 100).toFixed(digits).replace('.', ',')}%`);
const int = (n: number) => n.toLocaleString('pt-BR');
const brl = (c: number | null, compact = false) => (c === null ? '—' : money(c, 'BRL', compact));
const dayLabel = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Variação contra o período anterior do mesmo tamanho. "lowerIsBetter": reembolso, custo. */
function Delta({ now, before, lowerIsBetter = false }: { now: number | null; before: number | null; lowerIsBetter?: boolean }) {
  if (now === null || before === null || before === 0) return <span className="text-[12px] text-muted">sem comparação</span>;
  const d = (now - before) / Math.abs(before);
  if (Math.abs(d) < 0.005) return <span className="text-[12px] text-muted">igual ao período anterior</span>;
  const good = lowerIsBetter ? d < 0 : d > 0;
  const Icon = d > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[12px] font-semibold ${good ? 'bg-ok-soft text-ok' : 'bg-bad-soft text-bad'}`}>
      <Icon size={13} aria-hidden />{d > 0 ? '+' : '−'}{pct(Math.abs(d))}
      <span className="sr-only">{good ? ' (melhor que o período anterior)' : ' (pior que o período anterior)'}</span>
    </span>
  );
}

function Stat({ label, value, help, icon, delta, foot, tone }: { label: string; value: string; help: string; icon: ReactNode; delta?: ReactNode; foot?: ReactNode; tone?: 'ok' | 'bad' }) {
  return (
    <div className={`flex flex-col gap-2 rounded-[12px] border p-4 ${tone === 'bad' ? 'border-bad/40 bg-bad-soft/40' : tone === 'ok' ? 'border-ok/40 bg-ok-soft/40' : 'border-line bg-surface'}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-muted">{label}</p>
        <span aria-hidden className="flex size-8 items-center justify-center rounded-[8px] bg-surface-2 text-muted">{icon}</span>
      </div>
      <p className={`text-2xl font-semibold tracking-[-0.02em] tabular-nums ${tone === 'bad' ? 'text-bad' : tone === 'ok' ? 'text-ok' : ''}`}>{value}</p>
      <div className="flex flex-wrap items-center gap-2">{delta}{foot ? <span className="text-[12px] text-muted">{foot}</span> : null}</div>
      <p className="text-[12px] leading-snug text-muted">{help}</p>
    </div>
  );
}

/** Barras do faturamento líquido por dia, com o investimento como linha. Tabela escondida para leitores de tela. */
function DailyChart({ days }: { days: Metrics['daily'] }) {
  const max = Math.max(1, ...days.map((d) => Math.max(d.grossCents, d.spendCents)));
  const hasSpend = days.some((d) => d.spendCents > 0);
  const W = 100 / Math.max(days.length, 1);
  const every = Math.ceil(days.length / 10);
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-4 text-[12px] text-muted">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm bg-primary" />Faturamento líquido</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm bg-primary/30" />Reembolsado</span>
        {hasSpend ? <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-3 bg-warn" />Investimento</span> : null}
      </div>
      <div aria-hidden className="relative h-48">
        <div className="absolute inset-0 flex items-end gap-[2px]">
          {days.map((d) => (
            <div key={d.day} className="group relative mx-auto flex h-full max-w-[56px] flex-1 flex-col justify-end" title={`${dayLabel(d.day)}: ${brl(d.netCents)} líquido · ${int(d.sales)} vendas${d.spendCents ? ` · investimento ${brl(d.spendCents)}` : ''}`}>
              <div className="rounded-t-[3px] bg-primary/30" style={{ height: `${((d.grossCents - d.netCents) / max) * 100}%` }} />
              <div className={`${d.grossCents - d.netCents > 0 ? '' : 'rounded-t-[3px]'} bg-primary transition-opacity group-hover:opacity-80`} style={{ height: `${(d.netCents / max) * 100}%`, minHeight: d.netCents > 0 ? 2 : 0 }} />
            </div>
          ))}
        </div>
        {hasSpend ? (
          <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polyline fill="none" stroke="var(--warn)" strokeWidth="2" vectorEffect="non-scaling-stroke"
              points={days.map((d, i) => `${i * W + W / 2},${100 - (d.spendCents / max) * 100}`).join(' ')} />
          </svg>
        ) : null}
      </div>
      <div aria-hidden className="mt-1.5 flex gap-[2px] text-[11px] text-muted">
        {days.map((d, i) => <span key={d.day} className="mx-auto max-w-[56px] flex-1 text-center tabular-nums">{i % every === 0 ? dayLabel(d.day) : ''}</span>)}
      </div>
      <table className="sr-only">
        <caption>Faturamento por dia</caption>
        <thead><tr><th scope="col">Dia</th><th scope="col">Líquido</th><th scope="col">Bruto</th><th scope="col">Vendas</th><th scope="col">Investimento</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.day}><td>{dayLabel(d.day)}</td><td>{brl(d.netCents)}</td><td>{brl(d.grossCents)}</td><td>{d.sales}</td><td>{brl(d.spendCents)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

export function InfoproductDashboard() {
  const { can } = useSession();
  const canClassify = can('products:admin');
  const [range, setRange] = useState('hoje');
  const [productId, setProductId] = useState('');
  const r = useMemo(() => rangeOf(range), [range]);
  const qs = new URLSearchParams({ from: r.from.toISOString(), to: r.to.toISOString(), ...(productId ? { productId } : {}) }).toString();
  const data = useLoad(() => api<Metrics>('GET', `/api/v1/sales-metrics?${qs}`), [qs]);
  const [adsTick, setAdsTick] = useState(0);
  const [saving, setSaving] = useState<string | null>(null);

  async function setRole(id: string, role: Role) {
    setSaving(id);
    try { await api('PUT', `/api/v1/sales-metrics/products/${id}`, { role }); await data.reload(); } finally { setSaving(null); }
  }

  const m = data.data;
  const k = m?.kpis, p = m?.previous;
  const totalOrigin = m ? m.origins.reduce((n, o) => n + o.sales, 0) : 0;
  const composition = m ? (['main', 'order_bump', 'upsell', 'downsell'] as Role[]).map((role) => ({
    role, cents: m.products.filter((x) => x.role === role).reduce((n, x) => n + x.grossCents, 0),
  })).filter((x) => x.cents > 0) : [];
  const compTotal = composition.reduce((n, x) => n + x.cents, 0);
  const unclassified = !!m && m.products.length > 1 && m.products.every((x) => x.role === 'main');
  const netProfit = k ? k.netCents - k.spendCents : 0, grossProfit = k ? k.grossCents - k.spendCents : 0;
  const prevNetProfit = p ? p.netCents - p.spendCents : null;
  const cac = k && k.spendCents > 0 && k.buyers ? Math.round(k.spendCents / k.buyers) : null;
  const prevCac = p && p.spendCents > 0 && p.buyers ? Math.round(p.spendCents / p.buyers) : null;
  const perSale = k && k.spendCents > 0 && k.sales ? Math.round(k.spendCents / k.sales) : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Período" className="inline-flex flex-wrap rounded-[10px] border border-line bg-surface p-1">
          {RANGES.map(([v, label]) => (
            <button key={v} type="button" aria-pressed={range === v} onClick={() => setRange(v)}
              className={`h-8 rounded-[7px] px-3 text-[13px] font-medium ${range === v ? 'bg-primary text-primary-fg' : 'text-muted hover:text-ink'}`}>{label}</button>
          ))}
        </div>
        <MetaRefresh onRefreshed={() => { void data.reload(); setAdsTick((t) => t + 1); }} />
        {m && m.products.length > 1 ? (
          <select aria-label="Produto" value={productId} onChange={(e) => setProductId(e.target.value)} className="h-10 rounded-[8px] border border-line-strong bg-surface px-2.5 text-sm">
            <option value="">Todos os produtos</option>
            {m.products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        ) : null}
      </div>

      {data.error ? <LoadError error={data.error} retry={data.reload} />
        : !m || !k || !p ? <Loading />
        : !m.hasData ? (
          <Empty title="Ainda não chegou nenhuma venda da Greenn"
            action={can('integrations:admin') ? <Link href="/configuracoes/integracoes" className="text-sm font-semibold text-accent underline">Ligar a Greenn (Configurações › API e n8n)</Link> : null}>
            Ligue o aviso de vendas da Greenn. A partir daí, cada venda, reembolso, Pix ou boleto gerado e carrinho abandonado entra aqui sozinho.
          </Empty>
        ) : (
          <>
            {/* Destaque: o que entrou de verdade no caixa. */}
            <section aria-label="Resumo do período" className="grid gap-3 lg:grid-cols-4">
              <div className="relative overflow-hidden rounded-[14px] border border-line bg-surface p-5 lg:col-span-2">
                <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-primary/10 blur-2xl" />
                <p className="text-[13px] font-medium text-muted">Faturamento líquido</p>
                <p className="mt-1 text-4xl font-semibold tracking-[-0.03em] tabular-nums">{brl(k.netCents)}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Delta now={k.netCents} before={p.netCents} />
                  <span className="text-[13px] text-muted">Bruto {brl(k.grossCents)} · reembolsado {brl(k.refundedCents)}</span>
                </div>
                <p className="mt-3 text-[12px] text-muted">O que ficou das vendas do período depois de tirar reembolsos e contestações.</p>
              </div>
              <Stat label="Investimento em anúncios" value={brl(k.spendCents)} icon={<Megaphone size={16} />}
                delta={k.spendCents ? <Delta now={k.spendCents} before={p.spendCents} lowerIsBetter /> : undefined}
                foot={k.spendCents ? `${brl(k.cpaCents)} por pedido` : 'nada lançado no período'}
                help="Quanto foi gasto em anúncios no período (lance no fim da página ou conecte a conta de anúncios)." />
              <Stat label="Lucro líquido" value={brl(netProfit)} icon={<PiggyBank size={16} />} tone={netProfit < 0 ? 'bad' : k.spendCents ? 'ok' : undefined}
                delta={<Delta now={netProfit} before={prevNetProfit} />}
                foot={`Lucro bruto ${brl(grossProfit)}`}
                help="Líquido = faturamento líquido − anúncios. Bruto = faturamento bruto − anúncios. Taxas da Greenn e impostos não entram." />
            </section>

            <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Pedidos" value={int(k.orders)} icon={<ShoppingBag size={16} />} delta={<Delta now={k.orders} before={p.orders} />}
                foot={`${int(k.sales)} vendas · ${int(k.buyers)} compradores`}
                help="Compras do mesmo cliente em até 30 min (produto + order bump + upsell) contam como um pedido." />
              <Stat label="Ticket médio" value={brl(k.avgTicketCents)} icon={<Receipt size={16} />} delta={<Delta now={k.avgTicketCents} before={p.avgTicketCents} />}
                help="Faturamento bruto dividido pelo número de pedidos." />
              {k.spendCents > 0 ? (
                <Stat label="ROAS" value={k.roas === null ? '—' : `${k.roas.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}x`} icon={<CircleDollarSign size={16} />}
                  delta={<Delta now={k.roas} before={p.roas} />} foot={`${brl(k.cpaCents)} de anúncio por pedido`}
                  help="Quantos reais líquidos voltaram para cada real investido em anúncios." />
              ) : (
                <Stat label="ROAS" value="—" icon={<CircleDollarSign size={16} />} foot="sem investimento lançado"
                  help="Lance o investimento em anúncios no fim da página para ver o retorno e o custo por pedido." />
              )}
              <Stat label="Reembolso" value={pct(k.refundRate, 1)} icon={<Undo2 size={16} />} delta={<Delta now={k.refundRate} before={p.refundRate} lowerIsBetter />}
                foot={`${int(k.refunds)} reembolsos · ${int(k.chargebacks)} contestações`} help="Das vendas do período, quantas foram devolvidas ou contestadas no cartão." />
            </section>

            <section aria-label="Ofertas e clientes" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Order bump" value={pct(k.bumpRate)} icon={<PackagePlus size={16} />} delta={<Delta now={k.bumpRate} before={p.bumpRate} />}
                foot={`${int(k.bumpOrders)} de ${int(k.mainOrders)} pedidos`} help="Dos pedidos com o produto principal, quantos levaram o order bump junto." />
              <Stat label="Upsell" value={pct(k.upsellRate)} icon={<Target size={16} />} delta={<Delta now={k.upsellRate} before={p.upsellRate} />}
                foot={`${int(k.upsellOrders)} pedidos`} help="Dos pedidos com o produto principal, quantos compraram o upsell ou downsell." />
              <Stat label="CAC (custo por cliente)" value={cac === null ? '—' : brl(cac)} icon={<Users size={16} />}
                delta={cac !== null ? <Delta now={cac} before={prevCac} lowerIsBetter /> : undefined}
                foot={k.spendCents ? `${brl(perSale)} por venda · ${brl(k.cpaCents)} por pedido · ${int(k.buyers)} clientes` : 'sem investimento lançado'}
                help="Investimento em anúncios dividido pelo número de clientes que compraram no período." />
              <Stat label="Carrinho abandonado" value={int(m.abandoned.total)} icon={<Ban size={16} />}
                foot={`${int(m.abandoned.recovered)} compraram depois (${pct(m.abandoned.rate)})`}
                help="Quem começou a compra e não terminou. Ótimo público para chamar no WhatsApp." />
            </section>

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
              <Panel title="Faturamento por dia" description="Passe o mouse numa barra para ver o dia.">
                <DailyChart days={m.daily} />
              </Panel>
              <Panel title="De onde vêm as vendas" description="Pelo histórico de cada comprador no CRM.">
                <ul className="flex flex-col gap-3">
                  {m.origins.map((o) => {
                    const share = totalOrigin ? o.sales / totalOrigin : 0;
                    return (
                      <li key={o.origin} className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="inline-flex items-center gap-2 font-medium" title={ORIGIN[o.origin]!.help}>
                            <span className="flex size-7 items-center justify-center rounded-[7px] bg-surface-2 text-muted">{ORIGIN[o.origin]!.icon}</span>{ORIGIN[o.origin]!.name}
                          </span>
                          <span className="tabular-nums text-muted">{pct(share)}</span>
                        </div>
                        <span aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-primary" style={{ width: `${share * 100}%` }} /></span>
                        <span className="text-[12px] text-muted">{int(o.sales)} vendas · {brl(o.grossCents)}</span>
                      </li>
                    );
                  })}
                </ul>
              </Panel>
            </div>

            <Panel title="Produtos" description="Diga o papel de cada produto para separar o principal do order bump e do upsell."
              actions={compTotal ? (
                <div className="flex min-w-[220px] flex-col gap-1.5">
                  <span aria-hidden className="flex h-2.5 overflow-hidden rounded-full bg-surface-2">
                    {composition.map((c) => <span key={c.role} style={{ width: `${(c.cents / compTotal) * 100}%`, background: ROLE_COLOR[c.role] }} />)}
                  </span>
                  <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-muted">
                    {composition.map((c) => <span key={c.role} className="inline-flex items-center gap-1"><span aria-hidden className="size-2 rounded-full" style={{ background: ROLE_COLOR[c.role] }} />{ROLE_NAME[c.role]} {pct(c.cents / compTotal)}</span>)}
                  </span>
                </div>
              ) : null}>
              {unclassified && canClassify ? (
                <p className="mb-3 rounded-[8px] bg-info-soft px-3 py-2 text-[13px] text-info">Todos estão como “Produto principal”. Marque qual é order bump e qual é upsell para ver as taxas de aceitação.</p>
              ) : null}
              {!m.products.length ? <p className="text-[13px] text-muted">Nenhuma venda no período.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead><tr className="text-[12px] text-muted">
                      <th scope="col" className="pb-2 text-left font-medium">Produto</th><th scope="col" className="pb-2 text-left font-medium">Papel</th>
                      <th scope="col" className="pb-2 text-right font-medium">Vendas</th><th scope="col" className="pb-2 text-right font-medium">Faturamento</th>
                      <th scope="col" className="pb-2 text-right font-medium">Reembolsos</th>
                    </tr></thead>
                    <tbody>
                      {m.products.map((x) => (
                        <tr key={x.id} className="border-t border-line">
                          <td className="py-2 pr-3"><span className="font-medium">{x.name}</span> <span className="text-[12px] text-muted">#{x.id}</span></td>
                          <td className="py-2 pr-3">
                            {canClassify ? (
                              <select aria-label={`Papel de ${x.name}`} value={x.role} disabled={saving === x.id} onChange={(e) => void setRole(x.id, e.target.value as Role)}
                                className="h-8 rounded-[6px] border border-line-strong bg-surface px-2 text-[13px]">
                                {(Object.keys(ROLE_NAME) as Role[]).map((r2) => <option key={r2} value={r2}>{ROLE_NAME[r2]}</option>)}
                              </select>
                            ) : <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full" style={{ background: ROLE_COLOR[x.role] }} />{ROLE_NAME[x.role]}</span>}
                          </td>
                          <td className="py-2 text-right tabular-nums">{int(x.sales)}</td>
                          <td className="py-2 text-right font-medium tabular-nums">{brl(x.grossCents)}</td>
                          <td className={`py-2 text-right tabular-nums ${x.refunds ? 'text-bad' : 'text-muted'}`}>{int(x.refunds)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="Pagamentos" description="Pedidos gerados (pagos, aguardando ou recusados) e quantos viraram dinheiro.">
                {!m.payments.length ? <p className="text-[13px] text-muted">Nenhum pagamento no período.</p> : (
                  <ul className="flex flex-col gap-3">
                    {m.payments.map((x) => (
                      <li key={x.method} className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="font-medium">{x.label}</span>
                          <span className="tabular-nums"><span className="font-semibold">{pct(x.conversion)}</span> <span className="text-muted">pagos</span></span>
                        </div>
                        <span aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-ok" style={{ width: `${(x.conversion ?? 0) * 100}%` }} /></span>
                        <span className="text-[12px] text-muted">{int(x.paid)} de {int(x.attempts)} · {brl(x.grossCents)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <div className="flex flex-col gap-3">
                {m.campaigns.length ? (
                  <div className="rounded-[12px] border border-line bg-surface p-4">
                    <p className="mb-2 text-[13px] font-medium text-muted">Campanhas (UTM da venda)</p>
                    <ul className="flex flex-col gap-1.5 text-sm">
                      {m.campaigns.map((c, i) => (
                        <li key={i} className="flex justify-between gap-2">
                          <span className="truncate">{c.campaign ?? '(sem campanha)'} <span className="text-muted">· {c.source ?? '—'}</span></span>
                          <span className="shrink-0 tabular-nums">{int(c.sales)} · {brl(c.grossCents, true)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="rounded-[12px] border border-dashed border-line p-4 text-[13px] text-muted">
                    Campanhas (UTM): aparecem aqui quando a Greenn mandar a UTM da venda no aviso.
                  </div>
                )}
              </div>
            </div>

            <AdSpendPanel key={adsTick} from={iso(r.from)} to={iso(new Date(r.to.getTime() - 1))} onChange={() => void data.reload()} syncInHeader />
          </>
        )}
    </div>
  );
}
