// Webinários: tipos da API (mesmo formato de apps/api/src/domain/webinars.ts).

export type LiveComment = { at: number; author: string; text: string };
export type ScheduledMessage = { id: string; at: number; author: string; text: string; pinned: boolean };
export type OfferVariant = {
  key: 'A' | 'B' | 'C' | 'D'; active: boolean; title: string; price: string; oldPrice: string; installments: string; buttonText: string; url: string; showAt: number | null;
};
export type WebinarConfig = {
  video: { provider: 'youtube' | 'bunny'; youtube: string; hlsUrl: string; durationSeconds: number; poster: string };
  schedule: { mode: 'fixed' | 'jit' | 'on_click'; timezone: string; times: string[]; weekdays: number[]; dates: string[]; jitMinutes: number; lateJoinMinutes: number };
  replay: { enabled: boolean; hours: number };
  room: {
    title: string; badgeText: string; replayBadgeText: string; showViewers: boolean; layout: 'classic' | 'meet' | 'live'; language: 'pt' | 'en' | 'es';
    primary: string; background: string; logo: string; presenter: string;
    viewerMode: 'real' | 'live'; liveAudience: { at: number; viewers: number }[];
  };
  registration: { headline: string; subheadline: string; image: string; buttonText: string; askEmail: boolean; emailRequired: boolean; askPhone: boolean; phoneRequired: boolean; bullets: string[] };
  chat: { enabled: boolean; allowComments: boolean; replayComments: boolean; messages: ScheduledMessage[]; liveComments: LiveComment[] };
  offer: {
    enabled: boolean; showAt: number; hideAt: number | null; title: string; description: string; price: string; oldPrice: string; installments: string;
    buttonText: string; url: string; countdownMinutes: number; variants: OfferVariant[];
  };
  crm: {
    pipelineId: string | null; stageId: string | null;
    tags: { registered: string[]; attended: string[]; offerClicked: string[]; purchased: string[]; missed: string[]; leftEarly: string[] };
  };
  purchaseNotices: { enabled: boolean };
  support: { enabled: boolean; ai: boolean; instructions: string };
  tracking: { metaPixelId: string; gtmId: string; ga4Id: string };
};
export type Webinar = {
  id: string; name: string; slug: string; status: 'draft' | 'published' | 'paused' | 'archived'; url: string; config: WebinarConfig;
  issues: { level: 'error' | 'warning'; message: string }[]; publishedAt: string | null; createdAt: string; updatedAt: string;
};
export type WebinarSummary = Webinar & { registered: number; attended: number; purchased: number; revenueCents: number; nextSession: string | null };

export type Metrics = {
  totals: { registered: number; attended: number; replay: number; reachedOffer: number; clicked: number; purchased: number; revenueCents: number };
  variants: { key: string; registered: number; attended: number; replay: number; reachedOffer: number; clicked: number; purchased: number; revenueCents: number; avgWatchedSeconds: number; conversion: number }[];
  retention: { minute: number; viewers: number }[];
  sessions: { sessionAt: string; registered: number; attended: number; purchased: number }[];
  daily: { day: string; registered: number; attended: number; purchased: number }[];
  durationSeconds: number; offerShowAt: number;
};

export const STATUS_LABEL: Record<Webinar['status'], { label: string; tone: 'ok' | 'warn' | 'neutral' }> = {
  published: { label: 'No ar', tone: 'ok' }, paused: { label: 'Pausado', tone: 'warn' }, draft: { label: 'Rascunho', tone: 'neutral' }, archived: { label: 'Arquivado', tone: 'neutral' },
};

/** "1:05:30" ou "05:30" a partir de segundos. */
export function clock(s: number): string {
  const v = Math.max(0, Math.floor(s));
  const h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), x = v % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
}

/** Segundos a partir de "mm:ss" ou "h:mm:ss" (ou número). Null se inválido. */
export function parseClock(t: string): number | null {
  const s = t.trim();
  if (/^\d+$/.test(s)) return Number(s);
  const p = s.split(':').map((x) => Number(x));
  if (p.some((x) => !Number.isFinite(x) || x < 0) || p.length < 2 || p.length > 3) return null;
  return p.length === 3 ? p[0]! * 3600 + p[1]! * 60 + p[2]! : p[0]! * 60 + p[1]!;
}

export const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/* eslint-disable @typescript-eslint/no-explicit-any */
function textOf(runs: any): string {
  if (!runs) return '';
  if (typeof runs === 'string') return runs;
  if (typeof runs.simpleText === 'string') return runs.simpleText;
  if (Array.isArray(runs.runs)) return runs.runs.map((r: any) => r.text ?? (r.emoji?.shortcuts?.[0] ?? '')).join('');
  return '';
}

