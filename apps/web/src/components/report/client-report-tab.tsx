'use client';
import { useEffect, useState } from 'react';
import { Copy, ExternalLink, Link2, Link2Off, RefreshCw, Settings2 } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { RANGES, iso, rangeOf } from '@/components/crm/infoproduct-dashboard';
import { MetaRefresh } from '@/components/crm/ad-spend';
import { Panel } from '@/components/ui/panel';
import { Field } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { LoadError, Loading } from '@/components/ui/states';
import { ClientReportView, ReportPeriods, type ClientReport, type ReportBlock, type ReportFunnel } from './client-report-view';

type Settings = { title: string; blocks: Record<ReportBlock, boolean>; funnels: ReportFunnel[]; taxPercent: number; feePercent: number; feeFixedCents?: number; feeFixedPer?: 'payment' | 'sale'; shared: boolean; sharedAt: string | null; token: string | null };
const FUNNEL_LABELS: [ReportFunnel, string, string][] = [
  ['leads', 'Cadastro (lead) na página', 'Campanhas que levam para a página com formulário: impressões › cliques › visualizações › cadastros. Custo por cadastro.'],
  ['whatsapp', 'Conversa no WhatsApp', 'Campanhas de mensagem: impressões › cliques › conversas iniciadas › leads no CRM. Custo por conversa.'],
  ['sales', 'Venda no site', 'Campanhas de venda: impressões › cliques › página › checkout › vendas. Para quem vende online (ex.: Greenn).'],
];
export const BLOCK_LABELS: [ReportBlock, string, string][] = [
  ['finance', 'Resultado financeiro', 'Lucro, ROI, faturamento, investimento, impostos, taxas, CPA e ticket médio'],
  ['daily', 'Gráfico por dia', 'Faturamento x investimento dia a dia'],
  ['funnel', 'Funis das campanhas', 'Um funil por objetivo: cadastro, conversa no WhatsApp ou venda (escolha abaixo)'],
  ['offers', 'Ofertas e pagamentos', 'Order bumps, upsell, PIX, cartão, boleto e reembolsos'],
  ['audience', 'Quem compra', 'Idade, gênero e dia da semana'],
  ['campaigns', 'Campanhas', 'Investimento, vendas e ROAS de cada campanha'],
];
const num = (v: string) => { const n = Number(v.replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

/** Aba "Painel do cliente": o gestor vê o painel como o cliente vê, escolhe os blocos e manda o link. */
export function ClientReportTab() {
  const [range, setRange] = useState('hoje');
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const r = rangeOf(range);
  const qs = `from=${iso(r.from)}&to=${iso(new Date(r.to.getTime() - 86_400_000))}`;
  const data = useLoad(() => api<ClientReport>('GET', `/api/v1/client-report?${qs}`), [qs, tick]);
  const settings = useLoad(() => api<Settings>('GET', '/api/v1/client-report/settings'), [tick]);
  const s = settings.data;
  const link = s?.token && typeof window !== 'undefined' ? `${window.location.origin}/relatorio?t=${s.token}` : null;
  const hidden = s ? Object.fromEntries(Object.entries(s.blocks).map(([k, v]) => [k, !v])) as Record<ReportBlock, boolean> : undefined;
  const off = s ? BLOCK_LABELS.filter(([k]) => !s.blocks[k]).map(([, l]) => l) : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-line bg-surface p-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">Painel para o seu cliente</p>
          <p className="text-[13px] text-muted">
            {s?.shared ? 'O link está ligado: o cliente abre sem login, só para ver.' : 'Monte o painel e crie um link para mandar ao cliente (expert).'}
            {off.length ? ` Escondido do cliente: ${off.join(', ')}.` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MetaRefresh onRefreshed={() => setTick((n) => n + 1)} />
          <Button variant={open ? 'primary' : 'secondary'} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            <Settings2 size={16} aria-hidden />Configurar e compartilhar
          </Button>
        </div>
      </div>

      {open && s ? <SettingsPanel s={s} link={link} onSaved={() => setTick((n) => n + 1)} /> : null}

      {data.error ? <LoadError error={data.error} retry={data.reload} />
        : !data.data ? <Loading />
        : <ClientReportView data={data.data} hidden={hidden} header={<ReportPeriods value={range} onChange={setRange} options={RANGES} />} />}
    </div>
  );
}

function SettingsPanel({ s, link, onSaved }: { s: Settings; link: string | null; onSaved: () => void }) {
  const [title, setTitle] = useState(s.title);
  const [tax, setTax] = useState(String(s.taxPercent).replace('.', ','));
  const [fee, setFee] = useState(String(s.feePercent).replace('.', ','));
  const [fixed, setFixed] = useState(((s.feeFixedCents ?? 0) / 100).toFixed(2).replace('.', ','));
  const [per, setPer] = useState<'payment' | 'sale'>(s.feeFixedPer ?? 'payment');
  const [blocks, setBlocks] = useState(s.blocks);
  const [funnels, setFunnels] = useState<ReportFunnel[]>(s.funnels);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { setBlocks(s.blocks); }, [s.blocks]);

  async function run(key: string, fn: () => Promise<unknown>, done: string) {
    setBusy(key); setErr(null); setMsg(null);
    try { await fn(); setMsg(done); onSaved(); } catch (e) { setErr(e instanceof ApiError ? e : new ApiError(0, 'x', 'Não deu certo. Tente de novo.')); } finally { setBusy(null); }
  }
  const save = () => {
    const t = num(tax), f = num(fee), fx = num(fixed || '0');
    if (!Number.isFinite(t) || !Number.isFinite(f)) { setErr(new ApiError(400, 'x', 'Use só números nos percentuais (ex.: 6 ou 6,5).')); return; }
    if (!Number.isFinite(fx) || fx < 0) { setErr(new ApiError(400, 'x', 'Use só números no valor fixo (ex.: 1 ou 1,00).')); return; }
    void run('save', () => api('PUT', '/api/v1/client-report/settings', { title, taxPercent: t, feePercent: f, feeFixedCents: Math.round(fx * 100), feeFixedPer: per, blocks, funnels }), 'Painel salvo. O cliente já vê assim.');
  };
  async function copy() {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); setMsg('Link copiado. Cole no WhatsApp ou no e-mail do cliente.'); } catch { setMsg('Selecione o link e copie.'); }
  }

  return (
    <Panel title="Configurar o painel do cliente" description="O que você desligar aqui some do link do cliente. No CRM você continua vendo tudo.">
      <div className="flex flex-col gap-5">
        {err ? <Alert tone="error">{err.title}</Alert> : null}
        {msg ? <Alert tone="success">{msg}</Alert> : null}
        <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr]">
          <Field label="Título do painel" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} error={err?.fieldError('title')} />
          <Field label="Impostos (%)" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} hint="Sobre o faturamento." error={err?.fieldError('taxPercent')} />
          <Field label="Taxa da plataforma (%)" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} hint="Ex.: Greenn 4,99." error={err?.fieldError('feePercent')} />
        </div>
        <div className="grid gap-3 md:grid-cols-[1fr_2fr]">
          <Field label="Taxa fixa da plataforma (R$)" inputMode="decimal" value={fixed} onChange={(e) => setFixed(e.target.value)} hint="Ex.: Greenn R$ 1,00." error={err?.fieldError('feeFixedCents')} />
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Cobrada
            <select value={per} onChange={(e) => setPer(e.target.value as 'payment' | 'sale')} className="h-11 rounded-[6px] border border-line-strong bg-surface px-3 font-normal">
              <option value="payment">Por pagamento aprovado (produto + order bumps do mesmo checkout contam 1; upsell conta outro)</option>
              <option value="sale">Por produto vendido (cada order bump conta 1)</option>
            </select>
          </label>
        </div>
        <fieldset>
          <legend className="mb-2 text-[13px] font-medium">O que o cliente vê</legend>
          <div className="grid gap-2 md:grid-cols-2">
            {BLOCK_LABELS.map(([k, label, help]) => (
              <label key={k} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-[10px] border border-line p-3 hover:bg-surface-2">
                <input type="checkbox" className="mt-0.5 size-[18px] shrink-0 accent-[var(--primary)]" checked={blocks[k]} onChange={(e) => setBlocks({ ...blocks, [k]: e.target.checked })} />
                <span><span className="block text-sm font-medium">{label}</span><span className="block text-[12px] text-muted">{help}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-[13px] font-medium">Funis a mostrar</legend>
          <p className="mb-2 text-[12px] text-muted">Um funil para cada tipo de campanha. Cada campanha entra no funil do objetivo dela (mensagem, cadastro ou venda).</p>
          <div className="grid gap-2 md:grid-cols-3">
            {FUNNEL_LABELS.map(([k, label, help]) => (
              <label key={k} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-[10px] border border-line p-3 hover:bg-surface-2">
                <input type="checkbox" className="mt-0.5 size-[18px] shrink-0 accent-[var(--primary)]" checked={funnels.includes(k)}
                  onChange={(e) => setFunnels(e.target.checked ? [...funnels, k] : funnels.filter((x) => x !== k))} />
                <span><span className="block text-sm font-medium">{label}</span><span className="block text-[12px] text-muted">{help}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <div><Button onClick={save} loading={busy === 'save'}>Salvar painel</Button></div>

        <div className="rounded-[12px] border border-line bg-surface-2/50 p-4">
          <p className="mb-1 flex items-center gap-2 text-sm font-semibold"><Link2 size={16} aria-hidden />Link para o cliente</p>
          <p className="mb-3 text-[13px] text-muted">Abre sem login, só para ver. Você pode desligar quando quiser; gerar um novo faz o antigo parar de abrir.</p>
          {link ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input readOnly value={link} aria-label="Link do painel do cliente" onFocus={(e) => e.currentTarget.select()}
                  className="h-10 min-w-0 flex-1 rounded-[6px] border border-line-strong bg-surface px-3 text-sm" />
                <Button variant="secondary" onClick={() => void copy()}><Copy size={16} aria-hidden />Copiar</Button>
                <a href={link} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[6px] border border-line-strong px-3.5 text-sm font-medium hover:bg-surface-2">
                  <ExternalLink size={16} aria-hidden />Abrir
                </a>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" loading={busy === 'new'} onClick={() => void run('new', () => api('POST', '/api/v1/client-report/share', { enabled: true }), 'Novo link criado. O anterior parou de abrir.')}>
                  <RefreshCw size={16} aria-hidden />Gerar novo link
                </Button>
                <Button variant="danger" loading={busy === 'off'} onClick={() => void run('off', () => api('POST', '/api/v1/client-report/share', { enabled: false }), 'Link desligado. O cliente não consegue mais abrir.')}>
                  <Link2Off size={16} aria-hidden />Desligar link
                </Button>
              </div>
            </div>
          ) : (
            <Button loading={busy === 'on'} onClick={() => void run('on', () => api('POST', '/api/v1/client-report/share', { enabled: true }), 'Link criado. Copie e mande ao cliente.')}>
              <Link2 size={16} aria-hidden />Criar link para o cliente
            </Button>
          )}
        </div>
      </div>
    </Panel>
  );
}
