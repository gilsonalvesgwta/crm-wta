'use client';
import { Suspense, use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Copy, Gauge, Mail, MessageCircle, Pause, Pencil, Phone, Play, SquarePen, Trash2, XCircle } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { dateTime } from '@/lib/admin-types';
import { phone, type Page } from '@/lib/crm';
import { CALL_STATUS, CAMPAIGN_STATUS, CAMPAIGN_VARIABLES, EXTRA_WHEN, RECIPIENT_STATUS, type Campaign, type OddName, type Recipient, type VoiceReport } from '@/lib/campaigns';
import { renderTemplate } from '@/lib/messages';
import { OddNames } from '@/components/crm/odd-names';
import { Textarea } from '@/components/ui/textarea';
import { useSession } from '@/components/shell/session';
import { CampaignWizard } from '@/components/crm/campaign-wizard';
import { TagPicker } from '@/components/crm/pickers';
import { PaceFields, paceToApi, type Pace } from '@/components/crm/campaign-audience';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { PageHeader, Pagination } from '@/components/ui/misc';
import { Panel } from '@/components/ui/panel';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Confirm } from '@/components/ui/confirm';
import { LoadError, Loading } from '@/components/ui/states';

export default function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense><CampaignView id={id} /></Suspense>;
}

function CampaignView({ id }: { id: string }) {
  const { can } = useSession();
  const router = useRouter();
  const search = useSearchParams();
  const [c, setC] = useState<Campaign | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [editing, setEditing] = useState(false);
  const [pacing, setPacing] = useState(false);
  const [editingText, setEditingText] = useState(false);
  const [odd, setOdd] = useState<{ items: OddName[]; total: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(search.get('salva') ? 'Rascunho salvo.'
    : search.get('editada') ? 'Campanha salva. Clique em Retomar para continuar de onde parou.' : search.get('retomada') ? 'Campanha salva e envio retomado.' : null);
  const [actErr, setActErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'cancel' | 'delete' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setC(await api<Campaign>('GET', `/api/v1/campaigns/${id}`)); setErr(null); } catch (e) { setErr(e instanceof ApiError ? e : new ApiError(0, 'error', 'Não foi possível abrir.')); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  // Pausada ou agendada: quem ainda vai receber e tem nome estranho no cadastro.
  const waiting = c?.status === 'paused' || c?.status === 'scheduled';
  useEffect(() => {
    if (!waiting) { setOdd(null); return; }
    api<{ items: OddName[]; total: number }>('GET', `/api/v1/campaigns/${id}/odd-names`).then(setOdd).catch(() => setOdd(null));
  }, [waiting, id, c?.updatedAt]);
  // Voz: atualiza enquanto há ligações aguardando o resultado da operadora.
  const live = c?.status === 'sending' || c?.status === 'scheduled' || (c?.channel === 'voice' && (c?.stats.callPending ?? 0) > 0);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void load(), c?.status === 'sending' || c?.status === 'scheduled' ? 4000 : 30000);
    return () => clearInterval(t);
  }, [live, load, c?.status]);

  if (!can('campaigns:view')) return <LoadError error={new ApiError(403, 'forbidden', '')} />;
  if (err) return <LoadError error={err} retry={load} />;
  if (!c) return <Loading />;

  if (c.status === 'draft' || editing) {
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <PageHeader title={c.status === 'draft' ? 'Campanha (rascunho)' : 'Editar campanha'} subtitle={c.name} back={{ href: '/campanhas', label: 'Campanhas' }}
          actions={can('campaigns:edit') && c.status !== 'paused' ? <Button variant="ghost" onClick={() => setConfirm('delete')}><Trash2 size={16} aria-hidden />Excluir {c.status === 'draft' ? 'rascunho' : 'campanha'}</Button> : undefined} />
        <Confirm open={confirm === 'delete'} title={c.status === 'draft' ? 'Excluir este rascunho?' : 'Excluir a campanha?'} confirmLabel="Excluir"
          onConfirm={() => { setConfirm(null); void act('delete'); }} onCancel={() => setConfirm(null)}>
          A campanha some da lista. Nada foi enviado ainda.
        </Confirm>
        {actErr ? <Alert tone="error">{actErr}</Alert> : null}
        {msg ? <Alert tone="success">{msg}</Alert> : null}
        {can('campaigns:edit') ? <CampaignWizard initial={c} /> : <Alert tone="info">Você pode ver, mas não editar campanhas.</Alert>}
      </div>
    );
  }

  async function act(action: 'pause' | 'resume' | 'cancel' | 'duplicate' | 'delete') {
    setBusy(action);
    setActErr(null);
    try {
      if (action === 'duplicate') {
        const d = await api<Campaign>('POST', `/api/v1/campaigns/${id}/duplicate`);
        router.push(`/campanhas/${d.id}`);
        return;
      }
      if (action === 'delete') {
        await api('DELETE', `/api/v1/campaigns/${id}`);
        router.push('/campanhas');
        return;
      }
      setC(await api<Campaign>('POST', `/api/v1/campaigns/${id}/${action}`));
      setMsg(action === 'pause' ? 'Campanha pausada.' : action === 'resume' ? 'Envio retomado.' : 'Campanha cancelada.');
    } catch (e) {
      setActErr(e instanceof ApiError ? e.title : 'Não foi possível concluir.');
    } finally {
      setBusy(null);
    }
  }

  const s = c.stats;
  const processed = s.sent + s.failed + s.skipped;
  const pct = s.total ? Math.round((processed / s.total) * 100) : 0;
  const approve = can('campaigns:approve');
  const voice = c.channel === 'voice';
  const cards: [string, number, string?][] = voice ? [
    ['Público', s.total], ['Ligações feitas', s.sent], ['Atenderam', s.answered ?? 0], ['Apertaram tecla', s.pressed ?? 0],
    ['Não atenderam', s.noAnswer ?? 0, 'Não atendeu ou ocupado'], ['Caixa postal', s.machine ?? 0],
    ['Aguardando resultado', s.callPending ?? 0, 'Em andamento, aguardando nova tentativa ou o aviso da operadora'],
    ['Falha na ligação', s.callFailed ?? 0, 'A ligação falhou ou a operadora não informou o resultado'],
    ['Não ligadas', s.failed + s.skipped, 'Pediram para sair, cancelada, sem telefone ou a operadora recusou'],
  ] : [
    ['Público', s.total], ['Enviadas', s.sent], ['Entregues', s.delivered], ['Lidas', s.read], ['Respostas', s.replied],
    ['Falharam', s.failed], ['Não enviadas', s.skipped, 'Pediram para sair, cancelada ou sem contato'],
    ...(c.flowId ? [['Tocaram num botão', c.flowStats?.clicked ?? 0, 'Pessoas que tocaram num botão do fluxo'] as [string, number, string]] : []),
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <PageHeader back={{ href: '/campanhas', label: 'Campanhas' }}
        title={<span className="flex flex-wrap items-center gap-3">{c.name}<Badge tone={CAMPAIGN_STATUS[c.status].tone}>{CAMPAIGN_STATUS[c.status].label}</Badge></span>}
        subtitle={<span className="inline-flex items-center gap-1.5">{voice ? <Phone size={14} aria-hidden /> : c.channel === 'email' ? <Mail size={14} aria-hidden /> : <MessageCircle size={14} aria-hidden />}
          {voice ? `Ligação${c.voiceProvider ? ` · ${c.voiceProvider.name}` : ''}` : c.channel === 'email' ? 'E-mail' : 'WhatsApp'}{c.account && !voice ? ` · ${c.account.name}` : ''}{c.description ? ` · ${c.description}` : ''}</span>}
        actions={<div className="flex flex-wrap gap-2">
          {approve && (c.status === 'scheduled' || c.status === 'paused') ? <Button variant="secondary" onClick={() => setEditing(true)}><Pencil size={16} aria-hidden />{c.status === 'paused' ? 'Editar campanha' : 'Editar'}</Button> : null}
          {approve && (c.status === 'sending' || c.status === 'scheduled') ? <Button variant="secondary" loading={busy === 'pause'} onClick={() => void act('pause')}><Pause size={16} aria-hidden />Pausar</Button> : null}
          {approve && c.status === 'paused' ? <Button loading={busy === 'resume'} onClick={() => void act('resume')}><Play size={16} aria-hidden />Retomar</Button> : null}
          {can('campaigns:edit') && !c.flowId && (c.status === 'paused' || c.status === 'scheduled'
            || (c.channel === 'voice' && (c.status === 'sending' || c.status === 'done') && (c.voice?.whatsapp || c.voice?.sms)))
            ? <Button variant="secondary" onClick={() => setEditingText(true)}><SquarePen size={16} aria-hidden />{c.channel === 'voice' && c.status !== 'paused' && c.status !== 'scheduled' ? 'Editar WhatsApp/SMS' : 'Editar mensagem'}</Button> : null}
          {approve && ['scheduled', 'sending', 'paused'].includes(c.status) ? <Button variant="secondary" onClick={() => setPacing(true)}><Gauge size={16} aria-hidden />Ritmo e limites</Button> : null}
          {can('campaigns:edit') ? <Button variant="secondary" loading={busy === 'duplicate'} onClick={() => void act('duplicate')}><Copy size={16} aria-hidden />Duplicar</Button> : null}
          {approve && ['scheduled', 'sending', 'paused'].includes(c.status) ? <Button variant="danger" onClick={() => setConfirm('cancel')}><XCircle size={16} aria-hidden />Cancelar</Button> : null}
          {can('campaigns:edit') && (c.status === 'done' || c.status === 'canceled' || c.status === 'scheduled') ? <Button variant="ghost" aria-label="Excluir campanha" onClick={() => setConfirm('delete')}><Trash2 size={16} aria-hidden /></Button> : null}
        </div>} />
      {msg ? <Alert tone="success">{msg}</Alert> : null}
      {actErr ? <Alert tone="error">{actErr}</Alert> : null}
      {c.status === 'paused' && c.lastError === 'Pausa programada' ? <Alert tone="info">Pausa programada. Clique em Retomar para continuar de onde parou.</Alert>
        : c.status === 'paused' && c.lastError ? <Alert tone="error">Pausada sozinha: {c.lastError} Resolva e clique em Retomar.</Alert> : null}
      {c.status === 'sending' && c.channel === 'voice' && s.total > 0 && processed >= s.total ? <Alert tone="info">Todos já receberam a primeira ligação. A campanha continua enquanto há resultados para chegar, novas tentativas agendadas ou WhatsApp na fila: dá para pausar e corrigir o WhatsApp/SMS. Antes de cada nova tentativa o público é conferido de novo.</Alert> : null}
      {c.status === 'sending' && can('campaigns:edit') ? <p className="text-[13px] text-muted">Para mudar o público, a conta ou qualquer outra opção, clique em Pausar: aparecem “Editar mensagem” e “Editar campanha”. Quem já recebeu não muda; ao retomar, o público é conferido de novo e a fila segue as mudanças. Antes de cada envio o CRM confere se o contato ainda está no público (ex.: se já recebeu por outra campanha e ganhou a etiqueta excluída, fica de fora).</p> : null}
      {odd?.total ? <OddNames items={odd.items} total={odd.total} /> : null}
      {editingText ? <ContentDialog campaign={c} odd={odd?.items ?? []} onClose={() => setEditingText(false)}
        onSaved={(n) => { setEditingText(false); setC(n); setMsg(n.status === 'paused' ? 'Mensagem atualizada. Clique em Retomar para continuar com o texto novo.' : 'Mensagem atualizada.'); }} /> : null}
      {c.status === 'sending' && c.lastError?.startsWith('Limite de') ? <Alert tone="info">{c.lastError}</Alert> : null}
      {c.pauseAt && ['scheduled', 'sending'].includes(c.status) ? <Alert tone="info">Pausa automática marcada para {dateTime.format(new Date(c.pauseAt))}.</Alert> : null}
      {can('campaigns:edit') ? <SuccessTag campaign={c} onSaved={(n, tagged) => { setC(n); setMsg(n.successTagIds?.length ? `Etiquetas salvas: ${tagged} contato(s) que já receberam foram marcados; os próximos envios com sucesso também serão.` : 'Etiquetas removidas da campanha (quem já foi marcado continua com elas).'); }} /> : null}
      {pacing ? <PaceDialog open campaign={c} onClose={() => setPacing(false)} onSaved={(n) => { setPacing(false); setC(n); setMsg('Ritmo e limites atualizados. O envio segue de onde parou.'); }} /> : null}
      {c.status === 'scheduled' && c.scheduledAt ? <Alert tone="info">Envio marcado para {dateTime.format(new Date(c.scheduledAt))}.</Alert> : null}

      <Panel title="Andamento" description={c.startedAt ? `Começou ${dateTime.format(new Date(c.startedAt))}${c.finishedAt ? `, terminou ${dateTime.format(new Date(c.finishedAt))}` : ''}. Ritmo: ${c.perMinute} por minuto${c.windowStart ? `, das ${c.windowStart} às ${c.windowEnd}` : ''}${c.windowDays?.length ? `, ${c.windowDays.map((d) => DAY[d]).join(', ')}` : ''}${c.maxPerHour ? `, até ${c.maxPerHour}/hora` : ''}${c.maxPerDay ? `, até ${c.maxPerDay}/dia` : ''}.` : undefined}>
        <div className="flex flex-col gap-4">
          <div>
            <div className="mb-1 flex justify-between text-[13px]"><span>{processed} de {s.total} processadas</span><span className="font-semibold">{pct}%</span></div>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="Andamento do envio" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <dl className={`grid grid-cols-2 gap-3 sm:grid-cols-4 ${voice ? 'lg:grid-cols-5' : 'lg:grid-cols-7'}`}>
            {cards.map(([label, n, hint]) => (
              <div key={label} className="rounded-[10px] border border-line p-3" title={hint}>
                <dt className="text-[12px] text-muted">{label}</dt>
                <dd className="text-xl font-semibold">{n}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Panel>

      {voice && s.sent > 0 ? <VoiceReportPanel campaign={c} version={processed + (s.answered ?? 0) + (s.noAnswer ?? 0)} onChanged={() => void load()} /> : null}

      <Recipients id={id} version={processed + (s.answered ?? 0) + (s.noAnswer ?? 0)} voice={voice} />

      {voice ? (
        <Panel title="Ligação">
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[160px_1fr]">
            <dt className="text-muted">Áudio</dt><dd>{c.audio?.name ?? '—'}</dd>
            <dt className="text-muted">Teclas</dt>
            <dd>{c.voice?.digits && Object.keys(c.voice.keys ?? {}).length ? Object.entries(c.voice.keys ?? {}).sort().map(([k, v]) => `${k}: ${v.label || 'sem descrição'}`).join(' · ') : 'Só toca o áudio'}</dd>
            <dt className="text-muted">WhatsApp</dt>
            <dd>{!c.voice?.whatsapp ? 'Não' : c.voice.whatsapp.when === 'by_result' ? (
              <span className="flex flex-col gap-1">
                <span>Atendeu: {c.voice.whatsapp.text || '—'}</span>
                <span>Caixa postal: {c.voice.whatsapp.machineText || '—'}</span>
                <span>Não atendeu: {c.voice.whatsapp.missedText || '—'}</span>
              </span>
            ) : `${EXTRA_WHEN[c.voice.whatsapp.when]}: ${c.voice.whatsapp.text}`}</dd>
            <dt className="text-muted">SMS junto</dt><dd>{c.voice?.sms ? `${EXTRA_WHEN[c.voice.sms.when]}: ${c.voice.sms.text}` : 'Não'}</dd>
          </dl>
        </Panel>
      ) : null}

      <Panel title="Mensagem" className={voice ? 'hidden' : undefined}>
        {c.subject ? <p className="mb-1 font-semibold">{c.subject}</p> : null}
        {c.flow ? <p className="mb-1 text-[13px] text-muted">Transmissão com o fluxo <Link href={`/whatsapp/fluxos/${c.flow.id}`} className="font-medium text-ink underline">{c.flow.name}</Link>: o modelo e os botões vêm do fluxo; os resultados de cada botão ficam em WhatsApp › Resultados.</p> : null}
        {c.template ? <p className="mb-1 text-[13px] text-muted">Modelo do WhatsApp oficial: <span className="font-mono">{c.template.name}</span> · valores: {c.templateParams.join(', ') || '—'}</p> : null}
        {!c.template && c.bodyVariants?.length ? <p className="mb-1 text-[12px] font-semibold uppercase text-muted">Versão 1</p> : null}
        <p className="whitespace-pre-wrap text-sm">{c.template ? c.template.body : c.body}</p>
        {!c.template ? (c.bodyVariants ?? []).map((v, i) => (
          <div key={i} className="mt-3 border-t border-line pt-3">
            <p className="mb-1 text-[12px] font-semibold uppercase text-muted">Versão {i + 2}</p>
            <p className="whitespace-pre-wrap text-sm">{v}</p>
          </div>
        )) : null}
        {!c.template && c.bodyVariants?.length ? <p className="mt-3 text-[12px] text-muted">Cada contato recebe uma das {c.bodyVariants.length + 1} versões, sorteada na hora do envio.</p> : null}
      </Panel>

      <Confirm open={confirm === 'cancel'} title="Cancelar a campanha?" confirmLabel="Cancelar campanha"
        onConfirm={() => { setConfirm(null); void act('cancel'); }} onCancel={() => setConfirm(null)}>
        Quem ainda não recebeu não recebe mais. O que já foi enviado continua no histórico.
      </Confirm>
      <Confirm open={confirm === 'delete'} title="Excluir a campanha?" confirmLabel="Excluir"
        onConfirm={() => { setConfirm(null); void act('delete'); }} onCancel={() => setConfirm(null)}>
        O relatório some. As mensagens enviadas continuam no histórico dos contatos.
      </Confirm>
    </div>
  );
}

function Recipients({ id, version, voice }: { id: string; version: number; voice: boolean }) {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<Recipient> | null>(null);
  useEffect(() => {
    const qs = new URLSearchParams({ page: String(page), pageSize: '25' });
    if (status) qs.set('status', status);
    api<Page<Recipient>>('GET', `/api/v1/campaigns/${id}/recipients?${qs}`).then(setData).catch(() => setData(null));
  }, [id, status, page, version]);
  return (
    <Panel title="Destinatários">
      <div className="flex flex-col gap-3">
        <div role="group" aria-label="Filtrar destinatários" className="flex flex-wrap gap-1">
          {[['', 'Todos'], ['sent', 'Enviadas'], ['pending', 'Na fila'], ['failed', 'Falharam'], ['skipped', 'Não enviadas']].map(([v, label]) => (
            <button key={v} type="button" aria-pressed={status === v} onClick={() => { setStatus(v!); setPage(1); }}
              className={`h-8 rounded-full px-3 text-[13px] font-medium ${status === v ? 'bg-primary text-primary-fg' : 'border border-line text-muted hover:text-ink'}`}>{label}</button>
          ))}
        </div>
        {!data ? <Loading /> : data.items.length === 0 ? <p className="text-[13px] text-muted">Ninguém aqui.</p> : (
          <>
            <ul className="flex flex-col">
              {data.items.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2 text-sm first:border-t-0">
                  <span className="min-w-0"><Link href={`/contatos/${r.contactId}`} className="font-medium hover:underline">{r.name}</Link>
                    <span className="ml-2 text-[13px] text-muted">{r.address.startsWith('+') ? phone(r.address) : r.address}</span></span>
                  <span className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
                    {voice && r.callStatus ? <Badge tone={CALL_STATUS[r.callStatus].tone}>{CALL_STATUS[r.callStatus].label}</Badge> : null}
                    {voice && r.callDigits ? <span className="font-medium text-ink">apertou {r.callDigits}</span> : null}
                    {voice && r.callSeconds ? <span>{r.callSeconds}s</span> : null}
                    {voice && r.callAttempts ? <span>{(r.callStatus === 'answered' || r.callStatus === 'machine') ? `na ${r.callAttempts}ª tentativa` : `${r.callAttempts} tentativa${r.callAttempts > 1 ? 's' : ''}`}</span> : null}
                    {voice && r.callRecordingUrl ? <a href={r.callRecordingUrl} target="_blank" rel="noreferrer" className="font-medium text-ink underline">ouvir gravação</a> : null}
                    {voice && r.callExtras?.whatsapp ? <span>WhatsApp {EXTRA_STATE[r.callExtras.whatsapp] ?? r.callExtras.whatsapp}</span> : null}
                    {voice && r.callExtras?.sms ? <span>SMS {EXTRA_STATE[r.callExtras.sms] ?? r.callExtras.sms}</span> : null}
                    {voice && r.status === 'sent' ? '' : RECIPIENT_STATUS[r.status]}{r.messageStatus === 'read' ? ' · lida' : r.messageStatus === 'delivered' ? ' · entregue' : ''}
                    {r.sentAt ? ` · ${dateTime.format(new Date(r.sentAt))}` : ''}{r.reason ? ` · ${r.reason}` : ''}
                  </span>
                </li>
              ))}
            </ul>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
          </>
        )}
      </div>
    </Panel>
  );
}

