// Campanhas: formato do público e do conteúdo, validado aqui e guardado no banco.
import { z } from 'zod';

const uuid = z.string().uuid({ message: 'Escolha um item da lista.' });
const ids = z.array(uuid).max(500).default([]);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Use AAAA-MM-DD.' }).nullable().optional();

/** Negócios num funil: todas as etapas (lista vazia) ou só as escolhidas; aberto, ganho, perdido ou qualquer. */
const dealGroup = z.object({
  pipelineId: uuid,
  stageIds: z.array(uuid).max(50).default([]),
  status: z.enum(['open', 'won', 'lost', 'any']).default('open'),
});
export type DealGroup = z.infer<typeof dealGroup>;

/** Códigos de produto da Greenn. */
export const productCodes = z.array(z.string().trim().regex(/^[0-9A-Za-z_-]{1,40}$/, { message: 'Código de produto inválido.' })).max(50).default([]);

/** Compras: "nunca comprou nada" e quem foi ao checkout sem pagar (carrinho abandonado, PIX/boleto não pago, cartão recusado). */
export const checkoutFields = {
  notBoughtAny: z.boolean().default(false),
  checkoutKinds: z.array(z.enum(['abandoned', 'unpaid', 'refused'])).max(3).default([]),
  checkoutProducts: productCodes,
  checkoutDays: z.number().int().min(1, { message: 'De 1 a 365 dias.' }).max(365, { message: 'De 1 a 365 dias.' }).nullable().default(null),
};

export const audience = z.object({
  tagIds: ids,
  /** any: tem alguma das etiquetas; all: tem todas. */
  tagMode: z.enum(['any', 'all']).default('any'),
  excludeTagIds: ids,
  /** any: tira quem tem alguma das etiquetas; all: tira só quem tem todas. */
  excludeTagMode: z.enum(['any', 'all']).default('any'),
  /** Inclui quem tem negócio em algum destes funis/etapas. */
  deals: z.array(dealGroup).max(10).default([]),
  /** Tira quem tem negócio em algum destes funis/etapas. */
  excludeDeals: z.array(dealGroup).max(10).default([]),
  ownerIds: ids,
  teamIds: ids,
  pipelineId: uuid.nullable().optional(),
  stageId: uuid.nullable().optional(),
  sources: z.array(z.string().trim().min(1).max(200)).max(50).default([]),
  contactIds: z.array(uuid).max(5000).default([]),
  createdFrom: day,
  createdTo: day,
  consentOnly: z.boolean().default(false),
  /** Comprou (algum / todos) estes produtos da Greenn (código do produto). */
  bought: productCodes,
  boughtMode: z.enum(['any', 'all']).default('any'),
  /** Não comprou nenhum destes produtos. */
  notBought: productCodes,
  ...checkoutFields,
}).default({ tagIds: [], tagMode: 'any', excludeTagIds: [], excludeTagMode: 'any', deals: [], excludeDeals: [], ownerIds: [], teamIds: [], sources: [], contactIds: [], consentOnly: false, bought: [], boughtMode: 'any', notBought: [], notBoughtAny: false, checkoutKinds: [], checkoutProducts: [], checkoutDays: null });
export type Audience = z.infer<typeof audience>;

/** O que acontece quando a pessoa aperta uma tecla na ligação. */
const keyAction = z.object({
  label: z.string().trim().max(80).default(''),
  tagId: uuid.nullable().optional(),
  optOut: z.boolean().default(false),
  whatsapp: z.boolean().default(false),
  sms: z.boolean().default(false),
  notifyOwner: z.boolean().default(false),
});
export type KeyAction = z.infer<typeof keyAction>;
/**
 * Quando o WhatsApp ou o SMS sai: junto da ligação, se atendeu, se não atendeu, ao apertar uma tecla marcada
 * ou (só WhatsApp) pelo resultado: uma mensagem para quem atendeu, outra para caixa postal e outra para quem não atendeu.
 */
const extraWhen = z.enum(['with_call', 'answered', 'not_answered', 'key', 'by_result']);
export type ExtraWhen = z.infer<typeof extraWhen>;

