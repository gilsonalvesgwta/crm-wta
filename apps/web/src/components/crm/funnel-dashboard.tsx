'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronRight, Columns3, MessageCircle, MousePointerClick } from 'lucide-react';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { money } from '@/lib/crm';
import { MetaRefresh } from './ad-spend';
import { RANGES, iso, rangeOf } from './infoproduct-dashboard';
import { Panel } from '@/components/ui/panel';
import { Button } from '@/components/ui/button';
import { Empty, LoadError, Loading } from '@/components/ui/states';

type Level = 'campaign' | 'adset' | 'ad';
type Sums = {
  spendCents: number; impressions: number; clicks: number; landingPageViews: number; leads: number; addToCart: number; checkouts: number;
  addPaymentInfo: number; metaPurchases: number; metaPurchaseCents: number; conversations: number; videoViews: number;
  crmLeads: number; sales: number; bumps: number; upsells: number; revenueCents: number; refundedCents: number;
};
type Row = Sums & { id: string; name: string; objective: string | null; campaignId: string | null; campaignName: string | null; adsetId: string | null; adsetName: string | null };
type Funnel = {
  period: { from: string; to: string }; level: Level; lastSyncAt: string | null;
  totals: Sums; rows: Row[];
  unattributed: Pick<Sums, 'sales' | 'bumps' | 'upsells' | 'revenueCents' | 'refundedCents'> & { byOrigin: { whatsapp: number; page: number } };
  options: {
    campaigns: { id: string; name: string; objective: string | null }[];
    adsets: { id: string; name: string; campaignId: string | null }[];
    ads: { id: string; name: string; adsetId: string | null; campaignId: string | null }[];
  };
};

const int = (n: number) => n.toLocaleString('pt-BR');
const brl = (c: number | null) => (c === null ? '—' : money(c, 'BRL'));
const pct = (n: number | null) => (n === null ? '—' : `${(n * 100).toFixed(1).replace('.', ',')}%`);
const div = (a: number, b: number) => (b > 0 ? a / b : null);

