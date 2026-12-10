// @ts-nocheck
/*
 * Modelos do WTA Forms (server/templates.js), portados sem mudança: "Consultoria de
 * Consórcio" (Servocar), formulário em branco e valores padrão de tema, rastreamento e
 * configurações. migrateConfig/migrateConfigState são os ajustes únicos do WTA Forms,
 * mantidos para os testes portados continuarem iguais.
 */
/* Modelos de formulário. "consorcio" segue o documento da Servocar (dez/2026). */
const opt = (id, label, points = 0, value) => ({ id, label, points, value: value === undefined ? '' : value });

const defaultTheme = () => ({
  preset: 'midnight',
  primary: '#C9A45C',
  background: '#0E1116',
  surface: 'rgba(255,255,255,0.06)',
  text: '#F4F1EA',
  muted: 'rgba(244,241,234,0.62)',
  font: 'Plus Jakarta Sans',
  headingFont: 'Fraunces',
  radius: 14,
  bgImage: '',
  bgOverlay: 0.72,
  bgBlur: 0,
  logo: '',
  align: 'left'
});

const defaultTracking = () => ({
  metaPixelId: '', metaCapiToken: '', metaTestCode: '',
  gtmId: '', ga4Id: '', tiktokPixelId: '', googleAdsId: '', googleAdsLeadLabel: '',
  events: { lead: 'Lead', qualified: 'LeadQualificado', complete: 'CompleteRegistration', schedule: 'Schedule', start: '' },
  customHead: ''
});

const defaultSettings = () => ({
  progress: 'steps', // steps | bar | none
  progressLabel: 'Etapa {x} de {n}',
  autoAdvance: true,
  allowBack: true,
  resume: true,
  keyboardHints: true,
  closed: false,
  closedMessage: 'Este formulário não está recebendo respostas no momento.',
  requiredMessage: 'Responda para continuar',
  nextLabel: 'Continuar',
  submitLabel: 'Enviar'
});

const stateQuestion = () => ({
  id: 'q_estado', key: 'estado', type: 'state', required: true, abroad: true,
  title: 'Em qual estado você mora?', description: '',
  logic: { showIf: null, jumps: [] }
});

