import { Body, Controller, Delete, Get, HttpCode, Inject, Post, Put, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { CurrentActor, PlanModule, Require } from '../access/decorators.js';
import { parse } from '../http/validate.js';
import { GoogleService } from './google.service.js';

const purpose = z.object({ purpose: z.enum(['calendar', 'contacts']).default('calendar') });

/** Google Agenda (de cada pessoa) e Google Contatos (da empresa). */
@PlanModule('google')
@Controller('v1/google')
export class GoogleController {
  constructor(@Inject(GoogleService) private readonly svc: GoogleService) {}

  @Require('tasks:manage')
  @Get()
  status(@CurrentActor() a: Actor) {
    return this.svc.status(a);
  }

  @Require('tasks:manage')
  @Post('connect')
  @HttpCode(200)
  connect(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.start(a, parse(purpose, b ?? {}).purpose);
  }

  /** Volta do login do Google (navegação do próprio navegador, com a sessão do CRM). */
  @Require('tasks:manage')
  @Get('callback')
  async callback(@CurrentActor() a: Actor, @Query() q: Record<string, string | undefined>, @Res() reply: FastifyReply) {
    const to = await this.svc.callback(a, { code: q.code, state: q.state, error: q.error });
    return reply.status(302).header('location', to).send();
  }

  @Require('tasks:manage')
  @Get('calendars')
  calendars(@CurrentActor() a: Actor) {
    return this.svc.calendars(a);
  }

  @Require('tasks:manage')
  @Put('calendar')
  setCalendar(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.setCalendar(a, parse(z.object({
      calendarId: z.string().trim().min(1).max(300).optional(), calendarName: z.string().trim().max(300).nullable().optional(), enabled: z.boolean(),
    }), b));
  }

  /** Credencial do Google da empresa (projeto no Google Cloud): só quem administra as integrações. */
  @Require('integrations:admin', 'tenant')
  @Put('credential')
  setCredential(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.setCredential(a, parse(z.object({
      clientId: z.string().trim().max(300).regex(/^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/, { message: 'Cole o "ID do cliente" (termina em .apps.googleusercontent.com).' }),
      clientSecret: z.string().trim().max(500).nullable().optional(),
    }), b));
  }

  @Require('integrations:admin', 'tenant')
  @Delete('credential')
  removeCredential(@CurrentActor() a: Actor) {
    return this.svc.removeCredential(a);
  }

  @Require('integrations:admin', 'tenant')
  @Put('contacts')
  setContacts(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.setContacts(a, parse(z.object({ enabled: z.boolean() }), b).enabled);
  }

  @Require('tasks:manage')
  @Post('sync')
  @HttpCode(200)
  sync(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.syncNow(a, parse(purpose, b ?? {}).purpose);
  }

  @Require('tasks:manage')
  @Delete()
  disconnect(@CurrentActor() a: Actor, @Query() q: unknown) {
    return this.svc.disconnect(a, parse(purpose, q ?? {}).purpose);
  }
}
