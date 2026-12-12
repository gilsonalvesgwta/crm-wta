import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { CurrentActor, ExternalWebhook, Public, Require } from '../access/decorators.js';
import { parse } from '../http/validate.js';
import { SalesWebhooksService } from './sales-webhooks.service.js';

const uuid = z.string().uuid({ message: 'Escolha um item da lista.' });
const settings = z.object({
  active: z.boolean().optional(),
  tagIds: z.array(uuid).max(10, { message: 'No máximo 10 etiquetas.' }).optional(),
  ownerId: uuid.nullable().optional(),
});

/** Vendas da empresa na Greenn (Configurações › API e n8n). */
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
