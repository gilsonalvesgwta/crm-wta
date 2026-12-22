// Automações: formato das regras (gatilho, filtros e ações) e os textos com
// variáveis. Validado aqui e guardado em JSON no banco.
import { z } from 'zod';
import { checkoutFields, productCodes } from './campaigns.js';

const uuid = z.string().uuid({ message: 'Escolha um item da lista.' });

export const FORM_TRIGGERS = ['form.lead_created', 'form.answered', 'form.qualified', 'form.not_qualified', 'form.completed', 'form.scheduled', 'form.abandoned'] as const;
export const GREENN_TRIGGERS = ['greenn.paid', 'greenn.waiting_payment', 'greenn.refused', 'greenn.refunded', 'greenn.subscription_active', 'greenn.subscription_canceled', 'greenn.abandoned'] as const;
export const WEBINAR_TRIGGERS = ['webinar.registered', 'webinar.attended', 'webinar.offer_clicked', 'webinar.purchased', 'webinar.missed', 'webinar.left_early'] as const;
export const EVENT_TRIGGERS = ['contact.created', 'lead.created', 'deal.created', 'deal.stage_changed', 'deal.won', 'deal.lost', 'message.received', ...FORM_TRIGGERS, ...GREENN_TRIGGERS, ...WEBINAR_TRIGGERS] as const;

export const trigger = z.discriminatedUnion('type', [
  z.object({ type: z.literal('contact.created') }),
  z.object({ type: z.literal('lead.created') }),
  z.object({ type: z.literal('deal.created') }),
  z.object({ type: z.literal('deal.stage_changed'), stageId: uuid.nullable().optional() }),
  z.object({ type: z.literal('deal.won') }),
  z.object({ type: z.literal('deal.lost') }),
  z.object({ type: z.literal('message.received') }),
  // Formulários do CRM: de um formulário (formId) ou de todos.
  ...FORM_TRIGGERS.map((t) => z.object({ type: z.literal(t), formId: uuid.nullable().optional() })),
  // Vendas na Greenn: de um produto (código da Greenn) ou de todos.
  ...GREENN_TRIGGERS.map((t) => z.object({
    type: z.literal(t),
    productId: z.string().trim().regex(/^[0-9A-Za-z_-]{1,40}$/, { message: 'Use o código do produto na Greenn (números).' }).nullable().optional()
      .or(z.literal('').transform(() => null)),
  })),
  // Webinários: de um webinário (webinarId) ou de todos.
  ...WEBINAR_TRIGGERS.map((t) => z.object({ type: z.literal(t), webinarId: uuid.nullable().optional() })),
  z.object({ type: z.literal('birthday'), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Use HH:MM.' }).default('09:00') }),
  z.object({ type: z.literal('deal.inactive'), days: z.number().int().min(1, { message: 'Mínimo 1 dia.' }).max(365) }),
  // X minutos antes de um compromisso da Agenda (reunião, ligação, visita ou qualquer um com horário).
  z.object({
    type: z.literal('activity.before'),
    minutes: z.number().int().min(5, { message: 'Mínimo 5 minutos.' }).max(20160, { message: 'Até 14 dias antes.' }),
    activityType: z.enum(['meeting', 'call', 'visit', 'any']).default('meeting'),
  }),
]);
export type Trigger = z.infer<typeof trigger>;

export const filters = z.object({
  pipelineId: uuid.nullable().optional(),
  stageId: uuid.nullable().optional(),
  tagId: uuid.nullable().optional(),
  source: z.string().trim().max(200).nullable().optional(),
}).default({});
export type Filters = z.infer<typeof filters>;

const text = (max: number, what: string) => z.string().trim().min(1, { message: `Escreva ${what}.` }).max(max);

export const action = z.discriminatedUnion('type', [
  // WhatsApp oficial: modelo aprovado (obrigatório fora das 24 h), com os valores de {{1}}, {{2}}… usando as variáveis ({{produto}}, {{email}}…).
  z.object({
    type: z.literal('send_whatsapp'), accountId: uuid, text: z.string().trim().max(4000).default(''),
    templateId: uuid.nullable().optional(), templateParams: z.array(z.string().trim().max(1000)).max(20).default([]),
  }),
  z.object({ type: z.literal('send_email'), accountId: uuid, subject: text(300, 'o assunto'), text: text(20000, 'o texto') }),
  z.object({
    type: z.literal('create_task'), title: text(200, 'o título da tarefa'), dueInDays: z.number().int().min(0).max(365).default(0),
    activityType: z.enum(['task', 'call', 'meeting', 'email', 'visit', 'other']).default('task'),
  }),
  z.object({ type: z.literal('add_tag'), tagId: uuid }),
  z.object({ type: z.literal('move_stage'), stageId: uuid }),
  z.object({ type: z.literal('webhook'), url: z.string().trim().url({ message: 'Informe o endereço completo (https://...).' }).max(2000) }),
  z.object({ type: z.literal('wait'), minutes: z.number().int().min(1).max(525_600) }),
  /** Só continua se o contato comprou (algum/todos) estes produtos e não comprou nenhum daqueles. */
  z.object({
    type: z.literal('check_purchases'),
    bought: productCodes, boughtMode: z.enum(['any', 'all']).default('any'), notBought: productCodes,
    ...checkoutFields,
  }),
  // Aviso para pessoas da equipe (e outros números e e-mails), por WhatsApp e/ou e-mail, com anexos.
  z.object({
    type: z.literal('notify_team'),
    membershipIds: z.array(uuid).max(30).default([]),
    phones: z.array(z.string().trim().max(30)).max(10).default([]),
    emails: z.array(z.string().trim().toLowerCase().email({ message: 'E-mail inválido.' }).max(254)).max(10).default([]),
    whatsappAccountId: uuid.nullable().optional(),
    emailAccountId: uuid.nullable().optional(),
    subject: z.string().trim().max(300).default(''),
    text: text(4000, 'o aviso'),
    fileIds: z.array(uuid).max(5, { message: 'Até 5 anexos.' }).default([]),
  }),
]);
export type Action = z.infer<typeof action>;

export const ruleBody = z.object({
  name: text(120, 'o nome da automação'),
  active: z.boolean().default(true),
  trigger,
  filters,
  actions: z.array(action).min(1, { message: 'Inclua ao menos uma ação.' }).max(20),
});
export type RuleInput = z.infer<typeof ruleBody>;

/** Gatilhos que não têm negócio: ações de negócio não fazem sentido neles. */
export function dealActionsAllowed(t: Trigger): boolean {
  // Formulário com destino no funil também tem negócio.
  return t.type.startsWith('deal.') || t.type.startsWith('form.') || t.type === 'activity.before';
}

export const VARIABLES: { key: string; label: string }[] = [
  { key: 'nome', label: 'Nome completo do contato' },
  { key: 'primeiro_nome', label: 'Primeiro nome do contato' },
  { key: 'empresa', label: 'Nome da sua empresa' },
  { key: 'negocio', label: 'Título do negócio' },
  { key: 'etapa', label: 'Etapa do negócio' },
  { key: 'valor', label: 'Valor do negócio' },
  { key: 'responsavel', label: 'Responsável pelo contato ou negócio' },
  { key: 'link', label: 'Link do negócio ou contato no CRM' },
  { key: 'compromisso_data', label: 'Data do próximo compromisso (ex.: quinta-feira, 11/12)' },
  { key: 'compromisso_hora', label: 'Horário do próximo compromisso (ex.: 14:30)' },
  { key: 'compromisso_titulo', label: 'Título do próximo compromisso' },
  { key: 'compromisso_local', label: 'Local ou link do próximo compromisso' },
  { key: 'email', label: 'E-mail do contato' },
  { key: 'telefone', label: 'Telefone do contato' },
  { key: 'whatsapp_link', label: 'Link que abre a conversa no WhatsApp com o contato' },
  { key: 'produto', label: 'Greenn: nome do produto comprado' },
  { key: 'valor_compra', label: 'Greenn: valor da compra' },
  { key: 'forma_pagamento', label: 'Greenn: forma de pagamento (Pix, boleto, cartão)' },
  { key: 'codigo_venda', label: 'Greenn: código da venda' },
];

/** "Bom dia", "Boa tarde" ou "Boa noite" pela hora no fuso da empresa (5h–12h, 12h–18h, 18h–5h). */
export function greeting(timezone: string, now: Date = new Date()): string {
  let h: number;
  try {
    h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: timezone }).format(now));
  } catch {
    h = now.getUTCHours() - 3;
  }
  h = ((h % 24) + 24) % 24;
  return h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite';
}

