// Planos e assinatura: rótulos comuns às telas da empresa e da plataforma.

export const SUB_STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'neutral' | 'info' }> = {
  trial: { label: 'Em teste', tone: 'info' },
  active: { label: 'Ativa', tone: 'ok' },
  past_due: { label: 'Pagamento pendente', tone: 'warn' },
  canceled: { label: 'Cancelada', tone: 'warn' },
  expired: { label: 'Vencida', tone: 'bad' },
  inactive: { label: 'Inativa', tone: 'bad' },
};

export const PERIODS: Record<string, string> = {
  monthly: 'Mensal', quarterly: 'Trimestral', yearly: 'Anual', one_time: 'Pagamento único',
};

/** Limites do plano. Número vazio = sem limite; booleano = recurso incluído ou não. */
export const LIMITS: { key: string; label: string; kind: 'number' | 'bool' }[] = [
  { key: 'max_users', label: 'Usuários', kind: 'number' },
  { key: 'max_whatsapp', label: 'Números de WhatsApp', kind: 'number' },
  { key: 'max_email_accounts', label: 'Contas de e-mail', kind: 'number' },
  { key: 'max_automations', label: 'Automações ativas', kind: 'number' },
  { key: 'max_forms', label: 'Formulários do CRM', kind: 'number' },
  { key: 'custom_domain', label: 'Domínio próprio', kind: 'bool' },
  { key: 'api_access', label: 'API e webhooks (n8n)', kind: 'bool' },
];

/** Funções que cada plano pode liberar (iguais às da API). */
export const MODULES: { key: string; label: string; group: string }[] = [
  { key: 'conversas', label: 'Conversas (caixa de entrada)', group: 'Atendimento' },
  { key: 'agenda', label: 'Agenda e tarefas', group: 'Atendimento' },
  { key: 'leads', label: 'Leads (entradas a qualificar)', group: 'Vendas' },
  { key: 'pos_venda', label: 'Pós-venda', group: 'Vendas' },
  { key: 'distribuicao', label: 'Distribuição automática de leads', group: 'Vendas' },
  { key: 'organizacoes', label: 'Organizações (empresas dos contatos)', group: 'Clientes' },
  { key: 'campanhas', label: 'Campanhas em massa (WhatsApp e e-mail)', group: 'Marketing' },
  { key: 'voz', label: 'Ligações automáticas (torpedo de voz)', group: 'Marketing' },
  { key: 'formularios', label: 'Formulários com link próprio', group: 'Marketing' },
  { key: 'formularios_site', label: 'Formulários do site (Elementor e outros)', group: 'Marketing' },
  { key: 'webinarios', label: 'Webinários', group: 'Marketing' },
  { key: 'meta_ads', label: 'Painéis de anúncios da Meta e painel do cliente', group: 'Marketing' },
  { key: 'greenn', label: 'Vendas da Greenn', group: 'Marketing' },
  { key: 'automacoes', label: 'Automações', group: 'Automação' },
  { key: 'fluxos_whatsapp', label: 'Fluxos de WhatsApp', group: 'Automação' },
  { key: 'instagram', label: 'Automação do Instagram', group: 'Automação' },
  { key: 'google', label: 'Google Agenda e Contatos', group: 'Integrações' },
];

/** Pontos de partida para montar um plano (dá para ajustar depois). */
export const MODULE_PRESETS: { label: string; modules: string[] | null }[] = [
  { label: 'Básico', modules: ['conversas', 'agenda', 'leads'] },
  { label: 'Profissional', modules: ['conversas', 'agenda', 'leads', 'pos_venda', 'distribuicao', 'organizacoes', 'campanhas', 'formularios', 'formularios_site', 'automacoes', 'meta_ads'] },
  { label: 'Premium (tudo)', modules: null },
];

export function limitText(value: unknown): string {
  if (value === null || value === undefined) return 'Sem limite';
  if (value === true) return 'Incluído';
  if (value === false) return 'Não incluído';
  return String(value);
}

export function money(cents: number, currency = 'BRL'): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency });
}

export function dateBR(v: string | null | undefined): string {
  return v ? new Date(v).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';
}
