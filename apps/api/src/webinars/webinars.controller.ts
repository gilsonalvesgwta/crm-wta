import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { CurrentActor, ExternalWebhook, PlanModule, Public, Require } from '../access/decorators.js';
import { parse } from '../http/validate.js';
import { WebinarsPublicService } from './webinars-public.service.js';
import { WebinarsService } from './webinars.service.js';

const uuid = z.string().uuid();
const createBody = z.object({ name: z.string().trim().min(1, { message: 'Dê um nome ao webinário.' }).max(200) });
const updateBody = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  slug: z.string().trim().max(80).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
});
const statusBody = z.object({ status: z.enum(['published', 'paused', 'draft', 'archived']) });
const textBody = z.object({ text: z.string().trim().min(1, { message: 'Escreva a mensagem.' }).max(800), author: z.string().trim().max(80).nullable().optional() });
const moderateBody = z.object({ replayApproved: z.boolean().optional(), hidden: z.boolean().optional() });
const rangeQuery = z.object({ from: z.string().datetime({ offset: true }).optional(), to: z.string().datetime({ offset: true }).optional() });

/** Webinários da empresa (menu Webinários). */
@PlanModule('webinarios')
@Controller('v1/webinars')
export class WebinarsController {
  constructor(@Inject(WebinarsService) private readonly svc: WebinarsService) {}

  @Require('integrations:admin', 'tenant')
  @Get()
  async list(@CurrentActor() a: Actor) {
    return { items: await this.svc.list(a) };
  }

  @Require('integrations:admin', 'tenant')
  @Post()
  create(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.create(a, parse(createBody, b));
  }

  @Require('integrations:admin', 'tenant')
  @Get(':id')
  get(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.svc.get(a, parse(uuid, id));
  }

  @Require('integrations:admin', 'tenant')
  @Put(':id')
  save(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: unknown) {
    return this.svc.save(a, parse(uuid, id), parse(updateBody, b));
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/status')
  @HttpCode(200)
  status(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: unknown) {
    return this.svc.setStatus(a, parse(uuid, id), parse(statusBody, b).status);
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/duplicate')
  duplicate(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.svc.duplicate(a, parse(uuid, id));
  }

  @Require('integrations:admin', 'tenant')
  @Get(':id/metrics')
  metrics(@CurrentActor() a: Actor, @Param('id') id: string, @Query() q: unknown) {
    return this.svc.metrics(a, parse(uuid, id), parse(rangeQuery, q));
  }

  @Require('integrations:admin', 'tenant')
  @Get(':id/registrations')
  registrations(@CurrentActor() a: Actor, @Param('id') id: string, @Query('search') search?: string) {
    return this.svc.registrations(a, parse(uuid, id), { search: search?.slice(0, 100) ?? null });
  }

  @Require('integrations:admin', 'tenant')
  @Get(':id/comments')
  comments(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.svc.comments(a, parse(uuid, id));
  }

  @Require('integrations:admin', 'tenant')
  @Patch(':id/comments/:messageId')
  moderate(@CurrentActor() a: Actor, @Param('id') id: string, @Param('messageId') m: string, @Body() b: unknown) {
    return this.svc.moderate(a, parse(uuid, id), parse(uuid, m), parse(moderateBody, b));
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/team-message')
  @HttpCode(200)
  teamMessage(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: unknown) {
    return this.svc.teamMessage(a, parse(uuid, id), parse(textBody, b));
  }

  @Require('integrations:admin', 'tenant')
  @Get(':id/support')
  support(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.svc.support(a, parse(uuid, id));
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/support/:registrationId')
  @HttpCode(200)
  supportReply(@CurrentActor() a: Actor, @Param('id') id: string, @Param('registrationId') r: string, @Body() b: unknown) {
    return this.svc.supportReply(a, parse(uuid, id), parse(uuid, r), parse(textBody, b).text);
  }
}

/** Pasta das peças da sala (script e estilo). */
function staticDir(): string {
  let d = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    if (existsSync(join(d, 'static', 'webinars', 'room.js'))) return join(d, 'static', 'webinars');
    d = dirname(d);
  }
  return join(process.cwd(), 'static', 'webinars');
}
const TYPES: Record<string, string> = { js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8' };

/**
 * Páginas públicas dos webinários e envios da sala. No endereço público
 * (forms.wtatech.com.br/w/...), o caminho chega aqui como /api/w/page/... (ver server.ts).
 */
@Controller('w')
export class WebinarsPublicController {
  private readonly assets = new Map<string, string>();

  constructor(@Inject(WebinarsPublicService) private readonly svc: WebinarsPublicService) {
    const dir = staticDir();
    for (const f of ['room.js', 'room.css']) if (existsSync(join(dir, f))) this.assets.set(f, readFileSync(join(dir, f), 'utf8'));
  }

  @Public()
  @Get('assets/:file')
  asset(@Param('file') file: string, @Res() reply: FastifyReply) {
    const body = this.assets.get(file);
    if (!body) return reply.status(404).send();
    return reply.status(200).header('content-type', TYPES[file.split('.').pop()!] ?? 'text/plain').header('cache-control', 'public, max-age=300').send(body);
  }

  @Public()
  @Get('page/:slug')
  page(@Param('slug') slug: string, @Res() reply: FastifyReply) {
    return this.send(reply, slug);
  }

  @Public()
  @Get('page/:slug/:sub')
  page2(@Param('slug') slug: string, @Param('sub') sub: string, @Res() reply: FastifyReply) {
    return this.send(reply, `${slug}/${sub}`);
  }

  private async send(reply: FastifyReply, path: string) {
    const r = await this.svc.page(path);
    return reply.status(r.status).header('content-type', 'text/html; charset=utf-8').header('cache-control', 'no-store')
      .header('referrer-policy', 'strict-origin-when-cross-origin').send(r.html);
  }

  @Public()
  @ExternalWebhook()
  @Post(':slug/register')
  @HttpCode(201)
  register(@Param('slug') slug: string, @Body() b: unknown, @Req() req: FastifyRequest) {
    return this.svc.register(slug, b ?? {}, req.ip || 'desconhecido', String(req.headers['user-agent'] ?? ''));
  }

  @Public()
  @ExternalWebhook()
  @Post('r/:id/state')
  @HttpCode(200)
  state(@Param('id') id: string, @Body() b: unknown) {
    return this.svc.state(id, b ?? {});
  }

  @Public()
  @ExternalWebhook()
  @Post('r/:id/chat')
  @HttpCode(200)
  chat(@Param('id') id: string, @Body() b: unknown) {
    return this.svc.chat(id, b ?? {});
  }

  @Public()
  @ExternalWebhook()
  @Post('r/:id/support')
  @HttpCode(200)
  support(@Param('id') id: string, @Body() b: unknown) {
    return this.svc.support(id, b ?? {});
  }

  @Public()
  @ExternalWebhook()
  @Post('r/:id/offer')
  @HttpCode(200)
  offer(@Param('id') id: string, @Body() b: unknown) {
    return this.svc.offerClick(id, b ?? {});
  }
}