/** Métricas que a pessoa pode ligar e desligar na tabela. */
type Metric = { key: string; label: string; help: string; group: 'Meta' | 'CRM' | 'Resultado'; value: (r: Sums) => number | null; fmt: (n: number | null) => string };
const M = (key: string, label: string, group: Metric['group'], help: string, value: Metric['value'], fmt: Metric['fmt'] = (n) => (n === null ? '—' : int(n))): Metric => ({ key, label, group, help, value, fmt });
const METRICS: Metric[] = [
  M('spend', 'Investimento', 'Meta', 'Quanto a Meta cobrou no período.', (r) => r.spendCents, brl),
  M('impressions', 'Impressões', 'Meta', 'Quantas vezes o anúncio apareceu.', (r) => r.impressions),
  M('cpm', 'CPM', 'Meta', 'Custo por mil impressões.', (r) => (r.impressions ? (r.spendCents * 1000) / r.impressions : null), brl),
  M('clicks', 'Cliques no link', 'Meta', 'Cliques que levaram para a página ou para o WhatsApp.', (r) => r.clicks),
  M('ctr', 'CTR', 'Meta', 'Cliques no link ÷ impressões.', (r) => div(r.clicks, r.impressions), pct),
  M('cpc', 'CPC', 'Meta', 'Custo por clique no link.', (r) => div(r.spendCents, r.clicks), brl),
  M('lpv', 'Visualizações da página', 'Meta', 'A página de vendas carregou (pixel da Meta).', (r) => r.landingPageViews),
  M('lpvRate', 'Taxa de carregamento', 'Meta', 'Visualizações da página ÷ cliques. Baixa = página lenta.', (r) => div(r.landingPageViews, r.clicks), pct),
  M('leads', 'Leads (Meta)', 'Meta', 'Cadastros que o pixel ou o formulário da Meta contou.', (r) => r.leads),
  M('addToCart', 'Adições ao carrinho', 'Meta', 'Pixel: adicionou ao carrinho.', (r) => r.addToCart),
  M('checkouts', 'Checkouts iniciados', 'Meta', 'Pixel: abriu o checkout.', (r) => r.checkouts),
  M('addPaymentInfo', 'Pagamento informado', 'Meta', 'Pixel: preencheu os dados de pagamento.', (r) => r.addPaymentInfo),
  M('metaPurchases', 'Compras (Meta)', 'Meta', 'Compras que o pixel da Meta atribuiu ao anúncio (o número do Gerenciador de Anúncios). Conta também quem viu o anúncio e comprou depois.', (r) => r.metaPurchases),
  M('conversations', 'Conversas iniciadas', 'Meta', 'Pessoas que começaram uma conversa no WhatsApp/Direct pelo anúncio.', (r) => r.conversations),
  M('costConversation', 'Custo por conversa', 'Meta', 'Investimento ÷ conversas iniciadas.', (r) => div(r.spendCents, r.conversations), brl),
  M('videoViews', 'Visualizações de vídeo', 'Meta', 'Vídeo assistido (3 segundos ou mais).', (r) => r.videoViews),
  M('crmLeads', 'Leads no CRM', 'CRM', 'Contatos que chegaram ao CRM por este anúncio.', (r) => r.crmLeads),
  M('cpl', 'Custo por lead (CRM)', 'CRM', 'Investimento ÷ leads no CRM.', (r) => div(r.spendCents, r.crmLeads), brl),
  M('sales', 'Vendas', 'Resultado', 'Vendas do produto principal aprovadas (Greenn), ligadas a este anúncio.', (r) => r.sales),
  M('bumps', 'Order bumps', 'Resultado', 'Order bumps comprados no mesmo pedido.', (r) => r.bumps),
  M('upsells', 'Upsells', 'Resultado', 'Upsells e downsells do mesmo pedido.', (r) => r.upsells),
  M('bumpRate', 'Taxa de order bump', 'Resultado', 'Order bumps ÷ vendas.', (r) => div(r.bumps, r.sales), pct),
  M('revenue', 'Faturamento', 'Resultado', 'Soma das vendas (com bump e upsell).', (r) => r.revenueCents, brl),
  M('refunded', 'Reembolsado', 'Resultado', 'Valor das vendas que foram reembolsadas.', (r) => r.refundedCents, brl),
  M('cpa', 'Custo por venda', 'Resultado', 'Investimento ÷ vendas.', (r) => div(r.spendCents, r.sales), brl),
  M('roas', 'ROAS', 'Resultado', 'Faturamento ÷ investimento. Acima de 1 = voltou mais do que gastou.', (r) => div(r.revenueCents, r.spendCents), (n) => (n === null ? '—' : `${n.toFixed(2).replace('.', ',')}x`)),
  M('profit', 'Lucro sobre anúncio', 'Resultado', 'Faturamento − reembolsos − investimento.', (r) => (r.spendCents || r.revenueCents ? r.revenueCents - r.refundedCents - r.spendCents : null), brl),
  M('conv', 'Conversão do clique', 'Resultado', 'Vendas ÷ cliques no link.', (r) => div(r.sales, r.clicks), pct),
];
const DEFAULT_COLS = ['spend', 'clicks', 'ctr', 'lpv', 'checkouts', 'conversations', 'sales', 'bumps', 'revenue', 'cpa', 'roas', 'metaPurchases'];
const COLS_KEY = 'crm.funil.colunas.v2';
/** Colunas que existem para venda sem anúncio (só números de venda). */
const CRM_ONLY = new Set(['sales', 'bumps', 'upsells', 'revenue', 'refunded']);
const ZERO: Sums = {
  spendCents: 0, impressions: 0, clicks: 0, landingPageViews: 0, leads: 0, addToCart: 0, checkouts: 0, addPaymentInfo: 0, metaPurchases: 0, metaPurchaseCents: 0,
  conversations: 0, videoViews: 0, crmLeads: 0, sales: 0, bumps: 0, upsells: 0, revenueCents: 0, refundedCents: 0,
};

const OBJECTIVE: Record<string, string> = {
  OUTCOME_SALES: 'Vendas', OUTCOME_LEADS: 'Cadastros', OUTCOME_ENGAGEMENT: 'Engajamento', OUTCOME_TRAFFIC: 'Tráfego', OUTCOME_AWARENESS: 'Reconhecimento',
  OUTCOME_APP_PROMOTION: 'App', CONVERSIONS: 'Conversões', MESSAGES: 'Mensagens', LINK_CLICKS: 'Tráfego', LEAD_GENERATION: 'Cadastros',
};
const LEVEL_NAME: Record<Level, string> = { campaign: 'Campanhas', adset: 'Conjuntos', ad: 'Anúncios' };

