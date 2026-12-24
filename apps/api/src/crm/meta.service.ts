import { createHmac } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { CONFIG, type Config } from '../config.js';
import { readCloudWebhook, readInstagramWebhook, templateRequest, validSignature, waToE164, type TemplateInput } from '../domain/meta.js';
import { SecretBox, tokenHash } from '../domain/secrets.js';
import { Problem } from '../http/problem.js';
import { Db, pgCode, type Q } from '../infra/db.js';
import { Meta, MetaError, type MetaHost } from '../infra/meta.js';
import { assertWithin } from './limits.js';
import { MessagesService } from './messages.service.js';
import { IgFlowEngine } from './ig-flows.engine.js';
import { FilesService } from './files.service.js';

export type CloudInput = { name: string; phoneNumberId: string; wabaId: string; token?: string | null; appSecret?: string | null; pin?: string | null };
export type InstagramInput = { name: string; igUserId: string; host: MetaHost; token?: string | null; appSecret?: string | null; appSecret2?: string | null };

type Account = { id: string; tenant_id?: string; kind: string; name: string; status: string; external_id: string | null; config: Record<string, unknown>; secret: Buffer | null };

const TEMPLATE_COLUMNS = `t.id, t.channel_account_id as "accountId", t.meta_id as "metaId", t.name, t.language, t.category, t.header, t.body, t.footer,
  t.header_format as "headerFormat", t.header_file_id as "headerFileId",
  (select f.original_name from files f where f.id = t.header_file_id) as "headerFileName",
  t.buttons, t.examples, t.status, t.reason, t.updated_at as "updatedAt",
  (select a.name from channel_accounts a where a.id = t.channel_account_id) as "accountName"`;

function derive(cfg: Config, purpose: string, accountId: string, len = 43): string {
  return createHmac('sha256', cfg.masterKeys[cfg.currentKey]!).update(`${purpose}:${accountId}`).digest('base64url').slice(0, len);
}

/** Endereço e token de verificação que a empresa cola no app da Meta (sempre os mesmos para a conta). */
export function metaWebhook(cfg: Config, accountId: string) {
  const base = cfg.EVOLUTION_WEBHOOK_BASE ?? cfg.APP_URL.replace(/\/+$/, '');
  return { url: `${base}/api/v1/webhooks/meta/${derive(cfg, 'meta-hook', accountId)}`, verifyToken: derive(cfg, 'meta-verify', accountId, 32) };
}

function problemFrom(err: unknown): Problem {
  if (err instanceof MetaError) return new Problem(502, err.message, 'meta-error');
  return err as Problem;
}

/**
 * Canais da Meta: WhatsApp pela API oficial (Cloud API) e Instagram. Cada
 * empresa usa o próprio app da Meta: token permanente e segredo do app ficam
 * cifrados; os avisos chegam num endereço próprio de cada conta e são
 * conferidos pela assinatura.
 */
