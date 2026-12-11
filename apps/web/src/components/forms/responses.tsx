'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, RotateCcw, Send, Trash2, X } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { dateTime } from '@/lib/admin-types';
import { RESPONSE_FILTERS, type QualResponse, type QualResponseDetail } from '@/lib/forms';
import { Panel } from '@/components/ui/panel';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Confirm } from '@/components/ui/confirm';
import { Field } from '@/components/ui/field';
import { LoadError, Loading } from '@/components/ui/states';

const PAGE = 50;
const when = (d: string | null | undefined) => (d ? dateTime.format(new Date(d)) : '');
const inputCls = 'h-10 rounded-[6px] border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-primary';

function situation(r: { scheduledAt: string | null; status: string; isQualified: boolean; isLead: boolean }) {
  if (r.scheduledAt) return <Badge tone="ok">Agendou</Badge>;
  if (r.status === 'completed') return r.isQualified ? <Badge tone="ok">Qualificado</Badge> : <Badge>Não qualificado</Badge>;
  if (!r.isLead) return <Badge>Sem contato</Badge>;
  return <Badge tone="warn">Parou no meio</Badge>;
}

const EVENT_LABEL: Record<string, string> = {
  'response.started': 'Começou a responder', 'lead.created': 'Virou lead (deixou o contato)', 'lead.updated': 'Respondeu mais uma pergunta',
  'lead.qualified': 'Qualificado', 'response.completed': 'Concluiu o formulário', 'meeting.scheduled': 'Agendou a reunião', 'lead.abandoned': 'Parou no meio (aviso)',
};

