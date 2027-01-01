'use client';
import { useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowDownRight, ArrowUpRight, Banknote, Barcode, CalendarDays, CreditCard, Gift, Landmark, Megaphone, MessageCircle, MousePointerClick,
  Percent, Receipt, RotateCcw, ShoppingBag, Sparkles, Target, TrendingUp, Users, Wallet,
} from 'lucide-react';
import { money } from '@/lib/crm';

export type ReportBlock = 'finance' | 'daily' | 'funnel' | 'audience' | 'offers' | 'campaigns';
type Money = { grossCents: number; netCents: number; refundedCents: number; spendCents: number; taxCents: number; feeCents: number; profitCents: number; roi: number | null; roas: number | null; orders: number; sales: number; avgTicketCents: number | null; cpaCents: number | null };
export type ReportFunnel = 'sales' | 'leads' | 'whatsapp';
type Group = { campaigns: number; spendCents: number; impressions: number; clicks: number; landingPageViews: number; checkouts: number; leads: number; conversations: number; crmLeads: number; sales: number; revenueCents: number };
type FunnelNums = { sales: Group; leads: Group; whatsapp: Group; orders: number; newContacts: number };
type Aud = { value: string; spendCents: number; impressions: number; clicks: number; purchases: number; purchaseCents: number };
export type ClientReport = {
  title: string; company: string; logoUrl: string | null;
  /** Cores da marca da empresa (as mesmas do CRM). */
  brand?: { primary: string; primaryForeground: string; accent: string } | null;
  period: { from: string; to: string; previousFrom: string; previousTo: string; timezone: string };
  lastSyncAt: string | null;
  blocks: Record<ReportBlock, boolean>;
  finance: { now: Money; previous: Money; taxPercent: number; feePercent: number; feeFixedCents?: number; feeFixedPer?: 'payment' | 'sale' } | null;
  daily: { day: string; grossCents: number; spendCents: number; sales: number; profitCents: number }[] | null;
  funnel: { show: ReportFunnel[]; now: FunnelNums; previous: FunnelNums } | null;
  audience: { age: Aud[]; gender: Aud[]; weekdays: { weekday: number; sales: number; grossCents: number }[] } | null;
  offers: {
    orders: number; mainOrders: number; bumpRate: number | null; upsellRate: number | null; refundRate: number | null; refundedCents: number;
    bumps: { name: string; sales: number; grossCents: number; rate: number | null }[];
    payments: { label: string; paid: number; grossCents: number }[];
  } | null;
  campaigns: {
    rows: { name: string; spendCents: number; clicks: number; landingPageViews: number; sales: number; bumps: number; revenueCents: number; metaPurchases: number; metaPurchaseCents: number; roas: number | null; cpaCents: number | null; leads: number; conversations: number; crmLeads: number; funnel: ReportFunnel }[];
    unattributed: { sales: number; bumps: number; revenueCents: number };
    totals: { sales: number; bumps: number; revenueCents: number; spendCents: number; clicks: number; metaPurchases: number; metaPurchaseCents: number; leads: number; conversations: number; crmLeads: number };
  } | null;
};

/** Cores do painel: superfície escura própria (fica igual no CRM e no link). Paleta validada para daltonismo nessa superfície. */
const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef'];
const ROOT: CSSProperties = {
  ['--r-bg' as string]: '#0a1122', ['--r-card' as string]: '#111a2e', ['--r-card2' as string]: '#16213a', ['--r-line' as string]: '#24314f',
  ['--r-ink' as string]: '#eef2fb', ['--r-muted' as string]: '#9aa7c4', ['--r-good' as string]: '#34d399', ['--r-bad' as string]: '#fb7185',
  ['--r-accent' as string]: '#338ced', ['--r-accent2' as string]: '#9887ef',
  ['--r-brand' as string]: '#338ced', ['--r-brand-fg' as string]: '#ffffff',
};
const HEXRE = /^#[0-9a-fA-F]{6}$/;
/** Painel na cor da empresa: destaques, botões e funis usam a paleta escolhida na identidade visual. */
function rootStyle(brand: ClientReport['brand']): CSSProperties {
  if (!brand || !HEXRE.test(brand.primary)) return ROOT;
  const accent = HEXRE.test(brand.accent) ? brand.accent : brand.primary;
  return { ...ROOT, ['--r-brand' as string]: brand.primary, ['--r-brand-fg' as string]: HEXRE.test(brand.primaryForeground) ? brand.primaryForeground : '#ffffff',
    ['--r-accent' as string]: accent, ['--r-accent2' as string]: accent };
}
/** Fundo da marca: a cor da empresa escurecendo levemente. */
const BRAND_FILL = 'linear-gradient(135deg, var(--r-brand), color-mix(in srgb, var(--r-brand) 72%, #000))';
const int = (n: number) => n.toLocaleString('pt-BR');
const brl = (c: number | null, compact = false) => (c === null ? '—' : money(c, 'BRL', compact));
const pct = (n: number | null, d = 1) => (n === null || !Number.isFinite(n) ? '—' : `${(n * 100).toFixed(d).replace('.', ',')}%`);
const div = (a: number, b: number) => (b > 0 ? a / b : null);
const x2 = (n: number | null) => (n === null ? '—' : `${n.toFixed(2).replace('.', ',')}x`);
const dayLabel = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const fullDate = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

