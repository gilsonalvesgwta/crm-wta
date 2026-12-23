import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { CurrentActor, ExternalWebhook, PlanModule, Public, Require } from '../access/decorators.js';
import { parse } from '../http/validate.js';
import { SalesWebhooksService } from './sales-webhooks.service.js';
import { SalesMetricsService } from './sales-metrics.service.js';
import { Problem } from '../http/problem.js';

const uuid = z.string().uuid({ message: 'Escolha um item da lista.' });
const settings = z.object({
  active: z.boolean().optional(),
  tagIds: z.array(uuid).max(10, { message: 'No máximo 10 etiquetas.' }).optional(),
  ownerId: uuid.nullable().optional(),
});

/** Vendas da empresa na Greenn (Configurações › API e n8n). */
@PlanModule('greenn')
@Controller('v1/greenn-sales')
export class SalesWebhooksController {
  constructor(@Inject(SalesWebhooksService) private readonly svc: SalesWebhooksService) {}

  @Require('integrations:admin', 'tenant')
  @Get()
  get(@CurrentActor() a: Actor) {
    return this.svc.get(a);
  }

  @Require('integrations:admin', 'tenant')
  @Put()
  save(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.save(a, parse(settings, b ?? {}));
  }

  @Require('integrations:admin', 'tenant')
  @Post('new-url')
  @HttpCode(200)
  rotate(@CurrentActor() a: Actor) {
    return this.svc.rotate(a);
  }

  /** Histórico pela planilha exportada da Greenn (CSV). "dryRun": só confere. */
  @Require('integrations:admin', 'tenant')
  @Post('import')
  @HttpCode(200)
  import(@CurrentActor() a: Actor, @Body() b: unknown) {
    const p = parse(z.object({
      csv: z.string().min(10, { message: 'Escolha a planilha.' }).max(15_000_000, { message: 'Planilha grande demais: exporte por partes.' }),
      dryRun: z.boolean().default(false),
      createContacts: z.boolean().default(false),
    }), b ?? {});
    return this.svc.importCsv(a, p.csv, p.dryRun, p.createContacts);
  }

  @Require('integrations:admin', 'tenant')
  @Get('events')
  async events(@CurrentActor() a: Actor) {
    return { items: await this.svc.events(a) };
  }
}

/** Aviso da Greenn (vendas da empresa). O endereço assinado é a autorização. */
@Controller('v1/public/greenn')
export class SalesWebhooksPublicController {
  constructor(@Inject(SalesWebhooksService) private readonly svc: SalesWebhooksService) {}

  @Public()
  @ExternalWebhook()
  @Post(':token')
  @HttpCode(200)
  receive(@Param('token') token: string, @Body() b: unknown) {
    return this.svc.receive(token, b);
  }
}

const metricsQuery = z.object({
  from: z.string().datetime({ offset: true }),
  to: z.string().datetime({ offset: true }),
  productId: z.string().regex(/^[0-9A-Za-z_-]{1,40}$/).optional(),
});
const roleBody = z.object({ role: z.enum(['main', 'order_bump', 'upsell', 'downsell']) });

/** Métricas de infoproduto (vendas da Greenn): números da empresa toda. */
@Controller('v1/sales-metrics')
export class SalesMetricsController {
  constructor(@Inject(SalesMetricsService) private readonly svc: SalesMetricsService) {}

  @Require('reports:view', 'tenant')
  @Get()
  metrics(@CurrentActor() a: Actor, @Query() qs: unknown) {
    const f = parse(metricsQuery, qs);
    return this.svc.metrics(a, { from: new Date(f.from), to: new Date(f.to), productId: f.productId ?? null });
  }

  @Require('reports:view', 'tenant')
  @Get('products')
  async products(@CurrentActor() a: Actor) {
    return { items: await this.svc.productRoles(a) };
  }

  @Require('products:admin', 'tenant')
  @Put('products/:id')
  role(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: unknown) {
    if (!/^[0-9A-Za-z_-]{1,40}$/.test(id)) throw Problem.notFound();
    return this.svc.setProductRole(a, id, parse(roleBody, b).role);
  }
}