/** Campanha de voz: teclas, tempo chamando, caixa postal, WhatsApp e SMS junto. */
export const voiceSettings = z.object({
  digits: z.boolean().default(false),
  keys: z.record(z.string().regex(/^[0-9]$/, { message: 'Use as teclas de 0 a 9.' }), keyAction).default({}),
  ringSeconds: z.number().int().min(10, { message: 'Mínimo 10 segundos.' }).max(60, { message: 'Máximo 60 segundos.' }).default(30),
  machineDetection: z.boolean().default(true),
  /**
   * Etiquetas pelo resultado final da ligação (além das de "quando atender"):
   * todos com resultado (atendeu, caixa postal ou não atendeu), caixa postal e não atendeu nenhuma tentativa.
   */
  resultTags: z.object({
    any: z.array(uuid).max(10).default([]),
    machine: z.array(uuid).max(10).default([]),
    missed: z.array(uuid).max(10).default([]),
  }).nullable().default(null),
  whatsapp: z.object({
    accountId: uuid,
    /** Mensagem (pelo resultado: a de quem atendeu; pode ficar vazia). */
    text: z.string().trim().max(4000).default(''),
    when: extraWhen.default('with_call'),
    /** Pelo resultado: caixa postal e quem não atendeu nenhuma tentativa (cada uma pode ficar vazia). */
    machineText: z.string().trim().max(4000).default(''),
    missedText: z.string().trim().max(4000).default(''),
  }).superRefine((w, ctx) => {
    if (w.when === 'by_result') {
      if (!w.text && !w.machineText && !w.missedText) ctx.addIssue({ code: 'custom', path: ['text'], message: 'Escreva ao menos uma das mensagens do WhatsApp.' });
    } else if (!w.text) ctx.addIssue({ code: 'custom', path: ['text'], message: 'Escreva a mensagem do WhatsApp.' });
  }).nullable().default(null),
  sms: z.object({
    text: z.string().trim().min(1, { message: 'Escreva o SMS.' }).max(612, { message: 'SMS de até 612 caracteres.' }),
    when: extraWhen.refine((w) => w !== 'by_result', { message: 'Escolha quando o SMS sai.' }).default('not_answered'),
  }).nullable().default(null),
  // ---- Recursos da Velip ----
  /** Texto falado por voz sintética, em vez do áudio gravado ("<NOME>" vira o primeiro nome do contato). */
  tts: z.object({
    text: z.string().trim().min(1, { message: 'Escreva o texto que será falado.' }).max(2000),
    voice: z.string().trim().max(120).nullable().default(null),
  }).nullable().default(null),
  /** Áudio que já está cadastrado na Velip ("tf12345"), em vez de um da biblioteca. */
  providerAudioId: z.string().trim().regex(/^[A-Za-z0-9]{1,40}$/, { message: 'Áudio inválido.' }).nullable().default(null),
  /** Transferir para um atendente (número, fila "FI…" ou agente de IA "RT…"): ao apertar a tecla ou direto ao atender. */
  transfer: z.object({
    to: z.string().trim().min(3, { message: 'Informe para onde transferir.' }).max(40),
    key: z.string().regex(/^[0-9]$/).nullable().default(null),
    record: z.boolean().default(false),
  }).nullable().default(null),
  /** Tentar de novo quem não atende. */
  retries: z.object({
    times: z.number().int().min(1).max(5),
    everyMinutes: z.number().int().min(5, { message: 'Mínimo 5 minutos.' }).max(240),
  }).nullable().default(null),
  /** Só ligar no horário permitido para o DDD do número. */
  dddHours: z.boolean().default(false),
}).default({ digits: false, keys: {}, ringSeconds: 30, machineDetection: true, resultTags: null, whatsapp: null, sms: null, tts: null, providerAudioId: null, transfer: null, retries: null, dddHours: false });
export type VoiceSettings = z.infer<typeof voiceSettings>;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Use HH:MM.' });

