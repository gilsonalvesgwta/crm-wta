'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { AlertCircle, AtSign, RefreshCw, CalendarClock, Check, CheckCheck, Clock, Download, FileText, Mail, MessageCircle, MessageSquareText, Paperclip, Play, Send, X } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { fileSize, fmtDateTime, phone } from '@/lib/crm';
import { CHANNEL_NAME, KIND_LABEL, KIND_NAME, STATUS_LABEL, channelOfKind, cleanLinkEnd, defaultParams, fillHeader, fillTemplate, renderTemplate, slotHint, slotLabel, slotLink, templateSlots, type Channel, type Message, type QuickReply, type SendAccount, type WaTemplate } from '@/lib/messages';
import { useSession } from '@/components/shell/session';
import { ScheduleDialog } from './schedule-dialog';
import { ReplySuggestions, suggestionsFor, type Suggestion } from './reply-suggestions';
import type { Contact } from '@/lib/crm';
import { MediaPreview, VoiceRecorder } from './media';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Spinner } from '@/components/ui/spinner';
import { WaPreview, WaText, WaToolbar } from '@/components/ui/wa-format';

type Target = { phones: string[]; emails: string[]; instagram?: string[] };

/** Envio com arquivo: campos antes do arquivo, como a API espera. */
async function sendWithFile(base: string, fields: Record<string, string>, file: File): Promise<Message> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v) fd.append(k, v);
  fd.append('file', file);
  const res = await fetch(`${base}/messages/file`, { method: 'POST', credentials: 'same-origin', headers: { 'x-crm-request': '1' }, body: fd });
  const data = await res.json().catch(() => null) as (Message & { title?: string; type?: string; errors?: { field: string; message: string }[] }) | null;
  if (!res.ok) throw new ApiError(res.status, data?.type ?? 'error', res.status === 413 ? 'O arquivo é grande demais.' : data?.title ?? 'Não foi possível enviar.', data?.errors ?? []);
  return data as Message;
}

function StatusIcon({ m }: { m: Message }) {
  const label = STATUS_LABEL[m.status];
  const icon = m.status === 'queued' ? <Clock size={13} aria-hidden />
    : m.status === 'failed' ? <AlertCircle size={13} aria-hidden className="text-bad" />
    : m.status === 'read' ? <CheckCheck size={14} aria-hidden className="text-info" />
    : m.status === 'delivered' ? <CheckCheck size={14} aria-hidden />
    : m.status === 'sent' ? <Check size={14} aria-hidden /> : null;
  return icon ? <span className="inline-flex items-center gap-1" title={label}>{icon}<span className="sr-only">{label}</span></span> : null;
}

const MEDIA_ACTION: Record<string, string> = {
  audio: 'Ouvir áudio', image: 'Ver imagem', video: 'Ver vídeo', document: 'Abrir documento', sticker: 'Ver figurinha',
};

/**
 * Arquivo da mensagem. Quando chegou sem ele, busca no WhatsApp ao pedir. É o
 * mesmo componente antes e depois de o arquivo existir: a atualização da
 * conversa não troca o player (o áudio continua tocando).
 */
function MessageMedia({ m, out }: { m: Message; out: boolean }) {
  const [file, setFile] = useState<Message['file']>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const shown = file ?? m.file;
  if (shown) return <MediaPreview file={shown} kind={m.kind} out={out} autoPlay={!!file && m.kind === 'audio'} />;
  const label = KIND_LABEL[m.kind] ?? 'Mensagem';
  if (m.account?.kind !== 'whatsapp_evolution' && m.account?.kind !== 'instagram') return !m.body ? <p className="italic text-muted">{label}</p> : null;
  async function load() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<Message>('POST', `/api/v1/messages/${m.id}/media`);
      if (r.file) setFile(r.file);
    } catch (e) {
      setErr(e instanceof ApiError ? e.title : 'Não foi possível carregar o arquivo.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <button type="button" onClick={() => void load()} disabled={busy}
        className={`flex items-center gap-2 self-start rounded-full px-3 py-1.5 text-[13px] font-medium ${out ? 'bg-black/10' : 'bg-surface-2'} hover:underline disabled:opacity-70`}>
        {busy ? <Spinner /> : m.kind === 'audio' || m.kind === 'video' ? <Play size={14} aria-hidden /> : <Download size={14} aria-hidden />}
        {MEDIA_ACTION[m.kind] ?? label}
      </button>
      {err ? <p role="alert" className="text-[12px] text-bad">{err}</p> : null}
    </div>
  );
}

