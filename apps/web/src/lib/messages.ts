// Canais e mensagens: tipos e rótulos da interface.

export type Message = {
  id: string; channel: 'whatsapp' | 'email' | 'instagram'; direction: 'in' | 'out';
  status: 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | 'received';
  kind: string; remote: string; subject: string | null; body: string | null; error: string | null; contactId: string;
  createdAt: string; sentAt: string | null; deliveredAt: string | null; readAt: string | null; seenAt: string | null;
  account: { id: string; name: string; kind: string; address: string | null } | null;
  sentBy: { id: string; name: string } | null;
  automation?: { id: string; name: string } | null;
  campaign?: { id: string; name: string } | null;
  /** Mandada por um fluxo (WhatsApp oficial ou Instagram). */
  flow?: { id: string; name: string } | null;
  file: { id: string; name: string; contentType: string; sizeBytes: number } | null;
};

export type AccountKind = 'whatsapp_evolution' | 'whatsapp_cloud' | 'email_smtp' | 'instagram';
export type SendAccount = { id: string; kind: AccountKind; name: string; address: string | null; status: string };

/** Canal de cada tipo de conta. */
export const channelOfKind = (k: AccountKind): Channel => (k === 'email_smtp' ? 'email' : k === 'instagram' ? 'instagram' : 'whatsapp');
export const KIND_NAME: Record<AccountKind, string> = {
  whatsapp_evolution: 'WhatsApp', whatsapp_cloud: 'WhatsApp oficial', email_smtp: 'E-mail', instagram: 'Instagram',
};
export const CHANNEL_NAME: Record<Channel, string> = { whatsapp: 'WhatsApp', email: 'E-mail', instagram: 'Instagram' };

export type WaTemplate = {
  id: string; accountId: string; accountName: string; metaId: string | null; name: string; language: string;
  category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION'; header: string | null; body: string; footer: string | null;
  headerFormat?: 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT' | null; headerFileId?: string | null; headerFileName?: string | null;
  buttons: { type: string; text: string; url?: string; phone?: string }[]; examples: string[]; status: string; reason: string | null; updatedAt: string;
};
export const TEMPLATE_STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'neutral' | 'info' }> = {
  APPROVED: { label: 'Aprovado', tone: 'ok' }, PENDING: { label: 'Em análise na Meta', tone: 'info' }, REJECTED: { label: 'Recusado', tone: 'bad' },
  PAUSED: { label: 'Pausado', tone: 'warn' }, DISABLED: { label: 'Desativado', tone: 'bad' }, IN_APPEAL: { label: 'Em recurso', tone: 'info' },
  LIMIT_EXCEEDED: { label: 'Limite excedido', tone: 'warn' },
};
export const templateVariables = (text: string): number => {
  const nums = [...text.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1]));
  return nums.length ? Math.max(...nums) : 0;
};
/** Cabeçalho de texto com {{1}} e links com final variável: os valores vêm depois dos do texto. */
export const headerHasVar = (h: string | null | undefined) => !!h && /\{\{\s*1\s*\}\}/.test(h);
export const urlHasVar = (u: string | null | undefined) => !!u && /\{\{\s*1\s*\}\}\s*$/.test(u);
type TplLike = { body: string; header?: string | null; buttons?: { type: string; text?: string; url?: string | null }[] | null };
const linkButtons = (t: TplLike) => (t.buttons ?? []).filter((b) => b.type === 'URL' && urlHasVar(b.url));
export const templateSlots = (t: TplLike) => templateVariables(t.body) + (headerHasVar(t.header) ? 1 : 0) + linkButtons(t).length;
export const slotLabel = (t: TplLike, i: number) => {
  const n = templateVariables(t.body);
  if (i < n) return `{{${i + 1}}}`;
  const h = headerHasVar(t.header) ? 1 : 0;
  if (i < n + h) return 'Título {{1}}';
  const b = linkButtons(t)[i - n - h];
  return `Final do link do botão “${b?.text ?? ''}”`;
};
/** Começo fixo do link do botão (o que vem antes do {{1}}). */
const linkBase = (url: string | null | undefined) => (url ?? '').replace(/\{\{\s*1\s*\}\}\s*$/, '');
/**
 * Arruma o final do link: aceita o link completo colado, com ou sem barra no começo,
 * e devolve só a parte que entra no lugar do {{1}}.
 */
