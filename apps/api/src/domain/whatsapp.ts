// Leitura dos avisos (webhooks) da Evolution API v2 e regras de número.
// Campos conferidos na documentação da Evolution v2 (eventos MESSAGES_UPSERT,
// MESSAGES_UPDATE, SEND_MESSAGE, CONNECTION_UPDATE). A confirmação com um
// servidor real fica registrada em docs/INTEGRATIONS.md.

export type MessageKind = 'text' | 'image' | 'audio' | 'video' | 'document' | 'sticker' | 'location' | 'contact' | 'other';

export type EvoMessage = {
  type: 'message';
  id: string;
  fromMe: boolean;
  /** Mensagem antiga trazida do histórico do celular: só guarda (sem linha do tempo, automações nem "SAIR"). */
  history?: boolean;
  /** Tipo original no WhatsApp (para explicar quando não dá para mostrar). */
  msgType?: string | null;
  /** Número em E.164. Vazio quando o WhatsApp mandou só o identificador privado (@lid) e o número ainda não é conhecido. */
  e164: string;
  /** Identificador privado do WhatsApp ("1234567890@lid" → "1234567890"), quando veio. */
  lid?: string | null;
  pushName: string | null;
  kind: MessageKind;
  text: string | null;
  at: Date;
  media: { base64: string; mimetype: string | null; fileName: string | null } | null;
  /** Veio de um anúncio de clique para o WhatsApp (o WhatsApp manda junto os dados do anúncio). */
  referral?: { sourceId: string | null; headline: string | null; sourceUrl: string | null; ctwaClid: string | null } | null;
};
export type EvoStatus = { type: 'status'; id: string; status: 'sent' | 'delivered' | 'read' | 'failed' };
export type EvoConnection = { type: 'connection'; state: 'open' | 'close' | 'connecting'; e164: string | null };
export type EvoIgnored = { type: 'ignored'; reason: string };
export type EvoEvent = EvoMessage | EvoStatus | EvoConnection | EvoIgnored;

function obj(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}
function str(v: unknown): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
}

/** "messages.upsert", "MESSAGES_UPSERT" → "messages.upsert". */
export function eventName(v: unknown): string {
  return (str(v) ?? '').toLowerCase().replace(/_/g, '.');
}

/** JID de pessoa ("5511999998888@s.whatsapp.net") em E.164. Grupos, listas e canais: null. */
export function jidToE164(jid: string | null | undefined): string | null {
  if (!jid) return null;
  const m = /^(\d{8,15})(?::\d+)?@s\.whatsapp\.net$/.exec(jid);
  return m ? `+${m[1]}` : null;
}

/**
 * Variações do mesmo número no Brasil: o WhatsApp ainda usa, para muitos
 * celulares, o número sem o nono dígito. Devolve o número e a outra forma.
 */
export function phoneVariants(e164: string): string[] {
  const out = [e164];
  const m = /^\+55(\d{2})(\d+)$/.exec(e164);
  if (m) {
    const [, ddd, rest] = m as unknown as [string, string, string];
    if (rest.length === 8 && /^[6-9]/.test(rest)) out.push(`+55${ddd}9${rest}`);
    if (rest.length === 9 && rest.startsWith('9') && /^[6-9]/.test(rest.slice(1))) out.push(`+55${ddd}${rest.slice(1)}`);
  }
  return out;
}

/** Número para a Evolution: só dígitos, com o código do país. */
export function toEvolutionNumber(e164: string): string {
  return e164.replace(/\D/g, '');
}

const KIND_BY_TYPE: Record<string, MessageKind> = {
  conversation: 'text', extendedTextMessage: 'text', imageMessage: 'image', audioMessage: 'audio', pttMessage: 'audio',
  videoMessage: 'video', ptvMessage: 'video', documentMessage: 'document', documentWithCaptionMessage: 'document',
  stickerMessage: 'sticker', locationMessage: 'location', liveLocationMessage: 'location', contactMessage: 'contact',
  contactsArrayMessage: 'contact',
};
// Não viram mensagem no histórico: reações, edições, apagamentos, enquetes internas.
const SKIP_TYPES = new Set(['reactionMessage', 'protocolMessage', 'editedMessage', 'senderKeyDistributionMessage', 'pollUpdateMessage', 'messageContextInfo',
  'encReactionMessage', 'keepInChatMessage', 'pinInChatMessage']);
// Embrulhos: a mensagem de verdade está dentro (temporária, ver uma vez, enviada de outro aparelho, legenda de documento…).
const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'deviceSentMessage',
  'documentWithCaptionMessage', 'associatedChildMessage', 'groupMentionedMessage', 'botInvokeMessage', 'lottieStickerMessage'];
const IGNORED_KEYS = new Set(['messageContextInfo', 'base64', 'contextInfo']);

