import { Controller, Get, Inject, Injectable, Param } from '@nestjs/common';
import { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { CurrentActor, Require, tenantCtx } from '../access/decorators.js';
import { parse } from '../http/validate.js';
import { Db } from '../infra/db.js';
import { ContactsService } from './contacts.service.js';

/** Compras por contato e lista de produtos vendidos (para os filtros "comprou / não comprou"). */
@Injectable()
export class PurchasesService {
  constructor(@Inject(Db) private readonly db: Db, @Inject(ContactsService) private readonly contacts: ContactsService) {}

  /** Produtos vendidos: nome mais recente, papel (principal, order bump…) e quantos compraram. */
  async products(actor: Actor) {
    return this.db.app(tenantCtx(actor), async (q) => (await q.query<{ id: string; name: string | null; role: string | null; buyers: number }>(
      `select e.product_id as id,
              (select x.product_name from sales_events x where x.product_id = e.product_id and x.product_name is not null order by x.received_at desc limit 1) as name,
              (select sp.role from sales_products sp where sp.product_id = e.product_id) as role,
              count(distinct coalesce(lower(e.customer_email), e.customer_phone, e.contact_id::text)) filter (where e.status in ('paid', 'trialing'))::int as buyers
         from sales_events e where e.kind like 'greenn.%' and e.product_id is not null
        group by e.product_id order by buyers desc, name`)).rows.map((r) => ({ ...r, name: r.name?.trim() || `Produto ${r.id}` })));
  }

  /** O que o contato comprou (e se foi reembolsado), da compra mais recente para a mais antiga. */
  async forContact(actor: Actor, contactId: string) {
    await this.contacts.get(actor, contactId);
    return this.db.app(tenantCtx(actor), async (q) => (await q.query<{
      productId: string; productName: string | null; role: string | null; paidAt: Date; amountCents: number | null; method: string | null; refunded: boolean;
    }>(
      `with mine as (
         select e.*, coalesce(e.sale_id, e.contract_id, e.id::text) as sid from sales_events e
          where e.kind like 'greenn.%' and e.product_id is not null
            and (e.contact_id = $1
                 or (e.customer_email is not null and lower(e.customer_email) in (select ce.email from contact_emails ce where ce.contact_id = $1))
                 or (e.customer_phone is not null and e.customer_phone in (select cp.e164 from contact_phones cp where cp.contact_id = $1))))
       select distinct on (m.sid) m.product_id as "productId", m.product_name as "productName",
              (select sp.role from sales_products sp where sp.product_id = m.product_id) as role,
              m.received_at as "paidAt", m.amount_cents::int as "amountCents", m.method,
              exists (select 1 from mine r where r.sid = m.sid and r.status in ('refunded', 'chargedback')) as refunded
         from mine m where m.status in ('paid', 'trialing')
        order by m.sid, m.received_at`, [contactId])).rows.sort((a, b) => +new Date(b.paidAt) - +new Date(a.paidAt)));
  }
}

@Controller('v1')
export class PurchasesController {
  constructor(@Inject(PurchasesService) private readonly svc: PurchasesService) {}

  /** Produtos para escolher em "comprou / não comprou". */
  @Require('contacts:view', 'tenant')
  @Get('purchases/products')
  async products(@CurrentActor() a: Actor) {
    return { items: await this.svc.products(a) };
  }

  /** Compras do contato. */
  @Require('contacts:view')
  @Get('contacts/:id/purchases')
  async contact(@CurrentActor() a: Actor, @Param('id') v: string) {
    return { items: await this.svc.forContact(a, parse(z.string().uuid({ message: 'Contato inválido.' }), v)) };
  }
}