export function cleanLinkEnd(url: string | null | undefined, value: string): string {
  const base = linkBase(url);
  let v = value.trim();
  if (v.includes('{{')) return v;
  const host = base.replace(/\/+$/, '');
  if (host && v.toLowerCase().startsWith(host.toLowerCase())) v = v.slice(host.length);
  if (base.endsWith('/')) v = v.replace(/^\/+/, '');
  // Modelo que já tem o link inteiro antes do {{1}}: repetir o final duplicaria o link.
  if (v && !v.startsWith('?') && !v.startsWith('&') && base.replace(/\/+$/, '').endsWith(v.replace(/\/+$/, ''))) v = '?utm_source=whatsapp';
  // Colou o próprio link do modelo: o final vira só o rastreio.
  if (!v && value.trim()) v = '?utm_source=whatsapp';
  return v;
}
/** O link do modelo já está completo antes do {{1}} (não termina em /, = ou ?): o final serve só para rastreio. */
export const linkIsComplete = (base: string) => !!base && !/[/=?&#-]$/.test(base);
/** O botão de link da posição i (ou null, se a posição é do texto ou do título). */
export function slotLink(t: TplLike, i: number): { base: string; url: string } | null {
  const n = templateVariables(t.body) + (headerHasVar(t.header) ? 1 : 0);
  const b = i >= n ? linkButtons(t)[i - n] : undefined;
  return b ? { base: linkBase(b.url), url: b.url ?? '' } : null;
}
/** Texto de ajuda do campo: para links, mostra como o link vai ficar. */
export function slotHint(t: TplLike, i: number, value: string): string | undefined {
  const l = slotLink(t, i);
  if (!l) return undefined;
  const end = cleanLinkEnd(l.url, value);
  if (linkIsComplete(l.base)) {
    return `Este modelo já tem o link completo (${l.base}). Aqui vai só um complemento de rastreio, ex.: ?utm_source=whatsapp. Link final: ${l.base}${end || '…'}`;
  }
  return `O link começa com ${l.base} — escreva só o que vem depois (ou cole o link inteiro). Link final: ${l.base}${end || '…'}`;
}
export const fillHeader = (t: TplLike, params: string[]) =>
  t.header && headerHasVar(t.header) ? t.header.replace(/\{\{\s*1\s*\}\}/g, params[templateVariables(t.body)] || '{{1}}') : (t.header ?? '');
/** Valores iniciais: o nome vai na primeira variável do texto e no título. */
export const defaultParams = (t: TplLike, prev: string[], name: string) => {
  const n = templateVariables(t.body);
  return Array.from({ length: templateSlots(t) }, (_, i) => prev[i] ?? (i === 0 && n ? name : i === n && headerHasVar(t.header) ? name : ''));
};
export const fillTemplate = (text: string, params: string[]) => text.replace(/\{\{\s*(\d+)\s*\}\}/g, (_m, n: string) => params[Number(n) - 1] || `{{${n}}}`);

export type Channel = 'whatsapp' | 'email' | 'instagram';
export type ConversationStatus = 'open' | 'waiting' | 'closed';

export type Conversation = {
  id: string; channel: Channel; status: ConversationStatus; contactId: string;
  openedAt: string; firstResponseAt: string | null; lastMessageAt: string; lastInAt: string | null; lastOutAt: string | null; closedAt: string | null;
  assignee: { id: string; name: string } | null; team: { id: string; name: string } | null;
  contact: { id: string; name: string; phone: string | null; email: string | null; instagram?: string | null; tags: { id: string; name: string; color: string }[] };
  unread: number;
  /** Oculta pelo administrador (spam, contato pessoal). */
  hiddenAt?: string | null;
  last: { id: string; direction: 'in' | 'out'; status: string; kind: string; body: string | null; subject: string | null; createdAt: string;
    account?: { id: string; name: string } | null } | null;
  /** Na busca: a mensagem mais recente que tem o texto procurado. */
  match?: { id: string; body: string; direction: 'in' | 'out'; createdAt: string } | null;
};

export const CONVERSATION_STATUS: Record<ConversationStatus, { label: string; tone: 'ok' | 'warn' | 'neutral' | 'info' }> = {
  open: { label: 'Aberta', tone: 'info' },
  waiting: { label: 'Aguardando cliente', tone: 'warn' },
  closed: { label: 'Encerrada', tone: 'neutral' },
};

export type QuickReply = {
  id: string; channel: Channel; shortcut: string; title: string; subject: string | null; body: string; shared: boolean;
  updatedAt: string; createdBy: { id: string; name: string } | null;
};

/** Troca {{variavel}} pelo valor; variável desconhecida ou vazia some. */
export function renderTemplate(template: string, vars: Record<string, string | null | undefined>): string {
  // {{nome}} ou {{Nome}}; {{primeiro_nome|cliente}} usa "cliente" quando o valor está vazio (igual ao servidor).
  let emptied = false;
  const out = template.replace(/\{\{\s*([a-zA-Z_]+)\s*(?:\|([^{}]*))?\}\}/g, (_m, k: string, alt: string | undefined) => {
    const v = (vars[k.toLowerCase()] ?? '').trim();
    if (v) return v;
    const fallback = (alt ?? '').trim();
    if (!fallback) emptied = true;
    return fallback;
  });
  return emptied ? out.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([,.!?;:])/g, '$1') : out;
}

