import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { CONFIG, type Config } from '../config.js';
import { normalizePhone } from '../domain/contact-data.js';
import { greennExtras, greennSaleKind, readGreennEvent, saleFingerprint } from '../domain/greenn.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import { timeline } from '../crm/sql.js';
import { actorForMembership } from '../crm/system-actor.js';
import { InboundService } from './inbound.service.js';
import { WebinarsPublicService } from '../webinars/webinars-public.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type SalesSettingsInput = { active?: boolean; tagIds?: string[]; ownerId?: string | null };

type Hook = {
  id: string; tenant_id: string; active: boolean; token_version: number; tag_ids: string[]; owner_membership_id: string | null; created_by: string | null;
};

/** Textos do que aconteceu com cada aviso (aparecem na lista de avisos recebidos). */
const KIND_LABEL: Record<string, string> = {
  'greenn.paid': 'Compra aprovada',
  'greenn.waiting_payment': 'Aguardando pagamento',
  'greenn.refused': 'Pagamento recusado',
  'greenn.refunded': 'Reembolso ou chargeback',
  'greenn.subscription_active': 'Assinatura ativa',
  'greenn.subscription_canceled': 'Assinatura cancelada ou atrasada',
  'greenn.abandoned': 'Carrinho abandonado',
};

/**
 * Vendas da empresa na Greenn: endereço de webhook exclusivo de cada empresa
 * (assinado, como os formulários externos). Cada aviso cria ou atualiza o
 * contato do comprador e entra na linha do tempo como gatilho das automações.
 * Não tem nada a ver com a cobrança do próprio CRM (Plataforma › Greenn).
 */
