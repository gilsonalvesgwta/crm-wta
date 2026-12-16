// Webinários automáticos: formato da configuração (validada aqui e guardada em JSON),
// os horários das sessões e o estado da sala num instante. Sem banco: testável sozinho.
import { z } from 'zod';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const text = (max: number) => z.string().trim().max(max, { message: `Use até ${max} caracteres.` });
const url = z.string().trim().max(1000).refine((v) => v === '' || /^https:\/\/[^\s]+$/i.test(v), { message: 'Use um endereço que comece com https://.' });
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, { message: 'Use uma cor no formato #RRGGBB.' });
const uuid = z.string().uuid();

/** Objeto com todos os campos opcionais: o padrão é o próprio objeto vazio já completado. */
function filled<T extends z.ZodObject>(s: T) {
  return s.default(s.parse({}) as never) as unknown as z.ZodDefault<T>;
}

export const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/** Código do vídeo a partir do link do YouTube (ou o próprio código). */
export function youtubeId(input: string): string | null {
  const s = input.trim();
  if (YOUTUBE_ID.test(s)) return s;
  const m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})/.exec(s);
  return m ? m[1]! : null;
}

const video = filled(z.object({
  provider: z.enum(['youtube', 'bunny']).default('youtube'),
  // YouTube (não listado): o link ou o código do vídeo.
  youtube: text(300).default(''),
  // Bunny Stream: o endereço HLS (playlist.m3u8) do vídeo.
  hlsUrl: url.default(''),
  durationSeconds: z.number().int().min(60, { message: 'O vídeo precisa ter pelo menos 1 minuto.' }).max(36_000).default(3600),
  poster: url.default(''),
}));

const schedule = filled(z.object({
  // fixed: horários fixos; jit: a próxima sessão em poucos minutos; on_click: começa quando a pessoa entra.
  mode: z.enum(['fixed', 'jit', 'on_click']).default('fixed'),
  timezone: z.string().max(60).default('America/Sao_Paulo'),
  times: z.array(z.string().regex(HHMM, { message: 'Use HH:MM.' })).max(24).default(['20:00']),
  weekdays: z.array(z.number().int().min(1).max(7)).min(1, { message: 'Escolha pelo menos um dia.' }).max(7).default([1, 2, 3, 4, 5, 6, 7]),
  // Datas específicas (AAAA-MM-DD) em vez dos dias da semana. Vazio: vale a semana.
  dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(60).default([]),
  jitMinutes: z.number().int().min(5).max(120).default(15),
  // Quem se inscreve até X minutos depois do início entra na sessão que está passando.
  lateJoinMinutes: z.number().int().min(0).max(600).default(15),
}));

const replay = filled(z.object({
  enabled: z.boolean().default(true),
  hours: z.number().int().min(1).max(720).default(24),
}));

const room = filled(z.object({
  title: text(200).default(''),
  // Selo da sala durante a sessão e no replay (texto livre: "Transmissão agora", "AO VIVO"…).
  badgeText: text(30).default('Transmissão agora'),
  replayBadgeText: text(30).default('Replay'),
  showViewers: z.boolean().default(true),
  // real: pessoas na sessão agora; live: o público do evento ao vivo original, minuto a minuto ("no ao vivo").
  viewerMode: z.enum(['real', 'live']).default('real'),
  liveAudience: z.array(z.object({ at: z.number().int().min(0).max(36_000), viewers: z.number().int().min(0).max(10_000_000) })).max(1000).default([]),
  layout: z.enum(['classic', 'meet', 'live']).default('classic'),
  language: z.enum(['pt', 'en', 'es']).default('pt'),
  primary: color.default('#FF6600'),
  background: color.default('#0E1116'),
  logo: url.default(''),
  presenter: text(80).default(''),
}));

const registration = filled(z.object({
  headline: text(200).default(''),
  subheadline: text(600).default(''),
  image: url.default(''),
  buttonText: text(40).default('Quero participar'),
  askEmail: z.boolean().default(true),
  emailRequired: z.boolean().default(true),
  askPhone: z.boolean().default(true),
  phoneRequired: z.boolean().default(true),
  bullets: z.array(text(160)).max(8).default([]),
}));

