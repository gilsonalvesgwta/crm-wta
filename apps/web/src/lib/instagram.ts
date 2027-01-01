// Fluxos do Instagram e do WhatsApp oficial (estilo Manychat): tipos e regras usadas pelas telas.
// O desenho é o mesmo grafo que a API guarda (apps/api/src/domain/flows.ts).

export type FlowChannel = 'instagram' | 'whatsapp';
export type TriggerType = 'comment' | 'live_comment' | 'dm_keyword' | 'story_reply' | 'story_mention' | 'reaction' | 'wa_broadcast' | 'wa_keyword' | 'wa_ad';
export type NodeType = 'trigger' | 'comment_reply' | 'private_reply' | 'text' | 'template' | 'media' | 'wait' | 'question' | 'ai_chat' | 'condition' | 'random' | 'action';
/** Onde o fluxo roda: Instagram, WhatsApp oficial ou WhatsApp por QR code. */
export type FlowMode = 'instagram' | 'cloud' | 'qr';

export type FlowButton = { id: string; title: string; url?: string | null; keywords?: string[] };
export type TriggerData = {
  type: TriggerType; posts: 'any' | 'chosen'; postIds: string[]; match: 'any' | 'contains' | 'exact'; keywords: string[];
  frequency: 'every' | 'once_per_contact' | 'once_per_post';
  /** WhatsApp: segundos antes da primeira mensagem (0: na hora). */
  startDelaySeconds?: number;
};
export type FlowRule =
  | { kind: 'has_tag' | 'not_tag'; tagId: string }
  | { kind: 'follows' | 'not_follows' }
  | { kind: 'var_equals'; key: string; value: string }
  | { kind: 'var_set' | 'var_empty'; key: string };
export type FlowOp =
  | { kind: 'add_tag' | 'remove_tag'; tagId: string }
  | { kind: 'set_field'; key: string; value: string }
  | { kind: 'set_name'; value: string }
  | { kind: 'create_lead'; title: string }
  | { kind: 'create_deal'; pipelineId: string; title: string }
  | { kind: 'notify'; membershipId: string | null; text: string; whatsapp?: boolean; phone?: string | null }
  | { kind: 'assign'; membershipId: string }
  | { kind: 'move_deal'; pipelineId: string; stageId: string; title: string }
  | { kind: 'opt_out' };

export type NodeData = {
  trigger: TriggerData;
  comment_reply: { variants: string[] };
  private_reply: { text: string; buttons: FlowButton[] };
  text: { text: string; buttons: FlowButton[]; retryText?: string; timeoutHours?: number | null; ai?: boolean };
  /** WhatsApp: modelo aprovado; os botões são as respostas rápidas do modelo (id "q" + posição). */
  template: { templateId: string | null; name: string | null; params: string[]; buttons: FlowButton[] };
  media: { fileId: string | null; name: string | null; kind: 'image' | 'video' | 'audio' | 'file' | null };
  wait: { amount: number; unit: 'seconds' | 'minutes' | 'hours' | 'days' };
  question: {
    text: string; saveTo: 'var' | 'field' | 'name' | 'email' | 'phone'; key: string; validate: 'text' | 'email' | 'phone' | 'number';
    retryText: string; timeoutHours: number | null;
  };
  /** Conversa com IA: a IA da empresa conversa até o objetivo, a equipe ou o limite de respostas. */
  ai_chat: { firstMessage: string; instructions: string; goal: string; maxReplies: number; timeoutHours: number | null; scheduling?: FlowScheduling };
  condition: { match: 'all' | 'any'; rules: FlowRule[] };
  random: { weights: number[] };
  action: { ops: FlowOp[] };
};
/** Conversa com IA: marcar horário pela Agenda do CRM (direto) ou pelo Calendly (a pessoa confirma pelo link). */
export type FlowScheduling = {
  provider: 'none' | 'crm' | 'calendly'; memberIds: string[]; duration: number; days: number; notice: number; weekdays: number[];
  from: string; to: string; title: string; location: string; eventType: string | null; eventName: string | null;
};
export const DEFAULT_SCHEDULING: FlowScheduling = {
  provider: 'none', memberIds: [], duration: 45, days: 7, notice: 120, weekdays: [1, 2, 3, 4, 5], from: '09:00', to: '18:00',
  title: 'Reunião – {{nome}}', location: '', eventType: null, eventName: null,
};

export type FlowNode = { [K in NodeType]: { id: string; type: K; position: { x: number; y: number }; data: NodeData[K] } }[NodeType];
export type FlowEdge = { id: string; source: string; sourceHandle: string; target: string };
export type FlowGraph = { nodes: FlowNode[]; edges: FlowEdge[] };
export type FlowIssue = { nodeId: string | null; level: 'error' | 'warning'; message: string };

