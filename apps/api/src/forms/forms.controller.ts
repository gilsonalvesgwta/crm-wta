import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { CurrentActor, ExternalWebhook, PlanModule, Public, Require } from '../access/decorators.js';
import { parse } from '../http/validate.js';
import { readUpload } from '../crm/crm.controller.js';
import { CONFIG, type Config } from '../config.js';
import { FormsAgendaService } from './forms-agenda.service.js';
import { FormsHooksService, integrationsBody, testBody } from './forms-hooks.service.js';
import { FormsPublicService } from './forms-public.service.js';
import { FormsResponsesService, analyticsQuery, listQuery, resendBody, responseFilter } from './forms-responses.service.js';
import { FormsService } from './forms.service.js';

const uuid = z.string().uuid();
const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,60}$/, { message: 'Use de 2 a 61 letras minúsculas, números e hífen.' });
const createBody = z.object({
  name: z.string().trim().min(1, { message: 'Dê um nome ao formulário.' }).max(200),
  template: z.enum(['consorcio', 'blank']).default('blank'),
});
const updateBody = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  slug: slug.optional(),
  shortSlug: z.union([slug, z.literal(''), z.null()]).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
});
const crmBody = z.object({
  crm: z.unknown(),
  calendlyToken: z.string().trim().max(2000).nullable().optional(),
});

/** Formulários de qualificação do CRM (menu Formulários). */
@PlanModule('formularios')
@Controller('v1/forms')
export class FormsController {
  constructor(
    @Inject(FormsService) private readonly svc: FormsService,
    @Inject(FormsHooksService) private readonly hooks: FormsHooksService,
    @Inject(FormsResponsesService) private readonly resp: FormsResponsesService,
    @Inject(CONFIG) private readonly cfg: Config,
  ) {}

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
  @Post('import')
  importWta(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.importWta(a, b);
  }

  @Require('integrations:admin', 'tenant')
  @Get(':id')
  get(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.svc.get(a, parse(uuid, id));
  }

  @Require('integrations:admin', 'tenant')
  @Put(':id')
  update(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: unknown) {
    return this.svc.update(a, parse(uuid, id), parse(updateBody, b));
  }

  @Require('integrations:admin', 'tenant')
  @Put(':id/crm')
  updateCrm(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: unknown) {
    const body = parse(crmBody, b);
    return this.svc.updateCrm(a, parse(uuid, id), { crm: body.crm, calendlyToken: body.calendlyToken });
  }

  /** Integrações: webhooks, API de Conversões do Meta e histórico de envios. */
  @Require('integrations:admin', 'tenant')
  @Get(':id/integrations')
  integrations(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.hooks.get(a, parse(uuid, id));
  }