function consorcio() {
  return {
    version: 1,
    settings: defaultSettings(),
    theme: defaultTheme(),
    seo: {
      title: 'Sua estratégia patrimonial com consórcio — Rhus dos consórcios',
      description: 'Responda em 2 minutos e agende uma conversa individual com o Rhus.',
      image: ''
    },
    welcome: {
      enabled: true,
      eyebrow: 'Consultoria individual gratuita',
      title: 'Sua estratégia personalizada para construir patrimônio com consórcio',
      text: 'Responda em 2 minutos e agende uma conversa individual com o Rhus. Você sai com um plano feito para o seu momento: **quanto investir, em quanto tempo e como transformar isso em patrimônio, renda ou capital** — com base nos seus objetivos.',
      note: 'Destinado a quem pode investir a partir de R$1.000 por mês ou tem uma reserva guardada.',
      image: '',
      proof: {
        enabled: true,
        image: '',
        title: '36 anos de mercado',
        text: 'Sua estratégia será desenvolvida e implementada por uma empresa familiar com 36 anos de atuação na área de consórcios, com diversos reconhecimentos nacionais e internacionais.'
      },
      buttonLabel: 'Montar minha estratégia patrimonial',
      timeEstimate: 'Leva 2 minutos'
    },
    questions: [
      {
        id: 'q_contato', key: 'contato', type: 'contact', required: true,
        title: 'Para começar, como podemos falar com você?',
        description: 'Seu WhatsApp é usado só para enviar sua estratégia e confirmar a consultoria.',
        fields: [
          { key: 'nome', type: 'name', label: 'Nome completo', placeholder: 'Seu nome e sobrenome', required: true, requireFull: true },
          { key: 'whatsapp', type: 'phone', label: 'WhatsApp com DDD', placeholder: '(00) 00000-0000', required: true }
        ],
        buttonLabel: 'Continuar',
        logic: { showIf: null, jumps: [] }
      },
      {
        id: 'q_objetivo', key: 'objetivo', type: 'single', required: true,
        title: 'Qual é o seu principal objetivo?', description: '',
        options: [
          opt('o_casa', 'Comprar meu imóvel e sair do aluguel', 10),
          opt('o_renda', 'Ter renda de aluguel / me aposentar com imóveis', 10),
          opt('o_multiplicar', 'Multiplicar o patrimônio que eu já possuo', 10),
          opt('o_capital', 'Ter uma estratégia para investir um capital que está parado', 10),
          opt('o_levantar', 'Levantar capital com os imóveis que já possuo', 10)
        ], logic: { showIf: null, jumps: [] }
      },
      {
        id: 'q_prazo', key: 'prazo', type: 'single', required: true,
        title: 'Em quanto tempo pretende começar?', description: '',
        options: [
          opt('p_agora', 'Agora / nos próximos 30 dias', 30),
          opt('p_1a3', 'De 1 a 3 meses', 20),
          opt('p_3a12', 'De 3 a 12 meses', 10),
          opt('p_pesquisando', 'Estou apenas pesquisando', 0)
        ], logic: { showIf: null, jumps: [] }
      },
      {
        id: 'q_patrimonio', key: 'patrimonio', type: 'single', required: true,
        title: 'Qual valor de patrimônio você quer construir?', description: '',
        options: [
          opt('v_300', 'Até R$300 mil', 5, 300000),
          opt('v_500', 'R$300 mil a R$500 mil', 10, 500000),
          opt('v_1m', 'R$500 mil a R$1 milhão', 15, 1000000),
          opt('v_mais', 'Acima de R$1 milhão', 20, 1000001)
        ], logic: { showIf: null, jumps: [] }
      },
      {
        id: 'q_parcela', key: 'parcela', type: 'single', required: true,
        title: 'Qual parcela mensal caberia no seu planejamento?', description: '',
        options: [
          opt('pa_1', 'Até R$1.000', 0, 0),
          opt('pa_2', 'R$1.000 a R$2.000', 10, 1000),
          opt('pa_4', 'R$2.000 a R$4.000', 20, 2000),
          opt('pa_7', 'R$4.000 a R$7.000', 30, 4000),
          opt('pa_mais', 'Acima de R$7.000', 40, 7000)
        ], logic: { showIf: null, jumps: [] }
      },
      {
        id: 'q_reserva', key: 'reserva', type: 'single', required: true,
        title: 'Você tem algum valor guardado que poderia usar para acelerar seu plano?',
        description: 'Sua reserva pode ser utilizada em diversas vertentes, irei te mostrar em nossa consultoria.',
        options: [
          opt('r_nao', 'Não tenho', 0, 0),
          opt('r_50', 'Até R$50 mil', 5, 1),
          opt('r_100', 'R$50 mil a R$100 mil', 15, 50000),
          opt('r_300', 'R$100 mil a R$300 mil', 25, 100000),
          opt('r_mais', 'Acima de R$300 mil', 35, 300000)
        ], logic: { showIf: null, jumps: [] }
      },
      {
        id: 'q_consorcio', key: 'ja_teve_consorcio', type: 'single', required: true,
        title: 'Você já teve consórcio?', description: '',
        options: [
          opt('c_nunca', 'Nunca tive', 5),
          opt('c_ativas', 'Tenho cotas ativas e desejo que me ajude a desenvolver uma estratégia para elas', 10),
          opt('c_fim', 'Já tive e fui até o fim', 10),
          opt('c_desisti', 'Já tive e desisti', 0)
        ], logic: { showIf: null, jumps: [] }
      },
      stateQuestion(),
      {
        id: 'q_decisor', key: 'quem_decide', type: 'single', required: true,
        title: 'Quem decide junto com você?', description: '',
        options: [
          opt('d_sozinho', 'Decido sozinho(a)', 10),
          opt('d_conjuge', 'Com meu cônjuge', 5),
          opt('d_socio', 'Com sócio ou família', 5)
        ],
        extra: {
          enabled: true, required: false,
          label: 'Em uma frase: o que você quer ter conquistado daqui a 5 anos?',
          placeholder: 'Qual seria seu maior objetivo financeiro e/ou de vida?'
        },
        logic: { showIf: null, jumps: [] }
      }
    ],
    scoring: {
      enabled: true,
      classes: [
        { label: 'Quente', min: 100, color: '#E5484D' },
        { label: 'Morno', min: 60, color: '#F5A524' },
        { label: 'Frio', min: 0, color: '#3E8BFF' }
      ]
    },
    qualification: {
      enabled: true,
      timing: 'complete',
      rule: {
        op: 'and',
        items: [
          { op: 'or', items: [
            { q: 'q_parcela', cmp: 'in', value: ['pa_2', 'pa_4', 'pa_7', 'pa_mais'] },
            { q: 'q_reserva', cmp: 'in', value: ['r_100', 'r_300', 'r_mais'] }
          ] },
          { q: 'q_prazo', cmp: 'not_in', value: ['p_pesquisando'] }
        ]
      }
    },
    endings: [
      {
        id: 'e_agenda', name: 'Agendamento (qualificado)', type: 'calendar',
        when: { op: 'and', items: [{ q: '@qualified', cmp: 'eq', value: true }] },
        title: 'Escolha o melhor horário para a sua estratégia personalizada',
        text: '{{primeiro_nome}}, seu perfil é ideal para a consultoria. Escolha abaixo o dia e o horário.',
        calendar: { provider: 'calendly', url: '', height: 700, showDoneButton: false },
        notices: [
          { when: { op: 'and', items: [{ q: 'q_decisor', cmp: 'in', value: ['d_conjuge', 'd_socio'] }] }, text: 'Traga quem decide com você para a reunião.' }
        ],
        confirmation: {
          title: 'Reunião confirmada! 🎉',
          text: 'Assista ao vídeo rápido abaixo: explico o que vai acontecer na reunião e o que levar (valores em mente e quem decide junto).',
          videoUrl: '',
          notice: 'Você vai receber uma confirmação no WhatsApp.',
          buttons: []
        },
        redirect: { url: '', delay: 0, passParams: true },
        buttons: []
      },
      {
        id: 'e_obrigado', name: 'Não qualificado', type: 'message', when: null,
        title: 'Obrigado pelas respostas, {{primeiro_nome}}!',
        text: 'Recebemos suas informações. Enquanto isso, escolha o melhor próximo passo para você:',
        buttons: [
          { label: 'Entrar na lista do webinário', url: '' },
          { label: 'Conhecer o Riqueza a Dois', url: '' },
          { label: 'Receber conteúdo gratuito', url: '' }
        ],
        notices: [],
        redirect: { url: '', delay: 0, passParams: true },
        calendar: { provider: 'calendly', url: '', height: 700 },
        confirmation: { title: '', text: '', videoUrl: '', notice: '', buttons: [] }
      }
    ],
    tracking: defaultTracking(),
    integrations: { webhooks: [], calendlyToken: '', abandonMinutes: 20 },
    hiddenFields: []
  };
}