const DAY: Record<number, string> = { 1: 'seg', 2: 'ter', 3: 'qua', 4: 'qui', 5: 'sex', 6: 'sáb', 7: 'dom' };

function localInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Muda ritmo, horário, dias, limites e pausa programada, também durante o envio. */
function PaceDialog({ open, campaign: c, onClose, onSaved }: { open: boolean; campaign: Campaign; onClose: () => void; onSaved: (c: Campaign) => void }) {
  const [perMinute, setPerMinute] = useState(c.perMinute);
  const [useWindow, setUseWindow] = useState(!!c.windowStart);
  const [ws, setWs] = useState(c.windowStart ?? '08:00');
  const [we, setWe] = useState(c.windowEnd ?? '20:00');
  const [pace, setPace] = useState<Pace>({ windowDays: c.windowDays ?? [], maxPerHour: c.maxPerHour ? String(c.maxPerHour) : '', maxPerDay: c.maxPerDay ? String(c.maxPerDay) : '', pauseAt: localInput(c.pauseAt) });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const n = await api<Campaign>('PATCH', `/api/v1/campaigns/${c.id}/pace`, {
        perMinute, windowStart: useWindow ? ws : null, windowEnd: useWindow ? we : null, ...paceToApi(pace),
      });
      onSaved(n);
    } catch (e) {
      setErr(e instanceof ApiError ? [e.title, e.errors[0]?.message].filter(Boolean).join(' ') : 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Ritmo e limites" description="Vale na hora, também com a campanha em andamento. O envio continua de onde parou."
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={busy} onClick={save}>Salvar</Button></>}>
      <div className="flex flex-col gap-4">
        {err ? <Alert tone="error">{err}</Alert> : null}
        <Select label="Ritmo de envio" value={String(perMinute)} onChange={(e) => setPerMinute(Number(e.target.value))} className="max-w-xs">
          {[1, 2, 5, 10, 20, 30, 60, 120].map((n) => <option key={n} value={n}>{n} por minuto</option>)}
        </Select>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" checked={useWindow} onChange={(e) => setUseWindow(e.target.checked)} className="size-[18px] accent-[var(--primary)]" />Enviar só dentro de um horário
        </label>
        {useWindow ? (
          <div className="grid max-w-sm grid-cols-2 gap-2">
            <Field label="Das" type="time" value={ws} onChange={(e) => setWs(e.target.value)} />
            <Field label="Às" type="time" value={we} onChange={(e) => setWe(e.target.value)} />
          </div>
        ) : null}
        <PaceFields value={pace} onChange={(p) => setPace((cur) => ({ ...cur, ...p }))} />
      </div>
    </Dialog>
  );
}

