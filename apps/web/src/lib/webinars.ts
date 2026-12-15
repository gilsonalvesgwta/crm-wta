// Webinários: tipos da API (mesmo formato de apps/api/src/domain/webinars.ts).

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
  };
  registration: { headline: string; subheadline: string; image: string; buttonText: string; askEmail: boolean; emailRequired: boolean; askPhone: boolean; phoneRequired: boolean; bullets: string[] };
  chat: { enabled: boolean; allowComments: boolean; replayComments: boolean; messages: ScheduledMessage[] };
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
