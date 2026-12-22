// Formulários externos: lê o envio de qualquer ferramenta (formulário HTML, Elementor,
// WPForms, Contact Form 7, Typeform, Tally, Jotform…) e separa nome, e-mail, telefone,
// origem (UTMs) e as demais respostas, que vão para a nota.

export type FieldUse = 'nome' | 'sobrenome' | 'email' | 'telefone' | 'origem' | 'resposta' | 'ignorado';

export type FormExtract = {
  name: string | null;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  touch: { source: string | null; medium: string | null; campaign: string | null; term: string | null; content: string | null; landingPage: string | null; referrer: string | null };
  /** Perguntas e respostas que não são nome/e-mail/telefone/origem (na ordem recebida). */
  answers: { label: string; value: string }[];
  /** Todos os campos recebidos e como foram usados (para conferir o mapeamento na tela). */
  fields: { label: string; value: string; use?: FieldUse }[];
  /** Campo isca preenchido: robô de spam. */
  spam: boolean;
};

const MAX_FIELDS = 80;
const MAX_VALUE = 2000;

/** Chave comparável: sem acento, minúscula, só letras/números/_ */
export function formKey(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

// Campos técnicos das ferramentas: não vão para a nota.
const META = new Set([
  'form_id', 'form_name', 'formid', 'form', 'date', 'time', 'user_agent', 'remote_ip', 'ip', 'credit', 'submit', 'enviar', 'action',
  'g_recaptcha_response', 'recaptcha', 'h_captcha_response', 'cf_turnstile_response', 'token', 'nonce', 'post_id', 'queried_id',
  'referer_title', 'form_fields', 'event_id', 'event_type', 'created_at', 'createdat', 'response_id', 'respondent_id', 'submission_id',
  'form_response', 'definition', 'hidden', 'calculated', 'landed_at', 'submitted_at', 'redirect', 'redirect_url',
]);
// Campos isca (honeypot): pessoa não preenche; robô preenche.
const HONEYPOT = new Set(['gotcha', 'honeypot', 'hp', 'website_hp', 'bot_field', 'leave_blank', 'nao_preencha']);

const UTM: Record<string, keyof FormExtract['touch']> = {
  utm_source: 'source', utm_medium: 'medium', utm_campaign: 'campaign', utm_term: 'term', utm_content: 'content',
  origem: 'source', source: 'source', campanha: 'campaign', campaign: 'campaign',
  page_url: 'landingPage', pagina: 'landingPage', landing_page: 'landingPage', url: 'landingPage', referrer: 'referrer', referer: 'referrer',
  // Campos ocultos com nome em português (comuns no Elementor).
  fonte: 'source', midia: 'medium', meio: 'medium', medium: 'medium', conteudo: 'content', content: 'content', anuncio: 'content',
  termo: 'term', term: 'term', palavra_chave: 'term', url_da_pagina: 'landingPage', pagina_url: 'landingPage', endereco_da_pagina: 'landingPage',
};
const TRACKING = new Set(['fbclid', 'gclid', 'wbraid', 'gbraid', 'ttclid', 'msclkid', 'fbp', 'fbc', '_fbp', '_fbc',
  'facebook_browser_id', 'facebook_click_id', 'identificador_do_evento', 'id_do_evento', 'evento_id', 'client_user_agent', 'user_agent', 'ip_do_cliente']);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const isName = (k: string) => /^(nome|name|full_?name|nome_?completo|seu_?nome|your_?name|qual_?(e_)?(o_)?seu_?nome|nome_e_sobrenome|contact_?name)$/.test(k);
const isFirst = (k: string) => /^(primeiro_?nome|first_?name|fname|given_?name)$/.test(k);
const isLast = (k: string) => /^(sobrenome|ultimo_?nome|last_?name|lname|family_?name|surname)$/.test(k);
const isEmail = (k: string) => /(^|_)e_?mail($|_)|email/.test(k);
const isPhone = (k: string) => /(phone|telefone|celular|whats|fone|mobile|^tel$|^tel_|contato_?telefonico|numero_?de_?contato)/.test(k);

/** Texto de um valor simples (número, booleano, lista de textos). */
function text(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return v.trim() || null;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v) && v.every((x) => x === null || ['string', 'number', 'boolean'].includes(typeof x))) {
    const s = v.filter((x) => x !== null && x !== '').map(String).join(', ');
    return s || null;
  }
  return null;
}