/** Detalhe da resposta: contato, respostas com pontos, origem, linha do tempo e envios às integrações. */
function ResponseDetail({ formId, id, onClose, onChanged }: { formId: string; id: string; onClose: () => void; onChanged: () => void }) {
  const d = useLoad(() => api<QualResponseDetail>('GET', `/api/v1/forms/${formId}/responses/${id}`), [formId, id]);
  const [msg, setMsg] = useState<{ tone: 'success' | 'info' | 'error'; text: string } | null>(null);
  const [del, setDel] = useState(false);
  const r = d.data;

  async function resend() {
    setMsg(null);
    try {
      const x = await api<{ event: string; queued: number }>('POST', `/api/v1/forms/${formId}/responses/${id}/resend`, {});
      setMsg(x.queued ? { tone: 'success', text: `Reenviado às integrações (${x.event}).` } : { tone: 'info', text: 'Nenhuma integração ativa para este evento (aba Integrações).' });
      setTimeout(() => void d.reload(), 1500);
    } catch (e) { setMsg({ tone: 'error', text: e instanceof ApiError ? e.title : 'Não foi possível reenviar.' }); }
  }

  const first = (r?.name ?? '').split(' ')[0];
  const wa = r?.phoneE164 ? `https://wa.me/${r.phoneE164.replace(/\D/g, '')}?text=${encodeURIComponent(`Olá ${first}, tudo bem?`)}` : null;
  const tr = r?.tracking ?? {};
  const MAIN = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id', 'fbclid', 'gclid', 'source_inferred', 'referrer', 'page_url', 'fbp', 'fbc'];
  const origin: [string, string][] = r ? [
    ...MAIN.filter((k) => tr[k]).map((k) => [k, tr[k]!] as [string, string]),
    ...(r.device.device ? [['Aparelho', [r.device.device, r.device.os, r.device.browser].filter(Boolean).join(' · ')] as [string, string]] : []),
    ...(r.device.ip ? [['IP', r.device.ip] as [string, string]] : []),
    ...Object.keys(tr).filter((k) => !MAIN.includes(k) && tr[k]).map((k) => [k, String(tr[k])] as [string, string]),
  ] : [];

  return (
    <Dialog open title={r ? r.name || 'Sem contato' : 'Resposta'} onClose={onClose} width={760}
      description={r ? <span className="mt-1 flex flex-wrap gap-1.5">
        {r.status === 'completed' ? <Badge tone="ok">Concluído</Badge> : <Badge tone="warn">Parcial</Badge>}
        {r.isLead ? (r.isQualified ? <Badge tone="ok">Qualificado</Badge> : <Badge>Não qualificado</Badge>) : <Badge>Sem contato</Badge>}
        {r.scheduledAt ? <Badge tone="info">Agendou</Badge> : null}
        <Badge tone="info">{r.score} pts{r.classification ? ` · ${r.classification}` : ''}</Badge>
      </span> : null}>
      {d.error ? <LoadError error={d.error} retry={d.reload} /> : !r ? <Loading /> : (
        <div className="flex flex-col gap-4 text-sm">
          <div className="flex flex-wrap gap-2">
            {wa ? <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-[6px] border border-line bg-surface px-3.5 text-sm font-medium hover:bg-surface-2">Chamar no WhatsApp</a> : null}
            {r.email ? <a href={`mailto:${r.email}`} className="inline-flex h-10 items-center gap-2 rounded-[6px] border border-line bg-surface px-3.5 text-sm font-medium hover:bg-surface-2">E-mail</a> : null}
            {r.dealId ? <Link href={`/negocios/${r.dealId}`} className="inline-flex h-10 items-center gap-2 rounded-[6px] border border-line bg-surface px-3.5 text-sm font-medium hover:bg-surface-2">Abrir o negócio</Link> : null}
            {r.contactId ? <Link href={`/contatos/${r.contactId}`} className="inline-flex h-10 items-center gap-2 rounded-[6px] border border-line bg-surface px-3.5 text-sm font-medium hover:bg-surface-2">Abrir o contato</Link> : null}
            <Button type="button" variant="secondary" onClick={() => void resend()}><Send size={16} aria-hidden />Reenviar às integrações</Button>
            <Button type="button" variant="danger" onClick={() => setDel(true)}><Trash2 size={16} aria-hidden />Excluir</Button>
          </div>
          {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
          {r.phone || r.email ? <p className="text-[13px] text-muted">{[r.phone, r.email, r.state].filter(Boolean).join(' · ')}</p> : null}
          {r.meeting ? (
            <Alert tone="success">
              Reunião agendada{r.meeting.start_time ? ` para ${new Date(r.meeting.start_time).toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' })}` : ''}
              {r.meeting.location ? <span className="block">{r.meeting.location}</span> : null}
            </Alert>
          ) : null}

          <section aria-labelledby="rd-qa" className="flex flex-col gap-2">
            <h3 id="rd-qa" className="text-sm font-semibold">Respostas</h3>
            {r.qa.map((x) => (
              <div key={x.id} className={`rounded-[8px] border border-line p-3 ${x.answered ? '' : 'bg-surface-2'}`}>
                <div className="flex items-start gap-2 text-[13px] text-muted"><span className="flex-1">{x.title.replace(/\*\*/g, '')}</span>{x.points != null ? <Badge tone="info">+{x.points}</Badge> : null}</div>
                <div className={x.answered ? 'mt-1 font-medium' : 'mt-1 text-[13px] italic text-muted'}>{x.answered ? x.answer : x.visited ? 'Viu, mas não respondeu' : 'Não chegou nesta pergunta'}</div>
                {x.extra ? <div className="mt-1 text-[13px]">“{x.extra}”</div> : null}
              </div>
            ))}
          </section>

          {origin.length ? (
            <section aria-labelledby="rd-or" className="flex flex-col gap-2">
              <h3 id="rd-or" className="text-sm font-semibold">Origem e rastreamento</h3>
              <dl className="grid grid-cols-[minmax(110px,160px)_1fr] gap-x-3 gap-y-1 text-[13px]">
                {origin.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="break-all">{v}</dd></div>)}
              </dl>
            </section>
          ) : null}

          <section aria-labelledby="rd-tl" className="flex flex-col gap-2">
            <h3 id="rd-tl" className="text-sm font-semibold">Linha do tempo</h3>
            <ol className="flex flex-col gap-1.5 border-l-2 border-line pl-3 text-[13px]">
              <li><b>Abriu o formulário</b> <span className="text-muted">· {when(r.createdAt)}</span></li>
              {r.events.filter((e) => e.type !== 'response.started' && e.type !== 'lead.updated').map((e, i) => (
                <li key={i}><b>{EVENT_LABEL[e.type] ?? e.type}</b> <span className="text-muted">· {when(e.at)}</span></li>
              ))}
              {r.status !== 'completed' ? <li className="text-muted">Última atualização · {when(r.updatedAt)}</li> : null}
            </ol>
          </section>

          {r.deliveries.length ? (
            <section aria-labelledby="rd-dl" className="flex flex-col gap-2">
              <h3 id="rd-dl" className="text-sm font-semibold">Envios às integrações</h3>
              <table className="w-full text-left text-[13px]">
                <tbody>
                  {r.deliveries.map((x) => (
                    <tr key={x.id} className="border-t border-line">
                      <td className="py-1.5 pr-3">{x.targetName}</td>
                      <td className="py-1.5 pr-3 font-mono text-[12px]">{x.event}</td>
                      <td className="py-1.5 pr-3" title={x.lastError ?? undefined}>{x.status === 'success' ? <Badge tone="ok">OK</Badge> : x.status === 'failed' ? <Badge tone="bad">Falhou</Badge> : <Badge tone="warn">Na fila</Badge>}</td>
                      <td className="py-1.5 text-muted">{when(x.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}
          <p className="text-[12px] text-muted">ID: <span className="font-mono">{r.id}</span>{r.ending ? ` · Tela final: ${r.ending}` : ''}</p>
        </div>
      )}
      <Confirm open={del} title="Excluir esta resposta?" confirmLabel="Excluir" onCancel={() => setDel(false)}
        onConfirm={async () => { await api('DELETE', `/api/v1/forms/${formId}/responses/${id}`); setDel(false); onChanged(); onClose(); }}>
        A resposta sai do formulário para sempre. O contato e o negócio no CRM continuam.
      </Confirm>
    </Dialog>
  );
}

/** Zerar o formulário antes de uma campanha: apaga todas as respostas e os números (pede APAGAR). */
function ResetDialog({ formId, open, onClose, onDone }: { formId: string; open: boolean; onClose: () => void; onDone: (n: number) => void }) {
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ deleted: number }>('POST', `/api/v1/forms/${formId}/responses/reset`, { confirm: word });
      setWord('');
      onDone(r.deleted);
    } catch (e) { setErr(e instanceof ApiError ? `${e.title} ${e.errors.map((x) => x.message).join(' ')}` : 'Não foi possível apagar.'); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} title="Apagar todas as respostas deste formulário?" onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="danger" loading={busy} disabled={word.trim().toUpperCase() !== 'APAGAR'} onClick={() => void go()}>Apagar tudo</Button></>}>
      <div className="flex flex-col gap-3 text-sm">
        <p>Use antes de começar uma campanha, para os números começarem do zero. <b>Não dá para desfazer.</b></p>
        <ul className="list-disc pl-5 text-[13px]">
          <li>Saem: todas as respostas (completas e parciais), a linha do tempo delas, o histórico de envios às integrações e as visitas da Análise.</li>
          <li>Continuam: o formulário, os links, o destino no CRM e as integrações; os contatos, negócios e compromissos já criados no CRM (apague-os pelo CRM, se forem só testes).</li>
          <li>Os eventos já enviados ao Meta (pixel e API de Conversões) não são apagados lá.</li>
        </ul>
        {err ? <Alert tone="error">{err}</Alert> : null}
        <Field label="Para confirmar, digite APAGAR" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" />
      </div>
    </Dialog>
  );
}

/** Aba "Respostas": filtros, busca, período, anúncio, planilha e o detalhe de cada resposta. */
export function ResponsesPanel({ formId, utm, onClearUtm }: { formId: string; utm?: string | null; onClearUtm?: () => void }) {
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [reset, setReset] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => { setSearch(q.trim()); setLimit(PAGE); }, 350);
    return () => clearTimeout(t);
  }, [q]);
  const params = new URLSearchParams();
  if (search) params.set('q', search);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (utm) params.set('utmContent', utm);
  const qs = params.toString();
  const list = useLoad(() => api<{ total: number; counts: Record<string, number>; items: QualResponse[] }>('GET',
    `/api/v1/forms/${formId}/responses?filter=${filter}&limit=${limit}${qs ? `&${qs}` : ''}`), [formId, filter, limit, qs]);
  return (
    <Panel title="Respostas" description="Cada resposta é gravada a cada pergunta: quem parou no meio também aparece aqui, com a última pergunta que viu."
      actions={<div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={() => void list.reload()}><RotateCcw size={16} aria-hidden />Atualizar</Button>
        <a href={`/api/v1/forms/${formId}/export.csv?filter=${filter}${qs ? `&${qs}` : ''}`}
          className="inline-flex h-10 items-center gap-2 rounded-[6px] border border-line bg-surface px-3.5 text-sm font-medium hover:bg-surface-2"><Download size={16} aria-hidden />Exportar planilha</a>
        <Button variant="danger" onClick={() => { setResetMsg(null); setReset(true); }}><Trash2 size={16} aria-hidden />Apagar todas</Button>
      </div>}>
      {resetMsg ? <div className="mb-3"><Alert tone="success">{resetMsg}</Alert></div> : null}
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[13px] font-medium">Buscar
          <input type="search" className={`${inputCls} w-[260px]`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, WhatsApp ou e-mail" />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-medium">De
          <input type="date" className={inputCls} value={from} onChange={(e) => { setFrom(e.target.value); setLimit(PAGE); }} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-medium">Até
          <input type="date" className={inputCls} value={to} onChange={(e) => { setTo(e.target.value); setLimit(PAGE); }} />
        </label>
        {utm ? (
          <span className="inline-flex h-10 items-center gap-1 rounded-full border border-line bg-surface-2 pl-3 pr-1 text-[13px]">
            Anúncio: <b>{utm}</b>
            <button type="button" aria-label="Tirar o filtro do anúncio" onClick={onClearUtm} className="flex size-8 items-center justify-center rounded-full hover:bg-surface"><X size={14} aria-hidden /></button>
          </span>
        ) : null}
      </div>
      <div role="tablist" aria-label="Filtrar respostas" className="mb-3 flex flex-wrap gap-1.5">
        {RESPONSE_FILTERS.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={filter === x.key} onClick={() => { setFilter(x.key); setLimit(PAGE); }}
            className={`h-8 rounded-full border px-3 text-[13px] font-medium ${filter === x.key ? 'border-primary bg-primary text-primary-fg' : 'border-line bg-surface text-ink hover:bg-surface-2'}`}>
            {x.label}{list.data?.counts ? ` (${list.data.counts[x.key] ?? 0})` : ''}
          </button>
        ))}
      </div>
      {list.error ? <LoadError error={list.error} retry={list.reload} /> : !list.data ? <Loading /> : !list.data.items.length ? (
        <p className="text-[13px] text-muted">Nenhuma resposta neste filtro.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-[13px] text-muted">{list.data.total} resposta(s)</p>
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-[820px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2 pr-3 font-medium">Quando</th><th className="py-2 pr-3 font-medium">Nome</th><th className="py-2 pr-3 font-medium">WhatsApp</th>
                  <th className="py-2 pr-3 font-medium">Situação</th><th className="py-2 pr-3 font-medium">Pontos</th><th className="py-2 pr-3 font-medium">Progresso</th>
                  <th className="py-2 font-medium">Anúncio</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="whitespace-nowrap py-2 pr-3">{when(r.createdAt)}</td>
                    <td className="py-2 pr-3">
                      <button type="button" className="text-left font-medium text-primary hover:underline" onClick={() => setOpen(r.id)}>{r.name || 'Sem contato'}</button>
                      {r.email ? <span className="block text-[12px] text-muted">{r.email}</span> : null}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3">{r.phone || '—'}</td>
                    <td className="py-2 pr-3">{situation(r)}</td>
                    <td className="whitespace-nowrap py-2 pr-3">{r.score}{r.classification ? ` · ${r.classification}` : ''}</td>
                    <td className="max-w-[220px] py-2 pr-3">
                      <span className="block h-1.5 w-24 overflow-hidden rounded-full bg-surface-2" aria-hidden><i className="block h-full bg-primary" style={{ width: `${r.progress ?? (r.status === 'completed' ? 100 : 0)}%` }} /></span>
                      <span className="block truncate text-[12px] text-muted">{r.status === 'completed' ? 'Concluiu' : r.lastQuestion ? `Parou em: ${r.lastQuestion.replace(/\*\*/g, '')}` : '—'}</span>
                    </td>
                    <td className="max-w-[180px] truncate py-2">{r.utmContent || '—'}{r.utmCampaign ? <span className="block truncate text-[12px] text-muted">{r.utmCampaign}</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {list.data.total > list.data.items.length ? <Button variant="secondary" className="self-start" onClick={() => setLimit(limit + PAGE)}>Mostrar mais</Button> : null}
        </div>
      )}
      {open ? <ResponseDetail formId={formId} id={open} onClose={() => setOpen(null)} onChanged={() => void list.reload()} /> : null}
      <ResetDialog formId={formId} open={reset} onClose={() => setReset(false)}
        onDone={(n) => { setReset(false); setResetMsg(`${n} resposta(s) apagada(s). O formulário começa do zero.`); void list.reload(); }} />
    </Panel>
  );
}