/** Etiquetas de quem recebeu com sucesso: escolher marca também quem já recebeu. */
function SuccessTag({ campaign: c, onSaved }: { campaign: Campaign; onSaved: (c: Campaign, tagged: number) => void }) {
  const initial = c.successTagIds ?? (c.successTagId ? [c.successTagId] : []);
  const [tags, setTags] = useState<string[]>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const changed = tags.join(',') !== initial.join(',');
  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<Campaign & { tagged: number }>('PATCH', `/api/v1/campaigns/${c.id}/success-tag`, { tagIds: tags });
      onSaved(r, r.tagged);
    } catch (e) {
      setErr(e instanceof ApiError ? e.title : 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Etiqueta de quem recebeu" className="flex flex-wrap items-end gap-3 rounded-[10px] border border-line bg-surface p-4">
      <div className="min-w-[260px] flex-1">
        <TagPicker label={c.channel === 'voice' ? 'Etiquetas de quem atendeu' : 'Etiquetas de quem recebeu com sucesso'} value={tags} onChange={(v) => setTags(v.slice(0, 10))} />
        <p className="mt-1 text-[12px] text-muted">Uma ou mais (até 10), para filtrar depois quem recebeu esta campanha. Ao salvar, marca também quem já recebeu.</p>
      </div>
      {err ? <Alert tone="error">{err}</Alert> : null}
      <Button variant="secondary" loading={busy} disabled={!changed} onClick={save}>Salvar etiquetas</Button>
    </section>
  );
}

