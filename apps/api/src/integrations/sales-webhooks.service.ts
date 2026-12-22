import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { CONFIG, type Config } from '../config.js';
import { normalizePhone } from '../domain/contact-data.js';
import { greennExtras, greennSaleKind, readGreennEvent, saleFingerprint } from '../domain/greenn.js';
import { readGreennCsv } from '../domain/greenn-csv.js';
import { phoneVariants } from '../domain/whatsapp.js';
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

  /**
   * Histórico de vendas pela planilha exportada da Greenn. Só entra nos números de vendas:
   * não cria contato, não dispara automação nem avisa a Meta. Liga a venda a um contato que
   * já existe (e-mail ou celular). Venda que já chegou pelo webhook não entra de novo.
   * "dryRun": só confere a planilha e mostra o que vai entrar.
   */
  async importCsv(actor: Actor, csv: string, dryRun: boolean, createContacts = false) {
    const read = readGreennCsv(csv);
    return this.db.app(tenantCtx(actor), async (q) => {
      const hook = (await q.query<{ id: string; owner: string | null }>(`select id, owner_membership_id as owner from sales_webhooks where provider = 'greenn'`)).rows[0];
      if (!hook) throw Problem.badRequest('Ligue a integração com a Greenn antes de importar (Configurações › API e n8n › Greenn).');
      const tz = (await q.query<{ z: string }>('select timezone as z from tenants where id = app.tenant_id()')).rows[0]?.z ?? 'America/Sao_Paulo';
      // O que já está no CRM (pelo webhook ou por uma importação anterior).
      const ids = [...new Set(read.events.map((e) => e.saleId))];
      const have = new Set((await q.query<{ k: string }>(
        `select sale_id || '|' || case when status = 'chargedback' then 'refunded' else status end as k from sales_events where sale_id = any($1::text[])`, [ids])).rows.map((r) => r.k));
      const fps = new Set((await q.query<{ f: string }>('select fingerprint as f from sales_events where fingerprint = any($1::text[])', [read.events.map((e) => e.fingerprint)])).rows.map((r) => r.f));
      const todo = read.events.filter((e) => !fps.has(e.fingerprint) && !have.has(`${e.saleId}|${e.status === 'chargedback' ? 'refunded' : e.status}`));
      const paid = todo.filter((e) => e.status === 'paid');
      const summary = {
        lines: read.sales, errors: read.errors.slice(0, 50), errorCount: read.errors.length,
        newEvents: todo.length, skipped: read.events.length - todo.length,
        newPaid: paid.length, newPaidCents: paid.reduce((n, e) => n + (e.amountCents ?? 0), 0),
        newRefunds: todo.filter((e) => e.status === 'refunded' || e.status === 'chargedback').length,
        from: read.events.reduce<string | null>((m, e) => (!m || e.at < m ? e.at : m), null),
        to: read.events.reduce<string | null>((m, e) => (!m || e.at > m ? e.at : m), null),
        linked: 0, imported: 0, dryRun, buyersWithoutContact: 0, contactsCreated: 0,
      };
      const contactOf = new Map<string, string | null>();
      const findContact = async (email: string | null, rawPhone: string | null) => {
        const key = `${email ?? ''}|${rawPhone ?? ''}`;
        if (contactOf.has(key)) return contactOf.get(key)!;
        let id: string | null = null;
        if (email) id = (await q.query<{ id: string }>('select contact_id as id from contact_emails where lower(email) = $1 limit 1', [email])).rows[0]?.id ?? null;
        const phone = rawPhone ? normalizePhone(rawPhone) : null;
        if (!id && phone) id = (await q.query<{ id: string }>('select contact_id as id from contact_phones where e164 = any($1::text[]) limit 1', [phoneVariants(phone)])).rows[0]?.id ?? null;
        contactOf.set(key, id);
        return id;
      };
      // Compradores (venda paga) que ainda não são contatos do CRM.
      const buyers = new Map<string, { name: string | null; email: string | null; phone: string | null }>();
      for (const e of read.events) {
        if (e.status !== 'paid' || (!e.email && !e.phone)) continue;
        const k = e.email ?? e.phone!;
        if (!buyers.has(k)) buyers.set(k, { name: e.name, email: e.email, phone: e.phone });
      }
      const missing: { name: string | null; email: string | null; phone: string | null }[] = [];
      for (const b of buyers.values()) if (!(await findContact(b.email, b.phone))) missing.push(b);
      summary.buyersWithoutContact = missing.length;
      if (dryRun) return summary;
      // Opcional: cria os compradores como contatos, sem disparar nada (não é "contato criado" para as automações).
      if (createContacts) {
        for (const b of missing) {
          const phone = b.phone ? normalizePhone(b.phone) : null;
          if (await findContact(b.email, b.phone)) continue;
          const parts = (b.name ?? '').trim().split(/\s+/).filter(Boolean);
          const first = (parts[0] ?? b.email?.split('@')[0] ?? phone ?? 'Comprador').slice(0, 100);
          const last = parts.slice(1).join(' ').slice(0, 100) || null;
          const id = (await q.query<{ id: string }>('insert into contacts (tenant_id, first_name, last_name, owner_membership_id) values (app.tenant_id(), $1, $2, $3) returning id',
            [first, last, hook.owner])).rows[0]!.id;
          if (b.email) await q.query('insert into contact_emails (tenant_id, contact_id, email, is_primary) values (app.tenant_id(), $1, $2, true) on conflict do nothing', [id, b.email]);
          if (phone) await q.query(`insert into contact_phones (tenant_id, contact_id, e164, label, is_primary) values (app.tenant_id(), $1, $2, 'mobile', true) on conflict do nothing`, [id, phone]);
          await q.query(`insert into attribution_touches (tenant_id, contact_id, recorded_via, source, medium) values (app.tenant_id(), $1, 'import', 'greenn', 'planilha de vendas')`, [id]);
          await q.query(`insert into timeline_entries (tenant_id, kind, actor_membership_id, contact_id, data) values (app.tenant_id(), 'contact.updated', $1, $2, $3)`,
            [actor.membershipId, id, JSON.stringify({ via: 'greenn_import', note: 'Criado pela importação das vendas da Greenn.' })]);
          contactOf.set(`${b.email ?? ''}|${b.phone ?? ''}`, id);
          summary.contactsCreated++;
        }
      }
      for (const e of todo) {
        const contactId = await findContact(e.email, e.phone);
        const phone = e.phone ? normalizePhone(e.phone) : null;
        const r = await q.query(
          `insert into sales_events (tenant_id, webhook_id, fingerprint, kind, event_type, status, product_id, product_name, sale_id, amount_cents, method,
                                     customer_name, customer_email, customer_phone, contact_id, result, received_at)
           values (app.tenant_id(), $1, $2, $3, 'sale', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, ($15::timestamp at time zone $16))
           on conflict (tenant_id, fingerprint) do nothing`,
          [hook.id, e.fingerprint, e.kind, e.status, e.productId, e.productName, e.saleId, e.amountCents, e.method, e.name, e.email, phone ?? e.phone, contactId,
            `Importado da planilha (linha ${e.line})${contactId ? '' : ': sem contato no CRM'}.`, e.at, tz]);
        summary.imported += r.rowCount ?? 0;
        if (contactId && r.rowCount) summary.linked++;
      }
      await audit(q, actor, 'sales_webhook.import', 'sales_webhook', hook.id, { lines: summary.lines, imported: summary.imported, skipped: summary.skipped, contactsCreated: summary.contactsCreated });
      return summary;
    });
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