/** Mensagem que chegou sem conteúdo (tipo novo ou ainda cifrada): busca de novo no WhatsApp. */
function MissingContent({ m, out }: { m: Message; out: boolean }) {
  const [got, setGot] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (got) {
    return (
      <>
        {got.file ? <MediaPreview file={got.file} kind={got.kind} out={out} autoPlay={false} /> : null}
        {got.body ? <p className="whitespace-pre-wrap break-words">{got.body}</p> : null}
      </>
    );
  }
  async function load() {
    setBusy(true);
    setErr(null);
    try {
      setGot(await api<Message>('POST', `/api/v1/messages/${m.id}/media`));
    } catch (e) {
      setErr(e instanceof ApiError ? e.title : 'Não foi possível carregar a mensagem.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <p className="italic text-muted">Mensagem sem conteúdo no CRM</p>
      <button type="button" onClick={() => void load()} disabled={busy}
        className={`flex items-center gap-2 self-start rounded-full px-3 py-1.5 text-[13px] font-medium ${out ? 'bg-black/10' : 'bg-surface-2'} hover:underline disabled:opacity-70`}>
        {busy ? <Spinner /> : <Download size={14} aria-hidden />}Carregar mensagem
      </button>
      {err ? <p role="alert" className="text-[12px] text-bad">{err}</p> : null}
    </div>
  );
}

/** Texto com os links clicáveis (abrem em outra aba). */
function Linked({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (i % 2 === 0) return p;
        const url = p.replace(/[.,;:!?)]+$/, '');
        return <span key={i}><a href={url} target="_blank" rel="noopener noreferrer" className="break-all underline">{url}</a>{p.slice(url.length)}</span>;
      })}
    </>
  );
}

function Bubble({ m, extra }: { m: Message; extra?: ReactNode }) {
  const out = m.direction === 'out';
  return (
    <li className={`flex ${out ? 'justify-end' : 'justify-start'}`}>
      <div className={`flex max-w-[min(560px,88%)] flex-col gap-1 rounded-[10px] px-3 py-2 text-sm ${out
        ? m.status === 'failed' ? 'border border-bad bg-bad-soft text-ink' : 'bg-accent-soft text-ink'
        : 'border border-line bg-surface text-ink'}`}>
        <p className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
          {m.channel === 'email' ? <Mail size={13} aria-hidden /> : m.channel === 'instagram' ? <AtSign size={13} aria-hidden /> : <MessageCircle size={13} aria-hidden />}
          <span>{CHANNEL_NAME[m.channel]}{m.account ? ` · ${m.account.name}` : ''}</span>
          {out ? <span>· {m.automation ? `automação "${m.automation.name}"` : m.flow ? `fluxo "${m.flow.name}"` : m.campaign ? `campanha "${m.campaign.name}"` : m.sentBy?.name ?? 'pelo celular'}</span> : null}
        </p>
        {m.subject ? <p className="font-semibold">{m.subject}</p> : null}
        {m.file || MEDIA_ACTION[m.kind] ? <MessageMedia m={m} out={out} />
          : !m.body && m.kind === 'other' && m.channel === 'whatsapp' ? <MissingContent m={m} out={out} />
            : !m.body ? <p className="italic text-muted">{KIND_LABEL[m.kind] ?? 'Mensagem'}</p> : null}
        {m.body ? (m.channel === 'whatsapp' ? <p><WaText text={m.body} /></p> : <p className="whitespace-pre-wrap break-words"><Linked text={m.body} /></p>) : null}
        {m.status === 'failed' && m.error ? <p className="text-[12px] font-medium text-bad">{m.error}</p> : null}
        {extra}
        <p className="flex items-center justify-end gap-1.5 text-[11px] text-muted">
          <time dateTime={m.createdAt}>{fmtDateTime.format(new Date(m.createdAt))}</time>
          {out ? <StatusIcon m={m} /> : null}
          {out && m.channel === 'email' ? <span className="sr-only">para {m.remote}</span> : null}
        </p>
      </div>
    </li>
  );
}

/**
 * Histórico de mensagens de um contato (WhatsApp e e-mail) com a caixa de
 * envio. Dentro de uma conversa, mostra e envia só pelo canal dela.
 * Atualiza sozinho a cada poucos segundos. Digite "/" para as respostas prontas.
 */