/** Tira os embrulhos e devolve o tipo e o conteúdo da mensagem de verdade. */
function unwrap(message: Record<string, unknown>, hint: string | null): { type: string; inner: Record<string, unknown>; message: Record<string, unknown> } {
  let msg = message;
  let type = hint && msg[hint] !== undefined ? hint : Object.keys(msg).find((k) => !IGNORED_KEYS.has(k)) ?? hint ?? '';
  for (let i = 0; i < 4 && WRAPPERS.includes(type); i++) {
    const inner = obj(obj(msg[type])?.message);
    if (!inner) break;
    // Documento com legenda continua documento.
    if (type === 'documentWithCaptionMessage') return { type, inner: obj(inner.documentMessage) ?? {}, message: msg };
    msg = inner;
    type = Object.keys(msg).find((k) => !IGNORED_KEYS.has(k)) ?? '';
  }
  return { type, inner: obj(msg[type]) ?? {}, message: msg };
}

/** Texto de tipos menos comuns (respostas a botões e listas, enquete, evento, pedido, anúncio). */
function otherText(type: string, inner: Record<string, unknown>): string | null {
  switch (type) {
    case 'buttonsResponseMessage': return str(inner.selectedDisplayText) ?? str(inner.selectedButtonId);
    case 'templateButtonReplyMessage': return str(inner.selectedDisplayText) ?? str(inner.selectedId);
    case 'listResponseMessage': return str(inner.title) ?? str(obj(inner.singleSelectReply)?.selectedRowId);
    case 'interactiveResponseMessage': return str(obj(inner.body)?.text) ?? str(obj(inner.nativeFlowResponseMessage)?.paramsJson);
    case 'pollCreationMessage': case 'pollCreationMessageV2': case 'pollCreationMessageV3': {
      const opts = Array.isArray(inner.options) ? inner.options.map((o) => str(obj(o)?.optionName)).filter(Boolean) : [];
      return `Enquete: ${str(inner.name) ?? ''}${opts.length ? ` (${opts.join(' / ')})` : ''}`;
    }
    case 'eventMessage': return `Evento: ${str(inner.name) ?? ''}`;
    case 'orderMessage': return `Pedido${str(inner.message) ? `: ${str(inner.message)}` : ''}`;
    case 'productMessage': return `Produto: ${str(obj(obj(inner.product)?.productImage)?.caption) ?? str(obj(inner.product)?.title) ?? ''}`;
    case 'buttonsMessage': case 'templateMessage': case 'interactiveMessage': case 'listMessage': case 'highlyStructuredMessage':
      return findText(inner);
    case 'callLogMesssage': case 'callLogMessage': case 'bcallMessage': return 'Ligação do WhatsApp';
    default: return findText(inner);
  }
}

/** Procura um texto no conteúdo (para tipos novos que o WhatsApp inventar). */
function findText(v: unknown, depth = 0): string | null {
  const o = obj(v);
  if (!o || depth > 4) return null;
  for (const k of ['text', 'conversation', 'caption', 'contentText', 'hydratedContentText', 'body', 'title', 'description', 'selectedDisplayText']) {
    const t = typeof o[k] === 'string' ? (o[k] as string).trim() : str(obj(o[k])?.text);
    if (t) return t;
  }
  for (const [k, x] of Object.entries(o)) {
    if (k === 'contextInfo' || k === 'jpegThumbnail') continue;
    const t = findText(x, depth + 1);
    if (t) return t;
  }
  return null;
}

/** Lê uma mensagem da Evolution (do aviso ou da busca no histórico). */
export function readEvolutionMessage(d: Record<string, unknown>): EvoMessage | EvoIgnored {
  return readMessage(d);
}

/**
 * Anúncio de clique para o WhatsApp no número por QR code: o WhatsApp põe os dados do anúncio
 * no contextInfo da mensagem (externalAdReply) ou marca a origem (conversionSource "FB_Ads").
 */
export function adReferral(d: Record<string, unknown>, inner: Record<string, unknown>, message: Record<string, unknown>): EvoMessage['referral'] {
  const infos = [obj(inner.contextInfo), obj(d.contextInfo), obj(message.messageContextInfo), obj(obj(message.extendedTextMessage)?.contextInfo)]
    .filter((x): x is Record<string, unknown> => !!x);
  for (const ci of infos) {
    const ad = obj(ci.externalAdReply);
    const fromAd = /ad/i.test(str(ad?.sourceType) ?? '') || !!str(ad?.ctwaClid) || ad?.showAdAttribution === true
      || /fb_ads|ctwa|ads?$/i.test(str(ci.conversionSource) ?? '') || /ctwa/i.test(str(ci.entryPointConversionSource) ?? '');
    if (!fromAd) continue;
    return {
      sourceId: str(ad?.sourceId), headline: str(ad?.title) ?? str(ad?.body),
      sourceUrl: str(ad?.sourceUrl), ctwaClid: str(ad?.ctwaClid),
    };
  }
  return null;
}