export const REPLY_VARIABLES: { key: string; label: string }[] = [
  { key: 'nome', label: 'Nome completo do contato' },
  { key: 'primeiro_nome', label: 'Primeiro nome do contato' },
  { key: 'empresa', label: 'Nome da sua empresa' },
  { key: 'atendente', label: 'Seu nome' },
];

export type ChannelAccount = {
  id: string; kind: AccountKind; name: string;
  status: 'pending' | 'connecting' | 'connected' | 'disconnected' | 'error';
  address: string | null; instance: string | null; lastError: string | null; connectedAt: string | null; createdAt: string;
  smtp?: { host: string; port: number; secure: boolean; user: string; fromName: string; hasPassword: boolean };
  cloud?: { phoneNumberId: string; wabaId: string; verifiedName: string | null; quality: string | null; hasToken: boolean; viaSignup?: boolean; tokenExpiresAt?: string | null };
  instagram?: { igUserId: string; host: 'instagram' | 'facebook'; hasToken: boolean };
  webhook?: { url: string; verifyToken: string } | null;
};

export const STATUS_LABEL: Record<Message['status'], string> = {
  queued: 'Enviando', sent: 'Enviada', delivered: 'Entregue', read: 'Lida', failed: 'Não enviada', received: 'Recebida',
};

export const KIND_LABEL: Record<string, string> = {
  image: 'Imagem', audio: 'Áudio', video: 'Vídeo', document: 'Documento', sticker: 'Figurinha', location: 'Localização', contact: 'Contato', other: 'Mensagem',
};

export const ACCOUNT_STATUS: Record<ChannelAccount['status'], { label: string; tone: 'ok' | 'warn' | 'bad' | 'neutral' | 'info' }> = {
  pending: { label: 'Não testada', tone: 'neutral' },
  connecting: { label: 'Aguardando QR code', tone: 'info' },
  connected: { label: 'Conectada', tone: 'ok' },
  disconnected: { label: 'Desconectada', tone: 'warn' },
  error: { label: 'Com erro', tone: 'bad' },
};

/** Resumo de uma mensagem numa linha. */
export function preview(m: { kind: string; body: string | null; subject?: string | null; channel?: string }): string {
  if (m.channel === 'email' && m.subject) return m.subject;
  if (m.body) return m.body;
  return KIND_LABEL[m.kind] ?? 'Mensagem';
}