export type FlowStatus = 'draft' | 'active' | 'paused';
export type FlowItem = {
  id: string; name: string; triggerType: TriggerType; status: FlowStatus; version: number; publishedAt: string | null; updatedAt: string;
  createdAt: string; accountId: string; accountName: string; unpublishedChanges: boolean; triggered7d: number; triggeredTotal: number; waiting: number;
  mode?: FlowMode;
};
export type Flow = Omit<FlowItem, 'triggered7d' | 'triggeredTotal' | 'waiting'> & { draft: FlowGraph; published: FlowGraph | null; issues: FlowIssue[] };
export type IgAccount = { id: string; name: string; status: string; igUserId: string; username: string | null };
export type WaAccount = { id: string; name: string; status: string; address: string | null; phoneNumberId: string | null; mode?: 'cloud' | 'qr' };
export type IgPost = { id: string; caption: string; type: 'reels' | 'post' | 'story'; thumbnail: string | null; permalink: string | null; at: string | null };
export type MediaItem = { id: string; name: string; contentType: string; size: number; createdAt: string; uploadedBy?: string | null };

export const TRIGGERS: { type: TriggerType; title: string; desc: string }[] = [
  { type: 'comment', title: 'Comentário em post ou reels', desc: 'Alguém comenta uma palavra e recebe a resposta no comentário e no direct.' },
  { type: 'dm_keyword', title: 'Palavra no direct', desc: 'Alguém manda uma palavra-chave no direct.' },
  { type: 'live_comment', title: 'Comentário em live', desc: 'Alguém comenta durante a sua transmissão ao vivo.' },
  { type: 'story_reply', title: 'Resposta a story', desc: 'Alguém responde a um story seu.' },
  { type: 'story_mention', title: 'Menção em story', desc: 'Alguém marca você no story dela.' },
  { type: 'reaction', title: 'Reação a mensagem', desc: 'Alguém reage com um emoji a uma mensagem sua.' },
];
export const WA_TRIGGERS: { type: TriggerType; title: string; desc: string }[] = [
  { type: 'wa_broadcast', title: 'Quando você envia uma campanha', desc: 'A campanha manda a primeira mensagem para a sua base; a resposta de cada pessoa continua a conversa.' },
  { type: 'wa_keyword', title: 'Palavra na mensagem', desc: 'Alguém manda uma palavra-chave para o seu WhatsApp.' },
  { type: 'wa_ad', title: 'Quando a pessoa chega por um anúncio', desc: 'Alguém clica no seu anúncio de WhatsApp (Facebook ou Instagram) e manda a primeira mensagem. Funciona no WhatsApp oficial e no número por QR code.' },
];
export const TRIGGER_TITLE = Object.fromEntries([...TRIGGERS, ...WA_TRIGGERS].map((t) => [t.type, t.title])) as Record<TriggerType, string>;
export const COMMENT_TRIGGERS: TriggerType[] = ['comment', 'live_comment'];
export const KEYWORD_TRIGGERS: TriggerType[] = ['comment', 'live_comment', 'dm_keyword', 'story_reply', 'wa_keyword'];

export const channelOfTrigger = (t: TriggerType): FlowChannel => (t === 'wa_broadcast' || t === 'wa_keyword' || t === 'wa_ad' ? 'whatsapp' : 'instagram');

/** Onde ficam as telas e a API de cada canal. */
export const FLOW_BASE: Record<FlowChannel, { api: string; path: string; name: string }> = {
  instagram: { api: '/api/v1/instagram', path: '/instagram', name: 'Instagram' },
  whatsapp: { api: '/api/v1/whatsapp', path: '/whatsapp', name: 'WhatsApp' },
};

export const FLOW_STATUS: Record<FlowStatus, { label: string; tone: 'neutral' | 'ok' | 'warn' }> = {
  draft: { label: 'Rascunho', tone: 'neutral' },
  active: { label: 'Ativo', tone: 'ok' },
  paused: { label: 'Pausado', tone: 'warn' },
};

export const NODE_TITLE: Record<NodeType, string> = {
  trigger: 'Quando…',
  comment_reply: 'Responder no comentário',
  private_reply: 'Responder no privado',
  text: 'Mandar no direct',
  template: 'Modelo aprovado',
  media: 'Mandar mídia',
  wait: 'Esperar',
  question: 'Pergunta',
  ai_chat: 'Conversa com IA',
  condition: 'Condição',
  random: 'Sorteio (teste A/B)',
  action: 'Ações no CRM',
};