function readMessage(d: Record<string, unknown>): EvoMessage | EvoIgnored {
  const key = obj(d.key);
  const id = str(key?.id);
  if (!key || !id) return { type: 'ignored', reason: 'sem identificador' };
  const jids = [str(key.remoteJid), str(key.remoteJidAlt), str(key.senderPn), str(d.senderPn)];
  const remote = str(key.remoteJid) ?? '';
  if (/@(g\.us|broadcast|newsletter)$/.test(remote)) return { type: 'ignored', reason: 'grupo, status ou canal' };
  const e164 = jids.map(jidToE164).find((v) => v) ?? null;
  // Endereço privado (@lid): o número pode vir junto (remoteJidAlt/senderPn) ou já ser conhecido de outra mensagem.
  const lid = jids.map((j) => /^(\d{5,25})(?::\d+)?@lid$/.exec(j ?? '')?.[1]).find((v) => v) ?? null;
  if (!e164 && !lid) return { type: 'ignored', reason: 'número não identificado' };
  const raw = obj(d.message) ?? {};
  const hint = str(d.messageType);
  if (hint && SKIP_TYPES.has(hint)) return { type: 'ignored', reason: hint };
  const u = unwrap(raw, hint && !WRAPPERS.includes(hint) ? hint : null);
  const msgType = u.type;
  if (SKIP_TYPES.has(msgType)) return { type: 'ignored', reason: msgType };
  const kind = KIND_BY_TYPE[msgType] ?? 'other';
  const inner = u.inner;
  let text: string | null = null;
  if (msgType === 'conversation') text = str(u.message.conversation);
  else if (msgType === 'extendedTextMessage') text = str(inner.text);
  else if (kind === 'location') {
    const lat = inner.degreesLatitude, lng = inner.degreesLongitude;
    text = typeof lat === 'number' && typeof lng === 'number' ? `Localização: https://maps.google.com/?q=${lat},${lng}` : 'Localização';
  } else if (kind === 'contact') text = str(inner.displayName) ? `Contato: ${str(inner.displayName)}` : 'Contato compartilhado';
  else if (kind === 'other') text = otherText(msgType, inner);
  else text = str(inner.caption) ?? null;
  const base64 = str(raw.base64) ?? str(d.base64);
  const media = base64 && ['image', 'audio', 'video', 'document', 'sticker'].includes(kind)
    ? { base64, mimetype: str(inner.mimetype), fileName: str(inner.fileName) }
    : null;
  const ts = Number(d.messageTimestamp);
  return {
    type: 'message',
    id,
    fromMe: key.fromMe === true,
    e164: e164 ?? '',
    lid,
    pushName: str(d.pushName),
    kind,
    text: text ? text.slice(0, 65536) : null,
    at: Number.isFinite(ts) && ts > 1_000_000_000 ? new Date(ts * 1000) : new Date(),
    media,
    msgType: msgType || null,
    referral: adReferral(d, inner, u.message),
  };
}

const ACK: Record<string, EvoStatus['status']> = {
  SERVER_ACK: 'sent', DELIVERY_ACK: 'delivered', READ: 'read', PLAYED: 'read', ERROR: 'failed',
  '2': 'sent', '3': 'delivered', '4': 'read', '5': 'read', '0': 'failed',
};

function readStatus(d: Record<string, unknown>): EvoStatus | EvoIgnored {
  const id = str(d.keyId) ?? str(obj(d.key)?.id) ?? str(d.messageId);
  const raw = str(d.status) ?? str(obj(d.update)?.status);
  const status = raw ? ACK[raw.toUpperCase()] : undefined;
  if (!id || !status) return { type: 'ignored', reason: 'atualização sem estado' };
  return { type: 'status', id, status };
}

/** Lê um aviso da Evolution. Um aviso pode trazer várias mensagens. */
export function readEvolutionEvent(body: unknown): { instance: string | null; events: EvoEvent[] } {
  const root = obj(body);
  if (!root) return { instance: null, events: [{ type: 'ignored', reason: 'corpo inválido' }] };
  const name = eventName(root.event);
  const instance = str(root.instance);
  const data = root.data;
  const list = Array.isArray(data) ? data.map(obj).filter((x): x is Record<string, unknown> => !!x) : obj(data) ? [obj(data)!] : [];
  if (name === 'messages.upsert' || name === 'send.message') {
    const items = list.flatMap((d) => (Array.isArray(d.messages) ? (d.messages as unknown[]).map(obj).filter((x): x is Record<string, unknown> => !!x) : [d]));
    return { instance, events: items.map(readMessage) };
  }
  if (name === 'messages.update') return { instance, events: list.map(readStatus) };
  if (name === 'connection.update') {
    const d = list[0] ?? {};
    const state = str(d.state);
    if (state !== 'open' && state !== 'close' && state !== 'connecting') return { instance, events: [{ type: 'ignored', reason: 'estado desconhecido' }] };
    return { instance, events: [{ type: 'connection', state, e164: jidToE164(str(d.wuid) ?? undefined) }] };
  }
  return { instance, events: [{ type: 'ignored', reason: name || 'evento sem nome' }] };
}

const RANK: Record<string, number> = { queued: 0, failed: 0, sent: 1, delivered: 2, read: 3 };

/** O estado só avança (um "entregue" atrasado não desfaz o "lida"). */
export function statusAdvances(current: string, next: EvoStatus['status']): boolean {
  if (next === 'failed') return current === 'queued' || current === 'sent';
  return (RANK[next] ?? 0) > (RANK[current] ?? 0);
}