@Injectable()
export class MetaService {
  private readonly log = new Logger('meta');

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(Meta) private readonly meta: Meta,
    @Inject(MessagesService) private readonly messages: MessagesService,
    @Inject(IgFlowEngine) private readonly flows: IgFlowEngine,
    @Inject(FilesService) private readonly files: FilesService,
  ) {}

  private get box(): SecretBox {
    return new SecretBox(this.cfg.masterKeys, this.cfg.currentKey);
  }

  // ---- App da Meta da plataforma (conexão pelo QR code da Meta) -------------------------

  /** Plataforma › Meta: o app da WTA (sem a chave secreta). */
  async platformApp(actor: Actor) {
    return this.db.platform(actor.userId, async (q) => {
      const r = (await q.query<{ app_id: string | null; config_id: string | null; has_secret: boolean; updated_at: Date }>(
        'select app_id, config_id, app_secret is not null as has_secret, updated_at from meta_platform_app')).rows[0];
      return { appId: r?.app_id ?? null, configId: r?.config_id ?? null, hasSecret: !!r?.has_secret, updatedAt: r?.updated_at ?? null,
        webhook: this.platformWebhook() };
    });
  }

  async savePlatformApp(actor: Actor, b: { appId: string; configId: string; appSecret?: string | null }) {
    await this.db.platform(actor.userId, async (q) => {
      const cur = (await q.query<{ app_secret: Buffer | null }>('select app_secret from meta_platform_app')).rows[0];
      const sealed = b.appSecret ? this.box.seal(Buffer.from(b.appSecret, 'utf8'), 'meta-platform-app') : cur?.app_secret ?? null;
      if (!sealed) throw Problem.badRequest('Falta a chave secreta do app.', [{ field: 'appSecret', message: 'Cole a chave secreta (Configurações do app › Básico).' }]);
      await q.query(
        `insert into meta_platform_app (id, app_id, config_id, app_secret, updated_by) values (true, $1, $2, $3, $4)
         on conflict (id) do update set app_id = excluded.app_id, config_id = excluded.config_id, app_secret = excluded.app_secret,
                                        updated_by = excluded.updated_by, updated_at = now()`,
        [b.appId, b.configId, sealed, actor.userId]);
    });
    return this.platformApp(actor);
  }

  /** Endereço de avisos do app da WTA (o app exige um; cada conta conectada usa o próprio, por cima deste). */
  platformWebhook() {
    const base = this.cfg.APP_URL.replace(/\/+$/, '');
    return { url: `${base}/api/v1/webhooks/meta-plataforma/${this.derive('meta-hook', 'plataforma')}`, verifyToken: this.derive('meta-verify', 'plataforma', 32) };
  }

  /** Verificação do endereço de avisos do app da WTA. */
  verifyPlatform(token: string, mode: string | undefined, verifyToken: string | undefined, challenge: string | undefined): string {
    const w = this.platformWebhook();
    if (token !== this.derive('meta-hook', 'plataforma') || mode !== 'subscribe' || verifyToken !== w.verifyToken || !challenge || challenge.length > 200) {
      throw Problem.forbidden('Token de verificação não confere.');
    }
    return challenge;
  }

  /** Aviso que chegou no endereço do app (conta sem endereço próprio): só registra. */
  platformNotice(token: string, body: unknown): { handled: number } {
    if (token !== this.derive('meta-hook', 'plataforma')) throw Problem.notFound();
    const ids = readCloudWebhook(body).map((e) => ('phoneNumberId' in e ? e.phoneNumberId : null)).filter(Boolean);
    if (ids.length) this.log.warn(`aviso da Meta no endereço do app (números ${[...new Set(ids)].join(', ')}): reconecte a conta para ligar o endereço próprio`);
    return { handled: 0 };
  }

  /** Para o botão "Conectar pelo QR code da Meta": ID do app e da configuração (dados públicos). */
  async signupInfo(actor: Actor) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const r = (await q.query<{ app_id: string | null; config_id: string | null; ok: boolean }>(
        'select app_id, config_id, app_secret is not null as ok from meta_platform_app')).rows[0];
      const ready = !!(r?.app_id && r.config_id && r.ok);
      return { ready, appId: ready ? r!.app_id : null, configId: ready ? r!.config_id : null, graphVersion: this.cfg.META_GRAPH_VERSION };
    });
  }

  /**
   * Fim da conexão pelo QR code da Meta (Embedded Signup com coexistência): troca o
   * código, cria a conta do WhatsApp oficial (sem registrar o número: ele continua no
   * app do celular), liga os avisos ao endereço desta conta e pede à Meta os contatos
   * e o histórico do app.
   */
  async completeSignup(actor: Actor, b: { code: string; wabaId: string; phoneNumberId: string; name: string }) {
    const app = await this.db.app(tenantCtx(actor), async (q) =>
      (await q.query<{ app_id: string | null; app_secret: Buffer | null }>('select app_id, app_secret from meta_platform_app')).rows[0]);
    if (!app?.app_id || !app.app_secret) throw Problem.badRequest('A conexão pelo QR code ainda não foi configurada na Plataforma.');
    const appSecret = this.box.open(app.app_secret, 'meta-platform-app').toString('utf8');
    let token: string;
    try {
      token = await this.meta.exchangeCode(app.app_id, appSecret, b.code);
    } catch (err) {
      throw Problem.badRequest(err instanceof MetaError ? err.message : 'Não foi possível concluir a conexão com a Meta. Tente de novo.');
    }
    const existing = await this.db.app(tenantCtx(actor), async (q) =>
      (await q.query<{ id: string }>(`select id from channel_accounts where kind = 'whatsapp_cloud' and external_id = $1`, [b.phoneNumberId])).rows[0]?.id ?? null);
    const res = await this.saveCloud(actor, existing, { name: b.name, phoneNumberId: b.phoneNumberId, wabaId: b.wabaId, token, appSecret });
    const warnings = [...res.warnings];
    const hook = this.webhook(res.id);
    try {
      await this.meta.subscribeWabaOverride(b.wabaId, token, hook.url, hook.verifyToken);
    } catch (err) {
      warnings.push(`Os avisos de mensagens não foram ligados a esta conta: ${(err as Error).message}`);
    }
    const synced: string[] = [];
    for (const kind of ['smb_app_state_sync', 'history'] as const) {
      try {
        await this.meta.smbSync(b.phoneNumberId, token, kind);
        synced.push(kind);
      } catch (err) {
        // A Meta responde 135000 quando o pedido já foi feito: conta como feito.
        if (err instanceof MetaError && err.code === 135000) synced.push(kind);
        else warnings.push(`${kind === 'history' ? 'Histórico' : 'Contatos'} do app não pedidos à Meta: ${(err as Error).message}`);
      }
    }
    // O token da conexão pelo QR code vale 60 dias: guarda quando vence para avisar antes (reconectar renova).
    const expires = await this.meta.tokenExpiry(app.app_id, appSecret, token)
      .catch(() => new Date(Date.now() + 60 * 86_400_000));
    await this.db.app(tenantCtx(actor), (q) => q.query(
      `update channel_accounts set config = (config - 'expiryNoticeAt') || $2::jsonb where id = $1`,
      [res.id, JSON.stringify({ coexistence: true, viaSignup: true, syncRequestedAt: new Date().toISOString(), synced, tokenExpiresAt: expires ? expires.toISOString() : null })]));
    return { ...res, warnings };
  }

  private derive(purpose: string, accountId: string, len = 43): string {
    return derive(this.cfg, purpose, accountId, len);
  }

  webhook(accountId: string) {
    return metaWebhook(this.cfg, accountId);
  }

  private async account(q: Q, id: string, kind?: string): Promise<Account> {
    const r = await q.query<Account>('select id, kind, name, status, external_id, config, secret from channel_accounts where id = $1', [id]);
    const a = r.rows[0];
    if (!a || (kind && a.kind !== kind)) throw Problem.notFound('Conta não encontrada.');
    return a;
  }

  private seal(id: string, cur: Buffer | null, token?: string | null, appSecret?: string | null, appSecret2?: string | null): Buffer {
    const old: { token: string; appSecret: string; appSecret2?: string } = cur ? this.messages.metaCreds(id, cur) : { token: '', appSecret: '' };
    const next = { token: token || old.token, appSecret: appSecret || old.appSecret, ...(appSecret2 || old.appSecret2 ? { appSecret2: appSecret2 || old.appSecret2 } : {}) };
    if (!next.token) throw Problem.badRequest('Falta o token.', [{ field: 'token', message: 'Cole o token de acesso permanente.' }]);
    if (!next.appSecret) throw Problem.badRequest('Falta o segredo do app.', [{ field: 'appSecret', message: 'Cole a chave secreta do app (Configurações › Básico, na Meta).' }]);
    return this.messages.sealSecret(id, JSON.stringify(next));
  }

  // ---- Contas ---------------------------------------------------------------------------

  async saveCloud(actor: Actor, id: string | null, b: CloudInput) {
    const saved = await this.db.app(tenantCtx(actor), async (q) => {
      const accId = id ?? (await q.query<{ id: string }>('select gen_random_uuid() as id')).rows[0]!.id;
      const cur = id ? await this.account(q, id, 'whatsapp_cloud') : null;
      if (!id) {
        const n = (await q.query<{ n: number }>(`select count(*)::int as n from channel_accounts where kind in ('whatsapp_evolution', 'whatsapp_cloud')`)).rows[0]!.n;
        await assertWithin(q, 'max_whatsapp', n + 1);
      }
      const secret = this.seal(accId, cur?.secret ?? null, b.token, b.appSecret);
      const hash = tokenHash(this.derive('meta-hook', accId));
      try {
        await q.query('savepoint conta');
        if (cur) {
          await q.query(`update channel_accounts set name = $2, external_id = $3, config = $4, secret = $5, status = 'pending', webhook_token_hash = $6 where id = $1`,
            [accId, b.name, b.phoneNumberId, JSON.stringify({ ...cur.config, wabaId: b.wabaId }), secret, hash]);
        } else {
          await q.query(
            `insert into channel_accounts (id, tenant_id, kind, name, status, external_id, config, secret, webhook_token_hash, created_by)
             values ($1, app.tenant_id(), 'whatsapp_cloud', $2, 'pending', $3, $4, $5, $6, $7)`,
            [accId, b.name, b.phoneNumberId, JSON.stringify({ wabaId: b.wabaId }), secret, hash, actor.membershipId]);
          await audit(q, actor, 'channel.created', 'channel_account', accId, { kind: 'whatsapp_cloud', phoneNumberId: b.phoneNumberId });
        }
      } catch (err) {
        await q.query('rollback to savepoint conta');
        if (pgCode(err) === '23505') throw Problem.badRequest('Número já cadastrado.', [{ field: 'phoneNumberId', message: 'Este número já está ligado a uma conta do CRM.' }]);
        throw err;
      }
      return accId;
    });
    return this.test(actor, saved, { pin: b.pin ?? null });
  }

  async saveInstagram(actor: Actor, id: string | null, b: InstagramInput) {
    const saved = await this.db.app(tenantCtx(actor), async (q) => {
      const accId = id ?? (await q.query<{ id: string }>('select gen_random_uuid() as id')).rows[0]!.id;
      const cur = id ? await this.account(q, id, 'instagram') : null;
      const secret = this.seal(accId, cur?.secret ?? null, b.token, b.appSecret, b.appSecret2);
      const hash = tokenHash(this.derive('meta-hook', accId));
      // Token novo: conta os 60 dias a partir de agora (a renovação automática usa esta data).
      const fresh = b.token ? { tokenRefreshedAt: new Date().toISOString(), tokenRefreshTriedAt: null } : {};
      try {
        await q.query('savepoint conta');
        if (cur) {
          await q.query(`update channel_accounts set name = $2, external_id = $3, config = $4, secret = $5, status = 'pending', webhook_token_hash = $6 where id = $1`,
            [accId, b.name, b.igUserId, JSON.stringify({ ...cur.config, host: b.host, ...fresh }), secret, hash]);
        } else {
          await q.query(
            `insert into channel_accounts (id, tenant_id, kind, name, status, external_id, config, secret, webhook_token_hash, created_by)
             values ($1, app.tenant_id(), 'instagram', $2, 'pending', $3, $4, $5, $6, $7)`,
            [accId, b.name, b.igUserId, JSON.stringify({ host: b.host, ...fresh }), secret, hash, actor.membershipId]);
          await audit(q, actor, 'channel.created', 'channel_account', accId, { kind: 'instagram', igUserId: b.igUserId });
        }
      } catch (err) {
        await q.query('rollback to savepoint conta');
        if (pgCode(err) === '23505') throw Problem.badRequest('Conta já cadastrada.', [{ field: 'igUserId', message: 'Este Instagram já está ligado a uma conta do CRM.' }]);
        throw err;
      }
      return accId;
    });
    return this.test(actor, saved);
  }

  /**
   * Confere o token na Meta e guarda o número (ou o @ do Instagram). Também
   * liga o app à conta (avisos de mensagens) e, com o PIN, registra o número
   * na Cloud API: são os passos que a Meta só permite fazer pela API.
   */
  async test(actor: Actor, id: string, opts: { pin?: string | null } = {}) {
    const a = await this.db.app(tenantCtx(actor), (q) => this.account(q, id));
    if (a.kind !== 'whatsapp_cloud' && a.kind !== 'instagram') throw Problem.notFound('Conta não encontrada.');
    let error: string | null = null;
    let address: string | null = null;
    const warnings: string[] = [];
    const config: Record<string, unknown> = { ...a.config };
    try {
      const c = this.messages.metaCreds(a.id, a.secret);
      if (a.kind === 'whatsapp_cloud') {
        const info = await this.meta.phoneInfo(a.external_id!, c.token);
        address = info.display_phone_number ? waToE164(info.display_phone_number) : null;
        config.verifiedName = info.verified_name ?? null;
        config.quality = info.quality_rating ?? null;
        try {
          await this.meta.subscribeWaba(a.config.wabaId as string, c.token);
          config.subscribedAt = new Date().toISOString();
        } catch (err) {
          warnings.push(`Não consegui ligar o app à conta do WhatsApp Business (sem isso as mensagens não chegam): ${(err as Error).message}`);
        }
        if (opts.pin) {
          try {
            await this.meta.registerPhone(a.external_id!, c.token, opts.pin);
            config.registeredAt = new Date().toISOString();
          } catch (err) {
            error = `O número não foi registrado na API: ${(err as Error).message} Confira o PIN de 6 dígitos (verificação em duas etapas) e tente de novo.`;
          }
        }
      } else {
        const host = (a.config.host as MetaHost) ?? 'instagram';
        const info = await this.meta.igInfo(a.external_id!, c.token, host);
        address = info.username ? `@${info.username}` : null;
        if (host === 'instagram') {
          try {
            await this.meta.igSubscribe(c.token, host);
            config.subscribedAt = new Date().toISOString();
          } catch (err) {
            warnings.push(`Não consegui ativar os avisos de mensagens desta conta: ${(err as Error).message}`);
          }
        }
      }
    } catch (err) {
      error = err instanceof MetaError ? err.message : 'Falha inesperada ao falar com a Meta.';
      if (!(err instanceof MetaError)) this.log.error(`teste da conta ${id}: ${String(err)}`);
    }
    return this.db.app(tenantCtx(actor), async (q) => {
      await q.query(
        `update channel_accounts set status = $2, last_error = $3, address = coalesce($4, address), config = $5,
                connected_at = case when $2 = 'connected' then coalesce(connected_at, now()) else connected_at end where id = $1`,
        [id, error ? 'error' : 'connected', error ?? (warnings.length ? warnings.join(' ') : null), address, JSON.stringify(config)]);
      return { id, status: error ? 'error' : 'connected', lastError: error, warnings, address, webhook: this.webhook(id),
        subscribed: !!config.subscribedAt, registered: !!config.registeredAt };
    });
  }

  // ---- Avisos (webhook) -----------------------------------------------------------------

  private async byToken(token: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw Problem.notFound();
    const acc = await this.db.auth(async (q) => (await q.query<{ tenant_id: string; account_id: string; kind: string; external_id: string }>(
      'select tenant_id, account_id, kind, external_id from app.channel_by_webhook($1)', [tokenHash(token)])).rows[0]);
    if (!acc || (acc.kind !== 'whatsapp_cloud' && acc.kind !== 'instagram')) throw Problem.notFound();
    return acc;
  }

  /** Verificação do endereço pela Meta (GET com hub.challenge). */
  async verify(token: string, mode: string | undefined, verifyToken: string | undefined, challenge: string | undefined): Promise<string> {
    const acc = await this.byToken(token);
    if (mode !== 'subscribe' || verifyToken !== this.derive('meta-verify', acc.account_id, 32) || !challenge || challenge.length > 200) {
      throw Problem.forbidden('Token de verificação não confere.');
    }
    return challenge;
  }

  async handle(token: string, raw: Buffer | undefined, signature: string | undefined, body: unknown): Promise<{ handled: number }> {
    const acc = await this.byToken(token);
    const ctx = { tenantId: acc.tenant_id, userId: null };
    const a = await this.db.app(ctx, (q) => this.account(q, acc.account_id));
    const creds = this.messages.metaCreds(a.id, a.secret);
    // A Meta assina com a chave secreta do app; no Instagram pode ser a do app do Instagram ou a do app da Meta.
    const secrets = [creds.appSecret, creds.appSecret2].filter((x): x is string => !!x);
    if (!raw || !secrets.some((s) => validSignature(raw, signature, s))) {
      this.log.warn(`aviso da Meta com assinatura que não confere (conta ${a.id}): confira a chave secreta do app`);
      throw Problem.forbidden('Assinatura inválida.');
    }
    let handled = 0;
    if (a.kind === 'whatsapp_cloud') {
      // Avisos de outro número (o app manda tudo da conta do WhatsApp Business para um endereço só):
      // vão para a conta do CRM desse número, mesmo que seja de outra empresa.
      type Target = { tenantId: string; a: typeof a; creds: typeof creds; ctx: typeof ctx };
      const targets = new Map<string, Target | null>();
      const targetOf = async (pid: string): Promise<Target | null> => {
        if (pid === a.external_id) return { tenantId: acc.tenant_id, a, creds, ctx };
        if (!targets.has(pid)) {
          const found = await this.db.auth(async (q) => (await q.query<{ tenant_id: string; account_id: string }>(
            'select tenant_id, account_id from app.cloud_account_by_phone($1)', [pid])).rows[0]);
          let t: Target | null = null;
          if (found) {
            const c2 = { tenantId: found.tenant_id, userId: null };
            const a2 = await this.db.app(c2, (q) => this.account(q, found.account_id)).catch(() => null);
            if (a2) t = { tenantId: found.tenant_id, a: a2, creds: this.messages.metaCreds(a2.id, a2.secret), ctx: c2 };
          }
          targets.set(pid, t);
        }
        return targets.get(pid)!;
      };
      for (const ev of readCloudWebhook(body)) {
        try {
          if (ev.type === 'template') {
            const r = await this.db.app(ctx, (q) => q.query(
              `update whatsapp_templates set status = $3, reason = $4, meta_id = coalesce(meta_id, $1)
                where channel_account_id = $5 and (meta_id = $1 or (name = $2 and ($6::text is null or language = $6)))`,
              [ev.metaId, ev.name, ev.status, ev.reason, a.id, ev.language]));
            handled += r.rowCount ?? 0;
            continue;
          }
          const tg = await targetOf(ev.phoneNumberId);
          if (!tg) continue;
          const { a: ta, creds: tc, ctx: tx, tenantId: tt } = tg;
          if (ev.type === 'status') {
            if (await this.messages.updateStatus(tt, ta.id, { type: 'status', id: ev.id, status: ev.status }, ev.error)) handled++;
            continue;
          }
          const e164 = waToE164(ev.from);
          if (!e164) continue;
          let media = null;
          if (ev.media) {
            const got = await this.meta.downloadMedia(ev.media.id, tc.token, 'facebook', this.cfg.UPLOAD_MAX_MB * 1024 * 1024).catch(() => null);
            if (got) media = { base64: got.data.toString('base64'), mimetype: got.mimetype ?? ev.media.mimetype, fileName: ev.media.fileName };
          }
          const r = await this.messages.receiveWhatsapp(tt, ta.id, {
            type: 'message', id: ev.id, fromMe: !!ev.fromMe, history: !!ev.history, e164, pushName: ev.fromMe ? null : ev.name,
            kind: ev.kind as never, text: ev.text, at: ev.at, media,
          });
          // Clique em anúncio que leva ao WhatsApp: guarda o código do clique (para devolver a compra à Meta).
          if (ev.referral && r !== 'duplicate') {
            await this.db.app(tx, (q) => q.query(
              `insert into whatsapp_ad_clicks (tenant_id, channel_account_id, contact_id, ctwa_clid, source_id, source_type, source_url, headline, message_external_id, clicked_at)
               select app.tenant_id(), $1, m.contact_id, $3, $4, $5, $6, $7, $2, $8 from messages m
                where m.channel_account_id = $1 and m.external_id = $2 and m.contact_id is not null
               on conflict (channel_account_id, ctwa_clid) do nothing`,
              [ta.id, ev.id, ev.referral!.ctwaClid, ev.referral!.sourceId, ev.referral!.sourceType, ev.referral!.sourceUrl, ev.referral!.headline, ev.at]))
              .catch((err: unknown) => this.log.error(`clique do anúncio não guardado: ${String(err)}`));
          }
          if (r !== 'duplicate' && (ev.fromMe || ev.history)) handled++;
          if (r !== 'duplicate' && !ev.fromMe && !ev.history) {
            handled++;
            // Fluxos do WhatsApp: clique em botão, resposta de pergunta ou palavra-chave (depois de a mensagem estar no histórico).
            await this.flows.onWhatsapp(tt, { id: ta.id, external_id: ta.external_id!, secret: ta.secret!, config: ta.config },
              { id: ev.id, from: ev.from, text: ev.text, payload: ev.payload ?? null,
                referral: ev.referral ? { sourceId: ev.referral.sourceId, headline: ev.referral.headline } : null })
              .catch((err: unknown) => this.log.error(`fluxos do WhatsApp: ${String(err)}`));
          }
        } catch (err) {
          this.log.error(`aviso do WhatsApp oficial não processado: ${String(err)}`);
        }
      }
    } else {
      const host = (a.config.host as MetaHost) ?? 'instagram';
      for (const ev of readInstagramWebhook(body)) {
        try {
          if (ev.igUserId !== a.external_id) continue;
          const igsid = ev.fromMe ? ev.recipient : ev.sender;
          // Também no eco (mensagem mandada pelo celular): o nome de quem recebeu completa o contato.
          const profile = await this.meta.igProfile(igsid, creds.token, host).catch(() => null);
          const att = ev.attachments[0];
          const media = att ? await this.meta.fetchMedia(att.url, null, this.messages.inboundMax).catch(() => null) : null;
          if ((await this.messages.receiveInstagram(acc.tenant_id, a.id, ev, { profile, media })) !== 'duplicate') handled++;
        } catch (err) {
          this.log.error(`aviso do Instagram não processado: ${String(err)}`);
        }
      }
      // Fluxos: comentários, direct, stories, reações e cliques (depois de a mensagem estar no histórico).
      try {
        handled += await this.flows.onWebhook(acc.tenant_id, { id: a.id, external_id: a.external_id!, secret: a.secret!, config: a.config }, body);
      } catch (err) {
        this.log.error(`fluxos do Instagram: ${String(err)}`);
      }
    }
    return { handled };
  }

  /** Renova os tokens do Instagram antes dos 60 dias (rodado pelo despachante). */
  async refreshInstagramTokens(): Promise<number> {
    const due = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; account_id: string }>('select tenant_id, account_id from app.meta_token_refresh_due(20)')).rows);
    let n = 0;
    for (const d of due) {
      const ctx = { tenantId: d.tenant_id, userId: null };
      try {
        const a = await this.db.app(ctx, (q) => this.account(q, d.account_id, 'instagram'));
        const c = this.messages.metaCreds(a.id, a.secret);
        const r = await this.meta.igRefresh(c.token);
        const sealed = this.messages.sealSecret(a.id, JSON.stringify({ ...c, token: r.token }));
        await this.db.app(ctx, (q) => q.query(
          `update channel_accounts set secret = $2, config = config || $3::jsonb,
                  last_error = case when status = 'error' and last_error like '%token%' then null else last_error end,
                  status = case when status = 'error' and last_error like '%token%' then 'connected' else status end
            where id = $1`,
          [a.id, sealed, JSON.stringify({ tokenRefreshedAt: new Date().toISOString(), tokenExpiresAt: r.expiresIn ? new Date(Date.now() + r.expiresIn * 1000).toISOString() : null })]));
        n++;
      } catch (err) {
        const msg = err instanceof MetaError ? err.message : 'Falha ao renovar o token do Instagram.';
        this.log.warn(`renovação do token do Instagram (${d.account_id}): ${msg}`);
        if (err instanceof MetaError && err.code === 190) {
          await this.db.app(ctx, (q) => q.query(`update channel_accounts set status = 'error', last_error = $2 where id = $1`, [d.account_id, msg]));
        }
      }
    }
    return n;
  }

  // ---- Modelos de mensagem (WhatsApp oficial) ----------------------------------------------

  async templates(actor: Actor, f: { accountId?: string; approvedOnly?: boolean }) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query(
        `select ${TEMPLATE_COLUMNS} from whatsapp_templates t
          where ($1::uuid is null or t.channel_account_id = $1) and (not $2 or t.status = 'APPROVED') and t.status <> 'DELETED'
          order by t.name, t.language`, [f.accountId ?? null, !!f.approvedOnly]);
      return { items: r.rows };
    });
  }

  async createTemplate(actor: Actor, t: TemplateInput) {
    const a = await this.db.app(tenantCtx(actor), (q) => this.account(q, t.accountId, 'whatsapp_cloud'));
    const wabaId = a.config.wabaId as string | undefined;
    if (!wabaId) throw Problem.badRequest('Falta o id da conta do WhatsApp Business.', [{ field: 'accountId', message: 'Edite a conta e informe o WABA ID.' }]);
    const exists = await this.db.app(tenantCtx(actor), (q) => q.query(
      `select 1 from whatsapp_templates where channel_account_id = $1 and name = $2 and language = $3 and status <> 'DELETED'`, [a.id, t.name, t.language]));
    if (exists.rowCount) throw Problem.badRequest('Nome já usado.', [{ field: 'name', message: 'Já existe um modelo com esse nome neste idioma.' }]);
    const token = this.messages.metaCreds(a.id, a.secret).token;
    // Cabeçalho de mídia: a Meta pede um arquivo de exemplo enviado antes (fica guardado lá).
    let handle: string | null = null;
    if (t.headerFormat && t.headerFormat !== 'TEXT') {
      const file = await this.db.app(tenantCtx(actor), async (q) => {
        const f = (await q.query<{ original_name: string; content_type: string }>(
          'select original_name, content_type from files where id = $1 and deleted_at is null', [t.headerFileId])).rows[0];
        if (!f) throw Problem.badRequest('Arquivo não encontrado.', [{ field: 'headerFileId', message: 'Escolha um arquivo da biblioteca de mídia.' }]);
        const want = t.headerFormat === 'IMAGE' ? /^image\/(jpeg|png)$/ : t.headerFormat === 'VIDEO' ? /^video\/mp4$/ : /^application\/pdf$/;
        if (!want.test(f.content_type)) {
          throw Problem.badRequest('Arquivo não combina com o cabeçalho.', [{ field: 'headerFileId',
            message: t.headerFormat === 'IMAGE' ? 'Use uma imagem JPG ou PNG.' : t.headerFormat === 'VIDEO' ? 'Use um vídeo MP4.' : 'Use um PDF.' }]);
        }
        return { name: f.original_name, type: f.content_type, data: await this.files.readIn(q, t.headerFileId!) };
      });
      try {
        handle = await this.meta.uploadTemplateMedia(await this.meta.appId(token), token, file);
      } catch (err) {
        throw problemFrom(err);
      }
    }
    let res: { id?: string; status?: string; category?: string };
    try {
      res = await this.meta.createTemplate(wabaId, token, templateRequest(t, handle));
    } catch (err) {
      throw problemFrom(err);
    }
    return this.db.app(tenantCtx(actor), async (q) => {
      const status = ['APPROVED', 'REJECTED', 'PENDING', 'PAUSED'].includes(res.status ?? '') ? res.status! : 'PENDING';
      const category = ['MARKETING', 'UTILITY', 'AUTHENTICATION'].includes(res.category ?? '') ? res.category! : t.category;
      const r = await q.query<{ id: string }>(
        `insert into whatsapp_templates (tenant_id, channel_account_id, meta_id, name, language, category, header, body, footer, buttons, examples, status, created_by,
                                         header_format, header_file_id)
         values (app.tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         on conflict (channel_account_id, name, language) do update set meta_id = excluded.meta_id, category = excluded.category, header = excluded.header,
           body = excluded.body, footer = excluded.footer, buttons = excluded.buttons, examples = excluded.examples, status = excluded.status, reason = null,
           header_format = excluded.header_format, header_file_id = excluded.header_file_id, header_media_url = null
         returning id`,
        [a.id, res.id ?? null, t.name, t.language, category, t.header, t.body, t.footer,
          JSON.stringify(t.buttons), JSON.stringify(t.examples), status, actor.membershipId, t.headerFormat, t.headerFileId]);
      await audit(q, actor, 'whatsapp_template.created', 'whatsapp_template', r.rows[0]!.id, { name: t.name });
      return (await q.query(`select ${TEMPLATE_COLUMNS} from whatsapp_templates t where t.id = $1`, [r.rows[0]!.id])).rows[0];
    });
  }

  /** Traz da Meta os modelos e o estado de aprovação de cada um. */
  async syncTemplates(actor: Actor, accountId: string) {
    const a = await this.db.app(tenantCtx(actor), (q) => this.account(q, accountId, 'whatsapp_cloud'));
    const wabaId = a.config.wabaId as string | undefined;
    if (!wabaId) throw Problem.badRequest('Falta o id da conta do WhatsApp Business.', [{ field: 'accountId', message: 'Edite a conta e informe o WABA ID.' }]);
    let list: Awaited<ReturnType<Meta['listTemplates']>>;
    try {
      list = await this.meta.listTemplates(wabaId, this.messages.metaCreds(a.id, a.secret).token);
    } catch (err) {
      throw problemFrom(err);
    }
    return this.db.app(tenantCtx(actor), async (q) => {
      let n = 0;
      for (const t of list.data ?? []) {
        if (!/^[a-z0-9_]{1,512}$/.test(t.name) || !/^[a-z]{2,3}(_[A-Z]{2})?$/.test(t.language)) continue;
        const comps = (t.components ?? []) as {
          type?: string; format?: string; text?: string; buttons?: { type: string; text: string; url?: string; phone_number?: string }[];
          example?: { body_text?: string[][]; header_handle?: string[] };
        }[];
        const body = comps.find((c) => c.type === 'BODY')?.text;
        if (!body) continue;
        const head = comps.find((c) => c.type === 'HEADER');
        const header = head?.format === 'TEXT' ? head.text ?? null : null;
        const headerFormat = head && ['TEXT', 'IMAGE', 'VIDEO', 'DOCUMENT'].includes(head.format ?? '') ? head.format! : null;
        const sample = head?.example?.header_handle?.[0];
        const headerUrl = headerFormat && headerFormat !== 'TEXT' && sample && /^https:\/\/\S+$/.test(sample) && sample.length <= 2000 ? sample : null;
        const footer = comps.find((c) => c.type === 'FOOTER')?.text ?? null;
        const buttons = comps.find((c) => c.type === 'BUTTONS')?.buttons ?? [];
        const examples = comps.find((c) => c.type === 'BODY')?.example?.body_text?.[0] ?? [];
        const status = ['APPROVED', 'REJECTED', 'PENDING', 'PAUSED', 'DISABLED', 'IN_APPEAL', 'LIMIT_EXCEEDED'].includes(t.status) ? t.status : 'PENDING';
        const category = ['MARKETING', 'UTILITY', 'AUTHENTICATION'].includes(t.category) ? t.category : 'UTILITY';
        await q.query(
          `insert into whatsapp_templates (tenant_id, channel_account_id, meta_id, name, language, category, header, body, footer, buttons, examples, status, reason,
                                           header_format, header_media_url)
           values (app.tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           on conflict (channel_account_id, name, language) do update set meta_id = excluded.meta_id, category = excluded.category, header = excluded.header,
             body = excluded.body, footer = excluded.footer, buttons = excluded.buttons, examples = excluded.examples, status = excluded.status, reason = excluded.reason,
             header_format = excluded.header_format, header_media_url = excluded.header_media_url`,
          [a.id, /^[0-9]+$/.test(t.id) ? t.id : null, t.name, t.language, category, header?.slice(0, 60) ?? null, body.slice(0, 1024), footer?.slice(0, 60) ?? null,
            JSON.stringify(buttons.slice(0, 10).map((b) => ({ type: b.type, text: b.text, ...(b.url ? { url: b.url } : {}), ...(b.phone_number ? { phone: b.phone_number } : {}) }))),
            JSON.stringify(examples.slice(0, 20)), status,
            t.rejected_reason && t.rejected_reason !== 'NONE' ? t.rejected_reason.slice(0, 1000) : null, headerFormat, headerUrl]);
        n++;
      }
      // Apagados na Meta somem daqui também (a lista veio inteira; os criados há pouco ficam, pela demora da Meta).
      let removed = 0;
      const seen = (list.data ?? []).map((t) => `${t.name}|${t.language}`);
      if ((list.data ?? []).length < 250) {
        removed = (await q.query(
          `delete from whatsapp_templates where channel_account_id = $1 and (name || '|' || language) <> all($2::text[])
              and created_at < now() - interval '10 minutes'`, [a.id, seen])).rowCount ?? 0;
      }
      return { synced: n, removed };
    });
  }

  async removeTemplate(actor: Actor, id: string) {
    const t = await this.db.app(tenantCtx(actor), async (q) => (await q.query<{ name: string; meta_id: string | null; channel_account_id: string }>(
      'select name, meta_id, channel_account_id from whatsapp_templates where id = $1', [id])).rows[0]);
    if (!t) throw Problem.notFound('Modelo não encontrado.');
    const a = await this.db.app(tenantCtx(actor), (q) => this.account(q, t.channel_account_id, 'whatsapp_cloud'));
    try {
      if (a.config.wabaId) await this.meta.deleteTemplate(a.config.wabaId as string, this.messages.metaCreds(a.id, a.secret).token, t.name, t.meta_id);
    } catch (err) {
      // Já apagado na Meta: segue e apaga aqui.
      const gone = err instanceof MetaError && (err.httpStatus === 404 || /n[ãa]o foi encontrado|not found|does not exist|n[ãa]o existe/i.test(err.message));
      if (!gone) throw problemFrom(err);
    }
    await this.db.app(tenantCtx(actor), async (q) => {
      await q.query('delete from whatsapp_templates where id = $1', [id]);
      await audit(q, actor, 'whatsapp_template.deleted', 'whatsapp_template', id, { name: t.name });
    });
  }
}