/** Título do bloco no canal (no WhatsApp não há "direct"). */
export function nodeTitle(type: NodeType, channel: FlowChannel): string {
  if (channel === 'whatsapp' && type === 'text') return 'Mandar mensagem';
  return NODE_TITLE[type];
}

export const VARIABLES: { key: string; label: string }[] = [
  { key: 'nome', label: 'Primeiro nome' },
  { key: 'nome_completo', label: 'Nome completo' },
  { key: 'usuario', label: '@ da pessoa' },
  { key: 'email', label: 'E-mail do contato' },
  { key: 'comentario', label: 'Comentário ou mensagem' },
];
export const WA_VARIABLES: { key: string; label: string }[] = [
  { key: 'nome', label: 'Primeiro nome' },
  { key: 'nome_completo', label: 'Nome completo' },
  { key: 'telefone', label: 'Telefone da pessoa' },
  { key: 'email', label: 'E-mail do contato (ex.: login de acesso)' },
  { key: 'mensagem', label: 'Mensagem que disparou' },
  { key: 'anuncio', label: 'Título do anúncio (gatilho de anúncio)' },
  { key: 'resposta', label: 'Última resposta da pessoa' },
  { key: 'primeira_resposta', label: 'Primeira resposta da pessoa (vazia se ainda não respondeu)' },
  { key: 'ia_resumo', label: 'Resumo da conversa com IA' },
  { key: 'compromisso_data', label: 'Data marcada na conversa com IA' },
  { key: 'compromisso_hora', label: 'Hora marcada na conversa com IA' },
  { key: 'compromisso_link', label: 'Link do Calendly do horário escolhido' },
];

const rid = () => Math.random().toString(36).slice(2, 8);
export const newId = (prefix = 'n') => `${prefix}${rid()}`;

/** Bloco novo com os valores iniciais. */
export function newNode(type: Exclude<NodeType, 'trigger'>, position: { x: number; y: number }): FlowNode {
  const id = newId();
  switch (type) {
    case 'comment_reply': return { id, type, position, data: { variants: [''] } };
    case 'private_reply': return { id, type, position, data: { text: '', buttons: [{ id: newId('b'), title: 'Quero', url: null }] } };
    case 'text': return { id, type, position, data: { text: '', buttons: [], retryText: 'Não entendi 😅 Responda com o número de uma das opções:', timeoutHours: null, ai: true } };
    case 'random': return { id, type, position, data: { weights: [50, 50] } };
    case 'template': return { id, type, position, data: { templateId: null, name: null, params: [], buttons: [] } };
    case 'media': return { id, type, position, data: { fileId: null, name: null, kind: null } };
    case 'wait': return { id, type, position, data: { amount: 5, unit: 'minutes' } };
    case 'question': return { id, type, position, data: { text: '', saveTo: 'var', key: 'resposta', validate: 'text', retryText: 'Não entendi. Pode mandar de novo?', timeoutHours: null } };
    case 'ai_chat': return { id, type, position, data: { firstMessage: '', instructions: '', goal: '', maxReplies: 8, timeoutHours: null, scheduling: { ...DEFAULT_SCHEDULING } } };
    case 'condition': return { id, type, position, data: { match: 'all', rules: [{ kind: 'has_tag', tagId: '' }] } };
    case 'action': return { id, type, position, data: { ops: [{ kind: 'add_tag', tagId: '' }] } };
  }
}

/** Saídas de um bloco (cada uma pode ter uma seta). */
export function outputsOf(n: FlowNode, qr = false): { handle: string; label: string | null; tone?: 'ok' | 'bad' | 'muted' }[] {
  switch (n.type) {
    case 'private_reply':
    case 'text': {
      const btns = n.data.buttons.filter((b) => !b.url).map((b, i) => ({ handle: `btn:${b.id}`, label: qr ? `${i + 1}. ${b.title || 'Opção'}` : b.title || 'Botão' }));
      // Com botão, o fluxo segue pelo clique; texto sem botão segue direto.
      if (n.type === 'private_reply') return btns;
      if (!btns.length) return [{ handle: 'next', label: null }];
      return [
        ...btns,
        ...(qr ? [{ handle: 'other', label: 'Outra resposta', tone: 'muted' as const }] : []),
        { handle: 'timeout', label: 'Não respondeu', tone: 'muted' as const },
      ];
    }
    case 'random': return n.data.weights.map((w, i) => ({ handle: `r:${i}`, label: `Caminho ${'ABCDE'[i]} · ${w}%` }));
    case 'template': {
      const btns = n.data.buttons.map((b) => ({ handle: `btn:${b.id}`, label: b.title || 'Botão' }));
      return btns.length ? btns : [{ handle: 'next', label: null }];
    }
    case 'question': return [{ handle: 'next', label: 'Respondeu' }, { handle: 'timeout', label: 'Não respondeu', tone: 'muted' }];
    case 'ai_chat': return [
      ...((n.data.scheduling?.provider ?? 'none') !== 'none' ? [{ handle: 'scheduled', label: 'Marcou horário', tone: 'ok' as const }] : []),
      { handle: 'goal', label: 'Objetivo atingido', tone: 'ok' },
      { handle: 'human', label: 'Pediu alguém da equipe' },
      { handle: 'limit', label: 'Limite ou IA fora do ar', tone: 'muted' },
      { handle: 'timeout', label: 'Não respondeu', tone: 'muted' },
    ];
    case 'condition': return [{ handle: 'yes', label: 'Sim', tone: 'ok' }, { handle: 'no', label: 'Não', tone: 'bad' }];
    default: return [{ handle: 'next', label: null }];
  }
}