function blank() {
  return {
    version: 1,
    settings: defaultSettings(),
    theme: defaultTheme(),
    seo: { title: '', description: '', image: '' },
    welcome: { enabled: true, eyebrow: '', title: 'Bem-vindo(a)!', text: 'Responda algumas perguntas rápidas.', note: '', image: '', proof: { enabled: false, image: '', title: '', text: '' }, buttonLabel: 'Começar', timeEstimate: 'Leva 1 minuto' },
    questions: [
      { id: 'q_1', key: 'pergunta_1', type: 'single', required: true, title: 'Sua primeira pergunta', description: '', options: [opt('a', 'Opção A', 0), opt('b', 'Opção B', 0)], logic: { showIf: null, jumps: [] } },
      { id: 'q_contato', key: 'contato', type: 'contact', required: true, title: 'Para onde enviamos o resultado?', description: '', buttonLabel: 'Continuar',
        fields: [
          { key: 'nome', type: 'name', label: 'Nome completo', placeholder: 'Seu nome', required: true },
          { key: 'whatsapp', type: 'phone', label: 'WhatsApp com DDD', placeholder: '(00) 00000-0000', required: true },
          { key: 'email', type: 'email', label: 'E-mail', placeholder: 'voce@email.com', required: false }
        ], logic: { showIf: null, jumps: [] } }
    ],
    scoring: { enabled: false, classes: [] },
    qualification: { enabled: false, rule: { op: 'and', items: [] } },
    endings: [
      { id: 'e_fim', name: 'Tela final', type: 'message', when: null, title: 'Obrigado, {{primeiro_nome}}!', text: 'Recebemos suas respostas.', buttons: [], notices: [],
        redirect: { url: '', delay: 0, passParams: true }, calendar: { provider: 'calendly', url: '', height: 700 }, confirmation: { title: '', text: '', videoUrl: '', notice: '', buttons: [] } }
    ],
    tracking: defaultTracking(),
    integrations: { webhooks: [], calendlyToken: '', abandonMinutes: 20 },
    hiddenFields: []
  };
}

/**
 * Ajustes únicos em formulários já existentes (rodam uma vez no início do servidor).
 * 2026-12-10: contato (nome + WhatsApp) passa a ser a 1ª pergunta do modelo da Servocar,
 * sem e-mail; webhooks que recebiam lead.created passam a receber lead.updated.
 */
function migrateConfig(cfg, formId) {
  if (!cfg || !Array.isArray(cfg.questions)) return cfg;
  for (const w of ((cfg.integrations || {}).webhooks || [])) {
    if (Array.isArray(w.events) && w.events.includes('lead.created') && !w.events.includes('lead.updated')) w.events.push('lead.updated');
  }
  if (formId === 'f_consorcio') {
    const i = cfg.questions.findIndex((q) => q.id === 'q_contato');
    if (i > 0) {
      const [c] = cfg.questions.splice(i, 1);
      c.fields = (c.fields || []).filter((f) => f.type === 'name' || f.type === 'phone');
      if (c.title === 'Coloque seus dados para agendar a consultoria') {
        c.title = 'Para começar, como podemos falar com você?';
        c.description = c.description || 'Seu WhatsApp é usado só para enviar sua estratégia e confirmar a consultoria.';
      }
      cfg.questions.unshift(c);
    }
    if (cfg.qualification && !cfg.qualification.timing) cfg.qualification.timing = 'complete';
  }
  return cfg;
}

/** 2026-12-10 (b): estado volta como pergunta própria, perto do fim (antes de "Quem decide") */
function migrateConfigState(cfg, formId) {
  if (!cfg || !Array.isArray(cfg.questions) || formId !== 'f_consorcio') return cfg;
  const hasState = cfg.questions.some((q) => q.type === 'state' || (q.type === 'contact' && (q.fields || []).some((f) => f.type === 'state')));
  if (hasState) return cfg;
  const at = cfg.questions.findIndex((q) => q.id === 'q_decisor');
  cfg.questions.splice(at >= 0 ? at : cfg.questions.length, 0, stateQuestion());
  return cfg;
}

export { migrateConfig, migrateConfigState, consorcio, blank, defaultTheme, defaultTracking, defaultSettings };
