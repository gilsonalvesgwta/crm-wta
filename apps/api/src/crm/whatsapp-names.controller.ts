import { Body, Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { CurrentActor, Require } from '../access/decorators.js';
import { parse } from '../http/validate.js';
import { uuid } from './schemas.js';
import { WhatsappNamesService } from './whatsapp-names.service.js';

/** Buscar uma vez os nomes do WhatsApp dos contatos que estão sem nome. */
@Controller('v1/whatsapp-names')
export class WhatsappNamesController {
  constructor(@Inject(WhatsappNamesService) private readonly svc: WhatsappNamesService) {}

  @Require('contacts:edit', 'tenant')
  @Get()
  status(@CurrentActor() a: Actor) {
    return this.svc.status(a);
  }

  @Require('contacts:edit', 'tenant')
  @Post()
  @HttpCode(200)
  start(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.start(a, parse(z.object({ accountId: uuid }), b).accountId);
  }

  @Require('contacts:edit', 'tenant')
  @Post('pause')
  @HttpCode(200)
  pause(@CurrentActor() a: Actor) {
    return this.svc.setStatus(a, 'pause');
  }

  @Require('contacts:edit', 'tenant')
  @Post('resume')
  @HttpCode(200)
  resume(@CurrentActor() a: Actor) {
    return this.svc.setStatus(a, 'resume');
  }
}