  @Require('integrations:admin', 'tenant')
  @Put(':id/integrations')
  updateIntegrations(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: unknown) {
    return this.hooks.update(a, parse(uuid, id), parse(integrationsBody, b));
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/webhooks/test')
  @HttpCode(200)
  testWebhook(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: unknown) {
    return this.hooks.test(a, parse(uuid, id), parse(testBody, b));
  }

  @Require('integrations:admin', 'tenant')
  @Get(':id/payload-sample')
  payloadSample(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.hooks.sample(a, parse(uuid, id));
  }

  @Require('integrations:admin', 'tenant')
  @Get(':id/deliveries')
  deliveries(@CurrentActor() a: Actor, @Param('id') id: string, @Query() q: unknown) {
    const { status } = parse(z.object({ status: z.enum(['pending', 'success', 'failed']).optional() }), q ?? {});
    return this.hooks.deliveries(a, parse(uuid, id), status ?? null);
  }

  @Require('integrations:admin', 'tenant')
  @Get(':id/deliveries/:deliveryId')
  delivery(@CurrentActor() a: Actor, @Param('id') id: string, @Param('deliveryId') d: string) {
    return this.hooks.delivery(a, parse(uuid, id), parse(uuid, d));
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/deliveries/:deliveryId/retry')
  @HttpCode(200)
  retry(@CurrentActor() a: Actor, @Param('id') id: string, @Param('deliveryId') d: string) {
    return this.hooks.retry(a, parse(uuid, id), parse(uuid, d));
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/discard')
  @HttpCode(200)
  discard(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.svc.discard(a, parse(uuid, id));
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/duplicate')
  duplicate(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.svc.duplicate(a, parse(uuid, id));
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/uploads')
  async upload(@CurrentActor() a: Actor, @Param('id') id: string, @Req() req: FastifyRequest) {
    const f = await readUpload(req, Math.max(this.cfg.UPLOAD_MAX_MB, 25));
    return this.svc.upload(a, parse(uuid, id), f);
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/publish')
  @HttpCode(200)
  publish(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.svc.publish(a, parse(uuid, id));
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/unpublish')
  @HttpCode(200)
  unpublish(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.svc.unpublish(a, parse(uuid, id));
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/pause')
  @HttpCode(200)
  pause(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.svc.setClosed(a, parse(uuid, id), true);
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/resume')
  @HttpCode(200)
  resume(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.svc.setClosed(a, parse(uuid, id), false);
  }

  @Require('integrations:admin', 'tenant')
  @Delete(':id')
  @HttpCode(204)
  async archive(@CurrentActor() a: Actor, @Param('id') id: string) {
    await this.svc.archive(a, parse(uuid, id));
  }

  @Require('integrations:admin', 'tenant')
  @Get(':id/responses')
  responses(@CurrentActor() a: Actor, @Param('id') id: string, @Query() q: unknown) {
    return this.resp.list(a, parse(uuid, id), parse(listQuery, q ?? {}));
  }

  @Require('integrations:admin', 'tenant')
  @Get(':id/export.csv')
  async exportCsv(@CurrentActor() a: Actor, @Param('id') id: string, @Query() q: unknown, @Res() reply: FastifyReply) {
    const r = await this.resp.csv(a, parse(uuid, id), parse(responseFilter, q ?? {}));
    const date = new Date().toISOString().slice(0, 10);
    void reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${r.name}-${date}.csv"`).send(r.data);
  }

  @Require('integrations:admin', 'tenant')
  @Get(':id/analytics')
  analytics(@CurrentActor() a: Actor, @Param('id') id: string, @Query() q: unknown) {
    return this.resp.analytics(a, parse(uuid, id), parse(analyticsQuery, q ?? {}));
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/responses/reset')
  @HttpCode(200)
  resetResponses(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: unknown) {
    return this.resp.reset(a, parse(uuid, id), parse(z.object({ confirm: z.string().max(20).default('') }), b ?? {}).confirm);
  }

  @Require('integrations:admin', 'tenant')
  @Get(':id/responses/:responseId')
  response(@CurrentActor() a: Actor, @Param('id') id: string, @Param('responseId') rid: string) {
    return this.resp.get(a, parse(uuid, id), parse(uuid, rid));
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/responses/:responseId/resend')
  @HttpCode(200)
  resend(@CurrentActor() a: Actor, @Param('id') id: string, @Param('responseId') rid: string, @Body() b: unknown) {
    return this.resp.resend(a, parse(uuid, id), parse(uuid, rid), parse(resendBody, b ?? {}).event);
  }

  @Require('integrations:admin', 'tenant')
  @Delete(':id/responses/:responseId')
  @HttpCode(204)
  async removeResponse(@CurrentActor() a: Actor, @Param('id') id: string, @Param('responseId') rid: string) {
    await this.resp.remove(a, parse(uuid, id), parse(uuid, rid));
  }

  /** Pré-visualização do rascunho, no endereço do CRM (sem rastreamento e sem gravar). */
  @Require('integrations:admin', 'tenant')
  @Get(':id/preview')
  async preview(@CurrentActor() a: Actor, @Param('id') id: string, @Res() reply: FastifyReply) {
    const html = await this.svc.preview(a, parse(uuid, id));
    return reply.status(200).header('content-type', 'text/html; charset=utf-8')
      .header('content-security-policy', "frame-ancestors 'self'").header('x-frame-options', 'SAMEORIGIN').send(html);
  }
}

/** Pasta das peças da página pública (script e estilo do formulário). */
function staticDir(): string {
  let d = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    if (existsSync(join(d, 'static', 'forms', 'form.js'))) return join(d, 'static', 'forms');
    d = dirname(d);
  }
  return join(process.cwd(), 'static', 'forms');
}

const ASSET_TYPES: Record<string, string> = { js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8' };

/**
 * Página pública dos formulários e envios do navegador de quem responde. No endereço
 * dos formulários (f.wtatech.com.br), todo caminho fora de /api chega aqui como
 * /api/p/page/... (ver server.ts).
 */
@Controller('p')
export class FormsPublicController {
  private readonly assets = new Map<string, string>();

  constructor(@Inject(FormsPublicService) private readonly svc: FormsPublicService, @Inject(FormsAgendaService) private readonly agenda: FormsAgendaService) {
    const here = dirname(fileURLToPath(import.meta.url));
    const dir = staticDir();
    const files: Record<string, string> = {
      'form.js': join(dir, 'form.js'), 'form.css': join(dir, 'form.css'),
      'engine.js': join(here, 'engine', 'engine.js'), 'br.js': join(here, 'engine', 'br.js'),
    };
    for (const [name, path] of Object.entries(files)) {
      // O motor compilado aponta para o mapa de depuração, que não é servido.
      if (existsSync(path)) this.assets.set(name, readFileSync(path, 'utf8').replace(/\n\/\/# sourceMappingURL=.*$/m, ''));
    }
  }

  private static ip(req: FastifyRequest) {
    return req.ip || 'desconhecido';
  }

  @Public()
  @Get('assets/:file')
  asset(@Param('file') file: string, @Res() reply: FastifyReply) {
    const body = this.assets.get(file);
    if (!body) return reply.status(404).send();
    return reply.status(200).header('content-type', ASSET_TYPES[file.split('.').pop()!] ?? 'text/plain')
      .header('cache-control', 'public, max-age=300').header('access-control-allow-origin', '*').send(body);
  }

  @Public()
  @Get('page')
  root(@Res() reply: FastifyReply) {
    return this.sendPage(reply, '');
  }

  @Public()
  @Get('page/:a')
  page1(@Param('a') a: string, @Res() reply: FastifyReply) {
    return this.sendPage(reply, a);
  }

  @Public()
  @Get('page/:a/:b')
  page2(@Param('a') a: string, @Param('b') b: string, @Res() reply: FastifyReply) {
    return this.sendPage(reply, `${a}/${b}`);
  }

  private async sendPage(reply: FastifyReply, path: string) {
    const r = await this.svc.page(path);
    return reply.status(r.status).header('content-type', 'text/html; charset=utf-8')
      .header('cache-control', 'no-store').header('content-security-policy', 'frame-ancestors *').send(r.html);
  }

  @Public()
  @ExternalWebhook()
  @Post(':formId/view')
  @HttpCode(204)
  async view(@Param('formId') formId: string, @Body() b: unknown, @Req() req: FastifyRequest) {
    await this.svc.view(formId, b ?? {}, FormsPublicController.ip(req), String(req.headers['user-agent'] ?? ''));
  }

  @Public()
  @ExternalWebhook()
  @Post(':formId/responses')
  @HttpCode(201)
  start(@Param('formId') formId: string, @Body() b: unknown, @Req() req: FastifyRequest) {
    return this.svc.start(formId, b ?? {}, {
      ip: FormsPublicController.ip(req), ua: String(req.headers['user-agent'] ?? ''), lang: String(req.headers['accept-language'] ?? ''),
    });
  }

  @Public()
  @ExternalWebhook()
  @Patch('responses/:id')
  update(@Param('id') id: string, @Body() b: unknown, @Req() req: FastifyRequest) {
    return this.svc.update(id, b ?? {}, FormsPublicController.ip(req));
  }

  @Public()
  @ExternalWebhook()
  @Post('responses/:id/scheduled')
  @HttpCode(200)
  scheduled(@Param('id') id: string, @Body() b: unknown, @Req() req: FastifyRequest) {
    return this.svc.scheduled(id, b ?? {}, FormsPublicController.ip(req));
  }

  /** Agenda do CRM na tela final: horários livres e a reserva (só com o token da resposta). */
  @Public()
  @ExternalWebhook()
  @Post('responses/:id/slots')
  @HttpCode(200)
  slots(@Param('id') id: string, @Body() b: unknown, @Req() req: FastifyRequest) {
    return this.agenda.slots(id, b ?? {}, FormsPublicController.ip(req));
  }

  @Public()
  @ExternalWebhook()
  @Post('responses/:id/book')
  @HttpCode(200)
  book(@Param('id') id: string, @Body() b: unknown, @Req() req: FastifyRequest) {
    return this.agenda.book(id, b ?? {}, FormsPublicController.ip(req));
  }
}
