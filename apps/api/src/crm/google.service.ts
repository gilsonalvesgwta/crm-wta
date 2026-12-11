import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { CONFIG, type Config } from '../config.js';
import { SecretBox } from '../domain/secrets.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import { GoogleApi, GoogleError, type GoogleCreds } from '../infra/google.js';
import { ActivitiesService } from './activities.service.js';
import { actorForMembership } from './system-actor.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

type Purpose = 'calendar' | 'contacts';
type Conn = {
  id: string; tenant_id: string; membership_id: string; purpose: Purpose; email: string; scopes: string; secret: Buffer; status: string;
  calendar_id: string | null; calendar_enabled: boolean; calendar_synced_at: Date | null;
  contacts_enabled: boolean; contacts_backfill_at: Date | null; contacts_synced_at: Date | null;
};

/** Tipos de compromisso do CRM que vão para o Google Agenda. */
const PUSH_TYPES = ['meeting', 'call', 'visit'];
const PUSH_BATCH = 40;
const CONTACT_BATCH = 15;
const PULL_DAYS_BACK = 1;
const PULL_DAYS_AHEAD = 180;

/** Telefone para comparar com o Google: só dígitos, com 55; e sem o 9 do celular (contatos antigos). */
export function phoneKeys(raw: string): string[] {
  let d = String(raw || '').replace(/\D/g, '');
  if (!d) return [];
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  const keys = [d];
  if (d.startsWith('55') && d.length === 13 && d[4] === '9') keys.push(d.slice(0, 4) + d.slice(5));
  return keys;
}

/**
 * Google Agenda (nos dois sentidos, a agenda de cada pessoa) e Google Contatos (uma conta da
 * empresa recebe os contatos com telefone). Conexão por OAuth com o token de renovação cifrado;
 * a sincronização roda no despachante.
 */