/** Corrige o texto com a campanha pausada ou agendada; a fila recebe o texto novo. */
function ContentDialog({ campaign: c, odd, onClose, onSaved }: { campaign: Campaign; odd: OddName[]; onClose: () => void; onSaved: (c: Campaign) => void }) {
  const voice = c.channel === 'voice';
  const [body, setBody] = useState(c.body ?? '');
  const [subject, setSubject] = useState(c.subject ?? '');
  const [params, setParams] = useState<string[]>(c.templateParams ?? []);
  const [wa, setWa] = useState(c.voice?.whatsapp?.text ?? '');
  const [waMachine, setWaMachine] = useState(c.voice?.whatsapp?.machineText ?? '');
  const [waMissed, setWaMissed] = useState(c.voice?.whatsapp?.missedText ?? '');
  const byResult = c.voice?.whatsapp?.when === 'by_result';
  const [sms, setSms] = useState(c.voice?.sms?.text ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  const sample = odd[0];
  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const payload = voice ? { ...(c.voice?.whatsapp ? { whatsappText: wa } : {}), ...(byResult ? { whatsappMachineText: waMachine, whatsappMissedText: waMissed } : {}), ...(c.voice?.sms ? { smsText: sms } : {}) }
        : c.templateId ? { templateParams: params } : { body, subject: c.channel === 'email' ? subject : null };
      onSaved(await api<Campaign>('PATCH', `/api/v1/campaigns/${c.id}/content`, payload));
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, 'error', 'Não foi possível salvar.'));
    } finally {
      setBusy(false);
    }
  }
  const vars = (text: string, set: (v: string) => void) => (
    <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
      <span>Inserir:</span>
      {[...CAMPAIGN_VARIABLES.map((v) => `{{${v.key}}}`), '{{primeiro_nome|cliente}}'].map((v) => (
        <button key={v} type="button" onClick={() => set(`${text}${v}`)} className="rounded-full border border-line px-2 py-0.5 font-mono hover:bg-surface-2">{v}</button>
      ))}
    </div>
  );
  const preview = (text: string) => (
    <div className="rounded-[10px] bg-bg p-3 text-sm">
      <p className="mb-1 text-[12px] text-muted">Exemplos de como chega</p>
      <p className="whitespace-pre-wrap">• Maria Souza: {renderTemplate(text, { nome: 'Maria Souza', primeiro_nome: 'Maria', empresa: 'sua empresa' })}</p>
      {sample ? <p className="whitespace-pre-wrap">• “{sample.name}” ({sample.problem}): {renderTemplate(text, { nome: '', primeiro_nome: '', empresa: 'sua empresa' })}</p> : null}
    </div>
  );
  return (
    <Dialog open onClose={onClose} title="Editar mensagem" width={680}
      description={voice ? 'Vale para os próximos envios (inclusive os WhatsApp na fila e as próximas tentativas). Quem já recebeu não muda.' : 'Vale para quem ainda está na fila. Quem já recebeu não muda.'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={busy} onClick={save}>Salvar mensagem</Button></>}>
      <div className="flex flex-col gap-4">
        {err ? <Alert tone="error">{err.errors[0]?.message ?? err.title}</Alert> : null}
        {voice ? (
          <>
            {c.voice?.whatsapp && byResult ? (
              <>
                <Textarea whatsapp label="WhatsApp para quem atendeu" rows={3} value={wa} onChange={(e) => setWa(e.target.value)} error={err?.fieldError('whatsappText')} />{vars(wa, setWa)}
                <Textarea whatsapp label="WhatsApp para quem caiu na caixa postal" rows={3} value={waMachine} onChange={(e) => setWaMachine(e.target.value)} />{vars(waMachine, setWaMachine)}
                <Textarea whatsapp label="WhatsApp para quem não atendeu nenhuma tentativa" rows={3} value={waMissed} onChange={(e) => setWaMissed(e.target.value)} />{vars(waMissed, setWaMissed)}
              </>
            ) : c.voice?.whatsapp ? <><Textarea whatsapp label="Mensagem do WhatsApp" rows={5} value={wa} onChange={(e) => setWa(e.target.value)} error={err?.fieldError('whatsappText')} />{vars(wa, setWa)}{preview(wa)}</> : null}
            {c.voice?.sms ? <><Textarea label="Texto do SMS" rows={3} maxLength={612} value={sms} onChange={(e) => setSms(e.target.value)} error={err?.fieldError('smsText')} />{vars(sms, setSms)}{preview(sms)}</> : null}
            {!c.voice?.whatsapp && !c.voice?.sms ? <p className="text-[13px] text-muted">Esta campanha de voz só toca o áudio: não há texto para editar.</p> : null}
          </>
        ) : c.templateId ? (
          <>
            <p className="text-[13px] text-muted">No WhatsApp oficial, o texto do modelo é aprovado pela Meta; aqui você muda o valor de cada variável.</p>
            {params.map((v, i) => (
              <Field key={i} label={`{{${i + 1}}}`} value={v} onChange={(e) => setParams(params.map((x, k) => (k === i ? e.target.value : x)))} />
            ))}
            <p className="text-[12px] text-muted">Use {'{{primeiro_nome|cliente}}'} para não sair nome estranho.</p>
          </>
        ) : (
          <>
            {c.channel === 'email' ? <Field label="Assunto" value={subject} onChange={(e) => setSubject(e.target.value)} error={err?.fieldError('subject')} /> : null}
            <Textarea whatsapp={c.channel === 'whatsapp'} label="Mensagem" rows={8} value={body} onChange={(e) => setBody(e.target.value)} error={err?.fieldError('body')} />
            {vars(body, setBody)}
            {preview(body)}
          </>
        )}
      </div>
    </Dialog>
  );
}