function Delta({ now, before, lowerIsBetter = false }: { now: number | null; before: number | null; lowerIsBetter?: boolean }) {
  if (now === null || before === null || before === 0) return null;
  const d = (now - before) / Math.abs(before);
  if (Math.abs(d) < 0.005) return <span className="text-[11px] text-[var(--r-muted)]">= anterior</span>;
  const good = lowerIsBetter ? d < 0 : d > 0;
  const Icon = d > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${good ? 'text-[var(--r-good)]' : 'text-[var(--r-bad)]'}`}
      title="Comparado ao período anterior do mesmo tamanho">
      <Icon size={13} aria-hidden />{pct(Math.abs(d), 1)}<span className="sr-only">{d > 0 ? ' a mais' : ' a menos'} que o período anterior</span>
    </span>
  );
}

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[18px] border border-[var(--r-line)] bg-[var(--r-card)] shadow-[0_1px_0_rgba(255,255,255,0.04)_inset,0_12px_32px_-18px_rgba(0,0,0,0.8)] ${className}`}>{children}</div>;
}
function Section({ title, icon, children, note }: { title: string; icon: ReactNode; children: ReactNode; note?: string }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-1">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em] text-[var(--r-ink)]">
          <span aria-hidden className="flex size-7 items-center justify-center rounded-[8px] bg-[var(--r-card2)] text-[var(--r-accent)]">{icon}</span>{title}
        </h2>
        {note ? <p className="text-right text-[11px] text-[var(--r-muted)]">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, icon, delta, hint }: { label: string; value: string; icon: ReactNode; delta?: ReactNode; hint?: string }) {
  return (
    <Card className="flex min-w-0 flex-col gap-1.5 p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="line-clamp-2 min-h-[2.5em] text-[11px] font-medium uppercase leading-[1.25] tracking-[0.04em] text-[var(--r-muted)] sm:text-[12px]" title={hint ?? label}>{label}</p>
        <span aria-hidden className="mt-px shrink-0 text-[var(--r-accent)]">{icon}</span>
      </div>
      <p className="break-words text-[clamp(18px,5.4vw,24px)] font-semibold leading-tight tabular-nums tracking-[-0.02em] text-[var(--r-ink)]">{value}</p>
      <div className="min-h-4">{delta}</div>
    </Card>
  );
}

/** Lucro em destaque, com o ROI num anel. Ocupa a largura toda no celular. */
function ProfitHero({ f }: { f: NonNullable<ClientReport['finance']> }) {
  const n = f.now, roi = n.roi;
  const ring = roi === null ? 0 : Math.max(0, Math.min(1, roi / 3));
  const C = 2 * Math.PI * 34;
  return (
    <Card className="relative col-span-2 overflow-hidden p-4 sm:p-5">
      <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full" style={{ background: 'radial-gradient(closest-side, color-mix(in srgb, var(--r-brand) 38%, transparent), transparent)' }} />
      <div aria-hidden className="pointer-events-none absolute -bottom-28 left-10 size-72 rounded-full" style={{ background: 'radial-gradient(closest-side, color-mix(in srgb, var(--r-accent) 22%, transparent), transparent)' }} />
      <div className="relative flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--r-muted)] sm:text-[12px]">Lucro no período</p>
          <p className={`mt-1 break-words text-[clamp(26px,8vw,40px)] font-semibold leading-tight tabular-nums tracking-[-0.03em] ${n.profitCents < 0 ? 'text-[var(--r-bad)]' : 'text-[var(--r-ink)]'}`}>{brl(n.profitCents)}</p>
          <div className="mt-1"><Delta now={n.profitCents} before={f.previous.profitCents} /></div>
        </div>
        <div className="relative size-[76px] shrink-0 sm:size-[92px]" role="img" aria-label={`ROI ${pct(roi, 0)}`}>
          <svg viewBox="0 0 80 80" className="size-full -rotate-90">
            <circle cx="40" cy="40" r="34" fill="none" stroke="var(--r-line)" strokeWidth="7" />
            <circle cx="40" cy="40" r="34" fill="none" stroke="url(#roiGrad)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${C * ring} ${C}`} />
            <defs><linearGradient id="roiGrad" x1="0" x2="1"><stop offset="0" stopColor="var(--r-brand)" /><stop offset="1" stopColor="var(--r-accent)" /></linearGradient></defs>
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[10px] font-medium uppercase text-[var(--r-muted)]">ROI</span>
            <span className="text-[14px] font-semibold tabular-nums text-[var(--r-ink)] sm:text-[15px]">{pct(roi, 0)}</span>
          </div>
        </div>
      </div>
      <p className="relative mt-3 border-t border-[var(--r-line)] pt-2.5 text-[11px] leading-snug text-[var(--r-muted)]">Faturamento líquido − anúncios − impostos − taxas</p>
    </Card>
  );
}

