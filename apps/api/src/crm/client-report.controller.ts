import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { CurrentActor, PlanModule, Public, Require } from '../access/decorators.js';
import { parse } from '../http/validate.js';
import { ClientReportService, REPORT_BLOCKS } from './client-report.service.js';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Use AAAA-MM-DD.' });
const range = z.object({ from: day, to: day })
  .refine((v) => v.to >= v.from, { message: 'A data final precisa ser igual ou depois da inicial.', path: ['to'] })
  .refine((v) => (Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`)) / 86_400_000 <= 366, { message: 'Período de até um ano.', path: ['to'] });
const percent = z.number({ message: 'Informe um número.' }).min(0, { message: 'De 0 a 100.' }).max(100, { message: 'De 0 a 100.' });
const settingsBody = z.object({
  title: z.string().trim().min(1, { message: 'Dê um título ao painel.' }).max(120, { message: 'Até 120 caracteres.' }).optional(),
  blocks: z.object(Object.fromEntries(REPORT_BLOCKS.map((b) => [b, z.boolean().optional()])) as Record<(typeof REPORT_BLOCKS)[number], z.ZodOptional<z.ZodBoolean>>).optional(),
  taxPercent: percent.optional(),
  feePercent: percent.optional(),
  feeFixedCents: z.number().int().min(0).max(100000).optional(),
  feeFixedPer: z.enum(['payment', 'sale']).optional(),
  funnels: z.array(z.enum(['sales', 'leads', 'whatsapp'])).max(3).optional(),
});

/** Painel do cliente no CRM: ver, configurar e ligar/desligar o link. */
@PlanModule('meta_ads')
@Controller('v1/client-report')
export class ClientReportController {
  constructor(@Inject(ClientReportService) private readonly svc: ClientReportService) {}

  @Require('reports:view', 'tenant')
  @Get()
  report(@CurrentActor() a: Actor, @Query() qs: unknown) {
    const r = parse(range, qs);
    return this.svc.report(a, r.from, r.to);
  }

  @Require('reports:view', 'tenant')
  @Get('settings')
  settings(@CurrentActor() a: Actor) {
    return this.svc.settings(a);
  }

  @Require('reports:export', 'tenant')
  @Put('settings')
  save(@CurrentActor() a: Actor, @Body() b: unknown) {
    const p = parse(settingsBody, b ?? {});
    return this.svc.saveSettings(a, { ...p, blocks: p.blocks as Record<(typeof REPORT_BLOCKS)[number], boolean> | undefined });
  }

  @Require('reports:export', 'tenant')
  @Post('share')
  @HttpCode(200)
  share(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.share(a, parse(z.object({ enabled: z.boolean() }), b ?? {}).enabled);
  }
}

/** Painel do cliente pelo link: só leitura, sem login. */
@Controller('v1/public/client-report')
export class ClientReportPublicController {
  constructor(@Inject(ClientReportService) private readonly svc: ClientReportService) {}

  @Public()
  @Get(':token')
  async get(@Param('token') token: string, @Query() qs: unknown, @Res({ passthrough: true }) reply: FastifyReply) {
    const r = parse(range, qs);
    reply.header('cache-control', 'no-store').header('x-robots-tag', 'noindex');
    return this.svc.publicReport(token, r.from, r.to);
  }
}
