// Formulários de qualificação do CRM (réplica do WTA Forms).

export type QualFormSummary = {
  id: string; name: string; slug: string; shortSlug: string | null; status: 'draft' | 'published'; closed: boolean;
  publishedAt: string | null; updatedAt: string; responses: number; leads: number; qualified: number; lastResponseAt: string | null;
  url: string; shortUrl: string | null;
};

export type QualForm = {
  id: string; name: string; slug: string; shortSlug: string | null; status: 'draft' | 'published';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  config: any; published: any; publishedAt: string | null; hasDraftChanges: boolean; url: string; shortUrl: string | null;
  crm: CrmConfig; calendlyConfigured: boolean; calendlyAccount?: string | null; calendlyError?: string | null;
};

/** Destino no CRM (mesmo formato da API, apps/api/src/forms/crm-config.ts). */
export type CrmConfig = {
  createContact: boolean;
  pipelineId: string | null;
  stageId: string | null;
  stages: { qualified: string | null; notQualified: string | null; scheduled: string | null };
  reuseOpenDeal: boolean;
  dealTitle: string | null;
  owner: { mode: 'fixed' | 'round_robin'; membershipIds: string[] };
  tags: { lead: string[]; qualified: string[]; notQualified: string[]; scheduled: string[]; abandoned: string[]; classes: Record<string, string[]>; utmContent: boolean };
  fields: { questionId: string; subField: string | null; target: string }[];
  note: boolean;
  abandonMinutes: number | null;
  calendar: { createActivity: boolean; reminderMinutes: number | null };
};

export type QualResponse = {
  id: string; status: 'in_progress' | 'completed'; name: string | null; email: string | null; phone: string | null; phoneE164: string | null;
  state: string | null; score: number; classification: string | null; isLead: boolean; isQualified: boolean; lastQuestion: string | null;
  scheduledAt: string | null; createdAt: string; updatedAt: string; completedAt: string | null; contactId: string | null; dealId: string | null;
  utmContent: string | null; utmCampaign: string | null; progress?: number;
};

/** Uma resposta aberta (detalhe). */
export type QualResponseDetail = {
  id: string; status: 'in_progress' | 'completed'; name: string | null; email: string | null; phone: string | null; phoneE164: string | null; state: string | null;
  score: number; classification: string | null; isLead: boolean; isQualified: boolean;
  createdAt: string; updatedAt: string; leadAt: string | null; qualifiedAt: string | null; completedAt: string | null; scheduledAt: string | null; abandonedAt: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  meeting: any; ending: string | null; tracking: Record<string, string>; device: { device: string | null; os: string | null; browser: string | null; ip: string | null };
  contactId: string | null; dealId: string | null; dealTitle: string | null;
  qa: { id: string; key: string; title: string; type: string; answered: boolean; answer: string; extra: string; points: number | null; visited: boolean }[];
  events: { type: string; at: string }[];
  deliveries: { id: string; kind: string; targetName: string; event: string; status: 'pending' | 'success' | 'failed'; attempts: number; lastCode: number | null; lastError: string | null; createdAt: string }[];
};

export type DimRow = { value: string; starts: number; leads: number; qualified: number; completed: number; scheduled: number; spendCents?: number };
export type FormAnalytics = {
  from: string; to: string;
  totals: { views: number; starts: number; leads: number; qualified: number; completed: number; scheduled: number; avgScore: number };
  series: { day: string; views: number; starts: number; leads: number; qualified: number; scheduled: number }[];
  funnel: { id: string; title: string; type: string; reached: number; answered: number }[];
  distribution: { id: string; title: string; options: { label: string; count: number }[] }[];
  dimensions: Record<string, DimRow[]>;
  classes: Record<string, number>;
};

export const RESPONSE_FILTERS: { key: string; label: string }[] = [
  { key: 'all', label: 'Todas' },
  { key: 'leads', label: 'Leads' },
  { key: 'qualified', label: 'Qualificados' },
  { key: 'not_qualified', label: 'Não qualificados' },
  { key: 'scheduled', label: 'Agendados' },
  { key: 'partial_lead', label: 'Parou no meio' },
  { key: 'completed', label: 'Concluídas' },
  { key: 'no_contact', label: 'Sem contato' },
];

/** Parâmetros prontos para os anúncios do Meta (Gerenciador de Anúncios › Parâmetros de URL). */
export const META_URL_PARAMS = 'utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}&utm_term={{adset.name}}&utm_id={{campaign.id}}&ad_id={{ad.id}}';

/** Aba Integrações (apps/api/src/forms/forms-hooks.service.ts). Valores dos cabeçalhos e o token nunca voltam. */
export type FormWebhook = {
  id: string; name: string; url: string; events: string[]; active: boolean;
  headers: { key: string; hasValue?: boolean; value?: string }[];
};
export type FormIntegrations = {
  metaTestCode: string | null; capiConfigured: boolean; pixelId: string | null; draftPixelId: string | null;
  webhooks: FormWebhook[]; events: Record<string, string>; defaultEvents: string[];
};
export type FormDelivery = {
  id: string; kind: 'webhook' | 'capi'; targetName: string; event: string; status: 'pending' | 'success' | 'failed'; attempts: number;
  lastCode: number | null; lastError: string | null; createdAt: string; updatedAt: string; nextAttemptAt: string | null; responseId: string | null; name: string | null;
};