@Injectable()
export class SalesWebhooksService {
  private readonly log = new Logger('greenn-vendas');
  private readonly keys: Buffer[];
  private readonly hits = new Map<string, number[]>();

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(InboundService) private readonly inbound: InboundService,
    @Inject(WebinarsPublicService) private readonly webinars: WebinarsPublicService,
  ) {
    const order = [cfg.currentKey, ...Object.keys(cfg.masterKeys).map(Number).filter((k) => k !== cfg.currentKey)];
    this.keys = order.map((k) => createHmac('sha256', cfg.masterKeys[k]!).update('sales-webhook-url-signing').digest());
  }

  private sign(id: string, version: number, key = this.keys[0]!): string {
    return createHmac('sha256', key).update(`greenn:${id}:${version}`).digest('base64url').slice(0, 32);
  }

  private verify(id: string, version: number, sig: string): boolean {
    const b = Buffer.from(sig);
    return this.keys.some((k) => {
      const a = Buffer.from(this.sign(id, version, k));
      return a.length === b.length && timingSafeEqual(a, b);
    });
  }

  url(id: string, version: number): string {
    return `${this.cfg.APP_URL.replace(/\/+$/, '')}/api/v1/public/greenn/${id}.${this.sign(id, version)}`;
  }

  private async view(q: Q) {
    const h = (await q.query<Hook & { received_count: number; last_received_at: Date | null; last_error: string | null }>(
      `select * from sales_webhooks where provider = 'greenn'`)).rows[0];
    if (!h) return { webhook: null };
    const products = (await q.query<{ id: string; name: string | null }>(
      `select distinct on (product_id) product_id as id, product_name as name from sales_events
        where product_id is not null order by product_id, received_at desc limit 100`)).rows;
    return {
      webhook: {
        id: h.id, active: h.active, url: this.url(h.id, h.token_version), tagIds: h.tag_ids, ownerId: h.owner_membership_id,
        receivedCount: h.received_count, lastReceivedAt: h.last_received_at, lastError: h.last_error,
      },
      products,
    };
  }

  async get(actor: Actor) {
    return this.db.app(tenantCtx(actor), (q) => this.view(q));
  }

  /** Liga (cria o endereço) ou muda as opções. */
  async save(actor: Actor, input: SalesSettingsInput) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const tagIds = [...new Set(input.tagIds ?? [])];
      if (tagIds.length && (await q.query('select id from tags where id = any($1::uuid[])', [tagIds])).rowCount !== tagIds.length) {
        throw Problem.badRequest('Etiqueta não encontrada.', [{ field: 'tagIds', message: 'Escolha etiquetas da lista.' }]);
      }
      if (input.ownerId && !(await q.query(`select 1 from memberships where id = $1 and status = 'active'`, [input.ownerId])).rowCount) {
        throw Problem.badRequest('Responsável não encontrado.', [{ field: 'ownerId', message: 'Escolha alguém da equipe.' }]);
      }
      const cur = (await q.query<{ id: string }>(`select id from sales_webhooks where provider = 'greenn'`)).rows[0];
      if (cur) {
        await q.query(
          `update sales_webhooks set active = coalesce($2, active), tag_ids = coalesce($3, tag_ids),
                  owner_membership_id = case when $5 then $4 else owner_membership_id end, created_by = coalesce(created_by, $6) where id = $1`,
          [cur.id, input.active ?? null, input.tagIds ? tagIds : null, input.ownerId ?? null, input.ownerId !== undefined, actor.membershipId]);
      } else {
        await q.query(
          `insert into sales_webhooks (tenant_id, provider, active, tag_ids, owner_membership_id, created_by)
           values (app.tenant_id(), 'greenn', $1, $2, $3, $4)`, [input.active ?? true, tagIds, input.ownerId ?? null, actor.membershipId]);
      }
      await audit(q, actor, 'sales_webhook.save', 'sales_webhook', cur?.id ?? null, { active: input.active ?? null });
      return this.view(q);
    });
  }

  /** Endereço novo: o anterior para de valer. */
  async rotate(actor: Actor) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query<{ id: string }>(`update sales_webhooks set token_version = token_version + 1, created_by = coalesce(created_by, $1) where provider = 'greenn' returning id`, [actor.membershipId]);
      if (!r.rowCount) throw Problem.notFound();
      await audit(q, actor, 'sales_webhook.rotate', 'sales_webhook', r.rows[0]!.id, {});
      return this.view(q);
    });
  }

  async events(actor: Actor) {
    return this.db.app(tenantCtx(actor), async (q) => (await q.query(
      `select e.id, e.kind, e.event_type as "eventType", e.status, e.product_id as "productId", e.product_name as "productName",
              e.sale_id as "saleId", e.amount_cents::float8 as "amountCents", e.method, e.customer_name as "customerName",
              e.customer_email as "customerEmail", e.contact_id as "contactId", e.result, e.received_at as "receivedAt"
         from sales_events e order by e.received_at desc limit 100`)).rows.map((r: any) => ({ ...r, label: KIND_LABEL[r.kind] ?? 'Só registrado' })));
  }

  private limited(key: string, max: number): boolean {
    const now = Date.now();
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < 60_000);
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 5000) this.hits.clear();
    return list.length > max;
  }

  /** Aviso da Greenn (rota pública). Endereço errado: 404. */
  async receive(token: string, body: unknown): Promise<{ ok: true; action: string }> {
    const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{32})$/.exec(token);
    if (!m || !UUID.test(m[1]!)) throw Problem.notFound();
    const id = m[1]!;
    const found = await this.db.auth(async (q) =>
      (await q.query<{ tenant_id: string; token_version: number; active: boolean }>('select tenant_id, token_version, active from app.sales_webhook_lookup($1)', [id])).rows[0] ?? null);
    if (!found || !this.verify(id, found.token_version, m[2]!)) throw Problem.notFound();
    if (this.limited(id, 600)) throw new Problem(429, 'Muitos avisos seguidos. Tente de novo em instantes.');
    const ctx = { tenantId: found.tenant_id, userId: null };
    const hook = (await this.db.app(ctx, (q) => q.query<Hook>('select * from sales_webhooks where id = $1', [id]))).rows[0];
    if (!hook) throw Problem.notFound();

    const note = (error: string | null) => this.db.app(ctx, (q) => q.query(
      `update sales_webhooks set received_count = received_count + 1, last_received_at = now(), last_error = $2 where id = $1`, [id, error?.slice(0, 500) ?? null]));
    if (!found.active) { await note('Aviso recebido com a integração desligada: não foi aplicado.'); return { ok: true, action: 'desligado' }; }

    const read = readGreennEvent(body);
    if (!read.ok) {
      await note(`Aviso não reconhecido (${read.reason}).`);
      return { ok: true, action: 'ignorado' };
    }
    const e = read.event;
    const x = greennExtras(body);
    const email = e.customer?.email ?? x.email;
    const phone = x.phone ? normalizePhone(x.phone) : null;
    const kind = greennSaleKind(e) ?? 'ignorado';
    const fp = saleFingerprint(e, x);

    // Registra (uma vez só por aviso).
    const evId = await this.db.app(ctx, async (q) => (await q.query<{ id: string }>(
      `insert into sales_events (tenant_id, webhook_id, fingerprint, kind, event_type, status, product_id, product_name, sale_id, contract_id,
                                 amount_cents, method, customer_name, customer_email, customer_phone, utm_source, utm_medium, utm_campaign, utm_content)
       values (app.tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
       on conflict (tenant_id, fingerprint) do nothing returning id`,
      [id, fp, kind, e.type, e.status?.slice(0, 40) ?? null, e.productId, e.productName?.slice(0, 300) ?? null, e.saleId, e.contractId,
        x.amountCents, x.method, (e.customer?.name || x.name)?.slice(0, 200) || null, email, phone ?? x.phone,
        x.utm.source, x.utm.medium, x.utm.campaign, x.utm.content])).rows[0]?.id ?? null);
    if (!evId) { await note(null); return { ok: true, action: 'repetido' }; }

    const finish = async (result: string, contactId: string | null, error: string | null = null) => {
      await this.db.app(ctx, (q) => q.query('update sales_events set result = $2, contact_id = $3 where id = $1', [evId, result.slice(0, 500), contactId]));
      await note(error);
    };
    if (kind === 'ignorado') { await finish('Só registrado (situação sem gatilho).', null); return { ok: true, action: 'registrado' }; }
    if (!email && !phone) { await finish('Sem e-mail e sem telefone do comprador: contato não criado.', null); return { ok: true, action: 'sem_contato' }; }

    // Age como quem ligou a integração (ou o responsável escolhido).
    const actor = await this.db.app(ctx, async (q) =>
      (hook.owner_membership_id ? await actorForMembership(q, found.tenant_id, hook.owner_membership_id) : null)
      ?? (hook.created_by ? await actorForMembership(q, found.tenant_id, hook.created_by) : null));
    if (!actor) {
      await finish('Quem ligou a integração não está mais ativo na empresa.', null, 'Quem ligou a integração não está mais ativo. Abra Configurações › API e n8n › Greenn e salve de novo.');
      return { ok: true, action: 'sem_responsavel' };
    }
    try {
      const owner = hook.owner_membership_id ? await this.db.app(ctx, async (q) =>
        (await q.query<{ email: string }>(`select u.email from memberships m join users u on u.id = m.user_id where m.id = $1 and m.status = 'active'`,
          [hook.owner_membership_id])).rows[0]?.email ?? null) : null;
      const r = await this.inbound.receive(actor, {
        contact: { name: e.customer?.name || x.name || null, email, phone, ownerEmail: owner },
        touch: { source: 'greenn', campaign: e.productName ?? null },
      });
      await this.db.app(tenantCtx(actor), async (q) => {
        if (kind === 'greenn.paid') {
          // Inscrito num webinário: marca a compra (aviso na sala, métricas e etiqueta "comprou").
          await this.webinars.onPurchase(q, actor, r.contactId, x.amountCents ?? null);
          for (const t of hook.tag_ids) {
            await q.query('insert into contact_tags (tenant_id, contact_id, tag_id) select app.tenant_id(), $1, id from tags where id = $2 on conflict do nothing', [r.contactId, t]);
          }
        }
        await timeline(q, actor, kind, { contactId: r.contactId }, {
          provider: 'greenn', saleEventId: evId, productId: e.productId, productName: e.productName, saleId: e.saleId, contractId: e.contractId,
          status: e.status, amountCents: x.amountCents, method: x.method,
        });
      });
      await finish(`${KIND_LABEL[kind]}: contato ${r.created ? 'criado' : 'atualizado'}.`, r.contactId);
      return { ok: true, action: kind };
    } catch (err) {
      const p = err instanceof Problem ? err : null;
      if (!p) this.log.error(`aviso ${evId}: ${err instanceof Error ? err.message : String(err)}`);
      const msg = p ? `${p.title} ${p.errors?.map((z) => z.message).join(' ') ?? ''}`.trim() : 'Falha inesperada ao cadastrar o comprador.';
      await finish(msg, null, msg);
      return { ok: true, action: 'falhou' };
    }
  }
}
