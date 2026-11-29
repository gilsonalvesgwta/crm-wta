import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { CurrentActor, Require } from '../access/decorators.js';
import { parse } from '../http/validate.js';
import { ContactTrashService } from './contact-trash.service.js';
import { uuid } from './schemas.js';

const target = z.object({ tagId: uuid, importId: uuid.nullable().optional() });

/** Gerenciar contatos em lote (excluir por etiqueta) e lixeira de contatos. */
@Controller('v1')
export class ContactTrashController {
  constructor(@Inject(ContactTrashService) private readonly svc: ContactTrashService) {}

  @Require('contacts:delete', 'tenant')
  @Post('contact-batch/preview')
  @HttpCode(200)
  preview(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.preview(a, parse(target, b));
  }

  @Require('contacts:delete', 'tenant')
  @Post('contact-batch/delete')
  @HttpCode(200)
  remove(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.remove(a, parse(target.extend({ confirm: z.string().max(80), expected: z.number().int().min(0) }), b));
  }

  @Require('contacts:delete', 'tenant')
  @Get('contact-trash')
  list(@CurrentActor() a: Actor) {
    return this.svc.deletions(a);
  }

  @Require('contacts:delete', 'tenant')
  @Put('contact-trash/settings')
  settings(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.setDays(a, parse(z.object({ days: z.number().int().min(1).max(365) }), b).days);
  }

  @Require('contacts:delete', 'tenant')
  @Get('contact-trash/:id')
  contacts(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.svc.deletionContacts(a, parse(uuid, id));
  }

  @Require('contacts:delete', 'tenant')
  @Post('contact-trash/:id/restore')
  @HttpCode(200)
  restore(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: unknown) {
    return this.svc.restore(a, parse(uuid, id), parse(z.object({ contactIds: z.array(uuid).max(500).optional() }), b ?? {}).contactIds);
  }

  @Require('contacts:delete', 'tenant')
  @Post('contact-trash/:id/purge')
  @HttpCode(200)
  purge(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: unknown) {
    return this.svc.purge(a, parse(uuid, id), parse(z.object({ confirm: z.string().max(80) }), b).confirm);
  }
}