const EXTRA_STATE: Record<string, string> = { sent: 'enviado', failed: 'falhou', queued: 'na fila', sending: 'enviando', skipped: 'não enviado' };

const pctOf = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '—');

/** Relatório da ligação: atendimento, quanto tempo ouviram e teclas. */
function VoiceReportPanel({ campaign: c, version, onChanged }: { campaign: Campaign; version: number; onChanged?: () => void }) {
  const storeKey = `crm.voz.relatorio.${c.id}`;
  const [saved] = useState<{ early?: number; duration?: number }>(() => { try { return JSON.parse(localStorage.getItem(storeKey) ?? '{}'); } catch { return {}; } });
  const [early, setEarly] = useState(String(saved.early ?? 5));
  const [duration, setDuration] = useState(saved.duration ? String(saved.duration) : '');
  const [r, setR] = useState<VoiceReport | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sendExtras, setSendExtras] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [recheckMsg, setRecheckMsg] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  async function recheck() {
    setRechecking(true);
    setRecheckMsg(null);
    try {
      const x = await api<{ reopened: number; updated: number; corrected?: number }>('POST', `/api/v1/campaigns/${c.id}/voice-recheck`, { sendExtras });
      setRecheckMsg(`${x.reopened} ligação(ões) sem resultado conferidas de novo (${x.updated} com resultado agora)${x.corrected ? `; ${x.corrected} corrigida(s) para "atendeu"` : ''}. As que ainda estão com novas tentativas atualizam sozinhas.`);
      onChanged?.();
      setTick((t) => t + 1);
    } catch (e) {
      setRecheckMsg(e instanceof ApiError ? e.title : 'Não foi possível buscar os resultados.');
    } finally {
      setRechecking(false);
    }
  }
  const earlyN = Math.min(120, Math.max(1, Number(early) || 5));
  const durN = Number(duration) >= 1 ? Math.min(600, Math.round(Number(duration))) : null;

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      const qs = new URLSearchParams({ early: String(earlyN), ...(durN ? { duration: String(durN) } : {}) });
      api<VoiceReport>('GET', `/api/v1/campaigns/${c.id}/voice-report?${qs}`)
        .then((x) => { if (alive) { setR(x); setErr(null); } })
        .catch((e) => { if (alive) setErr(e instanceof ApiError ? e.title : 'Não foi possível carregar o relatório.'); });
      try { localStorage.setItem(storeKey, JSON.stringify({ early: earlyN, ...(durN ? { duration: durN } : {}) })); } catch { /* sem armazenamento */ }
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [c.id, earlyN, durN, version, storeKey, tick]);

  const max = Math.max(1, ...(r?.retention.map((x) => x.count) ?? [1]));
  const tiles: [string, string, string?][] = r ? [
    ['Atenderam (pessoa)', `${r.answered}`, `${pctOf(r.answered, r.called)} das ligações feitas · sem a caixa postal`],
    ['Pessoa com certeza', `${r.confirmedPeople ?? r.pressed}`, r.messageSeconds ? 'apertaram tecla ou desligaram antes do fim' : 'apertaram tecla (informe quanto dura a mensagem)'],
    ['Ouviram até o final', r.listenedAll === null ? '—' : `${r.listenedAll}`, r.listenedAll === null ? 'Informe quanto dura a mensagem'
      : `${pctOf(r.listenedAll, r.withSeconds)} de quem atendeu${r.listenedNoKey ? ` · ${r.listenedNoKey} sem tecla` : ''}`],
    [`Desligaram em até ${r.earlySeconds} s`, `${r.hungUpEarly}`, `${pctOf(r.hungUpEarly, r.withSeconds)} de quem atendeu`],
    ['Tempo médio na linha', r.avgSeconds === null ? '—' : `${r.avgSeconds} s`, r.medianSeconds === null ? undefined : `metade ficou até ${r.medianSeconds} s`],
    ['Apertaram tecla', `${r.pressed}`, `${pctOf(r.pressed, r.answered)} de quem atendeu`],
    ['Caixa postal', `${r.machine}`, r.machine ? [r.machineListenedAll ? `${r.machineListenedAll} com o áudio inteiro` : null, r.machineAvgSeconds !== null && r.machineAvgSeconds !== undefined ? `média ${r.machineAvgSeconds} s` : null, 'fora das contas de tempo'].filter(Boolean).join(' · ') : undefined],
    ['Atendidas pela operadora', `${r.reached ?? r.answered + r.machine}`, 'pessoa + caixa postal (como no painel da operadora)'],
    ['Não atenderam', `${r.noAnswer + r.busy}`, r.busy ? `${r.busy} ocupado` : undefined],
    ['Aguardando resultado', `${r.inProgress}`, 'Em andamento ou aguardando nova tentativa'],
    ['Falharam / não ligadas', `${r.failed + r.notCalled}`],
  ] : [];

  return (
    <Panel title="Relatório da ligação" description={r?.inProgress ? `${r.inProgress} ligação(ões) ainda sem resultado final (em andamento ou aguardando nova tentativa).` : 'Resultado das ligações conforme a operadora informou.'}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-3">
          <Field label="Desligou nos primeiros (segundos)" type="number" min={1} max={120} value={early} onChange={(e) => setEarly(e.target.value)} className="w-56" />
          <Field label="A mensagem dura (segundos)" type="number" min={1} max={600} value={duration} placeholder={r?.messageSeconds ? String(r.messageSeconds) : ''}
            onChange={(e) => setDuration(e.target.value)} className="w-56"
            hint={durN ? 'Valor informado por você.' : r?.messageSeconds ? (r.messageEstimated ? 'Estimado pelo texto falado; ajuste se precisar.' : 'Medido pelo áudio; ajuste se precisar.') : 'Informe para calcular quem ouviu até o final.'} />
        </div>
        {err ? <Alert tone="error">{err}</Alert> : null}
        {r && (r.silent || c.voiceProvider?.provider === 'velip') ? (
          <Alert tone={r.silent ? 'warning' : 'info'}>
            <div className="flex flex-col gap-2">
              <p>{r.silent
                ? `${r.silent} ligação(ões) ficaram como falha porque a operadora não informou o resultado a tempo. Dá para buscar o resultado de novo na operadora.`
                : 'Os números não batem com o painel da operadora? Confira de novo: o CRM busca o resultado de cada ligação e corrige as que foram atendidas numa nova tentativa.'}</p>
              <label className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" checked={sendExtras} onChange={(e) => setSendExtras(e.target.checked)} />
                Enviar agora o WhatsApp/SMS configurado para quem atendeu (ou não atendeu)
              </label>
              {recheckMsg ? <p className="text-[13px]">{recheckMsg}</p> : null}
              <Button variant="secondary" className="self-start" loading={rechecking} onClick={() => void recheck()}>Buscar os resultados na operadora</Button>
            </div>
          </Alert>
        ) : null}
        {!r && !err ? <Loading /> : null}
        {r ? (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {tiles.map(([label, n, hint]) => (
                <div key={label} className="rounded-[10px] border border-line p-3">
                  <dt className="text-[12px] text-muted">{label}</dt>
                  <dd className="text-xl font-semibold tabular-nums">{n}</dd>
                  {hint ? <dd className="text-[12px] text-muted">{hint}</dd> : null}
                </div>
              ))}
            </dl>
            <p className="text-[12px] text-muted">
              Tempo na linha, &ldquo;ouviram até o final&rdquo; e &ldquo;desligaram&rdquo; contam só quem atendeu (pessoa): a caixa postal fica de fora porque grava o áudio inteiro.
              {r.listenedNoKey ? ` Dos que ouviram até o final, ${r.listenedNoKey} não apertaram tecla: podem ser pessoas ou caixa postal que a operadora não identificou.` : ''}
              {' '}Para ter certeza de que é pessoa, peça na mensagem para apertar uma tecla (ex.: &ldquo;aperte 1 para falar com a gente&rdquo;).
            </p>
            {r.retention.length ? (
              <section aria-label="Quantos ainda estavam na linha" className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold">Quantos ainda estavam na linha</h3>
                <ul className="flex flex-col gap-1">
                  {r.retention.map((x) => (
                    <li key={x.second} className="grid grid-cols-[72px_1fr_96px] items-center gap-2 text-[13px]">
                      <span className="tabular-nums text-muted">{x.second === r.messageSeconds ? 'até o fim' : `${x.second} s`}</span>
                      <span className="h-3 overflow-hidden rounded-full bg-surface-2"><span className="block h-full bg-primary" style={{ width: `${(x.count / max) * 100}%` }} /></span>
                      <span className="tabular-nums">{x.count} ({pctOf(x.count, r.withSeconds)})</span>
                    </li>
                  ))}
                </ul>
                <p className="text-[12px] text-muted">Conta a partir do momento em que a pessoa atendeu, entre os {r.withSeconds} que atenderam com duração informada pela operadora.</p>
              </section>
            ) : <p className="text-sm text-muted">Ainda não há ligações atendidas com duração informada.</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              {r.byAttempt?.length ? (
                <section aria-label="Em qual tentativa atendeu" className="sm:col-span-2">
                  <h3 className="mb-1 text-sm font-semibold">Em qual tentativa atendeu</h3>
                  <table className="w-full text-[13px]">
                    <thead><tr className="text-left text-muted"><th className="py-1 font-medium">Tentativa</th><th className="py-1 text-right font-medium">Atenderam</th><th className="py-1 text-right font-medium">Caixa postal</th><th className="py-1 text-right font-medium">% de quem atendeu</th></tr></thead>
                    <tbody>
                      {r.byAttempt.map((b) => {
                        const all = r.byAttempt!.reduce((s, x) => s + x.answered, 0);
                        return (
                          <tr key={b.attempt} className="border-t border-line">
                            <td className="py-1">{b.attempt}ª</td>
                            <td className="py-1 text-right tabular-nums">{b.answered}</td>
                            <td className="py-1 text-right tabular-nums">{b.machine}</td>
                            <td className="py-1 text-right tabular-nums">{pctOf(b.answered, all)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <p className="mt-1 text-[12px] text-muted">Campanhas anteriores a 01/12 tinham as novas tentativas feitas pela operadora e não aparecem aqui.</p>
                </section>
              ) : null}
              <section aria-label="Tempo na linha">
                <h3 className="mb-1 text-sm font-semibold">Tempo na linha</h3>
                <table className="w-full text-[13px]"><tbody>
                  {r.buckets.map((b) => <tr key={b.label} className="border-t border-line"><td className="py-1">{b.label}</td><td className="py-1 text-right tabular-nums">{b.count}</td></tr>)}
                </tbody></table>
              </section>
              <section aria-label="Teclas e mensagens">
                <h3 className="mb-1 text-sm font-semibold">Teclas e mensagens</h3>
                <table className="w-full text-[13px]"><tbody>
                  {r.keys.map((k) => <tr key={k.key} className="border-t border-line"><td className="py-1">Tecla {k.key}{c.voice?.keys?.[k.key]?.label ? ` · ${c.voice.keys[k.key]!.label}` : ''}</td><td className="py-1 text-right tabular-nums">{k.count}</td></tr>)}
                  {c.voice?.whatsapp ? <tr className="border-t border-line"><td className="py-1">WhatsApp enviado</td><td className="py-1 text-right tabular-nums">{r.whatsappSent}</td></tr> : null}
                  {c.voice?.whatsapp?.when === 'by_result' ? ([['Para quem atendeu', r.waAnswered], ['Para caixa postal', r.waMachine], ['Para quem não atendeu', r.waMissed]] as const).map(([l, n]) => (
                    <tr key={l} className="border-t border-line"><td className="py-1 pl-3 text-muted">{l}</td><td className="py-1 text-right tabular-nums">{n ?? 0}</td></tr>
                  )) : null}
                  {c.voice?.whatsapp && r.whatsappQueued ? <tr className="border-t border-line"><td className="py-1" title="Sai um a cada 10 segundos, dentro do horário da campanha">WhatsApp na fila</td><td className="py-1 text-right tabular-nums">{r.whatsappQueued}</td></tr> : null}
                  {c.voice?.sms ? <tr className="border-t border-line"><td className="py-1">SMS enviado</td><td className="py-1 text-right tabular-nums">{r.smsSent}</td></tr> : null}
                  {!r.keys.length && !c.voice?.whatsapp && !c.voice?.sms ? <tr><td className="py-1 text-muted">Nenhuma tecla apertada.</td></tr> : null}
                </tbody></table>
              </section>
            </div>
          </>
        ) : null}
      </div>
    </Panel>
  );
}
