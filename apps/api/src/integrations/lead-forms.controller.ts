import { Body, Controller, Delete, Get, HttpCode, Inject, Options, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { CurrentActor, ExternalWebhook, PlanModule, Public, Require } from '../access/decorators.js';
import { Problem } from '../http/problem.js';
import { parse } from '../http/validate.js';
import { LeadFormsService, type SubmitResult } from './lead-forms.service.js';

const uuid = z.string().uuid();
const optText = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => (v ? v : null));
const formBody = z.object({
  name: z.string().trim().min(1, { message: 'Dê um nome ao formulário.' }).max(120),
  active: z.boolean().optional(),
  pipelineId: uuid.nullable().optional(),
  stageId: uuid.nullable().optional(),
  reuseOpenDeal: z.boolean().optional(),
  dealTitle: optText(200),
  ownerId: uuid.nullable().optional(),
  tagIds: z.array(uuid).max(10, { message: 'No máximo 10 etiquetas.' }).optional(),
  redirectUrl: optText(2000).refine((v) => !v || /^https?:\/\/[^\s]+$/.test(v), { message: 'Informe um endereço começando com https://' }),
  fieldMap: z.array(z.object({
    field: z.string().trim().min(1).max(200),
    to: z.string().regex(/^(tag|(deal|contact):[a-z0-9_]{1,60})$/, { message: 'Destino inválido.' }),
  })).max(40).optional(),
});

/** Formulários externos: cadastro (Configurações › Formulários). */
@PlanModule('formularios_site')
@Controller('v1/lead-forms')
export class LeadFormsController {
  constructor(@Inject(LeadFormsService) private readonly svc: LeadFormsService) {}

  @Require('integrations:admin', 'tenant')
  @Get()
  async list(@CurrentActor() a: Actor) {
    return { items: await this.svc.list(a) };
  }

  @Require('integrations:admin', 'tenant')
  @Post()
  create(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.svc.create(a, parse(formBody, b));
  }

  @Require('integrations:admin', 'tenant')
  @Put(':id')
  update(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: unknown) {
    return this.svc.update(a, parse(uuid, id), parse(formBody, b));
  }

  @Require('integrations:admin', 'tenant')
  @Post(':id/new-url')
  @HttpCode(200)
  rotate(@CurrentActor() a: Actor, @Param('id') id: string) {
    return this.svc.rotate(a, parse(uuid, id));
  }

  @Require('integrations:admin', 'tenant')
  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentActor() a: Actor, @Param('id') id: string) {
    await this.svc.remove(a, parse(uuid, id));
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const page = (title: string, text: string) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;padding:16px;background:#f6f7f9;color:#1d2433}
main{max-width:420px;text-align:center;background:#fff;border:1px solid #e3e6eb;border-radius:12px;padding:28px}h1{font-size:20px;margin:0 0 8px}p{margin:0;color:#4a5568}</style></head>
<body><main><h1>${esc(title)}</h1><p>${esc(text)}</p></main></body></html>`;

/** Envio dos formulários: endereço exclusivo, sem login e sem chave. */
@Controller('v1/public/formularios')
export class LeadFormsPublicController {
  constructor(@Inject(LeadFormsService) private readonly svc: LeadFormsService) {}

  private cors(reply: FastifyReply) {
    // Formulário em outra página (fetch do navegador): o endereço já é o segredo.
    return reply.header('access-control-allow-origin', '*').header('access-control-allow-methods', 'POST, OPTIONS')
      .header('access-control-allow-headers', 'content-type').header('access-control-max-age', '86400');
  }

  @Public()
  @ExternalWebhook()
  @Options(':token')
  preflight(@Res() reply: FastifyReply) {
    return this.cors(reply).status(204).send();
  }

  @Public()
  @Get(':token')
  info(@Res() reply: FastifyReply) {
    return this.cors(reply).status(200).header('content-type', 'text/html; charset=utf-8')
      .send(page('Endereço de recebimento', 'Este endereço recebe as respostas de um formulário (método POST). Cole-o no webhook da ferramenta do formulário.'));
  }

  @Public()
  @ExternalWebhook()
  @Post(':token')
  async submit(@Param('token') token: string, @Body() b: unknown, @Query() q: Record<string, unknown>, @Req() req: FastifyRequest, @Res() reply: FastifyReply) {
    this.cors(reply);
    // Formulário HTML enviado direto pelo navegador: responde com página (ou leva para a página de obrigado).
    const browser = /text\/html/.test(String(req.headers.accept ?? '')) && !/json/.test(String(req.headers['content-type'] ?? ''));
    let r: SubmitResult;
    try {
      r = await this.svc.submit(token, b, q ?? {}, req.ip);
    } catch (err) {
      if (!(err instanceof Problem) || err.status !== 404) throw err;
      r = { ok: false, status: 404, message: 'Formulário não encontrado. Confira o endereço.', redirect: null };
    }
    if (r.ok) {
      if (browser && r.redirect) return reply.status(303).header('location', r.redirect).send();
      if (browser) return reply.status(200).header('content-type', 'text/html; charset=utf-8').send(page('Recebemos seus dados', 'Obrigado! Em breve entraremos em contato.'));
      return reply.status(200).send({ ok: true });
    }
    if (browser) return reply.status(r.status).header('content-type', 'text/html; charset=utf-8').send(page('Não foi possível enviar', r.message));
    return reply.status(r.status).header('content-type', 'application/problem+json').send({ type: 'about:blank', title: r.message, status: r.status });
  }
}
