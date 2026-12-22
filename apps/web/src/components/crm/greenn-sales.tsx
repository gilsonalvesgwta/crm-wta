'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy, FileUp, RefreshCw } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { dateTime } from '@/lib/admin-types';
import { Panel } from '@/components/ui/panel';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Confirm } from '@/components/ui/confirm';
import { LoadError, Loading } from '@/components/ui/states';
import { MemberSelect, TagPicker } from './pickers';

type Hook = {
  id: string; active: boolean; url: string; tagIds: string[]; ownerId: string | null;
  receivedCount: number; lastReceivedAt: string | null; lastError: string | null;
};
type State = { webhook: Hook | null; products?: { id: string; name: string | null }[] };
type SaleEvent = {
  id: string; kind: string; label: string; status: string | null; productId: string | null; productName: string | null;
  amountCents: number | null; customerName: string | null; customerEmail: string | null; contactId: string | null; result: string | null; receivedAt: string;
};

const money = (c: number | null) => (c == null ? '' : (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));

/** Configurações › API e n8n › Greenn (suas vendas): webhook da empresa para as automações de compra. */
export function GreennSalesPanel() {
  const st = useLoad(() => api<State>('GET', '/api/v1/greenn-sales'));
  const events = useLoad(() => api<{ items: SaleEvent[] }>('GET', '/api/v1/greenn-sales/events').then((r) => r.items));
  const [tags, setTags] = useState<string[]>([]);
  const [owner, setOwner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [rotating, setRotating] = useState(false);
  const hook = st.data?.webhook ?? null;
  useEffect(() => { if (hook) { setTags(hook.tagIds); setOwner(hook.ownerId); } }, [hook?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(body: Record<string, unknown>, msg: string) {
    setBusy(true);
    setErr(null);
    setOk(null);
    try {
      st.setData(await api<State>('PUT', '/api/v1/greenn-sales', body));
      setOk(msg);
    } catch (x) { setErr(x instanceof ApiError ? x : null); } finally { setBusy(false); }
  }

  return (
    <section id="greenn-vendas">
      <Panel title="Greenn (suas vendas)"
        description="Quando alguém compra um produto seu na Greenn, o comprador vira contato do CRM e as automações com o gatilho &quot;Greenn: …&quot; mandam a entrega do produto ou as instruções por WhatsApp e e-mail. Não confundir com a cobrança do próprio CRM.">
        {st.error ? <LoadError error={st.error} retry={st.reload} /> : !st.data ? <Loading /> : (
          <div className="flex flex-col gap-4">
            {err ? <Alert tone="error">{err.title} {err.errors.map((x) => x.message).join(' ')}</Alert> : null}
            {ok ? <Alert tone="success">{ok}</Alert> : null}
            {!hook ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-muted">Gere o endereço do webhook desta empresa para cadastrar na Greenn.</p>
                <Button type="button" loading={busy} onClick={() => void save({ active: true }, 'Endereço criado. Copie e cadastre na Greenn.')}>Gerar endereço do webhook</Button>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-1 text-[13px]">
                  <span className="flex items-center gap-2 font-medium">Endereço para cadastrar na Greenn {hook.active ? <Badge tone="ok">Ligado</Badge> : <Badge tone="neutral">Desligado</Badge>}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 break-all rounded-[6px] border border-line bg-surface-2 px-3 py-2 font-mono text-[12px]">{hook.url}</span>
                    <Button type="button" variant="secondary" onClick={() => { void navigator.clipboard?.writeText(hook.url); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
                      <Copy size={16} aria-hidden />{copied ? 'Copiado' : 'Copiar'}
                    </Button>
                  </div>
                  <span className="text-muted">O endereço é a senha do webhook: não compartilhe. {hook.receivedCount} aviso(s) recebido(s){hook.lastReceivedAt ? `, o último em ${dateTime.format(new Date(hook.lastReceivedAt))}` : ''}.</span>
                </div>
                {hook.lastError ? <Alert tone="warning">Último aviso: {hook.lastError}</Alert> : null}
                <ol className="list-decimal space-y-1 pl-5 text-sm">
                  <li>Na Greenn, abra o produto (ou Configurações › Webhooks/Postback) e adicione este endereço.</li>
                  <li>Marque os eventos de venda (paga, aguardando pagamento, recusada, reembolsada, chargeback), de assinatura e de carrinho abandonado.</li>
                  <li>Em <Link className="underline" href="/automacoes">Automações</Link>, crie a automação com o gatilho &quot;Greenn: compra aprovada&quot; (há um modelo pronto de entrega por WhatsApp e e-mail).</li>
                  <li>Faça uma compra de teste: o aviso aparece aqui embaixo e o comprador aparece em Contatos.</li>
                </ol>
                <div className="grid gap-3 sm:grid-cols-2">
                  <TagPicker label="Etiquetas para quem comprou (compra aprovada)" value={tags} onChange={setTags} />
                  <MemberSelect label="Responsável pelos compradores novos" value={owner} onChange={setOwner} noneLabel="Quem gerou o endereço" />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" loading={busy} onClick={() => void save({ tagIds: tags, ownerId: owner }, 'Salvo.')}>Salvar</Button>
                  <Button type="button" variant="secondary" disabled={busy}
                    onClick={() => void save({ active: !hook.active }, hook.active ? 'Desligado: os avisos ficam registrados, mas não criam contatos nem disparam automações.' : 'Ligado.')}>
                    {hook.active ? 'Desligar' : 'Ligar'}
                  </Button>
                  <Button type="button" variant="secondary" disabled={busy} onClick={() => setRotating(true)}>Gerar novo endereço</Button>
                </div>
              </>
            )}
          </div>
        )}
      </Panel>

      {hook ? <GreennImport onDone={() => void events.reload()} /> : null}

      {hook ? (
        <Panel title="Avisos de venda recebidos" description="Os 100 mais recentes. Aviso repetido pela Greenn é aplicado uma vez só."
          actions={<Button type="button" variant="secondary" onClick={() => void events.reload()}><RefreshCw size={16} aria-hidden />Atualizar</Button>}>
          {events.error ? <LoadError error={events.error} retry={events.reload} /> : !events.data ? <Loading /> : events.data.length === 0 ? (
            <p className="text-sm text-muted">Nenhum aviso recebido ainda.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead><tr className="border-b border-line text-muted"><th className="py-1.5 pr-3 font-medium">Quando</th><th className="py-1.5 pr-3 font-medium">Aviso</th><th className="py-1.5 pr-3 font-medium">Produto</th><th className="py-1.5 pr-3 font-medium">Comprador</th><th className="py-1.5 font-medium">Resultado</th></tr></thead>
                <tbody>
                  {events.data.map((e) => (
                    <tr key={e.id} className="border-b border-line align-top last:border-0">
                      <td className="whitespace-nowrap py-1.5 pr-3">{dateTime.format(new Date(e.receivedAt))}</td>
                      <td className="py-1.5 pr-3">{e.label}{e.amountCents != null ? ` · ${money(e.amountCents)}` : ''}</td>
                      <td className="py-1.5 pr-3">{e.productName ?? '—'}{e.productId ? <span className="block text-muted">código {e.productId}</span> : null}</td>
                      <td className="py-1.5 pr-3">
                        {e.contactId ? <Link className="underline" href={`/contatos/${e.contactId}`}>{e.customerName || e.customerEmail}</Link> : (e.customerName || e.customerEmail || '—')}
                      </td>
                      <td className="py-1.5">{e.result ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      ) : null}

      <Confirm open={rotating} title="Gerar um novo endereço?" confirmLabel="Gerar novo endereço" onCancel={() => setRotating(false)}
        onConfirm={() => {
          setRotating(false);
          void api<State>('POST', '/api/v1/greenn-sales/new-url').then((x) => { st.setData(x); setOk('Endereço novo gerado. Troque na Greenn: o anterior parou de valer.'); })
            .catch((x) => setErr(x instanceof ApiError ? x : null));
        }}>
        O endereço atual para de funcionar na hora. Você vai precisar colar o novo na Greenn.
      </Confirm>
    </section>
  );
}

type ImportSummary = {
  lines: number; errors: { line: number; message: string }[]; errorCount: number; newEvents: number; skipped: number;
  newPaid: number; newPaidCents: number; newRefunds: number; from: string | null; to: string | null; linked: number; imported: number; dryRun: boolean;
  buyersWithoutContact: number; contactsCreated: number;
};
const br = (s: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—');

/** Vendas de antes da integração: a planilha exportada da Greenn entra nos números de vendas. */
function GreennImport({ onDone }: { onDone: () => void }) {
  const [csv, setCsv] = useState<string | null>(null);
  const [file, setFile] = useState<string | null>(null);
  const [check, setCheck] = useState<ImportSummary | null>(null);
  const [done, setDone] = useState<ImportSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [create, setCreate] = useState(false);

  async function pick(f: File | undefined) {
    setCheck(null); setDone(null); setErr(null);
    if (!f) return;
    if (f.size > 15_000_000) { setErr('Planilha grande demais: exporte por partes (por exemplo, mês a mês).'); return; }
    const text = await f.text();
    setFile(f.name); setCsv(text); setBusy(true);
    try { setCheck(await api<ImportSummary>('POST', '/api/v1/greenn-sales/import', { csv: text, dryRun: true })); }
    catch (e) { setErr(e instanceof ApiError ? e.title : 'Não foi possível ler a planilha.'); }
    finally { setBusy(false); }
  }
  async function run() {
    if (!csv) return;
    setBusy(true); setErr(null);
    try { setDone(await api<ImportSummary>('POST', '/api/v1/greenn-sales/import', { csv, dryRun: false, createContacts: create })); setCheck(null); onDone(); }
    catch (e) { setErr(e instanceof ApiError ? e.title : 'Não foi possível importar.'); }
    finally { setBusy(false); }
  }

  return (
    <Panel title="Importar vendas antigas (planilha da Greenn)"
      description="Para os números de vendas valerem desde antes da integração. Na Greenn: Vendas › Exportar (.csv). Entra nos números de vendas e nas compras de cada contato. Não manda mensagem, não dispara automação nem avisa a Meta; criar contatos dos compradores é opcional. Venda que já chegou pelo webhook não entra de novo.">
      <div className="flex flex-col gap-3">
        <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-[6px] border border-line-strong px-3.5 py-2 text-sm font-medium hover:bg-surface-2">
          <FileUp size={16} aria-hidden />{file ? `Trocar planilha (${file})` : 'Escolher planilha .csv'}
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
        {busy ? <p className="text-[13px] text-muted" role="status">Conferindo…</p> : null}
        {err ? <Alert tone="error">{err}</Alert> : null}
        {check ? (
          <div className="rounded-[10px] border border-line bg-surface-2/50 p-3 text-sm">
            <p className="font-medium">Conferência da planilha ({check.lines} vendas, de {br(check.from)} a {br(check.to)})</p>
            <ul className="mt-1 list-disc pl-5 text-[13px]">
              <li><b>{check.newPaid}</b> vendas pagas novas ({money(check.newPaidCents)})</li>
              <li><b>{check.newRefunds}</b> reembolsos novos</li>
              <li><b>{check.skipped}</b> já estavam no CRM (não entram de novo)</li>
              {check.buyersWithoutContact ? <li><b>{check.buyersWithoutContact}</b> compradores ainda não são contatos do CRM</li> : null}
              {check.errorCount ? <li className="text-bad"><b>{check.errorCount}</b> linhas com problema: {check.errors.slice(0, 3).map((x) => `linha ${x.line}: ${x.message}`).join(' · ')}</li> : null}
            </ul>
            {check.buyersWithoutContact ? (
              <label className="mt-3 flex min-h-11 items-start gap-2 text-[13px]">
                <input type="checkbox" className="mt-0.5 size-[18px] shrink-0 accent-[var(--primary)]" checked={create} onChange={(e) => setCreate(e.target.checked)} />
                <span>
                  <b>Criar os {check.buyersWithoutContact} compradores como contatos</b> (nome, e-mail e celular), para usar em campanhas de oferta.
                  Não dispara nenhuma automação nem mensagem.
                </span>
              </label>
            ) : null}
            <div className="mt-3">
              <Button onClick={() => void run()} loading={busy} disabled={!check.newEvents && !(create && check.buyersWithoutContact)}>
                {check.newEvents ? `Importar ${check.newEvents} registros` : create && check.buyersWithoutContact ? 'Criar os contatos' : 'Nada novo para importar'}
              </Button>
            </div>
          </div>
        ) : null}
        {done ? <Alert tone="success">Pronto! {done.imported} registros importados{done.contactsCreated ? `, ${done.contactsCreated} contatos criados` : ''} ({done.linked} vendas ligadas a contatos). Os painéis de Vendas e do cliente já mostram esses números.</Alert> : null}
      </div>
    </Panel>
  );
}