const scheduledMessage = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  at: z.number().int().min(0).max(36_000),
  // Quem assina (a equipe, o apresentador): nunca um "participante".
  author: text(80).min(1, { message: 'Diga quem assina a mensagem.' }),
  text: text(500).min(1, { message: 'Escreva a mensagem.' }),
  pinned: z.boolean().default(false),
});

const liveComment = z.object({
  at: z.number().int().min(0).max(36_000),
  author: z.string().trim().min(1).max(80),
  text: z.string().trim().min(1).max(500),
});

const chat = filled(z.object({
  enabled: z.boolean().default(true),
  // Desligado: o chat só mostra as mensagens ("Comentários desativados").
  allowComments: z.boolean().default(true),
  // Comentários reais de sessões anteriores, aprovados pela equipe, voltam no mesmo ponto do vídeo.
  replayComments: z.boolean().default(true),
  messages: z.array(scheduledMessage).max(400).default([]),
  // Comentários reais do evento ao vivo (chat do YouTube), no instante em que foram escritos.
  liveComments: z.array(liveComment).max(6000).default([]),
}));

const variant = z.object({
  key: z.enum(['A', 'B', 'C', 'D']),
  active: z.boolean().default(true),
  title: text(200).default(''),
  price: text(60).default(''),
  oldPrice: text(60).default(''),
  installments: text(80).default(''),
  buttonText: text(40).default(''),
  url: url.default(''),
  showAt: z.number().int().min(0).max(36_000).nullable().default(null),
});

const offer = filled(z.object({
  enabled: z.boolean().default(false),
  showAt: z.number().int().min(0).max(36_000).default(1800),
  hideAt: z.number().int().min(0).max(36_000).nullable().default(null),
  title: text(200).default(''),
  description: text(600).default(''),
  price: text(60).default(''),
  oldPrice: text(60).default(''),
  installments: text(80).default(''),
  buttonText: text(40).default('Quero garantir'),
  url: url.default(''),
  // Contador regressivo a partir do momento em que a oferta aparece (0: sem contador).
  countdownMinutes: z.number().int().min(0).max(600).default(0),
  // Teste A/B/C/D: cada inscrito cai numa variante (o que estiver vazio usa a oferta acima).
  variants: z.array(variant).max(4).default([]),
}));

const tags = z.array(uuid).max(10).default([]);
const crm = filled(z.object({
  pipelineId: uuid.nullable().default(null),
  stageId: uuid.nullable().default(null),
  tags: filled(z.object({ registered: tags, attended: tags, offerClicked: tags, purchased: tags, missed: tags, leftEarly: tags })),
}));

export const webinarConfig = z.object({
  video, schedule, replay, room, registration, chat, offer, crm,
  // Avisos de compra na sala: só compras reais deste webinário (pela Greenn).
  purchaseNotices: filled(z.object({ enabled: z.boolean().default(true) })),
  support: filled(z.object({
    enabled: z.boolean().default(true),
    // A IA da empresa responde as dúvidas do suporte com estas informações; sem IA, a equipe responde.
    ai: z.boolean().default(false),
    instructions: text(4000).default(''),
  })),
  tracking: filled(z.object({
    metaPixelId: z.string().trim().regex(/^(\d{6,20})?$/, { message: 'O Pixel tem só números.' }).default(''),
    gtmId: z.string().trim().regex(/^(GTM-[A-Z0-9]+)?$/i, { message: 'Use GTM-XXXX.' }).default(''),
    ga4Id: z.string().trim().regex(/^(G-[A-Z0-9]+)?$/i, { message: 'Use G-XXXX.' }).default(''),
  })),
});
export type WebinarConfig = z.infer<typeof webinarConfig>;

/** Configuração guardada (pode ser de uma versão antiga): completa o que faltar. */
export function readConfig(raw: unknown): WebinarConfig {
  const p = webinarConfig.safeParse(raw ?? {});
  return p.success ? p.data : webinarConfig.parse({});
}