export function MessageThread({ contactId, contactName, conversation, target, canSend, onActivity, height = 'h-[520px]', preferAccountId }: {
  contactId: string; contactName?: string; conversation?: { id: string; channel: Channel };
  target: Target; canSend: boolean; onActivity?: () => void; height?: string;
  /** Número escolhido no filtro da lista de conversas: abre direto nele. */
  preferAccountId?: string;
}) {
  const { me, can } = useSession();
  const [scheduling, setScheduling] = useState(false);
  const [scheduledMsg, setScheduledMsg] = useState<string | null>(null);
  const base = conversation ? `/api/v1/conversations/${conversation.id}` : `/api/v1/contacts/${contactId}`;
  const [items, setItems] = useState<Message[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  // Cadastro do contato: para sugerir "atualizar o cadastro" quando a pessoa responde o nome, o e-mail ou o aniversário.
  const [contact, setContact] = useState<Contact | null>(null);
  const canEditContact = can('contacts:edit');
  const loadContact = useCallback(async () => {
    if (!canEditContact) return;
    setContact(await api<Contact>('GET', `/api/v1/contacts/${contactId}`).catch(() => null));
  }, [contactId, canEditContact]);
  useEffect(() => { void loadContact(); }, [loadContact]);
  const [accounts, setAccounts] = useState<SendAccount[] | null>(null);
  const [accountId, setAccountId] = useState('');
  // Número (conexão) mostrado: cada número com a sua conversa, sem misturar. 'all': todos juntos; 'removed': números que saíram.
  const [lane, setLane] = useState<string | null>(null);
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  // Rascunho deixado por outra tela (ex.: Pós-venda) para esta conversa.
  const [text, setText] = useState(() => {
    if (!conversation || typeof window === 'undefined') return '';
    try {
      const k = `crm-draft:${conversation.id}`;
      const v = sessionStorage.getItem(k) ?? '';
      sessionStorage.removeItem(k);
      return v;
    } catch {
      return '';
    }
  });
  const [file, setFile] = useState<File | null>(null);
  // Áudio gravado no CRM (vai como mensagem de voz).
  const [voice, setVoice] = useState<File | null>(null);
  const [voiceUrl, setVoiceUrl] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  const [replies, setReplies] = useState<QuickReply[] | null>(null);
  // WhatsApp oficial: modelo aprovado (obrigatório para começar a conversa ou depois de 24 h).
  const [templates, setTemplates] = useState<WaTemplate[] | null>(null);
  const [tplOpen, setTplOpen] = useState(false);
  const [tpl, setTpl] = useState<{ t: WaTemplate; params: string[] } | null>(null);
  const [picker, setPicker] = useState<{ query: string; viaButton: boolean } | null>(null);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const textArea = useRef<HTMLTextAreaElement>(null);
  const lastCount = useRef(0);
  const activity = useRef(onActivity);
  activity.current = onActivity;

  const isConversation = !!conversation;
  const load = useCallback(async () => {
    try {
      const r = await api<{ items: Message[] }>('GET', `${base}/messages`);
      setItems(r.items);
      setLoadErr(null);
      if (r.items.some((m) => m.direction === 'in' && !m.seenAt)) {
        await api('POST', isConversation ? `${base}/seen` : `${base}/messages/seen`).catch(() => undefined);
        // O menu atualiza o número de conversas não lidas.
        window.dispatchEvent(new Event('crm-unread'));
        activity.current?.();
      }
    } catch (e) {
      setLoadErr(e instanceof ApiError ? e.title : 'Não foi possível carregar as mensagens.');
    }
    // Depende só do endereço: o objeto da conversa muda a cada atualização da tela, e recarregar do zero
    // desmontava as mensagens (o áudio que estava tocando parava).
  }, [base, isConversation]);

  useEffect(() => {
    setItems(null);
    lastCount.current = 0;
    void load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 5000);
    return () => clearInterval(t);
  }, [load]);

  // WhatsApp por QR code: ao abrir, traz do celular o que faltar (mensagens do cliente e as mandadas pelo celular).
  const [syncing, setSyncing] = useState<'idle' | 'busy' | string>('idle');
  const syncId = conversation?.channel === 'whatsapp' ? conversation.id : null;
  const sync = useCallback(async (force: boolean) => {
    if (!syncId) return;
    setSyncing('busy');
    try {
      const r = await api<{ added: number }>('POST', `/api/v1/conversations/${syncId}/sync${force ? '?force=1' : ''}`, {});
      if (r.added) await load();
      setSyncing(force ? (r.added ? `${r.added} mensagem(ns) trazida(s) do celular` : 'Já está tudo aqui') : 'idle');
    } catch {
      setSyncing(force ? 'Não foi possível falar com o celular agora' : 'idle');
    }
  }, [syncId, load]);
  useEffect(() => { void sync(false); }, [sync]);

  const [preview, setPreview] = useState(false);
  const [fallbackId, setFallbackId] = useState('');
  const only = conversation?.channel;
  useEffect(() => {
    if (!canSend) return;
    api<{ items: SendAccount[] }>('GET', '/api/v1/channels/available').then((r) => {
      const usable = r.items.filter((a) => !only || channelOfKind(a.kind) === only);
      setAccounts(usable);
      const preferred = usable.find((a) => a.kind === 'whatsapp_evolution' && target.phones.length) ?? usable.find((a) => a.kind === 'whatsapp_cloud' && target.phones.length)
        ?? usable.find((a) => a.kind === 'email_smtp' && target.emails.length) ?? usable[0];
      if (preferred) setFallbackId(preferred.id);
    }).catch(() => setAccounts([]));
  }, [canSend, only, target.phones.length, target.emails.length]);

  useEffect(() => {
    if (!canSend) return;
    api<{ items: QuickReply[] }>('GET', '/api/v1/quick-replies').then((r) => setReplies(r.items)).catch(() => setReplies([]));
  }, [canSend]);

  // Rola para a mensagem mais nova quando chega uma.
  useEffect(() => {
    if (items && items.length !== lastCount.current) {
      lastCount.current = items.length;
      list.current?.scrollTo({ top: list.current.scrollHeight });
    }
  }, [items]);

  // Números que aparecem nesta conversa (na ordem da última mensagem), e o último por onde a pessoa escreveu.
  const laneOf = (m: Message) => (m.account ? m.account.id : 'removed');
  const lanes = useMemo(() => {
    const out = new Map<string, { id: string; name: string; address: string | null; last: string }>();
    for (const m of items ?? []) {
      if (m.channel !== (conversation?.channel ?? m.channel)) continue;
      const id = laneOf(m);
      out.set(id, { id, name: m.account?.name ?? 'Número removido', address: m.account?.address ?? null, last: m.createdAt });
    }
    return [...out.values()].sort((a, b) => b.last.localeCompare(a.last));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, conversation?.channel]);
  const lastIn = useMemo(() => [...(items ?? [])].reverse().find((m) => m.direction === 'in') ?? null, [items]);
  const sendable = (id: string | null | undefined) => !!id && !!accounts?.some((a) => a.id === id);
  // Ao abrir: o número escolhido no filtro, ou aquele por onde a pessoa escreveu por último.
  useEffect(() => {
    if (lane !== null || !items || accounts === null) return;
    if (preferAccountId && lanes.some((l) => l.id === preferAccountId)) { setLane(preferAccountId); return; }
    const pick = lastIn ? laneOf(lastIn) : lanes[0]?.id;
    setLane(lanes.length > 1 && pick ? pick : 'all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lane, items, accounts, lanes, lastIn, preferAccountId]);
  useEffect(() => { setLane(null); }, [contactId, conversation?.id]);
  // Respondendo: pelo número da aba; em "Todos", pelo último número da pessoa (se ainda conectado).
  useEffect(() => {
    if (accounts === null || lane === null) return;
    const want = lane !== 'all' && lane !== 'removed' && sendable(lane) ? lane
      : sendable(lastIn?.account?.id) ? lastIn!.account!.id
      : sendable(lanes.find((l) => sendable(l.id))?.id) ? lanes.find((l) => sendable(l.id))!.id
      : fallbackId;
    setAccountId((cur) => (lane !== 'all' || !cur || !sendable(cur) ? want : cur));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lane, accounts, lastIn?.account?.id, fallbackId]);
  const shown = !items || lane === null || lane === 'all' || lanes.length < 2 ? items : items.filter((m) => laneOf(m) === lane);
  const laneLocked = lane !== null && lane !== 'all' && lane !== 'removed' && sendable(lane) && lanes.length > 1;
  const laneGone = lane !== null && lane !== 'all' && !sendable(lane) && lanes.length > 1;
  // A pessoa escreveu por último para outro número (ainda conectado): avisa antes de mandar pelo número errado.
  // Só compara números do mesmo canal (escolher e-mail para quem falou no WhatsApp é uma escolha consciente).
  const chosen = accounts?.find((a) => a.id === accountId);
  const mismatch = chosen && lastIn?.account && sendable(lastIn.account.id) && lastIn.account.id !== chosen.id
    && lastIn.channel === channelOfKind(chosen.kind) ? lastIn.account : null;

  const account = accounts?.find((a) => a.id === accountId);
  const isEmail = account?.kind === 'email_smtp';
  const isInstagram = account?.kind === 'instagram';
  const isCloud = account?.kind === 'whatsapp_cloud';
  const options = isEmail ? target.emails : isInstagram ? (target.instagram ?? []) : target.phones;
  const channel: Channel = account ? channelOfKind(account.kind) : 'whatsapp';
  const tplVars = tpl ? templateSlots(tpl.t) : 0;
  const tplReady = !!tpl && tpl.params.slice(0, tplVars).filter((x) => x.trim()).length >= tplVars;
  const tenantName = me.tenants.find((t) => t.id === me.tenantId)?.name ?? '';
  const vars = { nome: contactName ?? '', primeiro_nome: (contactName ?? '').split(/\s+/)[0] ?? '', empresa: tenantName, atendente: me.user.name };
  const norm = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const matches = picker && replies
    ? replies.filter((r) => r.channel === channel && (!picker.query || norm(`${r.shortcut} ${r.title} ${r.body}`).includes(norm(picker.query)))).slice(0, 8)
    : [];

  function choose(r: QuickReply) {
    setText(renderTemplate(r.body, vars));
    if (isEmail && r.subject && !subject.trim()) setSubject(renderTemplate(r.subject, vars));
    setPicker(null);
    setTimeout(() => textArea.current?.focus(), 0);
  }

  function onText(v: string) {
    setText(v);
    // "/" no começo abre as respostas prontas, filtrando pelo que vem depois.
    const m = /^\/([^\s]*)$/.exec(v);
    if (m) { setPicker({ query: m[1] ?? '', viaButton: false }); setActive(0); } else if (picker && !picker.viaButton) setPicker(null);
  }

  function keepVoice(f: File | null) {
    setVoice(f);
    setVoiceUrl((old) => { if (old) URL.revokeObjectURL(old); return f ? URL.createObjectURL(f) : null; });
    if (f) setFile(null);
  }

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!account || sending) return;
    setSending(true);
    setErr(null);
    try {
      const fields = { accountId, to: isInstagram ? '' : to || options[0] || '', text, subject: isEmail ? subject : '' };
      const m = tpl && isCloud
        ? await api<Message>('POST', `${base}/messages`, { accountId, to: fields.to || null, templateId: tpl.t.id, templateParams: tpl.params.slice(0, tplVars) })
        : voice ? await sendWithFile(base, { ...fields, voice: '1' }, voice)
        : file ? await sendWithFile(base, fields, file)
        : await api<Message>('POST', `${base}/messages`, { accountId, to: fields.to || null, text, subject: isEmail ? subject : null });
      setItems((cur) => [...(cur ?? []), m]);
      if (m.status === 'failed') setErr(new ApiError(0, 'send-failed', m.error ?? 'A mensagem não foi enviada.'));
      else { setText(''); setSubject(''); setFile(null); keepVoice(null); setTpl(null); setTplOpen(false); }
      activity.current?.();
    } catch (e2) {
      const er = e2 instanceof ApiError ? e2 : new ApiError(0, 'error', 'Não foi possível enviar.');
      setErr(er);
      if (er.type === 'outside-window' && isCloud) void openTemplates();
    } finally {
      setSending(false);
    }
  }

  async function openTemplates() {
    setTplOpen(true);
    if (!account) return;
    try {
      setTemplates((await api<{ items: WaTemplate[] }>('GET', `/api/v1/whatsapp-templates?accountId=${account.id}&approved=1`)).items);
    } catch {
      setTemplates([]);
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (picker && matches.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % matches.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i - 1 + matches.length) % matches.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(matches[Math.min(active, matches.length - 1)]!); return; }
    }
    if (picker && e.key === 'Escape') { e.preventDefault(); setPicker(null); return; }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit();
  }

  const pickerId = `respostas-${contactId}`;
  return (
    <div className="flex flex-col">
      {syncId ? (
        <div className="flex items-center justify-end gap-2 border-b border-line bg-surface px-3 py-1.5 text-[12px] text-muted">
          {syncing !== 'idle' && syncing !== 'busy' ? <span role="status">{syncing}</span> : null}
          <button type="button" onClick={() => void sync(true)} disabled={syncing === 'busy'} title="Traz do celular as mensagens que faltarem nesta conversa"
            className="inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2 font-medium hover:bg-surface-2 hover:text-ink disabled:opacity-60">
            <RefreshCw size={13} aria-hidden className={syncing === 'busy' ? 'animate-spin' : ''} />Sincronizar com o celular
          </button>
        </div>
      ) : null}
      {lanes.length > 1 ? (
        <div role="tablist" aria-label="Número da conversa" className="flex gap-1 overflow-x-auto border-b border-line bg-surface px-2 py-1.5">
          {lanes.map((l) => (
            <button key={l.id} type="button" role="tab" aria-selected={lane === l.id} onClick={() => setLane(l.id)}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium ${lane === l.id ? 'bg-primary text-primary-fg' : 'border border-line text-muted hover:text-ink'}`}>
              {l.id === 'removed' ? <span aria-hidden>⊘</span> : null}{l.name}{l.address && l.address.startsWith('+') ? ` · ${phone(l.address)}` : ''}
              {l.id !== 'removed' && !sendable(l.id) ? <span className="text-[11px] opacity-80">(desconectado)</span> : null}
            </button>
          ))}
          <button type="button" role="tab" aria-selected={lane === 'all'} onClick={() => setLane('all')}
            className={`inline-flex h-8 shrink-0 items-center rounded-full px-3 text-[13px] font-medium ${lane === 'all' ? 'bg-primary text-primary-fg' : 'border border-line text-muted hover:text-ink'}`}>Todos</button>
        </div>
      ) : null}
      <ul ref={list} aria-label="Mensagens" aria-live="polite" className={`flex ${height} flex-col gap-2 overflow-y-auto bg-bg p-3`}>
        {loadErr ? <li><Alert tone="error">{loadErr}</Alert></li>
          : !items ? <li className="m-auto text-muted"><Spinner label="Carregando mensagens" /></li>
          : !shown || shown.length === 0 ? <li className="m-auto max-w-xs text-center text-[13px] text-muted">{conversation
            ? `Nenhuma mensagem ainda. Escreva abaixo para começar a conversa por ${conversation.channel === 'email' ? 'e-mail' : 'WhatsApp'}.`
            : 'Nenhuma mensagem com este contato ainda. Tudo o que for enviado ou recebido por WhatsApp e e-mail aparece aqui.'}</li>
          : (() => {
            // Sugestões só nas últimas mensagens recebidas, olhando o que a equipe perguntou antes.
            const sugg = new Map<string, Suggestion[]>();
            if (contact) {
              let asked: string | null = null;
              const inbound = (shown ?? []).filter((m) => m.direction === 'in').slice(-10).map((m) => m.id);
              for (const m of shown ?? []) {
                if (m.direction === 'out') { asked = m.body; continue; }
                if (!inbound.includes(m.id) || !m.body) continue;
                const list = suggestionsFor(m.body, asked, contact);
                if (list.length) sugg.set(m.id, list);
              }
            }
            return (shown ?? []).map((m) => <Bubble key={m.id} m={m}
              extra={sugg.get(m.id) && contact ? <ReplySuggestions items={sugg.get(m.id)!} contact={contact} onSaved={loadContact} /> : undefined} />);
          })()}
      </ul>
      {canSend ? (
        accounts && accounts.length === 0 ? (
          <p className="border-t border-line px-3 py-3 text-[13px] text-muted">{only === 'email' ? 'Nenhuma conta de e-mail conectada.' : only === 'whatsapp' ? 'Nenhum WhatsApp conectado.' : 'Nenhum WhatsApp ou e-mail conectado.'} O administrador conecta em Configurações › Canais.</p>
        ) : (
          <form onSubmit={submit} noValidate className="relative flex flex-col gap-2 border-t border-line p-3">
            {err ? <Alert tone="error">{err.fieldError('text') ?? err.fieldError('to') ?? err.fieldError('subject') ?? err.fieldError('file') ?? err.fieldError('accountId') ?? err.title}</Alert> : null}
            {laneGone ? (
              <Alert tone="warning">Este número não está mais conectado: o histórico fica aqui para consulta. Para responder, escolha um número abaixo.</Alert>
            ) : null}
            {mismatch && !laneLocked ? (
              <div role="alert" className="flex flex-wrap items-center gap-2 rounded-[6px] border border-warn bg-warn/10 px-3 py-2 text-[13px]">
                <span><b>Atenção:</b> {contactName?.split(/\s+/)[0] || 'a pessoa'} escreveu por último para <b>{mismatch.name}</b>. Você vai enviar por <b>{account?.name}</b>.</span>
                <button type="button" className="font-semibold text-ink underline" onClick={() => { setAccountId(mismatch.id); setTo(''); setTpl(null); setTplOpen(false); }}>Usar {mismatch.name}</button>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {laneLocked && account ? (
                <p className="flex h-9 min-w-0 flex-1 items-center gap-1.5 truncate rounded-[6px] bg-surface-2 px-2 text-[13px]">
                  Respondendo por <b>{account.name}</b>{account.address ? ` · ${account.address.startsWith('+') ? phone(account.address) : account.address}` : ''}
                </p>
              ) : null}
              <label className="sr-only" htmlFor={`canal-${contactId}`}>Enviar por</label>
              <select id={`canal-${contactId}`} hidden={laneLocked} value={accountId} onChange={(e) => { setAccountId(e.target.value); setTo(''); setErr(null); setTpl(null); setTplOpen(false); }}
                className="h-9 min-w-0 flex-1 rounded-[6px] border border-line-strong bg-surface px-2 text-[13px]">
                {(accounts ?? []).map((a) => (
                  <option key={a.id} value={a.id}>{KIND_NAME[a.kind]} · {a.name}{a.address ? ` · ${a.address.startsWith('+') ? phone(a.address) : a.address}` : ''}</option>
                ))}
              </select>
              {options.length > 1 && !isInstagram ? (
                <>
                  <label className="sr-only" htmlFor={`para-${contactId}`}>Para</label>
                  <select id={`para-${contactId}`} value={to || options[0]} onChange={(e) => setTo(e.target.value)}
                    className="h-9 min-w-0 flex-1 rounded-[6px] border border-line-strong bg-surface px-2 text-[13px]">
                    {options.map((o) => <option key={o} value={o}>{isEmail ? o : phone(o)}</option>)}
                  </select>
                </>
              ) : null}
            </div>
            {account && options.length === 0 ? (
              <p className="text-[13px] text-warn">{isEmail ? 'O contato não tem e-mail cadastrado.' : isInstagram ? 'O contato não tem Instagram (aparece quando a pessoa escreve).' : 'O contato não tem telefone cadastrado.'}</p>
            ) : null}
            {isEmail ? (
              <>
                <label className="sr-only" htmlFor={`assunto-${contactId}`}>Assunto</label>
                <input id={`assunto-${contactId}`} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Assunto" maxLength={998}
                  className="h-9 rounded-[6px] border border-line-strong bg-surface px-3 text-sm" />
              </>
            ) : null}
            {picker ? (
              <div id={pickerId} className="absolute bottom-full left-3 right-3 z-20 mb-1 flex max-h-72 flex-col overflow-hidden rounded-[8px] border border-line bg-surface shadow-lg">
                <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
                  <span className="text-[12px] font-medium text-muted">Respostas prontas de {channel === 'email' ? 'e-mail' : 'WhatsApp'}</span>
                  <button type="button" aria-label="Fechar respostas prontas" onClick={() => setPicker(null)}><X size={14} aria-hidden /></button>
                </div>
                {picker.viaButton ? (
                  <div className="border-b border-line p-2">
                    <label className="sr-only" htmlFor={`${pickerId}-busca`}>Buscar resposta pronta</label>
                    <input id={`${pickerId}-busca`} autoFocus value={picker.query} placeholder="Buscar pelo atalho, título ou texto"
                      onChange={(e) => { setPicker({ query: e.target.value, viaButton: true }); setActive(0); }}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % Math.max(matches.length, 1)); }
                        else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i - 1 + matches.length) % Math.max(matches.length, 1)); }
                        else if (e.key === 'Enter' && matches.length) { e.preventDefault(); choose(matches[Math.min(active, matches.length - 1)]!); }
                        else if (e.key === 'Escape') setPicker(null);
                      }}
                      className="h-9 w-full rounded-[6px] border border-line-strong bg-surface px-3 text-sm" />
                  </div>
                ) : null}
                {!replies ? <p className="p-3 text-[13px] text-muted">Carregando…</p> : matches.length === 0 ? (
                  <p className="p-3 text-[13px] text-muted">Nenhuma resposta pronta{picker.query ? ' com esse atalho' : ''}. Cadastre em Conversas › Respostas prontas.</p>
                ) : (
                  <ul aria-label="Respostas prontas" className="overflow-y-auto">
                    {matches.map((r, i) => (
                      <li key={r.id}>
                        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(r)} aria-current={i === active ? 'true' : undefined}
                          className={`flex w-full flex-col gap-0.5 px-3 py-2 text-left ${i === active ? 'bg-accent-soft' : 'hover:bg-surface-2'}`}>
                          <span className="flex items-center gap-2 text-[13px]"><span className="font-mono font-semibold">/{r.shortcut}</span><span className="truncate font-medium">{r.title}</span></span>
                          <span className="line-clamp-2 text-[12px] text-muted">{renderTemplate(r.body, vars)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
            {isCloud && tplOpen ? (
              <div className="flex flex-col gap-2 rounded-[8px] border border-line bg-surface-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium">Modelo aprovado do WhatsApp oficial</span>
                  <button type="button" aria-label="Fechar modelos" onClick={() => { setTplOpen(false); setTpl(null); }}><X size={14} aria-hidden /></button>
                </div>
                {!templates ? <Spinner label="Carregando modelos" /> : templates.length === 0 ? (
                  <p className="text-[13px] text-muted">Nenhum modelo aprovado neste número. Crie em Configurações › Canais › Modelos.</p>
                ) : (
                  <>
                    <label className="sr-only" htmlFor={`modelo-${contactId}`}>Modelo</label>
                    <select id={`modelo-${contactId}`} value={tpl?.t.id ?? ''} onChange={(e) => {
                      const t = templates.find((x) => x.id === e.target.value);
                      setTpl(t ? { t, params: defaultParams(t, [], contactName ? contactName.split(/\s+/)[0]! : '') } : null);
                    }} className="h-9 rounded-[6px] border border-line-strong bg-surface px-2 text-[13px]">
                      <option value="">Escolha o modelo</option>
                      {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.language})</option>)}
                    </select>
                    {tpl ? (
                      <>
                        {tplVars ? (
                          <div className="grid gap-2 sm:grid-cols-2">
                            {Array.from({ length: tplVars }, (_, i) => (
                              <label key={i} className="flex flex-col gap-1 text-[12px] font-medium">{`Valor de ${slotLabel(tpl.t, i)}`}
                                <input value={tpl.params[i] ?? ''} placeholder={tpl.t.examples[i] ?? ''}
                                  onChange={(e) => { const p = [...tpl.params]; p[i] = e.target.value; setTpl({ ...tpl, params: p }); }}
                                  onBlur={() => { const l = slotLink(tpl.t, i); if (l) { const p = [...tpl.params]; p[i] = cleanLinkEnd(l.url, p[i] ?? ''); setTpl({ ...tpl, params: p }); } }}
                                  className="h-9 rounded-[6px] border border-line-strong bg-surface px-2.5 text-sm font-normal" />
                                {slotHint(tpl.t, i, tpl.params[i] ?? '') ? <span className="font-normal text-muted">{slotHint(tpl.t, i, tpl.params[i] ?? '')}</span> : null}
                                {/* Atalhos: preenche com os dados do contato (ex.: e-mail = login do produto). */}
                                <span className="flex flex-wrap gap-1">
                                  {([['Nome', (contactName ?? '').split(/\s+/)[0] ?? ''], ['E-mail', target.emails[0] ?? ''], ['Telefone', target.phones[0] ?? '']] as const)
                                    .filter(([, v]) => v).map(([l, v]) => (
                                      <button key={l} type="button" onClick={() => { const p = [...tpl.params]; p[i] = v; setTpl({ ...tpl, params: p }); }}
                                        className="rounded-full border border-line px-2 py-0.5 text-[11px] font-normal text-muted hover:text-ink">{l}</button>
                                    ))}
                                </span>
                              </label>
                            ))}
                          </div>
                        ) : null}
                        <div className="rounded-[8px] bg-surface px-3 py-2 text-sm">
                          {tpl.t.header ? <p className="font-semibold">{fillHeader(tpl.t, tpl.params)}</p> : null}
                          <p className="whitespace-pre-wrap">{fillTemplate(tpl.t.body, tpl.params)}</p>
                          {tpl.t.footer ? <p className="text-[12px] text-muted">{tpl.t.footer}</p> : null}
                        </div>
                      </>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}
            {channel === 'whatsapp' && !tpl ? <WaToolbar target={textArea} preview={preview} onPreview={setPreview} /> : null}
            <label className="sr-only" htmlFor={`texto-${contactId}`}>Mensagem</label>
            <textarea ref={textArea} id={`texto-${contactId}`} hidden={!!tpl} value={text} onChange={(e) => onText(e.target.value)} onKeyDown={onKey} rows={3}
              aria-describedby={`dica-${contactId}`}
              placeholder={isEmail ? 'Escreva o e-mail (/ para respostas prontas)' : 'Escreva a mensagem (/ para respostas prontas, Ctrl+Enter envia)'}
              className="resize-y rounded-[6px] border border-line-strong bg-surface px-3 py-2 text-sm" />
            {channel === 'whatsapp' && !tpl && preview ? <WaPreview text={text} /> : null}
            <span id={`dica-${contactId}`} className="sr-only">Digite barra para buscar uma resposta pronta; use as setas e Enter para escolher.</span>
            <input ref={fileInput} type="file" className="sr-only" tabIndex={-1} aria-label="Anexar arquivo à mensagem"
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); keepVoice(null); e.target.value = ''; }} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                {!voice ? <Button type="button" variant="ghost" onClick={() => fileInput.current?.click()}><Paperclip size={16} aria-hidden />Anexar</Button> : null}
                {!isEmail && !voice && !file && !tpl ? <VoiceRecorder disabled={!account || options.length === 0} onRecorded={keepVoice}
                  onError={(msg) => setErr(new ApiError(0, 'voice', msg))} /> : null}
                {voice && voiceUrl ? (
                  <span className="flex min-w-0 items-center gap-1 rounded-[6px] bg-surface-2 px-2 py-1 text-[13px]">
                    <audio controls src={voiceUrl} className="h-8 max-w-[220px]" aria-label="Ouvir a gravação antes de enviar"><track kind="captions" /></audio>
                    <button type="button" aria-label="Descartar a gravação" onClick={() => keepVoice(null)}><X size={14} aria-hidden /></button>
                  </span>
                ) : null}
                {isCloud ? <Button type="button" variant="ghost" aria-expanded={tplOpen} onClick={() => (tplOpen ? (setTplOpen(false), setTpl(null)) : void openTemplates())}><FileText size={16} aria-hidden />Modelo</Button> : null}
                <Button type="button" variant="ghost" aria-expanded={!!picker} aria-controls={picker ? pickerId : undefined}
                  onClick={() => { setPicker(picker ? null : { query: '', viaButton: true }); setActive(0); }}>
                  <MessageSquareText size={16} aria-hidden />Respostas
                </Button>
                {file ? (
                  <span className="flex min-w-0 items-center gap-1 rounded-[6px] bg-surface-2 px-2 py-1 text-[13px]">
                    <span className="truncate">{file.name}</span>
                    <button type="button" aria-label="Tirar o anexo" onClick={() => setFile(null)}><X size={14} aria-hidden /></button>
                  </span>
                ) : null}
              </div>
              <div className="flex gap-2">
                {can('scheduled:manage') && !file && !voice ? (
                  <Button type="button" variant="secondary" disabled={!account || options.length === 0 || !text.trim() || (isEmail && !subject.trim())}
                    onClick={() => setScheduling(true)}><CalendarClock size={16} aria-hidden />Agendar</Button>
                ) : null}
                <Button type="submit" loading={sending} disabled={!account || options.length === 0 || (tpl ? !tplReady : (!text.trim() && !file && !voice) || (isEmail && !subject.trim()))}>
                  <Send size={16} aria-hidden />Enviar
                </Button>
              </div>
            </div>
            {scheduledMsg ? <p role="status" className="text-[13px] text-ok">{scheduledMsg}</p> : null}
          </form>
        )
      ) : null}
      {scheduling ? (
        <ScheduleDialog open contact={{ id: contactId, name: contactName ?? 'este contato' }}
          defaults={{ accountId, text, subject: isEmail ? subject : undefined }}
          onClose={() => setScheduling(false)}
          onSaved={(m) => {
            setScheduling(false);
            setText(''); setSubject('');
            setScheduledMsg(`Agendada para ${fmtDateTime.format(new Date(m.sendAt))}. Veja em Contatos › Ações agendadas.`);
          }} />
      ) : null}
    </div>
  );
}