/** Um item do chat exportado (yt-dlp live_chat.json, chat-downloader ou JSON simples). */
function fromJson(o: any): LiveComment | null {
  // yt-dlp: {"replayChatItemAction": {"videoOffsetTimeMsec": "123456", "actions": [{"addChatItemAction": {"item": {"liveChatTextMessageRenderer": {...}}}}]}}
  const rep = o?.replayChatItemAction;
  if (rep) {
    const r = rep.actions?.[0]?.addChatItemAction?.item?.liveChatTextMessageRenderer;
    if (!r) return null;
    const at = Math.floor(Number(rep.videoOffsetTimeMsec) / 1000);
    return { at, author: textOf(r.authorName), text: textOf(r.message) };
  }
  const t = o?.time_in_seconds ?? o?.timeInSeconds ?? o?.seconds ?? o?.at ?? (o?.offset_ms != null ? o.offset_ms / 1000 : null) ?? (o?.videoOffsetTimeMsec != null ? o.videoOffsetTimeMsec / 1000 : null)
    ?? (typeof o?.time_text === 'string' ? parseClock(o.time_text.replace(/^-/, 'x')) : null) ?? (typeof o?.time === 'string' ? parseClock(o.time) : o?.time);
  const author = typeof o?.author === 'string' ? o.author : o?.author?.name ?? o?.authorName ?? o?.name ?? o?.autor ?? '';
  const text = typeof o?.message === 'string' ? o.message : o?.text ?? o?.mensagem ?? textOf(o?.message);
  if (t == null || !Number.isFinite(Number(t))) return null;
  return { at: Math.floor(Number(t)), author: String(author), text: String(text ?? '') };
}

/**
 * Comentários do chat do evento ao vivo, de um arquivo ou texto colado: JSON do yt-dlp
 * (live_chat.json, uma linha por item), JSON do chat-downloader, CSV (tempo, autor,
 * mensagem) ou linhas "tempo | autor | mensagem" / "tempo autor: mensagem".
 * O ajuste (segundos) desloca todos os tempos (ex.: o vídeo gravado começa depois do ao vivo).
 */
export function parseLiveChat(raw: string, shift = 0): { items: LiveComment[]; skipped: number } {
  const out: LiveComment[] = [];
  let skipped = 0;
  const push = (c: LiveComment | null) => {
    if (!c) { skipped++; return; }
    const at = c.at + shift;
    const author = c.author.trim().replace(/^@/, '').slice(0, 80);
    const text = c.text.replace(/\s+/g, ' ').trim().slice(0, 500);
    if (at < 0 || at > 36000 || !author || !text) { skipped++; return; }
    out.push({ at, author, text });
  };
  const s = raw.trim();
  if (!s) return { items: [], skipped: 0 };
  if (s.startsWith('[') || s.startsWith('{')) {
    try {
      const j = JSON.parse(s);
      const list = Array.isArray(j) ? j : Array.isArray(j.messages) ? j.messages : Array.isArray(j.items) ? j.items : [j];
      list.forEach((o: any) => push(fromJson(o)));
      return { items: out.sort((a, b) => a.at - b.at), skipped };
    } catch {
      // Uma linha por item (JSON Lines do yt-dlp).
      for (const line of s.split('\n')) {
        const l = line.trim();
        if (!l) continue;
        try { push(fromJson(JSON.parse(l))); } catch { skipped++; }
      }
      return { items: out.sort((a, b) => a.at - b.at), skipped };
    }
  }
  const lines = s.split(/\r?\n/).filter((l) => l.trim());
  const head = lines[0]!.toLowerCase();
  const csv = /(tempo|time|hora).*(autor|author|nome|name).*(mensagem|message|texto|text)/.test(head) && /[,;\t]/.test(head);
  const sep = csv ? (head.includes('\t') ? '\t' : head.includes(';') ? ';' : ',') : null;
  for (const [i, l] of lines.entries()) {
    if (csv && i === 0) continue;
    if (sep) {
      const cols = l.split(sep).map((x) => x.trim().replace(/^"|"$/g, ''));
      const at = parseClock(cols[0] ?? '');
      push(at == null ? null : { at, author: cols[1] ?? '', text: cols.slice(2).join(sep) });
      continue;
    }
    const p = l.split('|').map((x) => x.trim());
    if (p.length >= 3) {
      const at = parseClock(p[0]!);
      push(at == null ? null : { at, author: p[1]!, text: p.slice(2).join(' | ') });
      continue;
    }
    const m = /^(\d{1,2}(?::\d{2}){1,2})\s+([^:]{1,80}):\s*(.+)$/.exec(l.trim());
    if (m) { push({ at: parseClock(m[1]!) ?? -1, author: m[2]!, text: m[3]! }); continue; }
    skipped++;
  }
  return { items: out.sort((a, b) => a.at - b.at), skipped };
}

/** Público do ao vivo: linhas "tempo | pessoas" (ou só um número para o vídeo todo). */
export function parseAudience(raw: string): { at: number; viewers: number }[] {
  const s = raw.trim();
  if (/^\d+$/.test(s.replace(/\./g, ''))) return [{ at: 0, viewers: Number(s.replace(/\./g, '')) }];
  const out: { at: number; viewers: number }[] = [];
  for (const l of s.split(/\r?\n/)) {
    const p = l.split(/[|;,\t]/).map((x) => x.trim());
    if (p.length < 2) continue;
    const at = parseClock(p[0]!);
    const v = Number(p[1]!.replace(/\./g, ''));
    if (at != null && Number.isFinite(v) && v >= 0) out.push({ at, viewers: Math.round(v) });
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 1000);
}