export const campaignBody = z.object({
  name: z.string().trim().min(1, { message: 'Informe o nome da campanha.' }).max(120),
  description: z.string().trim().max(1000).nullable().optional().transform((v) => v || null),
  channel: z.enum(['whatsapp', 'email', 'voice'], { message: 'Escolha WhatsApp, e-mail ou voz.' }),
  audience,
  accountId: uuid.nullable().optional(),
  subject: z.string().trim().max(998).nullable().optional().transform((v) => v || null),
  body: z.string().max(20000, { message: 'Texto longo demais.' }).nullable().optional().transform((v) => (v && v.trim() ? v : null)),
  /** Até duas versões extras da mensagem (cada contato recebe uma, sorteada). */
  bodyVariants: z.array(z.string().max(20000, { message: 'Texto longo demais.' })).max(2).optional()
    .transform((v) => (v ?? []).map((x) => x.trim()).filter(Boolean)),
  perMinute: z.number().int().min(1, { message: 'Mínimo 1 por minuto.' }).max(120, { message: 'Máximo 120 por minuto.' }).default(10),
  windowStart: time.nullable().optional(),
  windowEnd: time.nullable().optional(),
  optOutHint: z.boolean().default(true),
  /** WhatsApp oficial: modelo aprovado e o valor de cada variável (aceita {{primeiro_nome}} etc.). */
  templateId: uuid.nullable().optional(),
  templateParams: z.array(z.string().trim().max(1000)).max(20).default([]),
  /** WhatsApp oficial: fluxo de transmissão (o modelo e os botões vêm do fluxo; o clique continua a conversa). */
  flowId: uuid.nullable().optional(),
  /** Dias da semana em que envia (1 = segunda … 7 = domingo); vazio: todos. */
  windowDays: z.array(z.number().int().min(1).max(7)).max(7).default([]),
  /** Limites de envio: por hora e por dia (no fuso da empresa). Ao chegar no limite, espera e continua de onde parou. */
  maxPerHour: z.number().int().min(1).max(100_000).nullable().optional(),
  maxPerDay: z.number().int().min(1).max(1_000_000).nullable().optional(),
  /** Pausa automática numa data e hora (retoma pelo botão "Retomar"). */
  pauseAt: z.string().datetime({ offset: true, message: 'Data e hora inválidas.' }).nullable().optional(),
  /** Etiqueta posta em quem recebeu com sucesso. */
  successTagId: uuid.nullable().optional(),
  /** Várias etiquetas para quem recebeu/atendeu (substitui successTagId). */
  successTagIds: z.array(uuid).max(10).optional(),
  /** Voz: operadora escolhida, áudio (da biblioteca) e opções. */
  voiceProviderId: uuid.nullable().optional(),
  audioFileId: uuid.nullable().optional(),
  voice: voiceSettings,
}).refine((v) => !!v.windowStart === !!v.windowEnd, { message: 'Informe o início e o fim da janela.', path: ['windowEnd'] });
export type CampaignInput = z.infer<typeof campaignBody>;

export const startBody = z.object({
  /** Vazio: começa agora. */
  scheduledAt: z.string().datetime({ offset: true, message: 'Data e hora inválidas.' }).nullable().optional(),
});

export const OPT_OUT_HINT = '\n\nPara não receber mais mensagens, responda SAIR.';

/** Ritmo e limites de uma campanha (dá para mudar durante o envio). */
export const paceBody = z.object({
  perMinute: z.number().int().min(1, { message: 'Mínimo 1 por minuto.' }).max(120, { message: 'Máximo 120 por minuto.' }),
  windowStart: time.nullable().default(null),
  windowEnd: time.nullable().default(null),
  windowDays: z.array(z.number().int().min(1).max(7)).max(7).default([]),
  maxPerHour: z.number().int().min(1).max(100_000).nullable().default(null),
  maxPerDay: z.number().int().min(1).max(1_000_000).nullable().default(null),
  pauseAt: z.string().datetime({ offset: true, message: 'Data e hora inválidas.' }).nullable().default(null),
}).refine((v) => !!v.windowStart === !!v.windowEnd, { message: 'Informe o início e o fim da janela.', path: ['windowEnd'] });

/** Etiqueta de quem recebeu com sucesso (vale também para quem já recebeu). */
export const successTagBody = z.object({ tagId: uuid.nullable().optional(), tagIds: z.array(uuid).max(10).optional() });

/** Corrigir o texto com a campanha pausada ou agendada. */
export const contentBody = z.object({
  body: z.string().max(20000, { message: 'Texto longo demais.' }).nullable().optional(),
  subject: z.string().trim().max(998).nullable().optional(),
  templateParams: z.array(z.string().trim().max(1000)).max(20).optional(),
  whatsappText: z.string().trim().max(4000).nullable().optional(),
  smsText: z.string().trim().max(612, { message: 'SMS de até 612 caracteres.' }).nullable().optional(),
  whatsappMachineText: z.string().trim().max(4000).nullable().optional(),
  whatsappMissedText: z.string().trim().max(4000).nullable().optional(),
});