/** Valor de uma resposta em formato de objeto (Typeform, Tally): o primeiro que tiver texto. */
function answerValue(o: Record<string, unknown>): string | null {
  // Tally: escolha por identificador com a lista de opções.
  if (Array.isArray(o.value) && Array.isArray(o.options)) {
    const opts = new Map((o.options as { id?: string; text?: string }[]).map((x) => [x.id, x.text]));
    return text((o.value as string[]).map((id) => opts.get(id) ?? id));
  }
  for (const k of ['value', 'answer', 'text', 'email', 'phone_number', 'number', 'date', 'url', 'boolean', 'raw_value']) {
    const t = text(o[k]);
    if (t) return t;
  }
  const choice = o.choice as Record<string, unknown> | undefined;
  if (choice && text(choice.label)) return text(choice.label);
  const choices = o.choices as Record<string, unknown> | undefined;
  if (choices && Array.isArray(choices.labels)) return text(choices.labels);
  return null;
}

/** Junta os pares pergunta → resposta de qualquer formato conhecido. */
function collect(body: unknown): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  const push = (label: string, value: string | null) => {
    if (!value || !label.trim() || out.length >= MAX_FIELDS) return;
    out.push({ label: label.trim().slice(0, 200), value: value.slice(0, MAX_VALUE) });
  };
  if (!body || typeof body !== 'object') return out;
  const b = body as Record<string, unknown>;

  // WTA Forms: answers_list (pergunta → resposta já formatada), contato, origem e situação da resposta.
  if (Array.isArray(b.answers_list) && 'response_id' in b) {
    push('name', text(b.name));
    push('email', text(b.email));
    push('phone', text(b.phone_e164) ?? text(b.phone));
    for (const a of b.answers_list as Record<string, unknown>[]) {
      if (!a || typeof a !== 'object') continue;
      // Pergunta de contato (valor em objeto): nome, e-mail e WhatsApp já vieram acima.
      if (a.value && typeof a.value === 'object' && !Array.isArray(a.value)) continue;
      const answer = text(a.answer) ?? text(a.value);
      const extra = text(a.extra);
      push(String(a.question ?? a.key ?? 'Resposta'), answer && extra ? `${answer} — ${extra}` : answer ?? extra);
    }
    push('Estado', text(b.state));
    for (const [k, v] of Object.entries((b.tracking ?? {}) as Record<string, unknown>)) push(k, text(v));
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) if (!out.some((o) => o.label === k)) push(k, text(b[k]));
    push('Classificação', text(b.classification));
    if (typeof b.score === 'number' && b.score) push('Pontuação', String(b.score));
    if (b.completed || b.is_qualified) push('Lead qualificado', b.is_qualified ? 'Sim' : 'Não');
    if (b.scheduled || b.meeting) {
      const mt = (b.meeting ?? {}) as Record<string, unknown>;
      push('Reunião agendada', text(mt.start_time) ?? text(mt.start) ?? text(mt.when) ?? 'Sim');
    }
    push('Situação', b.completed ? 'Concluiu o formulário'
      : b.event === 'lead.abandoned' ? `Parou de responder${text(b.last_question) ? ` (última pergunta: ${text(b.last_question)})` : ''}`
      : `Respondendo${text(b.last_question) ? ` (última pergunta: ${text(b.last_question)})` : ''}`);
    return out;
  }

  // Typeform: form_response.answers + definition.fields (títulos das perguntas) + hidden (UTMs).
  const fr = b.form_response as Record<string, unknown> | undefined;
  if (fr && Array.isArray(fr.answers)) {
    const defs = new Map(((fr.definition as { fields?: { id: string; title?: string; ref?: string }[] } | undefined)?.fields ?? []).map((d) => [d.id, d]));
    for (const a of fr.answers as Record<string, unknown>[]) {
      const field = (a.field ?? {}) as { id?: string; ref?: string; type?: string };
      const def = field.id ? defs.get(field.id) : undefined;
      const label = def?.title || field.ref || field.type || 'Resposta';
      // Tipo do campo ajuda a reconhecer e-mail e telefone mesmo com o título livre.
      const t = answerValue(a);
      push(a.type === 'email' ? `email (${label})` : a.type === 'phone_number' ? `telefone (${label})` : label, t);
    }
    for (const [k, v] of Object.entries((fr.hidden ?? {}) as Record<string, unknown>)) push(k, text(v));
    return out;
  }

  // Tally e parecidos: data.fields = [{ label, value }].
  const data = b.data as Record<string, unknown> | undefined;
  const list = Array.isArray(data?.fields) ? data!.fields as Record<string, unknown>[] : Array.isArray(b.fields) ? b.fields as Record<string, unknown>[] : null;
  if (list && list.every((x) => x && typeof x === 'object')) {
    for (const x of list) push(String(x.label ?? x.title ?? x.name ?? x.key ?? ''), answerValue(x));
    return out;
  }

  // Elementor (dados avançados): fields[id][title] / fields[id][value] (formulário) ou fields: { id: { title, value } } (JSON).
  const grouped = new Map<string, { title?: string; value?: string }>();
  for (const [k, v] of Object.entries(b)) {
    const m = /^fields\[([^\]]+)\]\[(title|value|raw_value)\]$/.exec(k);
    if (!m) continue;
    const g = grouped.get(m[1]!) ?? {};
    if (m[2] === 'title') g.title = text(v) ?? undefined;
    else if (m[2] === 'value' || !g.value) g.value = text(v) ?? undefined;
    grouped.set(m[1]!, g);
  }
  if (b.fields && typeof b.fields === 'object' && !Array.isArray(b.fields)) {
    for (const [id, v] of Object.entries(b.fields as Record<string, unknown>)) {
      if (v && typeof v === 'object') grouped.set(id, { title: text((v as Record<string, unknown>).title) ?? undefined, value: answerValue(v as Record<string, unknown>) ?? undefined });
    }
  }
  for (const [id, g] of grouped) push(g.title || id, g.value ?? null);
  // Elementor (JSON): meta.page_url = página onde o formulário foi enviado.
  const meta = b.meta as Record<string, { value?: unknown }> | undefined;
  if (meta && typeof meta === 'object') push('page_url', text(meta.page_url?.value));
  // Elementor (formulário enviado como campos de formulário): meta[page_url][value].
  if (typeof b['meta[page_url][value]'] === 'string') push('page_url', text(b['meta[page_url][value]']));

  // Demais campos simples (formulário HTML, Contact Form 7, WPForms, Elementor simples, JSON plano), um nível dentro de objetos.
  const walk = (o: Record<string, unknown>, prefix: string, depth: number) => {
    for (const [k, v] of Object.entries(o)) {
      if (!prefix && (/^(fields|meta|form)(\[|$)/.test(k))) continue;
      const t = text(v);
      if (t !== null) push(prefix ? `${prefix} ${k}` : k, t);
      else if (v && typeof v === 'object' && !Array.isArray(v) && depth < 2) walk(v as Record<string, unknown>, prefix ? `${prefix} ${k}` : k, depth + 1);
    }
  };
  walk(b, '', 0);
  return out;
}