function Finance({ f }: { f: NonNullable<ClientReport['finance']> }) {
  const n = f.now, p = f.previous;
  return (
    <Section title="Resultado financeiro" icon={<Wallet size={15} />}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <ProfitHero f={f} />
        <Stat label="Faturamento" value={brl(n.grossCents)} icon={<Banknote size={16} />} delta={<Delta now={n.grossCents} before={p.grossCents} />} />
        <Stat label="Investimento" value={brl(n.spendCents)} icon={<Megaphone size={16} />} delta={<Delta now={n.spendCents} before={p.spendCents} lowerIsBetter />} />
        <Stat label={`Impostos (${String(f.taxPercent).replace('.', ',')}%)`} value={brl(n.taxCents)} icon={<Landmark size={16} />} />
        <Stat label={`Taxas da plataforma (${String(f.feePercent).replace('.', ',')}%${f.feeFixedCents ? ` + ${brl(f.feeFixedCents)}` : ''})`}
          hint={f.feeFixedCents ? `${String(f.feePercent).replace('.', ',')}% do faturamento + ${brl(f.feeFixedCents)} por ${f.feeFixedPer === 'sale' ? 'produto vendido' : 'pagamento aprovado'}` : undefined} value={brl(n.feeCents)} icon={<Receipt size={16} />} />
        <Stat label="ROAS" value={x2(n.roas)} icon={<TrendingUp size={16} />} hint="Faturamento líquido ÷ investimento" delta={<Delta now={n.roas} before={p.roas} />} />
        <Stat label="Custo por venda" value={brl(n.cpaCents)} icon={<Target size={16} />} delta={<Delta now={n.cpaCents} before={p.cpaCents} lowerIsBetter />} />
        <Stat label="Ticket médio" value={brl(n.avgTicketCents)} icon={<ShoppingBag size={16} />} delta={<Delta now={n.avgTicketCents} before={p.avgTicketCents} />} />
        <Stat label="Pedidos" value={int(n.orders)} icon={<Sparkles size={16} />} delta={<Delta now={n.orders} before={p.orders} />} />
      </div>
    </Section>
  );
}

/** Faturamento (barras) e investimento (linha) por dia, na mesma escala em R$. */
function Daily({ days }: { days: NonNullable<ClientReport['daily']> }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => Math.max(d.grossCents, d.spendCents)));
  const W = 100 / Math.max(days.length, 1);
  const line = days.map((d, i) => `${i ? 'L' : 'M'}${(i + 0.5) * W},${100 - (d.spendCents / max) * 100}`).join(' ');
  const h = hover !== null ? days[hover] : null;
  const ticks = days.length > 14 ? Math.ceil(days.length / 7) : 1;
  return (
    <Section title="Faturamento x investimento por dia" icon={<CalendarDays size={15} />}>
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center gap-4 text-[12px] text-[var(--r-muted)]">
          <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: SERIES[0] }} />Faturamento</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-4 rounded" style={{ background: SERIES[1] }} />Investimento</span>
          <span className="ml-auto min-h-5 text-[var(--r-ink)]" aria-live="polite">
            {h ? <>{fullDate(h.day)} · <b>{brl(h.grossCents)}</b> faturado · <b>{brl(h.spendCents)}</b> investido · lucro <b>{brl(h.profitCents)}</b></> : 'Passe o mouse ou toque num dia'}
          </span>
        </div>
        <div className="relative h-[200px] sm:h-[240px]" onMouseLeave={() => setHover(null)}>
          {[0.25, 0.5, 0.75].map((g) => <div key={g} aria-hidden className="absolute inset-x-0 border-t border-dashed border-[var(--r-line)]" style={{ top: `${g * 100}%` }} />)}
          <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" role="img"
            aria-label={`Faturamento e investimento de ${days.length} dias`}>
            {days.map((d, i) => {
              const hh = (d.grossCents / max) * 100;
              return <rect key={d.day} x={i * W + W * 0.18} y={100 - hh} width={W * 0.64} height={hh} rx={0.6} fill={SERIES[0]} opacity={hover === null || hover === i ? 1 : 0.45} />;
            })}
            <path d={line} fill="none" stroke={SERIES[1]} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
          <div className="absolute inset-0 flex">
            {days.map((d, i) => (
              <button key={d.day} type="button" className="h-full flex-1 focus-visible:outline-2 focus-visible:outline-[var(--r-accent)]"
                aria-label={`${fullDate(d.day)}: ${brl(d.grossCents)} faturado, ${brl(d.spendCents)} investido`}
                onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => setHover(i)} />
            ))}
          </div>
        </div>
        <div className="mt-2 flex text-[10px] text-[var(--r-muted)]">
          {days.map((d, i) => <span key={d.day} className="flex-1 text-center">{i % ticks === 0 ? dayLabel(d.day) : ''}</span>)}
        </div>
      </Card>
    </Section>
  );
}

