import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { CONFIG, type Config } from '../config.js';
import { readConfig, webinarConfig, webinarIssues, offerFor, type WebinarConfig } from '../domain/webinars.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';

export function slugify(s: string): string {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}
const SLUG = /^[a-z0-9][a-z0-9-]{2,60}$/;
const RESERVED = new Set(['api', 'admin', 'assets', 'sala', 'page', 'preview', 'health', 'login']);

type Row = { id: string; name: string; slug: string; status: string; config: unknown; published_at: string | null; created_at: string; updated_at: string };

/** Webinários da empresa: cadastro, configuração, publicação, métricas, comentários e suporte. */
@Injectable()
export class WebinarsService {
  constructor(@Inject(Db) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}

  url(slug: string) {
    return `${this.cfg.FORMS_URL}/w/${slug}`;
  }

  private view(r: Row) {
    const config = readConfig(r.config);
    return { id: r.id, name: r.name, slug: r.slug, status: r.status, url: this.url(r.slug), config, issues: webinarIssues(config), publishedAt: r.published_at, createdAt: r.created_at, updatedAt: r.updated_at };
  }

  private async row(q: Q, id: string): Promise<Row> {
    const r = (await q.query<Row>('select id, name, slug, status, config, published_at, created_at, updated_at from webinars where id = $1', [id])).rows[0];
    if (!r) throw Problem.notFound('Webinário não encontrado.');
    return r;
  }

  private async freeSlug(q: Q, base: string, except: string | null): Promise<string> {
    let s = slugify(base);
    if (s.length < 3) s = `webinario-${s}`.replace(/-+$/, '');
    s = s.slice(0, 50);
    for (let i = 0; i < 50; i++) {
      const cand = i ? `${s}-${i + 1}` : s;
      if (RESERVED.has(cand)) continue;
      if (!(await q.query<{ t: boolean }>('select app.webinar_slug_taken($1, $2) as t', [cand, except])).rows[0]!.t) return cand;
    }
    return `${s}-${Date.now().toString(36)}`;
  }

