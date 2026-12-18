import { Inject, Injectable, Logger } from '@nestjs/common';
import { Db } from '../infra/db.js';
import { Meta, MetaError } from '../infra/meta.js';
import { MessagesService } from './messages.service.js';

/** Novas tentativas (minutos) de cada compra que a Meta não aceitou. */
const BACKOFF = [1, 5, 30, 120, 360];
const MAX_ATTEMPTS = BACKOFF.length + 1;

/**
 * Compras de quem chegou por anúncio que leva ao WhatsApp, devolvidas para a Meta pela
 * API de Conversões para mensagens (action_source business_messaging), para a campanha
 * otimizar por compras. O despachante põe na fila (venda da Greenn ou negócio ganho)
 * e envia, com novas tentativas.
 */
@Injectable()
export class MetaConversionsService {
  private readonly log = new Logger('meta-compras');

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(Meta) private readonly meta: Meta,
    @Inject(MessagesService) private readonly messages: MessagesService,
  ) {}

  private lastNotice = 0;

  /**
   * WhatsApp oficial conectado pelo QR code da Meta com o token perto de vencer (60 dias):
   * avisa quem administra os canais da empresa, no máximo a cada 3 dias por conta.
   * Roda no máximo uma vez por hora.
   */
  async tokenNotices(): Promise<number> {
    if (Date.now() - this.lastNotice < 3600_000) return 0;
    this.lastNotice = Date.now();
    const due = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; account_id: string; name: string; expires_at: Date }>(
        'select tenant_id, account_id, name, expires_at from app.meta_tokens_expiring(100)')).rows);
    for (const d of due) {
      const days = Math.ceil((new Date(d.expires_at).getTime() - Date.now()) / 86_400_000);
      const title = days > 0 ? `WhatsApp ${d.name}: a conexão com a Meta vence em ${days} dia${days === 1 ? '' : 's'}` : `WhatsApp ${d.name}: a conexão com a Meta venceu`;
      const body = 'Reconecte em Configurações › Canais › "Conectar pelo QR code da Meta", com o mesmo número. As conversas continuam.';
      await this.db.app({ tenantId: d.tenant_id, userId: null }, async (q) => {
        const admins = (await q.query<{ id: string }>(
          `select distinct m.id from memberships m join membership_roles mr on mr.membership_id = m.id
             join role_permissions rp on rp.role_id = mr.role_id
            where m.status = 'active' and rp.permission = 'channels:admin'`)).rows;
        for (const a of admins) {
          await q.query(
            `insert into notifications (tenant_id, membership_id, kind, title, body, link) values (app.tenant_id(), $1, 'whatsapp.token_expiring', $2, $3, '/configuracoes/canais')`,
            [a.id, title.slice(0, 200), body]);
        }
        await q.query(`update channel_accounts set config = config || jsonb_build_object('expiryNoticeAt', $2::text) where id = $1`, [d.account_id, new Date().toISOString()]);
      }).catch((err) => this.log.error(`aviso de vencimento (${d.account_id}): ${String(err)}`));
    }
    return due.length;
  }

  async dispatch(budgetMs = 20_000): Promise<number> {
    const started = Date.now();
    await this.db.dispatch((q) => q.query('select app.meta_conversions_scan()'));
    const due = await this.db.dispatch(async (q) =>
      (await q.query<{ id: string; tenant_id: string }>('select id, tenant_id from app.meta_conversions_due(100)')).rows);
    let sent = 0;
    for (const d of due) {
      if (Date.now() - started > budgetMs) break;
      if (await this.sendOne(d.tenant_id, d.id)) sent++;
    }
    return sent;
  }

  private async sendOne(tenantId: string, id: string): Promise<boolean> {
    const ctx = { tenantId, userId: null };
    const row = await this.db.app(ctx, async (q) => (await q.query<{
      id: string; event_name: string; value_cents: string | null; attempts: number; created_at: Date; ctwa_clid: string;
      account_id: string; kind: string; config: Record<string, unknown>; secret: Buffer | null;
    }>(
      `select m.id, m.event_name, m.value_cents::text as value_cents, m.attempts, m.created_at, c.ctwa_clid,
              a.id as account_id, a.kind, a.config, a.secret
         from meta_conversions m
         join whatsapp_ad_clicks c on c.id = m.click_id
         join channel_accounts a on a.id = c.channel_account_id
        where m.id = $1 and m.status = 'pending' for update of m skip locked`, [id])).rows[0]);
    if (!row) return false;
    let error: string | null = null;
    try {
      const wabaId = row.config.wabaId as string | undefined;
      if (row.kind !== 'whatsapp_cloud' || !wabaId) throw new MetaError('A conta do WhatsApp do anúncio não é a oficial.');
      const creds = this.messages.metaCreds(row.account_id, row.secret);
      let dataset = row.config.datasetId as string | undefined;
      if (!dataset) {
        dataset = await this.meta.wabaDataset(wabaId, creds.token);
        await this.db.app(ctx, (q) => q.query(`update channel_accounts set config = config || $2::jsonb where id = $1`, [row.account_id, JSON.stringify({ datasetId: dataset })]));
      }
      const value = row.value_cents != null ? Number(row.value_cents) / 100 : null;
      await this.meta.sendMessagingEvent(dataset, creds.token, {
        event_name: row.event_name,
        event_time: Math.floor(new Date(row.created_at).getTime() / 1000),
        event_id: row.id,
        action_source: 'business_messaging',
        messaging_channel: 'whatsapp',
        user_data: { whatsapp_business_account_id: wabaId, ctwa_clid: row.ctwa_clid },
        ...(value != null ? { custom_data: { currency: 'BRL', value } } : { custom_data: { currency: 'BRL', value: 0 } }),
      });
    } catch (err) {
      error = err instanceof MetaError ? err.message : 'Falha inesperada ao enviar para a Meta.';
      if (!(err instanceof MetaError)) this.log.error(`compra ${id}: ${String(err)}`);
    }
    await this.db.app(ctx, async (q) => {
      if (!error) {
        await q.query(`update meta_conversions set status = 'sent', sent_at = now(), attempts = attempts + 1, last_error = null where id = $1`, [id]);
        return;
      }
      const attempts = row.attempts + 1;
      const done = attempts >= MAX_ATTEMPTS;
      await q.query(
        `update meta_conversions set attempts = $2, last_error = $3, status = $4, next_at = now() + make_interval(mins => $5) where id = $1`,
        [id, attempts, error.slice(0, 500), done ? 'failed' : 'pending', BACKOFF[Math.min(attempts - 1, BACKOFF.length - 1)]]);
    });
    return !error;
  }

  /** Configurações › Canais: as últimas compras devolvidas à Meta. */
  async recent(tenantId: string, userId: string | null) {
    return this.db.app({ tenantId, userId }, async (q) => (await q.query(
      `select m.id, m.event_name as "eventName", m.source, m.source_id as "sourceId", m.value_cents::float8 as "valueCents", m.status,
              m.attempts, m.last_error as "lastError", m.sent_at as "sentAt", m.created_at as "createdAt",
              c.contact_id as "contactId", (select ct.name from contacts ct where ct.id = c.contact_id) as "contactName",
              c.headline, c.source_id as "adId",
              (select ca.config->>'datasetId' from channel_accounts ca where ca.id = c.channel_account_id) as "datasetId"
         from meta_conversions m join whatsapp_ad_clicks c on c.id = m.click_id
        order by m.created_at desc limit 50`)).rows);
  }
}
