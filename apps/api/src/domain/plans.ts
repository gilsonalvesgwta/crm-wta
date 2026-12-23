// Limites de um plano. Número ausente ou nulo é ilimitado; recurso ausente é negado.

export type PlanLimits = {
  max_users?: number | null;
  max_whatsapp?: number | null;
  max_email_accounts?: number | null;
  max_automations?: number | null;
  max_forms?: number | null;
  custom_domain?: boolean;
  api_access?: boolean;
  /** Funções liberadas. Ausente = todas (planos antigos continuam completos). */
  modules?: PlanModuleKey[];
};

/** Funções que um plano pode liberar ou não. Fora do plano, somem do menu e a API recusa. */
export const PLAN_MODULES = {
  conversas: { label: 'Conversas (caixa de entrada)', group: 'Atendimento' },
  agenda: { label: 'Agenda e tarefas', group: 'Atendimento' },
  leads: { label: 'Leads (entradas a qualificar)', group: 'Vendas' },
  pos_venda: { label: 'Pós-venda', group: 'Vendas' },
  distribuicao: { label: 'Distribuição automática de leads', group: 'Vendas' },
  organizacoes: { label: 'Organizações (empresas dos contatos)', group: 'Clientes' },
  campanhas: { label: 'Campanhas em massa (WhatsApp e e-mail)', group: 'Marketing' },
  voz: { label: 'Ligações automáticas (torpedo de voz)', group: 'Marketing' },
  formularios: { label: 'Formulários com link próprio', group: 'Marketing' },
  formularios_site: { label: 'Formulários do site (Elementor e outros)', group: 'Marketing' },
  webinarios: { label: 'Webinários', group: 'Marketing' },
  meta_ads: { label: 'Painéis de anúncios da Meta e painel do cliente', group: 'Marketing' },
  greenn: { label: 'Vendas da Greenn', group: 'Marketing' },
  automacoes: { label: 'Automações', group: 'Automação' },
  fluxos_whatsapp: { label: 'Fluxos de WhatsApp', group: 'Automação' },
  instagram: { label: 'Automação do Instagram', group: 'Automação' },
  google: { label: 'Google Agenda e Contatos', group: 'Integrações' },
} as const;
export type PlanModuleKey = keyof typeof PLAN_MODULES;
export const PLAN_MODULE_KEYS = Object.keys(PLAN_MODULES) as PlanModuleKey[];

/** Sem plano ou plano sem lista: tudo liberado. */
export function allowsModule(limits: PlanLimits | null, m: PlanModuleKey): boolean {
  return !limits || !Array.isArray(limits.modules) || limits.modules.includes(m);
}

/** Lista do que a empresa pode usar (null = tudo). */
export function enabledModules(limits: PlanLimits | null): PlanModuleKey[] | null {
  return !limits || !Array.isArray(limits.modules) ? null : PLAN_MODULE_KEYS.filter((k) => limits.modules!.includes(k));
}

export const LIMIT_LABELS: Record<Exclude<keyof PlanLimits, 'modules'>, string> = {
  max_users: 'Usuários',
  max_whatsapp: 'Números de WhatsApp',
  max_email_accounts: 'Contas de e-mail',
  max_automations: 'Automações ativas',
  max_forms: 'Formulários do CRM',
  custom_domain: 'Domínio próprio',
  api_access: 'API e integração com o n8n',
};

export type NumericLimit = 'max_users' | 'max_whatsapp' | 'max_email_accounts' | 'max_automations' | 'max_forms';
export type FeatureLimit = 'custom_domain' | 'api_access';

/** Empresa sem plano (uso interno, como a WTA) não tem limite. */
export function allows(limits: PlanLimits | null, feature: FeatureLimit): boolean {
  return limits === null || limits[feature] === true;
}

export function within(limits: PlanLimits | null, key: NumericLimit, wouldHave: number): boolean {
  if (limits === null) return true;
  const max = limits[key];
  return max === undefined || max === null || wouldHave <= max;
}
