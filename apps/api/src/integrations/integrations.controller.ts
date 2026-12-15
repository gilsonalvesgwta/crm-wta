import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import type { Actor } from '../access/actor.js';
import { CurrentActor, Require } from '../access/decorators.js';
import { parse } from '../http/validate.js';
import { ApiKeysService } from './api-keys.service.js';
import { InboundService } from './inbound.service.js';
import { TranscriptionService } from '../crm/transcription.service.js';
import { ANTHROPIC_MODELS, CompanyAiService } from '../crm/company-ai.service.js';

const uuid = z.string().uuid();
const opt = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => (v === '' ? null : v));
const tags = z.array(z.string().trim().min(1).max(60)).max(20).optional();

const inboundBody = z.object({
  contact: z.object({
    name: opt(240), firstName: opt(120), lastName: opt(120), email: opt(254), phone: opt(40), jobTitle: opt(120),
    birthday: z.object({ day: z.number().int().min(1).max(31), month: z.number().int().min(1).max(12), year: z.number().int().min(1900).max(2100).nullable().optional() }).nullable().optional(),
    custom: z.record(z.string(), z.unknown()).optional(), tags, ownerEmail: opt(254),
  }),
  organization: z.object({ name: z.string().trim().min(1).max(200) }).nullable().optional(),
  deal: z.object({
    title: z.string().trim().min(1, { message: 'Informe o título do negócio.' }).max(200),
    value: z.number().min(0).max(90_000_000_000).nullable().optional(),
    pipelineId: uuid.nullable().optional(), pipeline: opt(80), stageId: uuid.nullable().optional(), stage: opt(80),
    ownerEmail: opt(254), custom: z.record(z.string(), z.unknown()).optional(), tags,
  }).nullable().optional(),
  lead: z.object({ title: z.string().trim().min(1).max(200), source: opt(200), ownerEmail: opt(254) }).nullable().optional(),
  note: opt(10000),
  touch: z.object({
    source: opt(200), medium: opt(200), campaign: opt(200), term: opt(200), content: opt(200), referrer: opt(2000), landingPage: opt(2000),
  }).nullable().optional(),
});

@Controller('v1')
export class IntegrationsController {
  constructor(
    @Inject(ApiKeysService) private readonly keys: ApiKeysService,
    @Inject(InboundService) private readonly inbound: InboundService,
    @Inject(TranscriptionService) private readonly transcription: TranscriptionService,
    @Inject(CompanyAiService) private readonly companyAi: CompanyAiService,
  ) {}

  /** Transcrição das notas de áudio: no servidor (grátis) ou pela OpenAI com a chave da empresa. */
  @Require('integrations:admin', 'tenant')
  @Get('integrations/transcription')
  transcriptionSettings(@CurrentActor() a: Actor) {
    return this.transcription.read(a);
  }

  @Require('integrations:admin', 'tenant')
  @Put('integrations/transcription')
  saveTranscription(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.transcription.update(a, parse(z.object({
      provider: z.enum(['local', 'openai']),
      openaiKey: z.string().trim().min(20, { message: 'A chave parece incompleta.' }).max(300)
        .regex(/^sk-[A-Za-z0-9_\-]+$/, { message: 'A chave da OpenAI começa com "sk-".' }).nullable().optional(),
      model: z.enum(['gpt-4o-mini-transcribe', 'gpt-4o-transcribe', 'whisper-1']).optional(),
    }), b));
  }

  /** IA da empresa nos fluxos: OpenAI (chave da transcrição) ou Claude (Anthropic). */
  @Require('integrations:admin', 'tenant')
  @Get('integrations/ai')
  aiSettings(@CurrentActor() a: Actor) {
    return this.companyAi.read(a);
  }

  @Require('integrations:admin', 'tenant')
  @Put('integrations/ai')
  saveAi(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.companyAi.update(a, parse(z.object({
      provider: z.enum(['openai', 'anthropic']),
      anthropicKey: z.string().trim().min(20, { message: 'A chave parece incompleta.' }).max(300)
        .regex(/^sk-ant-[A-Za-z0-9_\-]+$/, { message: 'A chave da Anthropic começa com "sk-ant-".' }).nullable().optional(),
      anthropicModel: z.enum(ANTHROPIC_MODELS).optional(),
    }), b));
  }

  /** Calendly da empresa: horários livres na Conversa com IA. */
  @Require('integrations:admin', 'tenant')
  @Put('integrations/calendly')
  saveCalendly(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.companyAi.saveCalendly(a, parse(z.object({
      token: z.string().trim().min(20, { message: 'O token parece incompleto.' }).max(4000).nullable(),
    }), b).token);
  }

  @Require('campaigns:edit')
  @Get('integrations/calendly/event-types')
  calendlyEventTypes(@CurrentActor() a: Actor) {
    return this.companyAi.calendlyEventTypes(a);
  }

  @Require('integrations:admin', 'tenant')
  @Get('api-keys')
  async list(@CurrentActor() a: Actor) {
    return { items: await this.keys.list(a) };
  }

  @Require('integrations:admin', 'tenant')
  @Post('api-keys')
  create(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.keys.create(a, parse(z.object({ name: z.string().trim().min(1, { message: 'Dê um nome à chave.' }).max(120) }), b).name);
  }

  @Require('integrations:admin', 'tenant')
  @Delete('api-keys/:id')
  @HttpCode(204)
  async revoke(@CurrentActor() a: Actor, @Param('id') id: string) {
    await this.keys.revoke(a, parse(uuid, id));
  }

  /** Entrada do n8n: contato (e organização, etiquetas), negócio no funil e etapa escolhidos, ou lead. */
  @Require('contacts:edit')
  @Post('inbound')
  @HttpCode(200)
  receive(@CurrentActor() a: Actor, @Body() b: unknown) {
    return this.inbound.receive(a, parse(inboundBody, b));
  }
}
