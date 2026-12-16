import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { CONFIG, type Config } from '../config.js';
import { CompanyAiService } from '../crm/company-ai.service.js';
import { DealsService } from '../crm/deals.service.js';
import { reachOf, timeline } from '../crm/sql.js';
import { actorForMembership } from '../crm/system-actor.js';
import { normalizeEmail, normalizePhone } from '../domain/contact-data.js';
import {
  firstName, liveAudienceAt, offerFor, pickVariant, publicView, readConfig, roomPhase, sessionFor, fixedSessions, type WebinarConfig,
} from '../domain/webinars.js';
import { Problem } from '../http/problem.js';
import { aiJson } from '../infra/ai.js';
import { Db, type Q } from '../infra/db.js';
import { InboundService } from '../integrations/inbound.service.js';
import { renderMessage, renderRegistration, renderRoom } from './render.js';

type Web = { id: string; tenant_id: string; name: string; slug: string; status: string; config: unknown; created_by: string | null };
type Reg = {
  id: string; tenant_id: string; webinar_id: string; token_hash: Buffer; name: string | null; email: string | null; phone: string | null;
  session_at: Date; variant: string; joined_at: Date | null; last_seen_at: Date | null; max_second: number; watched_seconds: number;
  replay: boolean; offer_seen_at: Date | null; offer_clicked_at: Date | null; purchased_at: Date | null; crm_sync: Record<string, unknown>;
  contact_id: string | null; tracking: Record<string, string>;
};
type Stage = 'registered' | 'attended' | 'offerClicked' | 'purchased' | 'missed' | 'leftEarly';
const KIND: Record<Stage, string> = {
  registered: 'webinar.registered', attended: 'webinar.attended', offerClicked: 'webinar.offer_clicked',
  purchased: 'webinar.purchased', missed: 'webinar.missed', leftEarly: 'webinar.left_early',
};

const hash = (t: string) => createHash('sha256').update(t).digest();
const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

function cleanTracking(t: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!t || typeof t !== 'object') return out;
  for (const [k, v] of Object.entries(t as Record<string, unknown>).slice(0, 40)) {
    if (/^[\w.-]{1,60}$/.test(k) && v != null && typeof v !== 'object') out[k] = String(v).slice(0, 300);
  }
  return out;
}

/**
 * Página pública dos webinários: inscrição, sala (vídeo travado no ponto da sessão,
 * chat, suporte, oferta) e o CRM de cada inscrito (contato, etiquetas e gatilhos).
 */