@Injectable()
export class GoogleService {
  private readonly log = new Logger('google');
  private readonly box: SecretBox;
  private readonly tokens = new Map<string, { token: string; exp: number }>();

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(GoogleApi) private readonly api: GoogleApi,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
  ) {
    this.box = new SecretBox(cfg.masterKeys, cfg.currentKey);
  }

  // ---------------------------------------------------------------------------
  // Conexão
  // ---------------------------------------------------------------------------

  /** Credencial do Google da empresa (cada empresa usa o próprio projeto no Google Cloud). */
  private async creds(q: Q): Promise<GoogleCreds | null> {
    const r = (await q.query<{ client_id: string; client_secret: Buffer; tenant_id: string }>('select tenant_id, client_id, client_secret from google_settings')).rows[0];
    if (!r) return null;
    try {
      return { clientId: r.client_id, clientSecret: this.box.open(r.client_secret, `google-app:${r.tenant_id}`).toString('utf8') };
    } catch {
      return null;
    }
  }

  private async requireCreds(q: Q): Promise<GoogleCreds> {
    const c = await this.creds(q);
    if (!c) throw new Problem(409, 'A empresa ainda não cadastrou a credencial do Google (Configurações › API e n8n › Google).', 'google_not_configured');
    return c;
  }

  /** Cadastra (ou troca) a credencial do Google da empresa. Chave em branco mantém a guardada. */
  async setCredential(actor: Actor, b: { clientId: string; clientSecret?: string | null }) {
    await this.db.app(tenantCtx(actor), async (q) => {
      const cur = (await q.query<{ client_secret: Buffer }>('select client_secret from google_settings for update')).rows[0];
      const secret = b.clientSecret?.trim();
      if (!secret && !cur) throw Problem.badRequest('Informe a chave secreta.', [{ field: 'clientSecret', message: 'Cole a "Chave secreta do cliente" do Google Cloud.' }]);
      const sealed = secret ? this.box.seal(Buffer.from(secret, 'utf8'), `google-app:${actor.tenantId}`) : cur!.client_secret;
      await q.query(
        `insert into google_settings (tenant_id, client_id, client_secret, updated_by) values (app.tenant_id(), $1, $2, $3)
         on conflict (tenant_id) do update set client_id = excluded.client_id, client_secret = excluded.client_secret, updated_by = excluded.updated_by`,
        [b.clientId.trim(), sealed, actor.membershipId]);
      await audit(q, actor, 'google.credential_updated', 'google_settings', actor.tenantId!, { secret: secret ? 'definida' : 'mantida' });
    });
    this.tokens.clear();
    return this.status(actor);
  }

  /** Remove a credencial: as contas Google ligadas param até cadastrar outra. */
  async removeCredential(actor: Actor) {
    await this.db.app(tenantCtx(actor), async (q) => {
      await q.query('delete from google_settings');
      await audit(q, actor, 'google.credential_removed', 'google_settings', actor.tenantId!, {});
    });
    this.tokens.clear();
    return this.status(actor);
  }

  /** Endereço de login do Google; o "state" cifrado diz quem pediu e para quê. */
  async start(actor: Actor, purpose: Purpose) {
    if (purpose === 'contacts' && actor.permissions.get('integrations:admin') !== 'tenant') {
      throw Problem.forbidden('Só quem administra as integrações liga os contatos da empresa.');
    }
    const creds = await this.db.app(tenantCtx(actor), (q) => this.requireCreds(q));
    const state = this.box.seal(Buffer.from(JSON.stringify({ t: actor.tenantId, m: actor.membershipId, p: purpose, e: Date.now() + 15 * 60_000, n: randomBytes(8).toString('hex') })), 'google-state')
      .toString('base64url');
    return { url: this.api.authUrl(creds, state, purpose) };
  }

  /** Volta do Google: guarda a conexão e devolve para onde levar a pessoa. */
  async callback(actor: Actor, q: { code?: string; state?: string; error?: string }): Promise<string> {
    const back = (purpose: Purpose | null, ok: boolean, msg?: string) =>
      `${this.cfg.APP_URL.replace(/\/+$/, '')}${purpose === 'contacts' ? '/configuracoes/integracoes' : '/conta'}?google=${ok ? 'ok' : 'erro'}${msg ? `&msg=${encodeURIComponent(msg)}` : ''}#google`;
    let st: { t: string; m: string; p: Purpose; e: number };
    try {
      st = JSON.parse(this.box.open(Buffer.from(String(q.state ?? ''), 'base64url'), 'google-state').toString('utf8'));
    } catch {
      return back(null, false, 'Pedido inválido. Tente conectar de novo.');
    }
    if (st.e < Date.now() || st.t !== actor.tenantId || st.m !== actor.membershipId) return back(st.p, false, 'O pedido expirou ou é de outro usuário. Tente de novo.');
    if (q.error || !q.code) return back(st.p, false, q.error === 'access_denied' ? 'Você não autorizou o acesso.' : 'O Google não autorizou.');
    try {
      const creds = await this.db.app(tenantCtx(actor), (db) => this.creds(db));
      if (!creds) return back(st.p, false, 'A empresa não tem a credencial do Google cadastrada.');
      const tk = await this.api.exchange(creds, q.code);
      const scopes = tk.scope ?? '';
      const need = st.p === 'calendar' ? 'calendar.events' : 'auth/contacts';
      if (!scopes.includes(need)) return back(st.p, false, 'Marque todas as permissões pedidas na tela do Google.');
      const info = await this.api.call(tk.access_token, 'GET', 'userinfo', '');
      const email = String(info?.email ?? '').toLowerCase().slice(0, 320) || 'conta Google';
      await this.db.app(tenantCtx(actor), async (db) => {
        const cur = (await db.query<{ id: string; secret: Buffer }>('select id, secret from google_connections where membership_id = $1 and purpose = $2 for update', [actor.membershipId, st.p])).rows[0];
        let refresh = tk.refresh_token;
        if (!refresh && cur) refresh = this.open(cur.id, cur.secret);
        if (!refresh) throw new GoogleError('O Google não devolveu a autorização permanente. Remova o acesso do CRM WTA em myaccount.google.com/permissions e conecte de novo.', 400);
        let id = cur?.id;
        if (!id) {
          id = (await db.query<{ id: string }>(
            `insert into google_connections (tenant_id, membership_id, purpose, email, scopes, secret) values (app.tenant_id(), $1, $2, $3, $4, '\\x00') returning id`,
            [actor.membershipId, st.p, email, scopes.slice(0, 2000)])).rows[0]!.id;
        }
        if (st.p === 'contacts') await db.query(`update google_connections set contacts_enabled = false where purpose = 'contacts' and id <> $1`, [id]);
        // Trocou de conta Google na agenda: os eventos da conta anterior saem do CRM e a agenda volta para a principal da conta nova.
        const prev = cur ? (await db.query<{ email: string | null }>('select email from google_connections where id = $1', [id])).rows[0] : undefined;
        const swapped = st.p === 'calendar' && !!cur && (prev?.email ?? '').toLowerCase() !== email.toLowerCase();
        if (swapped) await this.dropLinks(db, id);
        await db.query(
          `update google_connections set email = $2, scopes = $3, secret = $4, status = 'connected', last_error = null, sync_after = now(),
                  calendar_enabled = case when purpose = 'calendar' then true else false end,
                  calendar_id = case when purpose <> 'calendar' then null when $5 then 'primary' else coalesce(calendar_id, 'primary') end,
                  calendar_name = case when purpose <> 'calendar' then null when $5 then $2 else coalesce(calendar_name, $2) end,
                  calendar_synced_at = case when $5 then null else calendar_synced_at end,
                  contacts_enabled = (purpose = 'contacts'),
                  contacts_backfill_at = case when purpose = 'contacts' and email is distinct from $2 then null else contacts_backfill_at end
            where id = $1`, [id, email, scopes.slice(0, 2000), this.seal(id, refresh), swapped]);
        // Token antigo guardado na memória pertence à autorização anterior (talvez de outra conta).
        this.tokens.delete(id);
        await audit(db, actor, 'google.connected', 'google_connection', id, { purpose: st.p });
      });
      return back(st.p, true);
    } catch (err) {
      const msg = err instanceof GoogleError ? err.message : 'Não foi possível concluir a conexão com o Google.';
      this.log.warn(`conexão Google: ${msg}`);
      return back(st.p, false, msg.slice(0, 300));
    }
  }

  private seal(id: string, token: string): Buffer {
    return this.box.seal(Buffer.from(token, 'utf8'), `google:${id}`);
  }

  private open(id: string, sealed: Buffer): string {
    return this.box.open(sealed, `google:${id}`).toString('utf8');
  }

  /** Token de acesso (renovado quando falta menos de 1 minuto). */
  private async access(c: Conn): Promise<string> {
    const hit = this.tokens.get(c.id);
    if (hit && hit.exp > Date.now() + 60_000) return hit.token;
    const creds = await this.db.app({ tenantId: c.tenant_id, userId: null }, (q) => this.creds(q));
    if (!creds) throw new GoogleError('A empresa não tem mais a credencial do Google cadastrada (Configurações › API e n8n › Google).', 400, 'no_credential');
    const r = await this.api.refresh(creds, this.open(c.id, c.secret));
    this.tokens.set(c.id, { token: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 });
    return r.access_token;
  }

  private view(c: any, count?: number) {
    if (!c) return null;
    return {
      id: c.id, email: c.email, status: c.status, lastError: c.last_error,
      calendarEnabled: c.calendar_enabled, calendarId: c.calendar_id, calendarName: c.calendar_name, calendarSyncedAt: c.calendar_synced_at,
      contactsEnabled: c.contacts_enabled, contactsSyncedAt: c.contacts_synced_at, contactsBackfilled: !!c.contacts_backfill_at, contactsLinked: count ?? null,
      ownerName: c.owner_name ?? null,
    };
  }

  async status(actor: Actor) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const mine = (await q.query<any>(`select * from google_connections where membership_id = $1 and purpose = 'calendar'`, [actor.membershipId])).rows[0];
      const contacts = (await q.query<any>(
        `select g.*, u.name as owner_name, (select count(*)::int from google_contact_links l where l.connection_id = g.id) as linked
           from google_connections g join memberships m on m.id = g.membership_id join users u on u.id = m.user_id
          where g.purpose = 'contacts' order by g.contacts_enabled desc, g.updated_at desc limit 1`)).rows[0];
      const cred = (await q.query<{ client_id: string; updated_at: Date }>('select client_id, updated_at from google_settings')).rows[0];
      const pending = contacts ? (await q.query<{ n: number }>(
        `select count(*)::int as n from contacts c where c.deleted_at is null and c.anonymized_at is null
            and exists (select 1 from contact_phones p where p.contact_id = c.id)
            and not exists (select 1 from google_contact_links l where l.connection_id = $1 and l.contact_id = c.id)`, [contacts.id])).rows[0]!.n : 0;
      return {
        configured: !!cred,
        credential: cred ? { clientId: cred.client_id, updatedAt: cred.updated_at } : null,
        redirectUri: this.api.redirectUri(),
        calendar: this.view(mine),
        contacts: contacts ? { ...this.view(contacts, contacts.linked), pending } : null,
        canManageContacts: actor.permissions.get('integrations:admin') === 'tenant',
      };
    });
  }

  private async mine(q: Q, actor: Actor, purpose: Purpose): Promise<Conn> {
    const c = (await q.query<Conn>('select * from google_connections where membership_id = $1 and purpose = $2', [actor.membershipId, purpose])).rows[0];
    if (!c) throw Problem.notFound('Conecte a conta Google primeiro.');
    return c;
  }

  /** Agendas da conta (só as que dá para escrever). */
  async calendars(actor: Actor) {
    const c = await this.db.app(tenantCtx(actor), (q) => this.mine(q, actor, 'calendar'));
    try {
      const r = await this.api.call(await this.access(c), 'GET', 'calendar', '/users/me/calendarList?minAccessRole=writer&maxResults=250');
      return { items: (r?.items ?? []).map((x: any) => ({ id: String(x.id), name: String(x.summaryOverride || x.summary || x.id), primary: !!x.primary })) };
    } catch (err) {
      throw new Problem(502, err instanceof GoogleError ? `O Google respondeu: ${err.message}` : 'Não foi possível ler as agendas do Google.');
    }
  }

  /** Escolhe a agenda e liga/desliga. Trocar de agenda (ou desligar) tira do CRM os eventos que vieram do Google. */
  async setCalendar(actor: Actor, b: { calendarId?: string; calendarName?: string | null; enabled: boolean }) {
    await this.db.app(tenantCtx(actor), async (q) => {
      const c = await this.mine(q, actor, 'calendar');
      const changed = (b.calendarId && b.calendarId !== c.calendar_id) || !b.enabled;
      if (changed) await this.dropLinks(q, c.id);
      await q.query(
        `update google_connections set calendar_id = coalesce($2, calendar_id), calendar_name = coalesce($3, calendar_name), calendar_enabled = $4,
                calendar_synced_at = case when $5 then null else calendar_synced_at end, sync_after = now() where id = $1`,
        [c.id, b.calendarId ?? null, b.calendarName ?? null, b.enabled, changed]);
      await audit(q, actor, 'google.calendar_updated', 'google_connection', c.id, { enabled: b.enabled });
    });
    return this.status(actor);
  }

  /** Eventos do Google viram "cancelados" no CRM (param de ocupar horário); os vínculos saem. */
  private async dropLinks(q: Q, connectionId: string) {
    await q.query(
      `update activities a set status = 'canceled' from google_event_links l
        where l.connection_id = $1 and l.origin = 'google' and l.activity_id = a.id and a.status = 'open'`, [connectionId]);
    await q.query('delete from google_event_links where connection_id = $1', [connectionId]);
  }

  async setContacts(actor: Actor, enabled: boolean) {
    await this.db.app(tenantCtx(actor), async (q) => {
      const c = await this.mine(q, actor, 'contacts');
      await q.query(`update google_connections set contacts_enabled = $2, sync_after = now() where id = $1`, [c.id, enabled]);
      await audit(q, actor, 'google.contacts_updated', 'google_connection', c.id, { enabled });
    });
    return this.status(actor);
  }

  /** Desconecta (e avisa o Google). Os eventos e contatos que já estão no Google ficam lá. */
  async disconnect(actor: Actor, purpose: Purpose) {
    const c = await this.db.app(tenantCtx(actor), async (q) => {
      const cur = await this.mine(q, actor, purpose);
      await this.dropLinks(q, cur.id);
      await q.query('delete from google_connections where id = $1', [cur.id]);
      await audit(q, actor, 'google.disconnected', 'google_connection', cur.id, { purpose });
      return cur;
    });
    this.tokens.delete(c.id);
    try { await this.api.revoke(this.open(c.id, c.secret)); } catch { /* já desconectado no CRM */ }
    return this.status(actor);
  }

  async syncNow(actor: Actor, purpose: Purpose) {
    const c = await this.db.app(tenantCtx(actor), (q) => this.mine(q, actor, purpose));
    await this.syncOne(c.tenant_id, c.id);
    return this.status(actor);
  }

  // ---------------------------------------------------------------------------
  // Despachante
  // ---------------------------------------------------------------------------

  async dispatch(): Promise<number> {
    const due = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; connection_id: string }>('select tenant_id, connection_id from app.google_sync_due(20)')).rows);
    for (const d of due) await this.syncOne(d.tenant_id, d.connection_id);
    return due.length;
  }

  /** Uma rodada de uma conta: reserva por 2 minutos, sincroniza e marca a próxima vez (1 minuto; erro: 15 minutos). */
  private async syncOne(tenantId: string, id: string) {
    const ctx = { tenantId, userId: null };
    const c = await this.db.app(ctx, async (q) => (await q.query<Conn>(
      `update google_connections set sync_after = now() + interval '2 minutes' where id = $1 returning *`, [id])).rows[0]);
    if (!c) return;
    try {
      const access = await this.access(c);
      if (c.purpose === 'calendar' && c.calendar_enabled && c.calendar_id) {
        await this.pushEvents(ctx, c, access);
        await this.pullEvents(ctx, c, access);
      }
      let more = false;
      if (c.purpose === 'contacts' && c.contacts_enabled) more = await this.pushContacts(ctx, c, access);
      await this.db.app(ctx, (q) => q.query(
        `update google_connections set status = 'connected', last_error = null, sync_after = now() + $2::interval where id = $1`, [id, more ? '15 seconds' : '1 minute']));
    } catch (err) {
      const msg = err instanceof GoogleError
        ? (err.reason === 'invalid_grant' ? 'O Google recusou a autorização (senha trocada ou acesso removido). Conecte de novo.' : err.message)
        : String(err instanceof Error ? err.message : err);
      this.log.warn(`conta Google ${id}: ${msg}`);
      if (err instanceof GoogleError && err.reason === 'invalid_grant') this.tokens.delete(id);
      await this.db.app(ctx, (q) => q.query(
        `update google_connections set status = 'error', last_error = $2, sync_after = now() + interval '15 minutes' where id = $1`, [id, msg.slice(0, 1000)]));
    }
  }

  // ---------------------------------------------------------------------------
  // Agenda: CRM → Google
  // ---------------------------------------------------------------------------

  private async pushEvents(ctx: { tenantId: string; userId: null }, c: Conn, access: string) {
    const cal = encodeURIComponent(c.calendar_id!);
    const { rows, gone, tz } = await this.db.app(ctx, async (q) => ({
      tz: (await q.query<{ tz: string }>('select timezone as tz from tenants where id = app.tenant_id()')).rows[0]?.tz ?? 'America/Sao_Paulo',
      rows: (await q.query<any>(
        `select a.id, a.type, a.title, a.description, a.starts_at, a.ends_at, a.all_day, a.status, a.updated_at::text as updated_txt,
                c.name as contact_name, (select p.e164 from contact_phones p where p.contact_id = a.contact_id order by p.is_primary desc limit 1) as phone,
                a.contact_id, a.deal_id, l.event_id
           from activities a
           left join google_event_links l on l.connection_id = $1 and l.activity_id = a.id
           left join contacts c on c.id = a.contact_id
          where a.owner_membership_id = $2 and a.starts_at is not null and a.type = any($3::text[])
            and a.starts_at > now() - interval '30 days'
            and (l.activity_id is null or (l.origin = 'crm' and a.updated_at > coalesce(l.activity_synced, '-infinity')))
            and not (l.activity_id is null and a.status <> 'open')
          order by a.starts_at limit ${PUSH_BATCH}`, [c.id, c.membership_id, PUSH_TYPES])).rows,
      // Compromissos apagados no CRM (os enviados e os que vieram do Google): o evento sai do Google.
      gone: (await q.query<{ activity_id: string; event_id: string }>(
        `select l.activity_id, l.event_id from google_event_links l
          where l.connection_id = $1 and not exists (select 1 from activities a where a.id = l.activity_id) limit ${PUSH_BATCH}`, [c.id])).rows,
    }));
    const app = this.cfg.APP_URL.replace(/\/+$/, '');
    for (const a of rows) {
      if (a.status === 'canceled') {
        if (a.event_id) await this.api.call(access, 'DELETE', 'calendar', `/calendars/${cal}/events/${encodeURIComponent(a.event_id)}`).catch((e) => { if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e; });
        await this.db.app(ctx, (q) => q.query('update google_event_links set activity_synced = $3 where connection_id = $1 and activity_id = $2', [c.id, a.id, a.updated_txt]));
        continue;
      }
      const start = new Date(a.starts_at);
      const end = a.ends_at ? new Date(a.ends_at) : new Date(start.getTime() + 30 * 60_000);
      const day = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
      const body: any = {
        summary: String(a.title).slice(0, 300),
        description: [a.description, a.contact_name && `Contato: ${a.contact_name}${a.phone ? ` (${a.phone})` : ''}`,
          a.deal_id ? `Negócio no CRM: ${app}/negocios/${a.deal_id}` : a.contact_id ? `Contato no CRM: ${app}/contatos/${a.contact_id}` : null]
          .filter(Boolean).join('\n').slice(0, 8000),
        start: a.all_day ? { date: day(start) } : { dateTime: start.toISOString(), timeZone: tz },
        end: a.all_day ? { date: day(new Date(Math.max(end.getTime(), start.getTime() + 86_400_000))) } : { dateTime: end.toISOString(), timeZone: tz },
        extendedProperties: { private: { crmActivityId: a.id } },
      };
      let ev: any = null;
      if (a.event_id) {
        ev = await this.api.call(access, 'PATCH', 'calendar', `/calendars/${cal}/events/${encodeURIComponent(a.event_id)}`, body).catch((e) => {
          if (e instanceof GoogleError && (e.status === 404 || e.status === 410)) return null;
          throw e;
        });
      }
      if (!ev) ev = await this.api.call(access, 'POST', 'calendar', `/calendars/${cal}/events`, body);
      await this.db.app(ctx, (q) => q.query(
        `insert into google_event_links (tenant_id, connection_id, activity_id, event_id, origin, activity_synced, google_updated)
         values (app.tenant_id(), $1, $2, $3, 'crm', $4, $5)
         on conflict (connection_id, activity_id) do update set event_id = excluded.event_id, activity_synced = excluded.activity_synced, google_updated = excluded.google_updated`,
        [c.id, a.id, String(ev.id), a.updated_txt, ev.updated ?? null]));
    }
    for (const g of gone) {
      await this.api.call(access, 'DELETE', 'calendar', `/calendars/${cal}/events/${encodeURIComponent(g.event_id)}`).catch((e) => { if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e; });
      await this.db.app(ctx, (q) => q.query('delete from google_event_links where connection_id = $1 and activity_id = $2', [c.id, g.activity_id]));
    }
  }

  // ---------------------------------------------------------------------------
  // Agenda: Google → CRM
  // ---------------------------------------------------------------------------

  private async pullEvents(ctx: { tenantId: string; userId: null }, c: Conn, access: string) {
    const cal = encodeURIComponent(c.calendar_id!);
    const startedAt = new Date();
    const params = new URLSearchParams({
      singleEvents: 'true', showDeleted: 'true', maxResults: '250',
      timeMin: new Date(Date.now() - PULL_DAYS_BACK * 86_400_000).toISOString(), timeMax: new Date(Date.now() + PULL_DAYS_AHEAD * 86_400_000).toISOString(),
    });
    if (c.calendar_synced_at) params.set('updatedMin', new Date(new Date(c.calendar_synced_at).getTime() - 2 * 60_000).toISOString());
    const events: any[] = [];
    let page: string | null = null;
    for (let i = 0; i < 20; i++) {
      if (page) params.set('pageToken', page);
      const r = await this.api.call(access, 'GET', 'calendar', `/calendars/${cal}/events?${params.toString()}`);
      events.push(...(r?.items ?? []));
      page = r?.nextPageToken ?? null;
      if (!page) break;
    }
    if (events.length) {
      await this.db.app(ctx, async (q) => {
        const actor = await actorForMembership(q, c.tenant_id, c.membership_id);
        if (!actor) throw new Error('a pessoa da conta Google não está mais ativa no CRM');
        for (const ev of events) await this.applyEvent(q, actor, c, ev);
      });
    }
    await this.db.app(ctx, (q) => q.query('update google_connections set calendar_synced_at = $2 where id = $1', [c.id, startedAt]));
  }

  /** Um evento do Google no CRM: cria, muda ou cancela o compromisso (sem voltar o que já foi). */
  private async applyEvent(q: Q, actor: Actor, c: Conn, ev: any) {
    const eventId = String(ev?.id ?? '');
    if (!eventId) return;
    const updated = ev.updated ? new Date(ev.updated) : new Date();
    const ownId = ev.extendedProperties?.private?.crmActivityId as string | undefined;
    const link = (await q.query<any>(
      'select * from google_event_links where connection_id = $1 and (event_id = $2 or ($3::uuid is not null and activity_id = $3::uuid)) limit 1',
      [c.id, eventId, ownId && /^[0-9a-f-]{36}$/.test(ownId) ? ownId : null])).rows[0];
    if (link?.google_updated && new Date(link.google_updated) >= updated) return;
    const cancelled = ev.status === 'cancelled' || ev.transparency === 'transparent';
    const times = () => {
      const allDay = !!ev.start?.date;
      const s = allDay ? new Date(`${ev.start.date}T00:00:00Z`) : new Date(ev.start?.dateTime);
      const e = allDay ? new Date(`${ev.end?.date ?? ev.start.date}T00:00:00Z`) : new Date(ev.end?.dateTime ?? ev.start?.dateTime);
      return { allDay, s, e: e.getTime() >= s.getTime() ? e : s };
    };
    if (link) {
      const a = (await q.query<any>('select id, status, starts_at, ends_at, title from activities where id = $1', [link.activity_id])).rows[0];
      if (a) {
        if (cancelled) {
          if (a.status === 'open') await q.query(`update activities set status = 'canceled' where id = $1`, [a.id]);
        } else if (ev.start) {
          const t = times();
          if (link.origin === 'google') {
            await q.query(`update activities set title = $2, starts_at = $3, ends_at = $4, all_day = $5, status = case when status = 'canceled' then 'open' else status end where id = $1`,
              [a.id, String(ev.summary || 'Ocupado (Google Agenda)').slice(0, 200), t.s, t.allDay ? null : t.e, t.allDay]);
          } else if (!t.allDay && (new Date(a.starts_at).getTime() !== t.s.getTime() || (a.ends_at && new Date(a.ends_at).getTime() !== t.e.getTime()))) {
            // Compromisso do CRM movido no Google: o CRM acompanha.
            await q.query('update activities set starts_at = $2, ends_at = $3 where id = $1', [a.id, t.s, t.e]);
          }
        }
        // Hora exata (microssegundos) da atividade: o envio ao Google não repete esta mudança.
        await q.query(`update google_event_links set google_updated = $3, activity_synced = (select updated_at from activities where id = $2), event_id = $4
                        where connection_id = $1 and activity_id = $2`, [c.id, a.id, updated, eventId]);
      } else {
        await q.query('update google_event_links set google_updated = $3 where connection_id = $1 and activity_id = $2', [c.id, link.activity_id, updated]);
      }
      return;
    }
    if (cancelled || !ev.start || ownId) return;
    // Evento do Google: entra na Agenda do CRM como compromisso ("outro"), ocupando o horário.
    const t = times();
    const id = await this.activities.createIn(q, actor, {
      type: 'other', title: String(ev.summary || 'Ocupado (Google Agenda)').slice(0, 200), startsAt: t.s.toISOString(), endsAt: t.allDay ? null : t.e.toISOString(),
      allDay: t.allDay, ownerId: c.membership_id, description: ['Google Agenda', ev.location ? `Local: ${String(ev.location).slice(0, 300)}` : null].filter(Boolean).join('\n'),
    } as any);
    await q.query(
      `insert into google_event_links (tenant_id, connection_id, activity_id, event_id, origin, activity_synced, google_updated)
       values (app.tenant_id(), $1, $2, $3, 'google', (select updated_at from activities where id = $2), $4) on conflict do nothing`, [c.id, id, eventId, updated]);
  }

  // ---------------------------------------------------------------------------
  // Contatos: CRM → Google Contatos
  // ---------------------------------------------------------------------------

  /** Devolve true se ainda há contatos para enviar (a próxima rodada vem logo). */
  private async pushContacts(ctx: { tenantId: string; userId: null }, c: Conn, access: string): Promise<boolean> {
    if (!c.contacts_backfill_at) await this.backfill(ctx, c, access);
    const rows = await this.db.app(ctx, async (q) => (await q.query<any>(
      `select c.id, c.first_name, c.last_name, c.updated_at, l.resource_name, l.etag, l.synced_hash,
              array(select p.e164 from contact_phones p where p.contact_id = c.id order by p.is_primary desc, p.created_at) as phones,
              array(select e.email from contact_emails e where e.contact_id = c.id order by e.is_primary desc, e.created_at) as emails
         from contacts c
         left join google_contact_links l on l.connection_id = $1 and l.contact_id = c.id
        where c.deleted_at is null and c.anonymized_at is null
          and exists (select 1 from contact_phones p where p.contact_id = c.id)
          and (l.contact_id is null or c.updated_at > l.synced_at
               or exists (select 1 from contact_phones p where p.contact_id = c.id and p.created_at > l.synced_at)
               or exists (select 1 from contact_emails e where e.contact_id = c.id and e.created_at > l.synced_at))
        order by l.contact_id is not null, c.created_at desc limit ${CONTACT_BATCH + 1}`, [c.id])).rows);
    for (const r of rows.slice(0, CONTACT_BATCH)) {
      const person = {
        names: [{ givenName: r.first_name, familyName: r.last_name ?? '' }],
        phoneNumbers: (r.phones as string[]).map((p, i) => ({ value: p, type: i === 0 ? 'mobile' : 'other' })),
        emailAddresses: (r.emails as string[]).map((e) => ({ value: e })),
      };
      const hash = createHash('sha256').update(JSON.stringify(person)).digest('hex');
      let rn: string | null = r.resource_name;
      let etag: string | null = r.etag;
      if (rn && hash === r.synced_hash) {
        await this.db.app(ctx, (q) => q.query('update google_contact_links set synced_at = now() where connection_id = $1 and contact_id = $2', [c.id, r.id]));
        continue;
      }
      try {
        if (rn) {
          const upd = async (tag: string | null) => this.api.call(access, 'PATCH', 'people',
            `/${rn}:updateContact?updatePersonFields=names,phoneNumbers,emailAddresses`, { ...person, etag: tag ?? undefined });
          let res: any;
          try {
            res = await upd(etag);
          } catch (e) {
            if (!(e instanceof GoogleError) || e.status !== 400) throw e;
            const cur = await this.api.call(access, 'GET', 'people', `/${rn}?personFields=metadata`);
            res = await upd(cur?.etag ?? null);
          }
          etag = res?.etag ?? null;
        } else {
          const res = await this.api.call(access, 'POST', 'people', '/people:createContact?personFields=metadata', person);
          rn = String(res.resourceName);
          etag = res?.etag ?? null;
        }
      } catch (e) {
        if (e instanceof GoogleError && e.status === 404 && rn) {
          const res = await this.api.call(access, 'POST', 'people', '/people:createContact?personFields=metadata', person);
          rn = String(res.resourceName);
          etag = res?.etag ?? null;
        } else if (e instanceof GoogleError && e.status === 429) {
          return true;
        } else {
          throw e;
        }
      }
      await this.db.app(ctx, (q) => q.query(
        `insert into google_contact_links (tenant_id, connection_id, contact_id, resource_name, etag, synced_hash, synced_at)
         values (app.tenant_id(), $1, $2, $3, $4, $5, greatest(now(), $6::timestamptz))
         on conflict (connection_id, contact_id) do update set resource_name = excluded.resource_name, etag = excluded.etag,
           synced_hash = excluded.synced_hash, synced_at = excluded.synced_at`,
        [c.id, r.id, rn, etag, hash, r.updated_at]));
    }
    await this.db.app(ctx, (q) => q.query('update google_connections set contacts_synced_at = now() where id = $1', [c.id]));
    return rows.length > CONTACT_BATCH;
  }

  /** Primeira vez: liga aos contatos que já estão no Google (pelo telefone), sem criar duplicados. */
  private async backfill(ctx: { tenantId: string; userId: null }, c: Conn, access: string) {
    const byPhone = new Map<string, { rn: string; etag: string | null }>();
    let page: string | null = null;
    for (let i = 0; i < 30; i++) {
      const r = await this.api.call(access, 'GET', 'people',
        `/people/me/connections?personFields=phoneNumbers&pageSize=1000${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`);
      for (const p of r?.connections ?? []) {
        for (const ph of p.phoneNumbers ?? []) for (const k of phoneKeys(ph.canonicalForm || ph.value)) if (!byPhone.has(k)) byPhone.set(k, { rn: p.resourceName, etag: p.etag ?? null });
      }
      page = r?.nextPageToken ?? null;
      if (!page) break;
    }
    await this.db.app(ctx, async (q) => {
      if (byPhone.size) {
        const list = (await q.query<{ contact_id: string; e164: string }>(
          `select p.contact_id, p.e164 from contact_phones p join contacts c on c.id = p.contact_id
            where c.deleted_at is null and not exists (select 1 from google_contact_links l where l.connection_id = $1 and l.contact_id = p.contact_id)`, [c.id])).rows;
        const done = new Set<string>();
        for (const p of list) {
          if (done.has(p.contact_id)) continue;
          const hit = phoneKeys(p.e164).map((k) => byPhone.get(k)).find(Boolean);
          if (!hit) continue;
          done.add(p.contact_id);
          // Já está no Google: só liga (o nome que o Rhus deu lá continua; mudanças futuras no CRM atualizam).
          await q.query(
            `insert into google_contact_links (tenant_id, connection_id, contact_id, resource_name, etag, synced_hash, synced_at)
             values (app.tenant_id(), $1, $2, $3, $4, 'existente', now()) on conflict do nothing`, [c.id, p.contact_id, hit.rn, hit.etag]);
        }
      }
      await q.query('update google_connections set contacts_backfill_at = now() where id = $1', [c.id]);
    });
  }
}