function loadCols(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(COLS_KEY) ?? 'null') as unknown;
    if (Array.isArray(v)) { const ok = v.filter((k): k is string => typeof k === 'string' && METRICS.some((m) => m.key === k)); if (ok.length) return ok; }
  } catch { /* navegador sem armazenamento */ }
  return DEFAULT_COLS;
}

/**
 * Funil de campanhas: da impressão até a venda, por campanha › conjunto › anúncio.
 * Números da Meta (importados) + vendas reais do CRM (Greenn) ligadas ao anúncio pela UTM
 * ou pelo clique no anúncio de WhatsApp.
 */
export function FunnelDashboard() {
  const [range, setRange] = useState('7');
  const [level, setLevel] = useState<Level>('campaign');
  const [campaignId, setCampaignId] = useState('');
  const [adsetId, setAdsetId] = useState('');
  const [adId, setAdId] = useState('');
  const [tick, setTick] = useState(0);
  const [cols, setCols] = useState<string[]>(DEFAULT_COLS);
  const [picker, setPicker] = useState(false);
  useEffect(() => { setCols(loadCols()); }, []);
  const saveCols = (next: string[]) => { setCols(next); try { localStorage.setItem(COLS_KEY, JSON.stringify(next)); } catch { /* ignora */ } };

  const r = rangeOf(range);
  const to = new Date(r.to.getTime() - 86_400_000);
  const qs = new URLSearchParams({ from: iso(r.from), to: iso(to), level, ...(campaignId ? { campaignId } : {}), ...(adsetId ? { adsetId } : {}), ...(adId ? { adId } : {}) });
  const data = useLoad(() => api<Funnel>('GET', `/api/v1/funnel?${qs}`), [qs.toString(), tick]);
  const f = data.data;
  const shown = useMemo(() => METRICS.filter((m) => cols.includes(m.key)).sort((a, b) => cols.indexOf(a.key) - cols.indexOf(b.key)), [cols]);

  const adsets = (f?.options.adsets ?? []).filter((a) => !campaignId || a.campaignId === campaignId);
  const ads = (f?.options.ads ?? []).filter((a) => (!campaignId || a.campaignId === campaignId) && (!adsetId || a.adsetId === adsetId));
  /** Clicar numa linha desce um nível já filtrado. */
  function drill(row: Row) {
    if (level === 'campaign') { setCampaignId(row.id); setAdsetId(''); setAdId(''); setLevel('adset'); }
    else if (level === 'adset') { setCampaignId(row.campaignId ?? campaignId); setAdsetId(row.id); setAdId(''); setLevel('ad'); }
  }
  const crumbs: { label: string; go: () => void }[] = [{ label: 'Todas as campanhas', go: () => { setCampaignId(''); setAdsetId(''); setAdId(''); setLevel('campaign'); } }];
  const campName = f?.options.campaigns.find((c) => c.id === campaignId)?.name;
  const setName = f?.options.adsets.find((c) => c.id === adsetId)?.name;
  if (campaignId) crumbs.push({ label: campName ?? 'Campanha', go: () => { setAdsetId(''); setAdId(''); setLevel('adset'); } });
  if (adsetId) crumbs.push({ label: setName ?? 'Conjunto', go: () => { setAdId(''); setLevel('ad'); } });

  const sel = 'h-10 min-w-0 rounded-[6px] border border-line-strong bg-surface px-2.5 text-sm';
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Período" className="flex flex-wrap gap-1">
            {RANGES.map(([k, label]) => (
              <button key={k} type="button" aria-pressed={range === k} onClick={() => setRange(k)}
                className={`h-9 rounded-full px-3 text-[13px] font-medium ${range === k ? 'bg-primary text-primary-fg' : 'bg-surface-2 text-ink hover:bg-line'}`}>{label}</button>
            ))}
          </div>
          <MetaRefresh onRefreshed={() => setTick((n) => n + 1)} />
        </div>
        <div className="grid gap-2 sm:grid-cols-[auto_1fr_1fr_1fr]">
          <div role="group" aria-label="Ver por" className="flex rounded-[8px] bg-surface-2 p-1">
            {(['campaign', 'adset', 'ad'] as const).map((l) => (
              <button key={l} type="button" aria-pressed={level === l} onClick={() => setLevel(l)}
                className={`h-8 rounded-[6px] px-3 text-[13px] font-medium ${level === l ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>{LEVEL_NAME[l]}</button>
            ))}
          </div>
          <select aria-label="Campanha" className={sel} value={campaignId} onChange={(e) => { setCampaignId(e.target.value); setAdsetId(''); setAdId(''); }}>
            <option value="">Todas as campanhas</option>
            {(f?.options.campaigns ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select aria-label="Conjunto" className={sel} value={adsetId} onChange={(e) => { setAdsetId(e.target.value); setAdId(''); }}>
            <option value="">Todos os conjuntos</option>
            {adsets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select aria-label="Anúncio" className={sel} value={adId} onChange={(e) => setAdId(e.target.value)}>
            <option value="">Todos os anúncios</option>
            {ads.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </div>

      {data.error ? <LoadError error={data.error} retry={data.reload} />
        : !f ? <Loading />
        : !f.rows.length && !f.unattributed.sales ? (
          <Empty title="Nada no período">
            Conecte a conta de anúncios da Meta em “Vendas” (ou “KPIs”) e use as UTMs no link do checkout para ligar cada venda ao anúncio. Troque o período para ver outros dias.
          </Empty>
        ) : (
          <>
            <section aria-label="Caminho até a venda" className="grid gap-3 lg:grid-cols-2">
              <Path title="Página de vendas" icon={<MousePointerClick size={16} aria-hidden />} steps={[
                ['Impressões', f.totals.impressions, ''],
                ['Cliques no link', f.totals.clicks, 'CTR'],
                ['Visualizações da página', f.totals.landingPageViews, 'carregaram'],
                ['Checkouts iniciados', f.totals.checkouts, 'abriram o checkout'],
                ['Vendas (CRM)', f.totals.sales, 'compraram'],
              ]} />
              <Path title="Anúncio → WhatsApp" icon={<MessageCircle size={16} aria-hidden />} steps={[
                ['Impressões', f.totals.impressions, ''],
                ['Conversas iniciadas', f.totals.conversations, 'chamaram'],
                ['Leads no CRM', f.totals.crmLeads, 'viraram contato'],
                ['Vendas (CRM)', f.totals.sales, 'compraram'],
              ]} />
            </section>

            <section aria-label="Resumo" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <Tile label="Investimento" value={brl(f.totals.spendCents)} />
              <Tile label="Faturamento ligado aos anúncios" value={brl(f.totals.revenueCents)} />
              <Tile label="ROAS" value={METRICS.find((m) => m.key === 'roas')!.fmt(div(f.totals.revenueCents, f.totals.spendCents))} />
              <Tile label="Custo por venda" value={brl(div(f.totals.spendCents, f.totals.sales))} />
              <Tile label="Vendas + order bumps" value={`${int(f.totals.sales)} + ${int(f.totals.bumps)}`} />
              <Tile label="Compras que a Meta contou" value={int(f.totals.metaPurchases)} hint="Para comparar com as vendas reais do CRM." />
            </section>

            {!campaignId && !adsetId && !adId ? <Tracking f={f} /> : null}

            <Panel title={LEVEL_NAME[f.level]} actions={
              <button type="button" onClick={() => setPicker((v) => !v)} aria-expanded={picker}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-line-strong px-3 text-[13px] font-medium hover:bg-surface-2">
                <Columns3 size={15} aria-hidden />Escolher métricas
              </button>
            }>
              <nav aria-label="Caminho" className="mb-3 flex flex-wrap items-center gap-1 text-[13px]">
                {crumbs.map((c, i) => (
                  <span key={i} className="inline-flex items-center gap-1">
                    {i ? <ChevronRight size={14} aria-hidden className="text-muted" /> : null}
                    <button type="button" onClick={c.go} className={i === crumbs.length - 1 ? 'font-semibold text-ink' : 'text-accent hover:underline'}>{c.label}</button>
                  </span>
                ))}
              </nav>
              {picker ? <Picker cols={cols} onChange={saveCols} /> : null}
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`Tabela de ${LEVEL_NAME[f.level].toLowerCase()}`}>
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-[12px] text-muted">
                      <th className="sticky left-0 bg-surface py-2 pr-3 font-medium">Nome</th>
                      {shown.map((m) => <th key={m.key} title={m.help} className="whitespace-nowrap px-2 py-2 text-right font-medium">{m.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {f.rows.map((row) => (
                      <tr key={row.id} className="border-b border-line/60 hover:bg-surface-2/60">
                        <td className="sticky left-0 max-w-[280px] bg-surface py-2 pr-3">
                          {level !== 'ad' ? (
                            <button type="button" onClick={() => drill(row)} className="text-left font-medium text-ink hover:text-accent hover:underline" title="Abrir o próximo nível">{row.name}</button>
                          ) : <span className="font-medium">{row.name}</span>}
                          <p className="truncate text-[12px] text-muted">
                            {[row.objective ? OBJECTIVE[row.objective] ?? row.objective : null, level !== 'campaign' ? row.campaignName : null, level === 'ad' ? row.adsetName : null].filter(Boolean).join(' · ')}
                          </p>
                        </td>
                        {shown.map((m) => <td key={m.key} className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{m.fmt(m.value(row))}</td>)}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="font-semibold">
                      <td className="sticky left-0 bg-surface py-2 pr-3">Total das campanhas</td>
                      {shown.map((m) => <td key={m.key} className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{m.fmt(m.value(f.totals))}</td>)}
                    </tr>
                    {!campaignId && !adsetId && !adId && (f.unattributed.sales || f.unattributed.bumps) ? (
                      <>
                        <tr className="text-muted">
                          <td className="sticky left-0 bg-surface py-2 pr-3 italic">Vendas sem anúncio identificado</td>
                          {shown.map((m) => <td key={m.key} className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{CRM_ONLY.has(m.key) ? m.fmt(m.value({ ...ZERO, ...f.unattributed })) : ''}</td>)}
                        </tr>
                        <tr className="border-t border-line font-semibold">
                          <td className="sticky left-0 bg-surface py-2 pr-3">Total geral (igual ao painel Vendas)</td>
                          {shown.map((m) => <td key={m.key} className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{CRM_ONLY.has(m.key) ? m.fmt(m.value({ ...f.totals, sales: f.totals.sales + f.unattributed.sales, bumps: f.totals.bumps + f.unattributed.bumps, upsells: f.totals.upsells + f.unattributed.upsells, revenueCents: f.totals.revenueCents + f.unattributed.revenueCents, refundedCents: f.totals.refundedCents + f.unattributed.refundedCents })) : ''}</td>)}
                        </tr>
                      </>
                    ) : null}
                  </tfoot>
                </table>
              </div>

            </Panel>
          </>
        )}
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[12px] border border-line bg-surface p-3" title={hint}>
      <p className="text-[12px] font-medium text-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

/** Funil em barras: cada etapa com o tamanho relativo à primeira e a passagem da etapa anterior. */
function Path({ title, icon, steps }: { title: string; icon: ReactNode; steps: [string, number, string][] }) {
  const top = Math.max(steps[0]?.[1] ?? 0, 1);
  return (
    <div className="rounded-[12px] border border-line bg-surface p-4">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">{icon}{title}</h3>
      <ol className="flex flex-col gap-2">
        {steps.map(([label, n, verb], i) => {
          const prev = i ? steps[i - 1]![1] : null;
          const w = Math.max(n > 0 ? 4 : 0, Math.round(Math.sqrt(n / top) * 100));
          return (
            <li key={label} className="grid grid-cols-[150px_1fr_auto] items-center gap-2 text-[13px]">
              <span className="truncate text-muted">{label}</span>
              <span className="h-6 rounded-[4px] bg-surface-2"><span className="block h-6 rounded-[4px] bg-primary/80" style={{ width: `${w}%` }} /></span>
              <span className="whitespace-nowrap text-right tabular-nums">
                <b>{int(n)}</b>{prev !== null ? <span className="ml-1.5 text-[12px] text-muted">{pct(div(n, prev))} {verb}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Picker({ cols, onChange }: { cols: string[]; onChange: (c: string[]) => void }) {
  const groups: Metric['group'][] = ['Meta', 'CRM', 'Resultado'];
  const toggle = (k: string) => onChange(cols.includes(k) ? cols.filter((x) => x !== k) : [...cols, k]);
  return (
    <div className="mb-3 rounded-[10px] border border-line bg-surface-2/50 p-3">
      <div className="grid gap-3 md:grid-cols-3">
        {groups.map((g) => (
          <fieldset key={g}>
            <legend className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-muted">{g === 'Meta' ? 'Da Meta' : g === 'CRM' ? 'Do CRM' : 'Vendas e retorno'}</legend>
            {METRICS.filter((m) => m.group === g).map((m) => (
              <label key={m.key} className="flex min-h-8 items-center gap-2 text-[13px]" title={m.help}>
                <input type="checkbox" checked={cols.includes(m.key)} onChange={() => toggle(m.key)} className="size-[18px] shrink-0 accent-[var(--primary)]" />
                <span>{m.label}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <button type="button" onClick={() => onChange(DEFAULT_COLS)} className="mt-2 text-[13px] text-accent hover:underline">Voltar ao padrão</button>
    </div>
  );
}

const URL_PARAMS = 'utm_source=meta&utm_campaign={{campaign.name}}|{{campaign.id}}&utm_medium={{adset.name}}|{{adset.id}}&utm_content={{ad.name}}|{{ad.id}}';
const LP_SCRIPT = `<script>
(function(){var q=new URLSearchParams(location.search);if(!q.has('utm_content'))return;
function go(){document.querySelectorAll('a[href*="greenn.com.br"]').forEach(function(a){try{var u=new URL(a.href);
q.forEach(function(v,k){if(/^utm_/.test(k)&&!u.searchParams.has(k))u.searchParams.set(k,v)});a.href=u.toString()}catch(e){}})}
go();document.addEventListener('DOMContentLoaded',go);setTimeout(go,1500);})();
</script>`;

/** Qualidade do rastreamento: quantas vendas têm o anúncio identificado e como chegar perto de 100%. */
function Tracking({ f }: { f: Funnel }) {
  const [copied, setCopied] = useState<string | null>(null);
  const total = f.totals.sales + f.unattributed.sales;
  if (!total) return null;
  const known = f.totals.sales;
  const share = known / total;
  const good = share >= 0.9;
  const copy = async (k: string, v: string) => { try { await navigator.clipboard.writeText(v); setCopied(k); } catch { setCopied(null); } };
  return (
    <section aria-label="Rastreamento das vendas" className={`rounded-[12px] border p-4 ${good ? 'border-line bg-surface' : 'border-warn/50 bg-warn/10'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Rastreamento das vendas: {int(known)} de {int(total)} vendas com anúncio identificado ({pct(share)})</h3>
        <p className="text-[12px] text-muted">{int(f.unattributed.byOrigin.page)} sem origem pela página · {int(f.unattributed.byOrigin.whatsapp)} por WhatsApp</p>
      </div>
      {good ? (
        <p className="mt-1 text-[13px] text-muted">Ótimo: as vendas da tabela são confiáveis para escolher o criativo campeão.</p>
      ) : (
        <div className="mt-2 flex flex-col gap-2 text-[13px]">
          <p>
            A coluna <b>Vendas</b> só conta a venda quando o CRM sabe de qual anúncio ela veio. Enquanto isso não chegar perto de 100%, use a coluna
            {' '}<b>Compras (Meta)</b> (o número do Gerenciador) para comparar criativos. Para o CRM ligar cada venda ao anúncio:
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              No Gerenciador de Anúncios, em cada anúncio de site: <b>Rastreamento › Parâmetros de URL</b>, cole:
              <span className="mt-1 flex flex-wrap items-center gap-2">
                <code className="break-all rounded bg-surface-2 px-1.5 py-1 text-[12px]">{URL_PARAMS}</code>
                <Button variant="secondary" onClick={() => void copy('url', URL_PARAMS)}>{copied === 'url' ? 'Copiado' : 'Copiar'}</Button>
              </span>
            </li>
            <li>
              Na página de vendas, o botão de comprar precisa levar esses parâmetros para o checkout da Greenn. Cole este código no fim da página (antes de &lt;/body&gt;):
              <span className="mt-1 flex flex-wrap items-start gap-2">
                <code className="max-w-full whitespace-pre-wrap break-all rounded bg-surface-2 px-1.5 py-1 text-[11px]">{LP_SCRIPT}</code>
                <Button variant="secondary" onClick={() => void copy('lp', LP_SCRIPT)}>{copied === 'lp' ? 'Copiado' : 'Copiar código'}</Button>
              </span>
            </li>
            <li>Faça uma compra de teste pelo anúncio: em Configurações › Greenn, o aviso da venda deve vir com a campanha. Vendas antigas não mudam; as próximas já entram certas.</li>
          </ol>
        </div>
      )}
    </section>
  );
}