/** Problemas que impedem publicar ou que valem um aviso. */
export function webinarIssues(c: WebinarConfig): { level: 'error' | 'warning'; message: string }[] {
  const out: { level: 'error' | 'warning'; message: string }[] = [];
  if (c.video.provider === 'youtube' && !youtubeId(c.video.youtube)) out.push({ level: 'error', message: 'Cole o link do vídeo no YouTube.' });
  if (c.video.provider === 'bunny' && !/\.m3u8(\?|$)/i.test(c.video.hlsUrl)) out.push({ level: 'error', message: 'Cole o endereço HLS do Bunny (termina em playlist.m3u8).' });
  if (c.schedule.mode === 'fixed' && !c.schedule.times.length) out.push({ level: 'error', message: 'Escolha pelo menos um horário.' });
  if (c.offer.enabled && !c.offer.url) out.push({ level: 'error', message: 'Coloque o link do checkout na oferta.' });
  if (c.offer.enabled && c.offer.showAt >= c.video.durationSeconds) out.push({ level: 'warning', message: 'A oferta aparece depois do fim do vídeo.' });
  if (c.offer.hideAt !== null && c.offer.hideAt <= c.offer.showAt) out.push({ level: 'error', message: 'A oferta precisa sumir depois de aparecer.' });
  if (c.support.ai && !c.support.instructions.trim()) out.push({ level: 'warning', message: 'Escreva as informações para a IA do suporte responder (preço, acesso, garantia…).' });
  if (c.chat.messages.some((m) => m.at > c.video.durationSeconds)) out.push({ level: 'warning', message: 'Há mensagens programadas depois do fim do vídeo.' });
  const keys = c.offer.variants.filter((v) => v.active).map((v) => v.key);
  if (new Set(keys).size !== keys.length) out.push({ level: 'error', message: 'Cada variante da oferta (A, B, C, D) aparece uma vez.' });
  return out;
}

// ---- Horários ---------------------------------------------------------------------

/** Partes de data e hora no fuso. */
function parts(d: Date, tz: string) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(o.weekday!) + 1;
  return { y: +o.year!, m: +o.month!, d: +o.day!, h: +o.hour!, mi: +o.minute!, wd, date: `${o.year}-${o.month}-${o.day}` };
}

/** Instante de uma data e hora locais no fuso (sem depender do fuso do servidor). */
export function zoned(y: number, m: number, d: number, h: number, mi: number, tz: string): Date {
  let t = Date.UTC(y, m - 1, d, h, mi);
  for (let i = 0; i < 2; i++) {
    const p = parts(new Date(t), tz);
    const diff = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - Date.UTC(y, m - 1, d, h, mi);
    t -= diff;
  }
  return new Date(t);
}

function safeTz(tz: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return tz;
  } catch {
    return 'America/Sao_Paulo';
  }
}

/** Próximas sessões de horário fixo a partir de `from` (até `days` dias à frente). */
export function fixedSessions(c: WebinarConfig['schedule'], from: Date, days = 21, limit = 20): Date[] {
  const tz = safeTz(c.timezone);
  const out: Date[] = [];
  const times = [...c.times].sort();
  for (let i = -1; i <= days && out.length < limit; i++) {
    const p = parts(new Date(from.getTime() + i * 86_400_000), tz);
    const okDay = c.dates.length ? c.dates.includes(p.date) : c.weekdays.includes(p.wd);
    if (!okDay) continue;
    for (const t of times) {
      const [h, mi] = t.split(':').map(Number) as [number, number];
      const at = zoned(p.y, p.m, p.d, h, mi, tz);
      if (at.getTime() >= from.getTime() && !out.some((x) => x.getTime() === at.getTime())) out.push(at);
    }
  }
  return out.sort((a, b) => a.getTime() - b.getTime()).slice(0, limit);
}

/**
 * Sessão de quem se inscreve agora: a que começou há pouco (dentro da tolerância), a
 * próxima de horário fixo, a próxima "just in time" ou agora mesmo. Null: sem sessão.
 */
export function sessionFor(c: WebinarConfig, now: Date, chosen?: Date | null): Date | null {
  const s = c.schedule;
  if (s.mode === 'on_click') return new Date(Math.floor(now.getTime() / 1000) * 1000);
  if (s.mode === 'jit') {
    const step = s.jitMinutes * 60_000;
    const last = Math.floor(now.getTime() / step) * step;
    if (now.getTime() - last <= s.lateJoinMinutes * 60_000 && now.getTime() - last < c.video.durationSeconds * 1000) return new Date(last);
    return new Date(last + step);
  }
  const late = new Date(now.getTime() - s.lateJoinMinutes * 60_000);
  const list = fixedSessions(s, late, 21, 40);
  if (chosen) return list.find((x) => x.getTime() === chosen.getTime()) ?? null;
  return list[0] ?? null;
}