/** Separa os dados do lead do envio do formulário. */
export function extractLeadForm(body: unknown, query: Record<string, unknown> = {}): FormExtract {
  const fields: FormExtract['fields'] = collect({ ...query, ...(body && typeof body === 'object' && !Array.isArray(body) ? body as object : {}) });
  const r: FormExtract = {
    name: null, firstName: null, lastName: null, email: null, phone: null,
    touch: { source: null, medium: null, campaign: null, term: null, content: null, landingPage: null, referrer: null },
    answers: [], fields, spam: false,
  };
  for (const f of fields) {
    const k = formKey(f.label);
    const v = f.value.trim();
    f.use = 'ignorado';
    if (HONEYPOT.has(k)) { if (v) r.spam = true; continue; }
    if (META.has(k) || k.startsWith('_wpcf7') || k.startsWith('wpcf7') || k.startsWith('wpforms_') || TRACKING.has(k)) continue;
    const utm = UTM[k];
    if (utm) { if (!r.touch[utm]) { r.touch[utm] = v.slice(0, utm === 'landingPage' || utm === 'referrer' ? 2000 : 200); f.use = 'origem'; } continue; }
    if (!r.email && (isEmail(k) || k.startsWith('email')) && EMAIL_RE.test(v)) { r.email = v.slice(0, 254); f.use = 'email'; continue; }
    if (!r.phone && isPhone(k) && v.replace(/\D/g, '').length >= 8) { r.phone = v.slice(0, 40); f.use = 'telefone'; continue; }
    if (!r.firstName && isFirst(k)) { r.firstName = v.slice(0, 120); f.use = 'nome'; continue; }
    if (!r.lastName && isLast(k)) { r.lastName = v.slice(0, 120); f.use = 'sobrenome'; continue; }
    if (!r.name && isName(k)) { r.name = v.slice(0, 240); f.use = 'nome'; continue; }
    f.use = 'resposta';
    r.answers.push({ label: f.label, value: v });
  }
  const take = (i: number, use: FieldUse) => {
    const a = r.answers.splice(i, 1)[0]!;
    const fld = fields.find((x) => x.label === a.label && x.use === 'resposta');
    if (fld) fld.use = use;
    return a.value;
  };
  // Sem campo de e-mail com nome conhecido: o primeiro valor com cara de e-mail.
  if (!r.email) {
    const i = r.answers.findIndex((a) => EMAIL_RE.test(a.value));
    if (i >= 0) r.email = take(i, 'email').slice(0, 254);
  }
  // Sem nome reconhecido: o primeiro campo cujo nome tenha "nome" (e não seja de empresa).
  if (!r.name && !r.firstName) {
    const i = r.answers.findIndex((a) => { const k = formKey(a.label); return /nome|name|chamar|chamo/.test(k) && !/empresa|company|sobre|last|usuario|user/.test(k); });
    if (i >= 0) r.name = take(i, 'nome').slice(0, 240);
  }
  return r;
}