export const UNIT_LABEL = { seconds: 'segundos', minutes: 'minutos', hours: 'horas', days: 'dias' } as const;

/** Texto comparável: minúsculo, sem acento e sem espaços sobrando (igual ao da API). */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function keywordMatches(t: Pick<TriggerData, 'match' | 'keywords'>, raw: string): boolean {
  if (t.match === 'any') return true;
  const s = normalize(raw);
  if (!s) return false;
  const words = t.keywords.map(normalize).filter(Boolean);
  if (t.match === 'exact') return words.includes(s.replace(/[!?.,;:]+$/g, ''));
  return words.some((w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(s));
}

export function renderText(tpl: string, vars: Record<string, string | undefined>): string {
  return tpl.replace(/\{\{\s*([a-z0-9_]{1,40})\s*\}\}/gi, (_m, k: string) => vars[k.toLowerCase()] ?? '').replace(/[ \t]{2,}/g, ' ');
}

export function checkAnswer(kind: 'text' | 'email' | 'phone' | 'number', raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (kind === 'text') return s.slice(0, 500);
  if (kind === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s.toLowerCase() : null;
  if (kind === 'number') { const v = Number(s.replace(/\./g, '').replace(',', '.')); return Number.isFinite(v) ? String(v) : null; }
  const d = s.replace(/\D/g, '');
  return d.length >= 10 && d.length <= 13 ? d : null;
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1).replace('.', ',')} MB`;
  return `${(n / 1024 ** 3).toFixed(2).replace('.', ',')} GB`;
}

export function mediaKind(contentType: string): NodeData['media']['kind'] {
  if (contentType.startsWith('image/')) return 'image';
  if (contentType.startsWith('video/')) return 'video';
  if (contentType.startsWith('audio/')) return 'audio';
  return 'file';
}

const KEYCAPS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];

/** WhatsApp por QR code: como a mensagem chega (opções numeradas e links no fim). Igual à API. */
export function qrMessage(text: string, buttons: FlowButton[]): string {
  const opts = buttons.filter((b) => !b.url && b.title.trim()).slice(0, 10);
  const links = buttons.filter((b) => b.url && b.title.trim());
  const parts = [text.trim()];
  if (opts.length) parts.push(opts.map((b, i) => `${KEYCAPS[i]} ${b.title.trim()}`).join('\n'));
  if (links.length) parts.push(links.map((l) => `🔗 ${l.title.trim()}: ${l.url}`).join('\n'));
  return parts.filter(Boolean).join('\n\n');
}

/** Qual opção a resposta escolhe (número, nome ou palavra da opção). Igual à API, para a prévia. */
export function pickOption(buttons: FlowButton[], raw: string): FlowButton | null {
  const opts = buttons.filter((b) => !b.url && b.title.trim()).slice(0, 10);
  if (!opts.length || !raw) return null;
  const keycap = KEYCAPS.findIndex((k) => raw.includes(k));
  if (keycap >= 0 && keycap < opts.length) return opts[keycap]!;
  const s = normalize(raw).replace(/[!?.,;:*_~()"'“”]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  const num = /^(?:opcao|op|n|numero|#)?\s*([0-9]{1,2})(?:\s.*)?$/.exec(s);
  if (num) { const i = Number(num[1]) - 1; if (i >= 0 && i < opts.length) return opts[i]!; }
  for (const b of opts) if ([b.title, ...(b.keywords ?? [])].map(normalize).filter(Boolean).includes(s)) return b;
  const hits = opts.filter((b) => [b.title, ...(b.keywords ?? [])].map(normalize).filter((w) => w.length >= 2)
    .some((w) => new RegExp(`^${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(s)));
  return hits.length === 1 ? hits[0]! : null;
}