/** Variante da oferta para um novo inscrito (sorteio entre as ativas; sem teste: A). */
export function pickVariant(c: WebinarConfig, rnd = Math.random()): 'A' | 'B' | 'C' | 'D' {
  const keys = c.offer.variants.filter((v) => v.active).map((v) => v.key);
  if (keys.length < 2) return keys[0] ?? 'A';
  return keys[Math.min(keys.length - 1, Math.floor(rnd * keys.length))]!;
}

/** Oferta de uma variante (o que estiver vazio na variante vem da oferta principal). */
export function offerFor(c: WebinarConfig, key: string) {
  const v = c.offer.variants.find((x) => x.key === key && x.active);
  const o = c.offer;
  return {
    enabled: o.enabled,
    showAt: v?.showAt ?? o.showAt,
    hideAt: o.hideAt,
    title: v?.title || o.title,
    description: o.description,
    price: v?.price || o.price,
    oldPrice: v?.oldPrice || o.oldPrice,
    installments: v?.installments || o.installments,
    buttonText: v?.buttonText || o.buttonText,
    url: v?.url || o.url,
    countdownMinutes: o.countdownMinutes,
  };
}

export type RoomPhase = 'waiting' | 'live' | 'replay' | 'ended';

/** Situação da sala para uma sessão: esperando, passando (no segundo X), replay ou encerrada. */
export function roomPhase(c: WebinarConfig, sessionAt: Date, now: Date): { phase: RoomPhase; position: number; startsIn: number } {
  const elapsed = Math.floor((now.getTime() - sessionAt.getTime()) / 1000);
  if (elapsed < 0) return { phase: 'waiting', position: 0, startsIn: -elapsed };
  if (elapsed < c.video.durationSeconds) return { phase: 'live', position: elapsed, startsIn: 0 };
  const replayUntil = sessionAt.getTime() + c.video.durationSeconds * 1000 + c.replay.hours * 3600_000;
  if (c.replay.enabled && now.getTime() < replayUntil) return { phase: 'replay', position: 0, startsIn: 0 };
  return { phase: 'ended', position: 0, startsIn: 0 };
}

/** Configuração que vai para o navegador do participante (sem CRM, instruções da IA nem links de outras variantes). */
export function publicView(c: WebinarConfig, variantKey: string) {
  return {
    video: { provider: c.video.provider, youtubeId: c.video.provider === 'youtube' ? youtubeId(c.video.youtube) : null, hlsUrl: c.video.provider === 'bunny' ? c.video.hlsUrl : null, durationSeconds: c.video.durationSeconds, poster: c.video.poster },
    room: c.room,
    registration: c.registration,
    chat: { enabled: c.chat.enabled, allowComments: c.chat.allowComments },
    // O link do checkout só vai no clique (com os dados da pessoa).
    offer: (({ url: _url, ...o }) => o)(offerFor(c, variantKey)),
    support: { enabled: c.support.enabled },
    purchaseNotices: c.purchaseNotices.enabled,
    replay: { enabled: c.replay.enabled, hours: c.replay.hours },
    schedule: { mode: c.schedule.mode, timezone: c.schedule.timezone },
  };
}

/** Público do evento ao vivo no segundo X (interpolado entre os pontos informados). */
export function liveAudienceAt(points: { at: number; viewers: number }[], second: number): number | null {
  if (!points.length) return null;
  const p = [...points].sort((a, b) => a.at - b.at);
  if (second <= p[0]!.at) return p[0]!.viewers;
  for (let i = 1; i < p.length; i++) {
    if (second <= p[i]!.at) {
      const a = p[i - 1]!, b = p[i]!;
      return Math.round(a.viewers + ((b.viewers - a.viewers) * (second - a.at)) / Math.max(1, b.at - a.at));
    }
  }
  return p[p.length - 1]!.viewers;
}

/** Primeiro nome (para avisos de compra e o chat). */
export function firstName(name: string | null | undefined): string {
  const n = String(name ?? '').trim().split(/\s+/)[0] ?? '';
  return n.slice(0, 40) || 'Alguém';
}