/**
 * Identificador da resposta, quando o formulário manda vários avisos da mesma pessoa
 * (WTA Forms: um a cada pergunta, com response_id). Os avisos seguintes atualizam o mesmo
 * contato, negócio e nota.
 */
export function leadFormResponseKey(body: unknown, query: Record<string, unknown> = {}): string | null {
  const b = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const data = (b.data && typeof b.data === 'object' ? b.data : {}) as Record<string, unknown>;
  const fr = (b.form_response && typeof b.form_response === 'object' ? b.form_response : {}) as Record<string, unknown>;
  for (const v of [b.response_id, b.responseId, b.submission_id, b.submissionId, b.entry_id, b.entryId,
    data.responseId, data.response_id, data.submissionId, fr.token, query.response_id, query.responseId]) {
    const t = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : '';
    if (t && t.length <= 200) return t;
  }
  return null;
}

/** Nota com as respostas do formulário. */
export function leadFormNote(formName: string, x: FormExtract): string {
  const lines = [`Formulário "${formName}"`];
  if (x.answers.length) {
    lines.push('', 'Respostas');
    for (const a of x.answers) lines.push(`• ${a.label}: ${a.value}`);
  }
  const t = x.touch;
  const from = [
    t.source || t.medium ? `• Origem: ${[sourceName(t.source), mediumName(t.medium)].filter(Boolean).join(' · ')}` : null,
    t.campaign ? `• Campanha: ${t.campaign}` : null,
    t.content ? `• Anúncio: ${t.content}` : null,
    t.term ? `• Palavra-chave: ${t.term}` : null,
    t.landingPage ? `• Página: ${shortUrl(t.landingPage)}` : null,
  ].filter((l): l is string => !!l);
  if (from.length) lines.push('', 'De onde veio', ...from);
  return lines.join('\n').slice(0, 10000);
}

const SOURCES: Record<string, string> = {
  facebook: 'Facebook', fb: 'Facebook', meta: 'Meta (Facebook/Instagram)', instagram: 'Instagram', ig: 'Instagram', google: 'Google',
  youtube: 'YouTube', tiktok: 'TikTok', whatsapp: 'WhatsApp', linkedin: 'LinkedIn', email: 'E-mail', bing: 'Bing', kwai: 'Kwai',
};
const MEDIUMS: Record<string, string> = {
  paid: 'anúncio pago', cpc: 'anúncio pago', ppc: 'anúncio pago', paid_social: 'anúncio pago', paidsocial: 'anúncio pago', ads: 'anúncio pago', pago: 'anúncio pago',
  organic: 'orgânico', organico: 'orgânico', social: 'rede social', email: 'e-mail', referral: 'indicação de site', bio: 'link da bio', stories: 'stories',
};
const sourceName = (s: string | null) => (s ? SOURCES[formKey(s)] ?? s : null);
const mediumName = (s: string | null) => (s ? MEDIUMS[formKey(s)] ?? s : null);
/** Endereço sem "https://" nem parâmetros (lp.site.com.br/matriculas-2027). */
function shortUrl(u: string): string {
  try { const x = new URL(u); return `${x.host}${x.pathname.replace(/\/$/, '')}`; } catch { return u.slice(0, 200); }
}

/**
 * Ajusta o texto da resposta para o tipo do campo: opção pelo nome (sem acento/maiúscula),
 * data dd/mm/aaaa, número e valor em reais com vírgula. O resto segue como veio.
 */
export function coerceAnswer(def: { type: string; options: { value: string; label: string }[] }, v: string): unknown {
  const s = v.trim();
  const opt = (t: string) => def.options.find((o) => formKey(o.label) === formKey(t) || formKey(o.value) === formKey(t))?.value ?? t;
  switch (def.type) {
    case 'select': return opt(s);
    case 'multi_select': return s.split(/[;,]/).map((x) => x.trim()).filter(Boolean).map(opt);
    case 'date': {
      const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
      return m ? `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}` : s.slice(0, 10);
    }
    case 'number': return s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
    case 'currency': {
      const n = Number(s.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      return Number.isFinite(n) ? Math.round(n * 100) : s;
    }
    default: return s;
  }
}