/** Troca {{variavel}} pelo valor; variável desconhecida ou vazia some. */
export function render(template: string, vars: Record<string, string | null | undefined>): string {
  // {{nome}} ou {{Nome}}; {{primeiro_nome|cliente}} usa "cliente" quando o valor está vazio.
  let emptied = false;
  const out = template.replace(/\{\{\s*([a-zA-Z_]+)\s*(?:\|([^{}]*))?\}\}/g, (_m, k: string, alt: string | undefined) => {
    const v = (vars[k.toLowerCase()] ?? '').trim();
    if (v) return v;
    const fallback = (alt ?? '').trim();
    if (!fallback) emptied = true;
    return fallback;
  });
  // Variável que ficou vazia não deixa "Olá , tudo bem?".
  return (emptied ? out.replace(/[ \t]{2,}/g, ' ').replace(/,[ \t]*([!?.;:])/g, '$1').replace(/[ \t]+([,.!?;:])/g, '$1') : out).replace(/[ \t]+\n/g, '\n');
}

/** Telefone do aviso no formato +DDI (números do Brasil sem o 55 ganham o 55). */
export function noticePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, '');
  if (!raw.trim().startsWith('+') && (d.length === 10 || d.length === 11)) d = `55${d}`;
  return d.length >= 8 && d.length <= 15 ? `+${d}` : null;
}

/** Telefone para mensagem: +55 47 99999-0000 (outros países como estão). */
export function phoneLabel(e164: string | null): string {
  if (!e164) return '';
  const m = /^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(e164);
  return m ? `+55 ${m[1]} ${m[2]}-${m[3]}` : e164;
}