@Injectable()
export class WebinarsPublicService {
  private readonly log = new Logger('webinarios');
  private readonly hits = new Map<string, number[]>();
  private readonly crmQueue = new Map<string, Promise<unknown>>();

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(InboundService) private readonly inbound: InboundService,
    @Inject(DealsService) private readonly deals: DealsService,
    @Inject(CompanyAiService) private readonly companyAi: CompanyAiService,
  ) {}

  private limited(key: string, max: number, windowMs = 60_000): boolean {
    const now = Date.now();
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < windowMs);
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 20_000) this.hits.clear();
    return list.length > max;
  }

  private async find(slug: string): Promise<Web | null> {
    if (!/^[a-z0-9][a-z0-9-]{2,60}$/i.test(slug)) return null;
    const found = await this.db.auth(async (q) =>
      (await q.query<{ tenant_id: string; webinar_id: string }>('select tenant_id, webinar_id from app.webinar_public($1)', [slug])).rows[0]);
    if (!found) return null;
    return this.db.app({ tenantId: found.tenant_id, userId: null }, async (q) =>
      (await q.query<Web>('select id, tenant_id, name, slug, status, config, created_by from webinars where id = $1', [found.webinar_id])).rows[0] ?? null);
  }

  /** Inscrição e o webinário dela, conferindo o token do navegador. */
  private async auth(regId: string, token: unknown): Promise<{ reg: Reg; web: Web; c: WebinarConfig }> {
    if (!/^[0-9a-f-]{36}$/i.test(regId) || typeof token !== 'string' || token.length < 20) throw Problem.notFound();
    const tenantId = await this.db.auth(async (q) =>
      (await q.query<{ t: string | null }>('select app.webinar_owner($1) as t', [regId])).rows[0]?.t ?? null);
    if (!tenantId) throw Problem.notFound();
    return this.db.app({ tenantId, userId: null }, async (q) => {
      const reg = (await q.query<Reg>('select * from webinar_registrations where id = $1', [regId])).rows[0];
      if (!reg) throw Problem.notFound();
      const h = hash(token);
      if (h.length !== reg.token_hash.length || !timingSafeEqual(h, reg.token_hash)) throw Problem.notFound();
      const web = (await q.query<Web>('select id, tenant_id, name, slug, status, config, created_by from webinars where id = $1', [reg.webinar_id])).rows[0]!;
      return { reg, web, c: readConfig(web.config) };
    });
  }

  // ---- Páginas ------------------------------------------------------------------------

  async page(path: string): Promise<{ status: number; html: string }> {
    const [slug, sub] = path.split('/');
    const web = slug ? await this.find(slug) : null;
    if (!web) return { status: 404, html: renderMessage('Webinário não encontrado', 'Confira o link que você recebeu.') };
    const c = readConfig(web.config);
    if (web.status === 'paused' || web.status === 'draft') {
      return { status: 200, html: renderMessage(c.room.title || web.name, web.status === 'draft' ? 'Este webinário ainda não foi publicado.' : 'As inscrições estão pausadas no momento. Volte mais tarde.') };
    }
    const sessions = c.schedule.mode === 'fixed' ? fixedSessions(c.schedule, new Date(), 14, 6).map((d) => d.toISOString()) : [];
    const base = { slug: web.slug, name: web.name, view: publicView(c, 'A'), sessions, scheduled: c.chat.messages.map((m) => ({ at: m.at, author: m.author, text: m.text, pinned: m.pinned })) };
    if (sub === 'sala') return { status: 200, html: renderRoom(base, c) };
    return { status: 200, html: renderRegistration(base, c) };
  }

  // ---- Inscrição ----------------------------------------------------------------------

  async register(slug: string, body: unknown, ip: string, ua: string) {
    if (this.limited(`reg:${ip}`, 20)) throw new Problem(429, 'Muitas inscrições seguidas. Tente de novo em instantes.');
    const web = await this.find(slug);
    if (!web || web.status !== 'published') throw Problem.notFound('Webinário não encontrado.');
    const c = readConfig(web.config);
    const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const name = clean(b.name, 120);
    const emailRaw = clean(b.email, 200);
    const phoneRaw = clean(b.phone, 40);
    const errors: { field: string; message: string }[] = [];
    if (name.length < 2) errors.push({ field: 'name', message: 'Informe seu nome.' });
    const email = emailRaw ? normalizeEmail(emailRaw) : null;
    if (c.registration.askEmail && (c.registration.emailRequired || emailRaw) && !email) errors.push({ field: 'email', message: 'Informe um e-mail válido.' });
    const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
    if (c.registration.askPhone && (c.registration.phoneRequired || phoneRaw) && !phone) errors.push({ field: 'phone', message: 'Informe o WhatsApp com DDD.' });
    if (errors.length) throw Problem.badRequest('Confira os dados.', errors);
    const chosen = typeof b.session === 'string' && !Number.isNaN(Date.parse(b.session)) ? new Date(b.session) : null;
    const sessionAt = sessionFor(c, new Date(), chosen);
    if (!sessionAt) throw Problem.badRequest('Sem sessões disponíveis.', [{ field: 'session', message: 'Não há sessões abertas agora. Volte mais tarde.' }]);
    const token = randomBytes(24).toString('base64url');
    const tracking = { ...cleanTracking(b.tracking), ...(ua ? { user_agent: ua.slice(0, 300) } : {}) };
    const ctx = { tenantId: web.tenant_id, userId: null };
    const reg = await this.db.app(ctx, async (q) => {
      // Mesma pessoa no mesmo webinário e na mesma sessão: reaproveita a inscrição (token novo).
      const prev = email || phone ? (await q.query<{ id: string }>(
        `select id from webinar_registrations where webinar_id = $1 and session_at = $2 and ((email is not null and email = $3) or (phone is not null and phone = $4)) limit 1`,
        [web.id, sessionAt, email, phone])).rows[0] : undefined;
      if (prev) {
        await q.query('update webinar_registrations set token_hash = $2, name = $3 where id = $1', [prev.id, hash(token), name]);
        return { id: prev.id, fresh: false };
      }
      const id = (await q.query<{ id: string }>(
        `insert into webinar_registrations (tenant_id, webinar_id, token_hash, name, email, phone, session_at, variant, tracking)
         values (app.tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [web.id, hash(token), name, email, phone, sessionAt, pickVariant(c), JSON.stringify(tracking)])).rows[0]!.id;
      return { id, fresh: true };
    });
    if (reg.fresh) this.crm(web.tenant_id, reg.id, 'registered');
    return { id: reg.id, token, sessionAt: sessionAt.toISOString(), room: `/w/${web.slug}/sala` };
  }

  // ---- Sala ---------------------------------------------------------------------------

  /** Estado da sala (e presença da pessoa): fase, segundo do vídeo, pessoas, mensagens novas, oferta e compras. */
  async state(regId: string, body: unknown) {
    const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const { reg, web, c } = await this.auth(regId, b.token);
    const now = new Date();
    const ph = roomPhase(c, new Date(reg.session_at), now);
    const offer = offerFor(c, reg.variant);
    // No replay a posição vem do navegador (com pausa); passando, é o relógio da sessão.
    const clientPos = Number.isFinite(Number(b.position)) ? Math.max(0, Math.min(c.video.durationSeconds, Math.floor(Number(b.position)))) : 0;
    const position = ph.phase === 'live' ? ph.position : ph.phase === 'replay' ? clientPos : 0;
    const watching = ph.phase === 'live' || (ph.phase === 'replay' && b.playing === true);
    const since = typeof b.since === 'string' && !Number.isNaN(Date.parse(b.since)) ? b.since : null;
    const supportSince = typeof b.supportSince === 'string' && !Number.isNaN(Date.parse(b.supportSince)) ? b.supportSince : null;
    const replayFrom = Number.isFinite(Number(b.replayFrom)) ? Math.max(-1, Math.floor(Number(b.replayFrom))) : -1;
    const firstJoin = watching && !reg.joined_at;

    const out = await this.db.app({ tenantId: web.tenant_id, userId: null }, async (q) => {
      if (watching) {
        const last = reg.last_seen_at ? new Date(reg.last_seen_at).getTime() : 0;
        const delta = last && now.getTime() - last < 60_000 ? Math.min(Math.round((now.getTime() - last) / 1000), 15) : 0;
        await q.query(
          `update webinar_registrations set joined_at = coalesce(joined_at, now()), last_seen_at = now(), max_second = greatest(max_second, $2),
                  watched_seconds = watched_seconds + $3, replay = replay or $4,
                  offer_seen_at = case when $5 and offer_seen_at is null then now() else offer_seen_at end
            where id = $1`,
          [reg.id, position, delta, ph.phase === 'replay', offer.enabled && position >= offer.showAt]);
        const minute = Math.floor(position / 60);
        if (firstJoin || minute > Math.floor(reg.max_second / 60)) {
          await q.query(`insert into webinar_minutes (tenant_id, webinar_id, minute, viewers) values (app.tenant_id(), $1, $2, 1)
                         on conflict (tenant_id, webinar_id, minute) do update set viewers = webinar_minutes.viewers + 1`, [web.id, minute]);
        }
      } else if (ph.phase === 'waiting') {
        await q.query('update webinar_registrations set last_seen_at = now() where id = $1', [reg.id]);
      }
      // Pessoas de verdade na mesma sessão agora.
      const viewers = ph.phase === 'live' ? Number((await q.query<{ n: string }>(
        `select count(*) as n from webinar_registrations where webinar_id = $1 and session_at = $2 and last_seen_at > now() - interval '40 seconds'`,
        [web.id, reg.session_at])).rows[0]!.n) : null;
      // Chat desta sessão: da equipe e dos participantes (escondidos só aparecem para quem escreveu).
      const chat = c.chat.enabled ? (await q.query<{ id: string; kind: string; author_name: string; text: string; created_at: Date; mine: boolean }>(
        `select id, kind, author_name, text, created_at, registration_id = $3 as mine from (
           select * from webinar_messages
            where webinar_id = $1 and session_at = $2 and kind in ('attendee', 'team') and (not hidden or registration_id = $3)
              and ($4::timestamptz is null or created_at > $4)
            order by created_at desc limit 120) m order by created_at`,
        [web.id, reg.session_at, reg.id, since])).rows : [];
      // Comentários reais de turmas anteriores, aprovados pela equipe, no mesmo ponto do vídeo.
      const replayed = c.chat.enabled && c.chat.replayComments && (ph.phase === 'live' || ph.phase === 'replay') && position > replayFrom ? (await q.query<{ id: string; author_name: string; text: string; video_second: number }>(
        `select id, author_name, text, video_second from webinar_messages
          where webinar_id = $1 and kind = 'attendee' and replay_approved and not hidden and session_at <> $2
            and video_second > $3 and video_second <= $4 order by video_second limit 150`,
        [web.id, reg.session_at, replayFrom, position])).rows : [];
      const support = c.support.enabled ? (await q.query<{ id: string; kind: string; author_name: string; text: string; created_at: Date }>(
        `select id, kind, author_name, text, created_at from webinar_messages
          where registration_id = $1 and kind in ('support_in', 'support_out') and ($2::timestamptz is null or created_at > $2) order by created_at limit 100`,
        [reg.id, supportSince])).rows : [];
      // Compras reais deste webinário nos últimos minutos (pela Greenn).
      const purchases = c.purchaseNotices.enabled && ph.phase !== 'waiting' ? (await q.query<{ id: string; name: string | null; purchased_at: Date }>(
        `select id, name, purchased_at from webinar_registrations where webinar_id = $1 and purchased_at > now() - interval '5 minutes' and id <> $2
          order by purchased_at desc limit 5`, [web.id, reg.id])).rows : [];
      return { viewers, chat, replayed, support, purchases };
    });
    if (firstJoin) this.crm(web.tenant_id, reg.id, 'attended');
    return {
      serverNow: now.toISOString(), sessionAt: new Date(reg.session_at).toISOString(), phase: ph.phase, position: ph.phase === 'live' ? ph.position : null,
      startsIn: ph.startsIn, viewers: c.room.showViewers ? out.viewers : null, variant: reg.variant,
      name: firstName(reg.name), offer: { ...offer, url: undefined, clicked: !!reg.offer_clicked_at },
      chat: out.chat.map((m) => ({ id: m.id, kind: m.kind, author: m.kind === 'team' ? m.author_name : firstName(m.author_name), text: m.text, at: m.created_at, mine: m.mine })),
      replayed: out.replayed.map((m) => ({ id: m.id, author: firstName(m.author_name), text: m.text, second: m.video_second })),
      // Comentários do evento ao vivo original, no mesmo instante.
      live: c.chat.enabled && (ph.phase === 'live' || ph.phase === 'replay') && position > replayFrom
        ? c.chat.liveComments.map((m, i) => ({ id: `l${i}`, author: m.author, text: m.text, second: m.at }))
          .filter((m) => m.second > replayFrom && m.second <= position).slice(-200)
        : [],
      liveViewers: c.room.showViewers && c.room.viewerMode === 'live' && (ph.phase === 'live' || ph.phase === 'replay') ? liveAudienceAt(c.room.liveAudience, position) : null,
      support: out.support.map((m) => ({ id: m.id, from: m.kind === 'support_in' ? 'me' : 'team', author: m.author_name, text: m.text, at: m.created_at })),
      purchases: out.purchases.map((p) => ({ id: p.id, name: firstName(p.name), at: p.purchased_at })),
      replayUntil: c.replay.enabled ? new Date(new Date(reg.session_at).getTime() + (c.video.durationSeconds + c.replay.hours * 3600) * 1000).toISOString() : null,
    };
  }

  async chat(regId: string, body: unknown) {
    const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const { reg, web, c } = await this.auth(regId, b.token);
    if (!c.chat.enabled || !c.chat.allowComments) throw new Problem(403, 'Os comentários estão desativados.');
    if (this.limited(`chat:${reg.id}`, 8)) throw new Problem(429, 'Espere um pouco antes de mandar outra mensagem.');
    const text = clean(b.text, 500);
    if (!text) throw Problem.badRequest('Escreva a mensagem.');
    const ph = roomPhase(c, new Date(reg.session_at), new Date());
    if (ph.phase !== 'live' && ph.phase !== 'replay') throw new Problem(409, 'O chat abre quando a aula começar.');
    const second = ph.phase === 'live' ? ph.position : Math.max(0, Math.min(c.video.durationSeconds, Math.floor(Number(b.position) || 0)));
    await this.db.app({ tenantId: web.tenant_id, userId: null }, (q) => q.query(
      `insert into webinar_messages (tenant_id, webinar_id, registration_id, kind, author_name, text, session_at, video_second)
       values (app.tenant_id(), $1, $2, 'attendee', $3, $4, $5, $6)`,
      [web.id, reg.id, clean(reg.name, 80) || 'Participante', text, reg.session_at, second]));
    return { ok: true };
  }

  /** Suporte particular: a IA da empresa responde (se ligada); senão, fica para a equipe. */
  async support(regId: string, body: unknown) {
    const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const { reg, web, c } = await this.auth(regId, b.token);
    if (!c.support.enabled) throw new Problem(403, 'O suporte está desligado.');
    if (this.limited(`sup:${reg.id}`, 6)) throw new Problem(429, 'Espere um pouco antes de mandar outra mensagem.');
    const text = clean(b.text, 800);
    if (!text) throw Problem.badRequest('Escreva sua dúvida.');
    const ctx = { tenantId: web.tenant_id, userId: null };
    await this.db.app(ctx, (q) => q.query(
      `insert into webinar_messages (tenant_id, webinar_id, registration_id, kind, author_name, text, session_at) values (app.tenant_id(), $1, $2, 'support_in', $3, $4, $5)`,
      [web.id, reg.id, clean(reg.name, 80) || 'Participante', text, reg.session_at]));
    if (!c.support.ai) return { ok: true, answered: false };
    const conn = await this.companyAi.conn(web.tenant_id).catch(() => null);
    if (!conn) return { ok: true, answered: false };
    const history = await this.db.app(ctx, async (q) => (await q.query<{ kind: string; text: string }>(
      `select kind, text from webinar_messages where registration_id = $1 and kind in ('support_in', 'support_out') order by created_at desc limit 12`, [reg.id])).rows.reverse());
    const o = offerFor(c, reg.variant);
    const system = `Você é do suporte de um webinário (aula online) de uma empresa brasileira e responde dúvidas no chat particular, em português do Brasil, com até 3 frases, de forma simpática e direta. Use só as informações abaixo; não invente preços, prazos, garantias nem links. Se a resposta não estiver nas informações, diga que vai passar para a equipe.
Webinário: ${c.room.title || web.name}
${o.enabled ? `Oferta: ${o.title} ${o.price ? `por ${o.price}` : ''} ${o.installments}`.trim() : ''}
Informações da empresa:
${c.support.instructions || '(sem informações extras)'}`;
    const user = `Conversa:\n${history.map((m) => `${m.kind === 'support_in' ? 'Pessoa' : 'Suporte'}: ${m.text}`).join('\n')}\n\nResponda à última mensagem da pessoa. Responda só com JSON: {"resposta": "texto", "equipe": true ou false} (equipe = true se precisa de alguém da equipe).`;
    const p = (await aiJson(conn, system, user, { temperature: 0.3, timeoutMs: 20_000 })) as { resposta?: unknown; equipe?: unknown } | null;
    const reply = p && typeof p.resposta === 'string' ? clean(p.resposta, 800) : '';
    if (!reply) return { ok: true, answered: false };
    await this.db.app(ctx, (q) => q.query(
      `insert into webinar_messages (tenant_id, webinar_id, registration_id, kind, author_name, text, session_at, by_ai) values (app.tenant_id(), $1, $2, 'support_out', 'Suporte', $3, $4, true)`,
      [web.id, reg.id, reply, reg.session_at]));
    return { ok: true, answered: true };
  }

  /** Clique na oferta: marca (etiqueta e gatilho) e devolve o link do checkout da variante. */
  async offerClick(regId: string, body: unknown) {
    const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const { reg, web, c } = await this.auth(regId, b.token);
    const o = offerFor(c, reg.variant);
    if (!o.enabled || !o.url) throw Problem.notFound();
    const first = !reg.offer_clicked_at;
    if (first) await this.db.app({ tenantId: web.tenant_id, userId: null }, (q) => q.query('update webinar_registrations set offer_clicked_at = now() where id = $1', [reg.id]));
    if (first) this.crm(web.tenant_id, reg.id, 'offerClicked');
    // Checkout com nome, e-mail e telefone preenchidos quando a plataforma aceita (Greenn, Hotmart, Kiwify usam estes nomes).
    const u = new URL(o.url);
    if (reg.name && !u.searchParams.has('name')) u.searchParams.set('name', reg.name);
    if (reg.email && !u.searchParams.has('email')) u.searchParams.set('email', reg.email);
    if (reg.phone && !u.searchParams.has('phone')) u.searchParams.set('phone', reg.phone.replace(/^\+55/, ''));
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
      if (reg.tracking?.[k] && !u.searchParams.has(k)) u.searchParams.set(k, reg.tracking[k]!);
    }
    return { url: u.toString() };
  }

  // ---- CRM ----------------------------------------------------------------------------

  /** Leva uma etapa da pessoa para o CRM (uma de cada vez por inscrição, sem travar a sala). */
  crm(tenantId: string, regId: string, stage: Stage) {
    const prev = this.crmQueue.get(regId) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(() => this.crmNow(tenantId, regId, stage))
      .catch((err) => this.log.warn(`inscrição ${regId} (${stage}): ${err instanceof Error ? err.message : String(err)}`));
    this.crmQueue.set(regId, run);
    void run.finally(() => { if (this.crmQueue.get(regId) === run) this.crmQueue.delete(regId); });
    return run;
  }

  async crmNow(tenantId: string, regId: string, stage: Stage) {
    const ctx = { tenantId, userId: null };
    const base = await this.db.app(ctx, async (q) => {
      const reg = (await q.query<Reg>('select * from webinar_registrations where id = $1', [regId])).rows[0];
      if (!reg) return null;
      const web = (await q.query<Web>('select id, tenant_id, name, slug, status, config, created_by from webinars where id = $1', [reg.webinar_id])).rows[0]!;
      const actor = web.created_by ? await actorForMembership(q, tenantId, web.created_by) : null;
      return { reg, web, actor };
    });
    if (!base?.actor) return;
    const { reg, web, actor } = base;
    if (reg.crm_sync?.[stage]) return;
    const c = readConfig(web.config);
    let contactId = reg.contact_id;
    if (!contactId) {
      if (!reg.email && !reg.phone) return;
      const t = reg.tracking ?? {};
      const r = await this.inbound.receive(actor, {
        contact: { name: reg.name, email: reg.email, phone: reg.phone },
        touch: { source: t.utm_source || 'webinario', medium: t.utm_medium || null, campaign: t.utm_campaign || web.name, content: t.utm_content || null, term: t.utm_term || null },
      });
      contactId = r.contactId;
    }
    await this.db.app({ tenantId, userId: actor.userId }, async (q) => {
      let dealId: string | null = null;
      if (stage === 'registered' && c.crm.pipelineId) {
        dealId = (await q.query<{ id: string }>(
          `select d.id from deals d join pipeline_stages s on s.id = d.stage_id where d.contact_id = $1 and d.pipeline_id = $2 and s.kind = 'open' order by d.updated_at desc limit 1`,
          [contactId, c.crm.pipelineId])).rows[0]?.id ?? null;
        if (!dealId && (await q.query('select 1 from pipelines where id = $1', [c.crm.pipelineId])).rowCount) {
          const stageOk = c.crm.stageId && (await q.query(`select 1 from pipeline_stages where id = $1 and pipeline_id = $2 and kind = 'open'`, [c.crm.stageId, c.crm.pipelineId])).rowCount;
          dealId = await this.deals.createIn(q, actor, { ...reachOf(actor, 'deals:edit'), scope: 'tenant' as const }, {
            pipelineId: c.crm.pipelineId, stageId: stageOk ? c.crm.stageId! : undefined, title: `${web.name} – ${reg.name ?? reg.email ?? reg.phone}`.slice(0, 200), contactId,
          });
        }
      }
      for (const t of c.crm.tags[stage]) {
        await q.query('insert into contact_tags (tenant_id, contact_id, tag_id) select app.tenant_id(), $1, id from tags where id = $2 on conflict do nothing', [contactId, t]);
      }
      await timeline(q, actor, KIND[stage], { contactId, dealId }, {
        webinarId: web.id, webinarName: web.name, registrationId: reg.id, sessionAt: new Date(reg.session_at).toISOString(), variant: reg.variant,
      });
      await q.query(`update webinar_registrations set contact_id = $2, crm_sync = crm_sync || jsonb_build_object($3::text, now()::text) where id = $1`, [reg.id, contactId, stage]);
    });
  }

  /** Despachante: sessões que acabaram viram "não compareceu" ou "saiu antes da oferta". */
  async classifyEnded(): Promise<number> {
    const due = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; registration_id: string }>('select tenant_id, registration_id from app.webinar_sessions_ended(100)')).rows);
    for (const d of due) {
      const r = await this.db.app({ tenantId: d.tenant_id, userId: null }, async (q) => {
        const reg = (await q.query<Reg & { config: unknown }>(
          'select r.*, w.config from webinar_registrations r join webinars w on w.id = r.webinar_id where r.id = $1', [d.registration_id])).rows[0];
        if (!reg) return null;
        const o = offerFor(readConfig(reg.config), reg.variant);
        const result = !reg.joined_at ? 'missed' : !reg.purchased_at && o.enabled && reg.max_second < o.showAt ? 'leftEarly' : 'attended';
        await q.query(`update webinar_registrations set crm_sync = crm_sync || jsonb_build_object('ended', $2::text) where id = $1`, [reg.id, result]);
        return result;
      }).catch((err) => { this.log.warn(`classificar ${d.registration_id}: ${String(err)}`); return null; });
      if (r === 'missed' || r === 'leftEarly') await this.crm(d.tenant_id, d.registration_id, r);
    }
    return due.length;
  }

  /**
   * Compra aprovada na Greenn: marca as inscrições recentes do comprador (o aviso de
   * compra aparece na sala) e leva "comprou" para o CRM.
   */
  async onPurchase(q: Q, actor: Actor, contactId: string, cents: number | null) {
    const rows = (await q.query<{ id: string; webinar_id: string }>(
      `update webinar_registrations set purchased_at = now(), purchase_cents = $2
        where contact_id = $1 and purchased_at is null and created_at > now() - interval '14 days' returning id, webinar_id`,
      [contactId, cents])).rows;
    if (!rows.length) return 0;
    const tenantId = actor.tenantId!;
    // Depois da transação da venda (a inscrição já está marcada).
    setImmediate(() => { for (const r of rows) void this.crm(tenantId, r.id, 'purchased'); });
    return rows.length;
  }
}
