// Destino no CRM de um formulário: o que fazer com cada resposta (contato, negócio,
// etapas, responsável, etiquetas, campos, nota). Guardado em qual_forms.crm.
import { z } from 'zod';

/* eslint-disable @typescript-eslint/no-explicit-any */

const uuid = z.string().uuid({ message: 'Escolha um item da lista.' });
const tagList = z.array(uuid).max(10, { message: 'No máximo 10 etiquetas.' }).default([]);

export const crmConfig = z.object({
  /** Criar ou atualizar o contato assim que a pessoa vira lead (nome + WhatsApp válido, ou e-mail). */
  createContact: z.boolean().default(true),
  /** Funil e etapa do negócio (sem funil: só o contato). */
  pipelineId: uuid.nullable().default(null),
  stageId: uuid.nullable().default(null),
  /** Mudanças automáticas de etapa (cada uma opcional). */
  stages: z.object({
    qualified: uuid.nullable().default(null),
    notQualified: uuid.nullable().default(null),
    scheduled: uuid.nullable().default(null),
  }).default({ qualified: null, notQualified: null, scheduled: null }),
  /** Contato com negócio em andamento neste funil: usa esse negócio (não cria outro). */
  reuseOpenDeal: z.boolean().default(true),
  dealTitle: z.string().trim().max(200).nullable().default(null),
  /** Responsável: fixo (o primeiro da lista) ou rodízio entre os escolhidos. Sem ninguém: quem criou o formulário. */
  owner: z.object({
    mode: z.enum(['fixed', 'round_robin']).default('fixed'),
    membershipIds: z.array(uuid).max(50).default([]),
  }).default({ mode: 'fixed', membershipIds: [] }),
  /** Etiquetas por regra (no contato e no negócio). */
  tags: z.object({
    lead: tagList,
    qualified: tagList,
    notQualified: tagList,
    scheduled: tagList,
    abandoned: tagList,
    /** Por faixa da pontuação: nome da faixa → etiquetas. */
    classes: z.record(z.string().max(60), tagList).default({}),
    /** Etiqueta com o nome do anúncio (utm_content), criada se não existir. */
    utmContent: z.boolean().default(false),
  }).default({ lead: [], qualified: [], notQualified: [], scheduled: [], abandoned: [], classes: {}, utmContent: false }),
  /** Pergunta → campo do contato ou do negócio. */
  fields: z.array(z.object({
    questionId: z.string().min(1).max(60),
    /** Campo dentro da pergunta de contato (nome, whatsapp, e-mail…). */
    subField: z.string().max(60).nullable().default(null),
    target: z.string().regex(/^(contact\.email|contact\.address\.(cep|street|number|complement|district|city|state)|contact\.custom\.[a-z0-9_]{1,60}|deal\.custom\.[a-z0-9_]{1,60})$/, { message: 'Campo inválido.' }),
  })).max(60).default([]),
  /** Nota no negócio (ou no contato) com todas as respostas, atualizada a cada resposta. */
  note: z.boolean().default(true),
  /** Minutos sem responder para "Parou no meio" (mínimo 2). Vazio: o do formulário (padrão 20). */
  abandonMinutes: z.number().int().min(2).max(10080).nullable().default(null),
  /** Reuniões (Calendly): compromisso na Agenda do responsável e lembrete antes. */
  calendar: z.object({
    createActivity: z.boolean().default(true),
    reminderMinutes: z.number().int().min(0).max(10080).nullable().default(60),
  }).default({ createActivity: true, reminderMinutes: 60 }),
});
export type CrmConfig = z.infer<typeof crmConfig>;

/** Configuração guardada (pode ser antiga ou vazia) com os valores padrão. */
export function readCrm(raw: unknown): CrmConfig {
  const r = crmConfig.safeParse(raw && typeof raw === 'object' ? raw : {});
  return r.success ? r.data : crmConfig.parse({});
}

/** Texto da nota com as respostas (mesmo conteúdo do answers_text do WTA Forms) e a situação. */
export function responseNote(formName: string, items: { question: string; answer: string; extra?: string; points?: number }[], r: {
  score: number; classification: string | null; isQualified: boolean; status: string; scheduledAt: Date | string | null; abandonedAt: Date | string | null;
  lastQuestion: string | null; tracking: Record<string, any>; meeting: any;
}): string {
  const lines = [`Formulário "${formName}"`];
  for (const i of items) lines.push(`${i.question}: ${i.answer}${i.extra ? ` — ${i.extra}` : ''}`);
  lines.push('');
  if (r.score || r.classification) lines.push(`Pontuação: ${r.score}${r.classification ? ` (${r.classification})` : ''}`);
  if (r.status === 'completed') lines.push(`Lead qualificado: ${r.isQualified ? 'Sim' : 'Não'}`);
  if (r.scheduledAt) {
    const when = r.meeting?.start_time ? new Date(r.meeting.start_time) : null;
    lines.push(`Reunião agendada${when ? `: ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(when)}` : ''}`);
  }
  lines.push(`Situação: ${r.status === 'completed' ? 'Concluiu o formulário' : r.abandonedAt ? `Parou de responder${r.lastQuestion ? ` (última pergunta: ${r.lastQuestion})` : ''}` : `Respondendo${r.lastQuestion ? ` (última pergunta: ${r.lastQuestion})` : ''}`}`);
  const t = r.tracking ?? {};
  const origin = [t.utm_source && `origem ${t.utm_source}`, t.utm_medium && `meio ${t.utm_medium}`, t.utm_campaign && `campanha ${t.utm_campaign}`,
    t.utm_term && `conjunto ${t.utm_term}`, t.utm_content && `anúncio ${t.utm_content}`].filter(Boolean);
  if (origin.length) lines.push(`Origem: ${origin.join(', ')}`);
  return lines.join('\n').slice(0, 10000);
}