  async list(actor: Actor) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const rows = (await q.query<Row & { registered: string; attended: string; purchased: string; revenue: string | null; next_session: string | null }>(
        `select w.id, w.name, w.slug, w.status, w.config, w.published_at, w.created_at, w.updated_at,
                count(r.id) as registered, count(r.joined_at) as attended, count(r.purchased_at) as purchased,
                sum(r.purchase_cents)::float8 as revenue,
                min(r.session_at) filter (where r.session_at > now()) as next_session
           from webinars w left join webinar_registrations r on r.webinar_id = w.id
          where w.status <> 'archived' group by w.id order by w.updated_at desc`)).rows;
      return rows.map((r) => ({
        ...this.view(r), registered: Number(r.registered), attended: Number(r.attended), purchased: Number(r.purchased),
        revenueCents: Math.round(Number(r.revenue ?? 0)), nextSession: r.next_session,
      }));
    });
  }

  async create(actor: Actor, input: { name: string }) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const slug = await this.freeSlug(q, input.name, null);
      const config = webinarConfig.parse({ room: { title: input.name } });
      const id = (await q.query<{ id: string }>(
        `insert into webinars (tenant_id, name, slug, config, created_by) values (app.tenant_id(), $1, $2, $3, $4) returning id`,
        [input.name.trim(), slug, JSON.stringify(config), actor.membershipId])).rows[0]!.id;
      return this.view(await this.row(q, id));
    });
  }

  async get(actor: Actor, id: string) {
    return this.db.app(tenantCtx(actor), async (q) => this.view(await this.row(q, id)));
  }

  async save(actor: Actor, id: string, input: { name?: string; slug?: string; config?: unknown }) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const cur = await this.row(q, id);
      let config = readConfig(cur.config);
      if (input.config !== undefined) {
        const p = webinarConfig.safeParse(input.config);
        if (!p.success) {
          throw Problem.badRequest('Confira os campos destacados.', p.error.issues.slice(0, 20).map((i) => ({ field: `config.${i.path.join('.')}`, message: i.message })));
        }
        config = p.data;
      }
      let slug = cur.slug;
      if (input.slug !== undefined && input.slug !== cur.slug) {
        const s = slugify(input.slug);
        if (!SLUG.test(s) || RESERVED.has(s)) throw Problem.badRequest('Link inválido.', [{ field: 'slug', message: 'Use de 3 a 60 letras minúsculas, números e hífen.' }]);
        if ((await q.query<{ t: boolean }>('select app.webinar_slug_taken($1, $2) as t', [s, id])).rows[0]!.t) {
          throw Problem.badRequest('Link em uso.', [{ field: 'slug', message: 'Esse link já está em uso. Escolha outro.' }]);
        }
        slug = s;
      }
      if (cur.status === 'published' && webinarIssues(config).some((i) => i.level === 'error')) {
        throw Problem.badRequest('O webinário está publicado: corrija antes de salvar.', webinarIssues(config).filter((i) => i.level === 'error').map((i) => ({ field: 'config', message: i.message })));
      }
      await q.query('update webinars set name = $2, slug = $3, config = $4 where id = $1',
        [id, (input.name ?? cur.name).trim() || cur.name, slug, JSON.stringify(config)]);
      return this.view(await this.row(q, id));
    });
  }

  async setStatus(actor: Actor, id: string, status: 'published' | 'paused' | 'draft' | 'archived') {
    return this.db.app(tenantCtx(actor), async (q) => {
      const cur = await this.row(q, id);
      if (status === 'published') {
        const errors = webinarIssues(readConfig(cur.config)).filter((i) => i.level === 'error');
        if (errors.length) throw Problem.badRequest('Corrija antes de publicar.', errors.map((e) => ({ field: 'config', message: e.message })));
      }
      await q.query(`update webinars set status = $2, published_at = case when $2 = 'published' then coalesce(published_at, now()) else published_at end where id = $1`, [id, status]);
      return this.view(await this.row(q, id));
    });
  }

  async duplicate(actor: Actor, id: string) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const cur = await this.row(q, id);
      const name = `${cur.name} (cópia)`.slice(0, 200);
      const slug = await this.freeSlug(q, `${cur.slug}-copia`, null);
      const nid = (await q.query<{ id: string }>(
        `insert into webinars (tenant_id, name, slug, config, created_by) values (app.tenant_id(), $1, $2, $3, $4) returning id`,
        [name, slug, JSON.stringify(readConfig(cur.config)), actor.membershipId])).rows[0]!.id;
      return this.view(await this.row(q, nid));
    });
  }

  /** Funil, variantes, retenção por minuto e sessões (período opcional). */
  async metrics(actor: Actor, id: string, range: { from?: string | null; to?: string | null }) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const w = await this.row(q, id);
      const c: WebinarConfig = readConfig(w.config);
      const where = `webinar_id = $1 and ($2::timestamptz is null or created_at >= $2) and ($3::timestamptz is null or created_at < $3)`;
      const args = [id, range.from || null, range.to || null];
      const showAt = (k: string) => offerFor(c, k).showAt;
      const rows = (await q.query<{ variant: string; registered: string; attended: string; replay: string; reached: string; clicked: string; purchased: string; revenue: string | null; watched: string | null }>(
        `select variant, count(*) as registered, count(joined_at) as attended, count(*) filter (where replay) as replay,
                count(*) filter (where max_second >= coalesce((select (v->>'showAt')::int from jsonb_array_elements(coalesce($4::jsonb, '[]')) v where v->>'key' = variant), $5)) as reached,
                count(offer_clicked_at) as clicked, count(purchased_at) as purchased, sum(purchase_cents)::float8 as revenue,
                avg(watched_seconds) filter (where joined_at is not null)::float8 as watched
           from webinar_registrations where ${where} group by variant order by variant`,
        [...args, JSON.stringify(['A', 'B', 'C', 'D'].map((k) => ({ key: k, showAt: showAt(k) }))), c.offer.showAt])).rows;
      const n = (x: string | null | undefined) => Number(x ?? 0);
      const variants = rows.map((r) => ({
        key: r.variant, registered: n(r.registered), attended: n(r.attended), replay: n(r.replay), reachedOffer: n(r.reached),
        clicked: n(r.clicked), purchased: n(r.purchased), revenueCents: Math.round(n(r.revenue)), avgWatchedSeconds: Math.round(n(r.watched)),
        conversion: n(r.attended) ? n(r.purchased) / n(r.attended) : 0,
      }));
      const sum = (k: keyof (typeof variants)[number]) => variants.reduce((s, v) => s + (v[k] as number), 0);
      const totals = {
        registered: sum('registered'), attended: sum('attended'), replay: sum('replay'), reachedOffer: sum('reachedOffer'),
        clicked: sum('clicked'), purchased: sum('purchased'), revenueCents: sum('revenueCents'),
      };
      const minutes = (await q.query<{ minute: number; viewers: number }>('select minute, viewers from webinar_minutes where webinar_id = $1 order by minute', [id])).rows;
      const sessions = (await q.query<{ session_at: string; registered: string; attended: string; purchased: string }>(
        `select session_at, count(*) as registered, count(joined_at) as attended, count(purchased_at) as purchased
           from webinar_registrations where ${where} group by session_at order by session_at desc limit 60`, args)).rows
        .map((s) => ({ sessionAt: s.session_at, registered: n(s.registered), attended: n(s.attended), purchased: n(s.purchased) }));
      const daily = (await q.query<{ day: string; registered: string; attended: string; purchased: string }>(
        `select to_char(created_at at time zone $4, 'YYYY-MM-DD') as day, count(*) as registered, count(joined_at) as attended, count(purchased_at) as purchased
           from webinar_registrations where ${where} group by 1 order by 1`, [...args, c.schedule.timezone])).rows
        .map((d) => ({ day: d.day, registered: n(d.registered), attended: n(d.attended), purchased: n(d.purchased) }));
      return { totals, variants, retention: minutes, sessions, daily, durationSeconds: c.video.durationSeconds, offerShowAt: c.offer.showAt };
    });
  }

  /** Inscritos (mais recentes primeiro). */
  async registrations(actor: Actor, id: string, opts: { search?: string | null; limit?: number }) {
    return this.db.app(tenantCtx(actor), async (q) => {
      await this.row(q, id);
      const rows = (await q.query(
        `select id, name, email, phone, session_at, variant, joined_at, replay, max_second, watched_seconds, offer_clicked_at, purchased_at, purchase_cents, contact_id, created_at,
                tracking->>'utm_source' as utm_source, tracking->>'utm_campaign' as utm_campaign, tracking->>'utm_content' as utm_content
           from webinar_registrations
          where webinar_id = $1 and ($2::text is null or name ilike '%' || $2 || '%' or email ilike '%' || $2 || '%' or phone ilike '%' || $2 || '%')
          order by created_at desc limit $3`, [id, opts.search?.trim() || null, Math.min(Math.max(opts.limit ?? 200, 1), 1000)])).rows;
      return { items: rows };
    });
  }

  /** Comentários do chat (para aprovar e reaparecerem nas próximas sessões, ou esconder). */
  async comments(actor: Actor, id: string) {
    return this.db.app(tenantCtx(actor), async (q) => {
      await this.row(q, id);
      return { items: (await q.query(
        `select id, author_name, text, video_second, session_at, replay_approved, hidden, created_at from webinar_messages
          where webinar_id = $1 and kind = 'attendee' order by created_at desc limit 500`, [id])).rows };
    });
  }

  async moderate(actor: Actor, id: string, messageId: string, input: { replayApproved?: boolean; hidden?: boolean }) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query(
        `update webinar_messages set replay_approved = coalesce($3, replay_approved), hidden = coalesce($4, hidden)
          where id = $2 and webinar_id = $1 and kind = 'attendee'`, [id, messageId, input.replayApproved ?? null, input.hidden ?? null]);
      if (!r.rowCount) throw Problem.notFound('Comentário não encontrado.');
      return { ok: true };
    });
  }

  /** Mensagem da equipe no chat da sala (aparece para quem está numa sessão agora). */
  async teamMessage(actor: Actor, id: string, input: { text: string; author?: string | null }) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const w = await this.row(q, id);
      const c = readConfig(w.config);
      const author = (input.author?.trim() || c.room.presenter || 'Equipe').slice(0, 80);
      // Vai para todas as sessões que estão passando agora.
      const sessions = (await q.query<{ session_at: string }>(
        `select distinct session_at from webinar_registrations
          where webinar_id = $1 and session_at <= now() and session_at > now() - make_interval(secs => $2) and last_seen_at > now() - interval '2 minutes'`,
        [id, c.video.durationSeconds])).rows;
      for (const s of sessions) {
        const second = Math.max(0, Math.floor((Date.now() - new Date(s.session_at).getTime()) / 1000));
        await q.query(`insert into webinar_messages (tenant_id, webinar_id, kind, author_name, text, session_at, video_second) values (app.tenant_id(), $1, 'team', $2, $3, $4, $5)`,
          [id, author, input.text.trim(), s.session_at, second]);
      }
      return { sessions: sessions.length };
    });
  }

  /** Suporte: conversas particulares das pessoas na sala (com a IA ou a equipe). */
  async support(actor: Actor, id: string) {
    return this.db.app(tenantCtx(actor), async (q) => {
      await this.row(q, id);
      const rows = (await q.query<{ registration_id: string; name: string | null; email: string | null; phone: string | null; kind: string; text: string; by_ai: boolean; author_name: string; created_at: string }>(
        `select m.registration_id, r.name, r.email, r.phone, m.kind, m.text, m.by_ai, m.author_name, m.created_at
           from webinar_messages m join webinar_registrations r on r.id = m.registration_id
          where m.webinar_id = $1 and m.kind in ('support_in', 'support_out') and m.created_at > now() - interval '30 days'
          order by m.created_at limit 3000`, [id])).rows;
      const threads = new Map<string, { registrationId: string; name: string | null; email: string | null; phone: string | null; messages: unknown[]; lastAt: string; waiting: boolean }>();
      for (const r of rows) {
        const t = threads.get(r.registration_id) ?? { registrationId: r.registration_id, name: r.name, email: r.email, phone: r.phone, messages: [], lastAt: r.created_at, waiting: false };
        t.messages.push({ from: r.kind === 'support_in' ? 'person' : 'team', text: r.text, byAi: r.by_ai, author: r.author_name, at: r.created_at });
        t.lastAt = r.created_at;
        t.waiting = r.kind === 'support_in';
        threads.set(r.registration_id, t);
      }
      return { items: [...threads.values()].sort((a, b) => (a.waiting === b.waiting ? b.lastAt.localeCompare(a.lastAt) : a.waiting ? -1 : 1)) };
    });
  }

  async supportReply(actor: Actor, id: string, registrationId: string, text: string) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const r = (await q.query<{ session_at: string }>('select session_at from webinar_registrations where id = $1 and webinar_id = $2', [registrationId, id])).rows[0];
      if (!r) throw Problem.notFound('Pessoa não encontrada.');
      const name = (await q.query<{ name: string }>(
        `select coalesce(nullif(btrim(u.name), ''), 'Equipe') as name from memberships m join users u on u.id = m.user_id where m.id = $1`, [actor.membershipId])).rows[0]?.name ?? 'Equipe';
      await q.query(`insert into webinar_messages (tenant_id, webinar_id, registration_id, kind, author_name, text, session_at) values (app.tenant_id(), $1, $2, 'support_out', $3, $4, $5)`,
        [id, registrationId, name.split(/\s+/)[0]!.slice(0, 80), text.trim(), r.session_at]);
      return { ok: true };
    });
  }
}