const FUNNEL_INFO: Record<ReportFunnel, { title: string; result: string; icon: ReactNode }> = {
  sales: { title: 'Venda no site', result: 'venda', icon: <ShoppingBag size={15} /> },
  leads: { title: 'Cadastro (lead) na página', result: 'cadastro', icon: <Users size={15} /> },
  whatsapp: { title: 'Conversa no WhatsApp', result: 'conversa', icon: <MessageCircle size={15} /> },
};

/** Um funil (afunilando de verdade), só com as campanhas daquele objetivo. */
function OneFunnel({ kind, n, p, orders, prevOrders, newContacts, prevNewContacts }: {
  kind: ReportFunnel; n: Group; p: Group; orders: number; prevOrders: number; newContacts: number; prevNewContacts: number;
}) {
  const info = FUNNEL_INFO[kind];
  const steps: [string, number, number][] = kind === 'sales'
    ? [['Impressões', n.impressions, p.impressions], ['Cliques no link', n.clicks, p.clicks], ['Visualizações da página', n.landingPageViews, p.landingPageViews], ['Checkouts iniciados', n.checkouts, p.checkouts], ['Vendas', orders, prevOrders]]
    : kind === 'leads'
      ? [['Impressões', n.impressions, p.impressions], ['Cliques no link', n.clicks, p.clicks], ['Visualizações da página', n.landingPageViews, p.landingPageViews], ['Cadastros', n.leads, p.leads]]
      : [['Impressões', n.impressions, p.impressions], ['Cliques', n.clicks, p.clicks], ['Conversas iniciadas', n.conversations, p.conversations], ['Leads no CRM', n.crmLeads, p.crmLeads]];
  const results = kind === 'sales' ? orders : kind === 'leads' ? n.leads : n.conversations;
  const prevResults = kind === 'sales' ? prevOrders : kind === 'leads' ? p.leads : p.conversations;
  const cost = results ? Math.round(n.spendCents / results) : null;
  const prevCost = prevResults ? Math.round(p.spendCents / prevResults) : null;
  const side: [string, string, ReactNode][] = [
    ['Investimento', brl(n.spendCents), <Delta key="i" now={n.spendCents} before={p.spendCents} lowerIsBetter />],
    [`Custo por ${info.result}`, brl(cost), <Delta key="c" now={cost} before={prevCost} lowerIsBetter />],
    ['CTR', pct(div(n.clicks, n.impressions), 2), <Delta key="t" now={div(n.clicks, n.impressions)} before={div(p.clicks, p.impressions)} />],
    ['Custo por clique', brl(n.clicks ? Math.round(n.spendCents / n.clicks) : null), <Delta key="k" now={div(n.spendCents, n.clicks)} before={div(p.spendCents, p.clicks)} lowerIsBetter />],
    ...(kind !== 'whatsapp' ? [['Custo por visita à página', brl(n.landingPageViews ? Math.round(n.spendCents / n.landingPageViews) : null),
      <Delta key="vp" now={div(n.spendCents, n.landingPageViews)} before={div(p.spendCents, p.landingPageViews)} lowerIsBetter />] as [string, string, ReactNode]] : []),
    ...(kind === 'leads' ? [
      ['Leads novos no CRM', int(newContacts), <Delta key="l" now={newContacts} before={prevNewContacts} />] as [string, string, ReactNode],
      ['Custo por lead no CRM', brl(newContacts ? Math.round(n.spendCents / newContacts) : null),
        <Delta key="cl" now={div(n.spendCents, newContacts)} before={div(p.spendCents, prevNewContacts)} lowerIsBetter />] as [string, string, ReactNode],
    ] : []),
    ...(kind === 'whatsapp' ? [['Custo por lead no CRM', brl(n.crmLeads ? Math.round(n.spendCents / n.crmLeads) : null),
      <Delta key="cw" now={div(n.spendCents, n.crmLeads)} before={div(p.spendCents, p.crmLeads)} lowerIsBetter />] as [string, string, ReactNode]] : []),
    ...(kind === 'sales' ? [['Checkout → venda', pct(div(orders, n.checkouts)), <Delta key="v" now={div(orders, n.checkouts)} before={div(prevOrders, p.checkouts)} />] as [string, string, ReactNode]] : []),
  ];
  return (
    <div className="flex flex-col gap-3">
      <h3 className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-[var(--r-ink)]">
        <span aria-hidden className="text-[var(--r-accent)]">{info.icon}</span>{info.title}
        <span className="text-[12px] font-normal text-[var(--r-muted)]">{n.campaigns ? `${int(n.campaigns)} campanha(s)` : 'nenhuma campanha com esse objetivo no período'}</span>
      </h3>
      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-4 sm:p-5">
          <ol className="flex flex-col items-center gap-1.5">
            {steps.map(([label, v, pv], i) => {
              const prev = i ? steps[i - 1]![1] : null;
              return (
                <li key={label} className="flex w-full flex-col items-center">
                  {prev !== null ? <span className="my-0.5 text-[11px] text-[var(--r-muted)]">↓ {pct(div(v, prev))} passaram</span> : null}
                  <div className="flex min-w-[9.5rem] items-center justify-between gap-2 rounded-[12px] px-3.5 py-2.5 text-[var(--r-brand-fg)] sm:px-4"
                    style={{ width: `${100 - i * (44 / Math.max(steps.length - 1, 1))}%`, background: `linear-gradient(90deg, var(--r-brand), color-mix(in srgb, var(--r-brand) ${78 - i * 6}%, #000))` }}>
                    <span className="truncate text-[12px] font-medium sm:text-[13px]">{label}</span>
                    <b className="text-[15px] tabular-nums sm:text-[17px]" title={pv ? `Período anterior: ${int(pv)}` : undefined}>{int(v)}</b>
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
        <div className="grid grid-cols-2 content-start gap-3">
          {side.map(([label, value, delta]) => (
            <Card key={label} className="flex flex-col gap-1 p-3.5">
              <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--r-muted)]">{label}</p>
              <p className="text-[18px] font-semibold tabular-nums text-[var(--r-ink)]">{value}</p>
              <div className="min-h-4">{delta}</div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Servidor ainda na versão anterior (um funil só): vira o funil de venda. */
function asGroups(x: unknown): FunnelNums {
  const o = (x ?? {}) as Partial<FunnelNums> & Record<string, number>;
  if (o.sales && typeof o.sales === 'object') return o as FunnelNums;
  const g: Group = { campaigns: 1, spendCents: o.spendCents ?? 0, impressions: o.impressions ?? 0, clicks: o.clicks ?? 0, landingPageViews: o.landingPageViews ?? 0,
    checkouts: o.checkouts ?? 0, leads: 0, conversations: o.conversations ?? 0, crmLeads: 0, sales: o.orders ?? 0, revenueCents: 0 };
  const empty: Group = { ...g, campaigns: 0, spendCents: 0, impressions: 0, clicks: 0, landingPageViews: 0, checkouts: 0, conversations: 0, sales: 0 };
  return { sales: g, leads: empty, whatsapp: empty, orders: o.orders ?? 0, newContacts: 0 };
}

function Funnel({ f: raw }: { f: NonNullable<ClientReport['funnel']> }) {
  const f = { show: Array.isArray(raw.show) ? raw.show : [], now: asGroups(raw.now), previous: asGroups(raw.previous) };
  const show = f.show.length ? f.show : (['sales'] as ReportFunnel[]);
  return (
    <Section title={show.length > 1 ? 'Funis das campanhas' : 'Funil das campanhas'} icon={<MousePointerClick size={15} />}>
      <div className="flex flex-col gap-6">
        {show.map((k) => (
          <OneFunnel key={k} kind={k} n={f.now[k]} p={f.previous[k]} orders={f.now.orders} prevOrders={f.previous.orders}
            newContacts={f.now.newContacts} prevNewContacts={f.previous.newContacts} />
        ))}
      </div>
    </Section>
  );
}

/** Rosca com legenda que é também a tabela (rótulo, valor e %). */
function Donut({ title, items, unit }: { title: string; items: { label: string; value: number }[]; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = items.reduce((n, x) => n + x.value, 0);
  const R = 42, C = 2 * Math.PI * R;
  let acc = 0;
  const h = hover !== null ? items[hover] : null;
  return (
    <Card className="flex flex-col gap-3 p-4">
      <h3 className="text-[13px] font-semibold text-[var(--r-ink)]">{title}</h3>
      {!total ? <p className="py-8 text-center text-[13px] text-[var(--r-muted)]">Sem dados no período.</p> : (
        <div className="flex items-center gap-4">
          <div className="relative size-[132px] shrink-0">
            <svg viewBox="0 0 100 100" className="size-full -rotate-90" role="img" aria-label={`${title}: ${items.map((x) => `${x.label} ${pct(x.value / total, 0)}`).join(', ')}`}>
              {items.map((x, i) => {
                const len = (x.value / total) * C;
                const gap = items.length > 1 ? Math.min(1.5, len / 3) : 0;
                const el = <circle key={x.label} cx="50" cy="50" r={R} fill="none" stroke={SERIES[i % SERIES.length]} strokeWidth={hover === i ? 15 : 12}
                  strokeDasharray={`${Math.max(len - gap, 0)} ${C}`} strokeDashoffset={-acc} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />;
                acc += len;
                return el;
              })}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[17px] font-semibold tabular-nums text-[var(--r-ink)]">{h ? pct(h.value / total, 0) : int(total)}</span>
              <span className="max-w-[80px] truncate text-[10px] text-[var(--r-muted)]">{h ? h.label : unit}</span>
            </div>
          </div>
          <ul className="flex min-w-0 flex-1 flex-col gap-1">
            {items.map((x, i) => (
              <li key={x.label} className="flex items-center gap-2 text-[12px]" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: SERIES[i % SERIES.length] }} />
                <span className="min-w-0 flex-1 truncate text-[var(--r-ink)]">{x.label}</span>
                <span className="tabular-nums text-[var(--r-muted)]">{int(x.value)}</span>
                <span className="w-10 text-right font-semibold tabular-nums text-[var(--r-ink)]">{pct(x.value / total, 0)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

const GENDER: Record<string, string> = { female: 'Mulheres', male: 'Homens', unknown: 'Não informado' };
const WEEKDAY = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

function Audience({ a }: { a: NonNullable<ClientReport['audience']> }) {
  const usePurchases = a.age.some((x) => x.purchases > 0);
  const metric = (x: Aud) => (usePurchases ? x.purchases : x.clicks);
  const unit = usePurchases ? 'compras (Meta)' : 'cliques';
  const age = a.age.map((x) => ({ label: x.value === 'Unknown' ? 'Não informado' : `${x.value} anos`, value: metric(x) })).filter((x) => x.value > 0);
  const gender = a.gender.map((x) => ({ label: GENDER[x.value] ?? x.value, value: metric(x) })).filter((x) => x.value > 0);
  const week = a.weekdays.map((w) => ({ label: WEEKDAY[w.weekday] ?? String(w.weekday), value: w.sales })).filter((x) => x.value > 0);
  return (
    <Section title="Quem compra" icon={<Users size={15} />} note={usePurchases ? 'Idade e gênero: compras contadas pela Meta' : 'Idade e gênero: cliques no anúncio'}>
      <div className="grid gap-3 md:grid-cols-3">
        <Donut title="Faixa de idade" items={age} unit={unit} />
        <Donut title="Gênero" items={gender} unit={unit} />
        <Donut title="Vendas por dia da semana" items={week} unit="vendas" />
      </div>
    </Section>
  );
}

const PAY_ICON = (label: string) => (/pix/i.test(label) ? <Sparkles size={16} /> : /cart/i.test(label) ? <CreditCard size={16} /> : /boleto/i.test(label) ? <Barcode size={16} /> : <Wallet size={16} />);

function Offers({ o }: { o: NonNullable<ClientReport['offers']> }) {
  return (
    <Section title="Ofertas e pagamentos" icon={<Gift size={15} />}>
      <div className="grid gap-3 lg:grid-cols-[1fr_1fr]">
        <Card className="p-4">
          <h3 className="mb-3 text-[13px] font-semibold text-[var(--r-ink)]">Order bumps</h3>
          {o.bumps.length ? (
            <ul className="flex flex-col gap-3">
              {o.bumps.map((b) => (
                <li key={b.name}>
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
                    <span className="truncate text-[var(--r-ink)]">{b.name}</span>
                    <span className="shrink-0 tabular-nums text-[var(--r-muted)]"><b className="text-[var(--r-ink)]">{pct(b.rate)}</b> · {int(b.sales)} · {brl(b.grossCents)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--r-card2)]"><div className="h-2 rounded-full" style={{ width: `${Math.min(100, (b.rate ?? 0) * 100)}%`, background: `linear-gradient(90deg, ${SERIES[2]}, ${SERIES[0]})` }} /></div>
                </li>
              ))}
            </ul>
          ) : <p className="text-[13px] text-[var(--r-muted)]">Nenhum order bump vendido no período.</p>}
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[var(--r-line)] pt-3 text-[12px]">
            <p className="text-[var(--r-muted)]">Pedidos com bump <b className="block text-[16px] text-[var(--r-ink)]">{pct(o.bumpRate)}</b></p>
            <p className="text-[var(--r-muted)]">Pedidos com upsell <b className="block text-[16px] text-[var(--r-ink)]">{pct(o.upsellRate)}</b></p>
          </div>
        </Card>
        <div className="grid grid-cols-2 gap-3">
          {o.payments.slice(0, 3).map((p) => (
            <Stat key={p.label} label={`Vendas no ${p.label}`} value={int(p.paid)} icon={PAY_ICON(p.label)} delta={<span className="text-[11px] text-[var(--r-muted)]">{brl(p.grossCents)}</span>} />
          ))}
          <Stat label="Reembolsos" value={pct(o.refundRate)} icon={<RotateCcw size={16} />} delta={<span className="text-[11px] text-[var(--r-muted)]">{brl(o.refundedCents)} devolvidos</span>} />
        </div>
      </div>
    </Section>
  );
}

const RESULT_LABEL: Record<ReportFunnel, [string, string]> = { sales: ['venda', 'vendas'], leads: ['cadastro', 'cadastros'], whatsapp: ['conversa', 'conversas'] };

function Campaigns({ c, funnels }: { c: NonNullable<ClientReport['campaigns']>; funnels: ReportFunnel[] }) {
  const sales = funnels.includes('sales');
  if (!Array.isArray(c?.rows)) return null;
  if (!c.rows.length && !(sales && c.unattributed.sales)) return null;
  const t = c.totals;
  const share = t.sales ? (t.sales - c.unattributed.sales) / t.sales : null;
  const resultOf = (r: { funnel: ReportFunnel; sales: number; leads: number; conversations: number }) => (r.funnel === 'whatsapp' ? r.conversations ?? 0 : r.funnel === 'leads' ? r.leads ?? 0 : r.sales);
  const resultText = (r: { funnel: ReportFunnel; sales: number; leads: number; conversations: number }) => {
    const n = resultOf(r); const [one, many] = RESULT_LABEL[r.funnel] ?? RESULT_LABEL.sales; return `${int(n)} ${n === 1 ? one : many}`;
  };
  const head = ['Campanha', 'Objetivo', 'Investimento', 'Cliques', 'Resultado', 'Custo por resultado', ...(sales ? ['Faturamento', 'ROAS'] : [])];
  type Line = { key: string; name: string; muted?: boolean; total?: boolean; v: string[] };
  const lines: Line[] = c.rows.map((r, i) => ({
    key: `r${i}`, name: r.name,
    v: [(FUNNEL_INFO[r.funnel] ?? FUNNEL_INFO.sales).title, brl(r.spendCents), int(r.clicks), resultText(r), brl(resultOf(r) ? Math.round(r.spendCents / resultOf(r)) : null),
      ...(sales ? [r.funnel === 'sales' || r.revenueCents ? brl(r.revenueCents) : '—', r.revenueCents && r.spendCents ? x2(r.revenueCents / r.spendCents) : '—'] : [])],
  }));
  if (sales && (c.unattributed.sales || c.unattributed.bumps)) {
    lines.push({ key: 'none', name: 'Vendas sem anúncio identificado', muted: true,
      v: ['—', '—', '—', `${int(c.unattributed.sales)} vendas${c.unattributed.bumps ? ` + ${int(c.unattributed.bumps)} bump` : ''}`, '—', brl(c.unattributed.revenueCents), '—'] });
  }
  lines.push({ key: 'total', name: 'Total', total: true,
    v: ['', brl(t.spendCents), int(t.clicks), [funnels.includes('leads') ? `${int(t.leads)} cadastros` : '', funnels.includes('whatsapp') ? `${int(t.conversations)} conversas` : '', sales ? `${int(t.sales)} vendas` : ''].filter(Boolean).join(' · '),
      '—', ...(sales ? [brl(t.revenueCents), t.spendCents ? x2(t.revenueCents / t.spendCents) : '—'] : [])] });
  return (
    <Section title="Campanhas" icon={<Percent size={15} />} note={sales && share !== null ? `${pct(share, 0)} das vendas com anúncio identificado` : undefined}>
      <Card className="overflow-hidden">
        <div className="hidden overflow-x-auto md:block" tabIndex={0} role="region" aria-label="Tabela de campanhas">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-[var(--r-line)] text-left text-[11px] uppercase tracking-[0.04em] text-[var(--r-muted)]">
                {head.map((h, i) => <th key={h} className={`px-4 py-3 font-medium ${i > 1 ? 'text-right' : ''}`}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.key} className={`border-b border-[var(--r-line)]/60 last:border-0 ${l.total ? 'bg-[var(--r-card2)] font-semibold' : ''}`}>
                  <td className={`max-w-[300px] truncate px-4 py-3 ${l.muted ? 'italic text-[var(--r-muted)]' : 'font-medium text-[var(--r-ink)]'}`}>{l.name}</td>
                  {l.v.map((v, i) => <td key={i} className={`whitespace-nowrap px-4 py-3 ${i ? 'text-right tabular-nums' : ''} ${l.muted || !i ? 'text-[var(--r-muted)]' : 'text-[var(--r-ink)]'}`}>{v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="divide-y divide-[var(--r-line)] md:hidden">
          {lines.map((l) => (
            <li key={l.key} className={`p-4 ${l.total ? 'bg-[var(--r-card2)]' : ''}`}>
              <p className={`mb-2 font-medium ${l.muted ? 'italic text-[var(--r-muted)]' : 'text-[var(--r-ink)]'}`}>{l.name}</p>
              <dl className="grid grid-cols-2 gap-2 text-[12px]">
                {head.slice(1).map((k, i) => (
                  <div key={k}><dt className="text-[var(--r-muted)]">{k}</dt><dd className="font-semibold tabular-nums text-[var(--r-ink)]">{l.v[i] || '—'}</dd></div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
        <p className="border-t border-[var(--r-line)] px-4 py-3 text-[11px] text-[var(--r-muted)]">
          <b className="text-[var(--r-ink)]">Resultado</b>: o que cada campanha busca — conversas iniciadas no WhatsApp, cadastros na página (contados pela Meta) ou vendas reais da plataforma ligadas ao anúncio.
        </p>
      </Card>
    </Section>
  );
}

/**
 * Painel de resultados para o cliente (expert). O mesmo visual no CRM e no link público.
 * "header" recebe os filtros de período (e, no CRM, as ações do gestor).
 */
export function ClientReportView({ data, header, hidden }: { data: ClientReport; header?: ReactNode; hidden?: Partial<Record<ReportBlock, boolean>> }) {
  const show = (b: ReportBlock) => data[b] !== null && !hidden?.[b];
  const sync = data.lastSyncAt ? new Date(data.lastSyncAt) : null;
  return (
    <div style={{ ...rootStyle(data.brand ?? null), backgroundImage: 'radial-gradient(1200px 500px at 10% -10%, color-mix(in srgb, var(--r-brand) 20%, transparent), transparent), radial-gradient(900px 400px at 100% 0%, color-mix(in srgb, var(--r-accent) 14%, transparent), transparent)' }}
      className="rounded-[24px] bg-[var(--r-bg)] p-3.5 text-[var(--r-ink)] sm:p-6">
      <header className="mb-5 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          {data.logoUrl ? <img src={data.logoUrl} alt="" className="h-10 w-auto max-w-[140px] rounded-[8px] object-contain" /> : (
            <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-[12px] text-[15px] font-bold text-[var(--r-brand-fg)]" style={{ background: BRAND_FILL }}>{data.company.slice(0, 1).toUpperCase()}</span>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-[19px] font-semibold tracking-[-0.02em] sm:text-[22px]">{data.title}</h1>
            <p className="truncate text-[12px] text-[var(--r-muted)]">
              {data.company} · {fullDate(data.period.from)}{data.period.to !== data.period.from ? ` a ${fullDate(data.period.to)}` : ''}
              {sync ? ` · anúncios atualizados ${sync.toLocaleDateString('pt-BR')} às ${sync.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}
            </p>
          </div>
        </div>
        {header}
      </header>
      <div className="flex flex-col gap-7">
        {show('finance') ? <Finance f={data.finance!} /> : null}
        {show('daily') && data.daily!.length > 1 ? <Daily days={data.daily!} /> : null}
        {show('funnel') ? <Funnel f={data.funnel!} /> : null}
        {show('offers') ? <Offers o={data.offers!} /> : null}
        {show('audience') ? <Audience a={data.audience!} /> : null}
        {show('campaigns') ? <Campaigns c={data.campaigns!} funnels={Array.isArray(data.funnel?.show) && data.funnel!.show.length ? data.funnel!.show : ['sales']} /> : null}
      </div>
      <p className="mt-6 text-center text-[11px] text-[var(--r-muted)]">Setas comparam com o período anterior do mesmo tamanho. Vendas e faturamento vêm da plataforma de vendas; impressões, cliques e público, da Meta.</p>
    </div>
  );
}

/** Filtro de período no estilo do painel (pílulas). */
export function ReportPeriods({ value, onChange, options }: { value: string; onChange: (k: string) => void; options: readonly (readonly [string, string])[] }) {
  return (
    <div role="group" aria-label="Período" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      {options.map(([k, label]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          style={value === k ? { background: BRAND_FILL } : undefined}
          className={`h-9 shrink-0 rounded-full px-3.5 text-[13px] font-medium transition ${value === k ? 'text-[var(--r-brand-fg)] shadow-[0_6px_18px_-8px_rgba(0,0,0,0.8)]' : 'border border-[var(--r-line)] bg-[var(--r-card)] text-[var(--r-muted)] hover:text-[var(--r-ink)]'}`}>{label}</button>
      ))}
    </div>
  );
}
