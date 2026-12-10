/*
 * Motor do formulário — mesma lógica no navegador e no servidor.
 * Navegação condicional, pontuação, qualificação, escolha da tela final,
 * extração de contato e montagem do payload para CRM/webhooks.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./br.cjs'));
  else root.FormEngine = factory(root.BR);
})(typeof self !== 'undefined' ? self : this, function (BR) {
  /* Tipos de pergunta */
  const TYPES = {
    single:    { label: 'Escolha única',      group: 'choice', auto: true },
    multiple:  { label: 'Múltipla escolha',   group: 'choice' },
    yesno:     { label: 'Sim / Não',          group: 'choice', auto: true },
    dropdown:  { label: 'Lista suspensa',     group: 'choice', auto: true },
    state:     { label: 'Estado (UF)',        group: 'state',  auto: true },
    contact:   { label: 'Dados de contato',   group: 'contact' },
    name:      { label: 'Nome',               group: 'text' },
    phone:     { label: 'WhatsApp / Telefone', group: 'text' },
    email:     { label: 'E-mail',             group: 'text' },
    text:      { label: 'Texto curto',        group: 'text' },
    textarea:  { label: 'Texto longo',        group: 'text' },
    number:    { label: 'Número',             group: 'number' },
    money:     { label: 'Valor em R$',        group: 'number' },
    rating:    { label: 'Avaliação (estrelas)', group: 'number', auto: true },
    nps:       { label: 'NPS (0 a 10)',       group: 'number', auto: true },
    date:      { label: 'Data',               group: 'text' },
    cpf:       { label: 'CPF',                group: 'text' },
    cep:       { label: 'CEP (busca endereço)', group: 'text' },
    statement: { label: 'Mensagem / Explicação', group: 'none' }
  };
  const CHOICE_TYPES = ['single', 'multiple', 'yesno', 'dropdown'];
  const hasOptions = (q) => q && CHOICE_TYPES.includes(q.type);

  const isAnswered = (v) => {
    if (v == null) return false;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'object') return Object.values(v).some((x) => x != null && String(x).trim() !== '');
    return String(v).trim() !== '';
  };

  const qmapOf = (config) => {
    const m = {};
    for (const q of config.questions || []) m[q.id] = q;
    return m;
  };

  function toNum(x) {
    if (typeof x === 'number') return x;
    if (x == null || x === '') return NaN;
    const s = String(x).trim();
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    return Number(s.replace(/[^\d,-]/g, '').replace(',', '.'));
  }

  function rawValue(cond, ctx) {
    if (cond.q === '@score') return ctx.score;
    if (cond.q === '@qualified') return !!ctx.qualified;
    let v = ctx.answers[cond.q];
    if (cond.field && v && typeof v === 'object' && !Array.isArray(v)) v = v[cond.field];
    if (v && typeof v === 'object' && !Array.isArray(v) && 'number' in v) v = v.number; // telefone
    return v;
  }

  function numericValue(cond, raw, ctx) {
    const q = ctx.qmap[cond.q];
    if (q && hasOptions(q)) {
      const ids = Array.isArray(raw) ? raw : [raw];
      const nums = ids.map((id) => {
        const o = (q.options || []).find((o) => o.id === id);
        return o ? toNum(o.value) : NaN;
      }).filter((n) => !isNaN(n));
      return nums.length ? Math.max(...nums) : NaN;
    }
    return toNum(raw);
  }

  function evalCondition(c, ctx) {
    if (!c) return true;
    if (Array.isArray(c.items)) {
      const items = c.items.filter(Boolean);
      if (!items.length) return true;
      return c.op === 'or' ? items.some((i) => evalCondition(i, ctx)) : items.every((i) => evalCondition(i, ctx));
    }
    if (!c.q) return true;
    const raw = rawValue(c, ctx);
    const answered = typeof raw === 'boolean' ? true : isAnswered(raw);
    switch (c.cmp) {
      case 'answered': return answered;
      case 'not_answered': return !answered;
      case 'in':
      case 'not_in': {
        const list = (Array.isArray(c.value) ? c.value : [c.value]).map((x) => String(x).toLowerCase());
        const vals = (Array.isArray(raw) ? raw : raw == null ? [] : [raw]).map((x) => String(x).toLowerCase());
        const hit = vals.some((v) => list.includes(v));
        return c.cmp === 'in' ? hit : answered && !hit;
      }
      case 'eq':
      case 'neq': {
        let eq;
        if (typeof raw === 'boolean') eq = raw === (c.value === true || c.value === 'true' || c.value === 'sim');
        else eq = String(raw == null ? '' : raw).trim().toLowerCase() === String(c.value == null ? '' : c.value).trim().toLowerCase();
        return c.cmp === 'eq' ? eq : answered && !eq;
      }
      case 'contains':
        return String(Array.isArray(raw) ? raw.join(' ') : raw || '').toLowerCase().includes(String(c.value || '').toLowerCase());
      case 'gt': case 'gte': case 'lt': case 'lte': {
        const a = numericValue(c, raw, ctx), b = toNum(c.value);
        if (isNaN(a) || isNaN(b)) return false;
        return c.cmp === 'gt' ? a > b : c.cmp === 'gte' ? a >= b : c.cmp === 'lt' ? a < b : a <= b;
      }
      default: return false;
    }
  }

  function computeScore(config, answers, path) {
    let total = 0;
    for (const q of config.questions || []) {
      if (path && !path.includes(q.id)) continue;
      const v = answers[q.id];
      if (!isAnswered(v)) continue;
      if (hasOptions(q)) {
        const ids = Array.isArray(v) ? v : [v];
        for (const id of ids) {
          const o = (q.options || []).find((o) => o.id === id);
          if (o) total += Number(o.points) || 0;
        }
      } else if (q.type === 'state' && q.statePoints) {
        const uf = typeof v === 'string' ? v : '';
        total += Number(q.statePoints[uf]) || 0;
      } else if (q.answerPoints) {
        total += Number(q.answerPoints) || 0;
      }
    }
    return total;
  }

  function classify(config, score) {
    const classes = ((config.scoring && config.scoring.classes) || []).slice().sort((a, b) => (Number(b.min) || 0) - (Number(a.min) || 0));
    for (const c of classes) if (score >= (Number(c.min) || 0)) return c.label;
    return null;
  }

  function makeCtx(config, answers, extra) {
    const qmap = qmapOf(config);
    const ctx = { answers: answers || {}, qmap, score: 0, qualified: false };
    ctx.score = computeScore(config, ctx.answers);
    if (config.qualification && config.qualification.enabled && config.qualification.rule) {
      ctx.qualified = evalCondition(config.qualification.rule, ctx);
    }
    return Object.assign(ctx, extra || {});
  }

  function isVisible(q, ctx) {
    return !(q.logic && q.logic.showIf && q.logic.showIf.items && q.logic.showIf.items.length) || evalCondition(q.logic.showIf, ctx);
  }

  function firstStep(config, answers) {
    const ctx = makeCtx(config, answers);
    for (const q of config.questions || []) if (isVisible(q, ctx)) return { question: q };
    return { end: true };
  }

  /** Próximo passo a partir de uma pergunta. Retorna {question} ou {end:true|endingId} */
  function nextStep(config, answers, currentId) {
    const qs = config.questions || [];
    const idx = qs.findIndex((q) => q.id === currentId);
    if (idx < 0) return firstStep(config, answers);
    const cur = qs[idx];
    const ctx = makeCtx(config, answers);
    let target = null;
    const logic = cur.logic || {};
    for (const j of logic.jumps || []) {
      if (j && j.to && j.when && j.when.items && j.when.items.length && evalCondition(j.when, ctx)) { target = j.to; break; }
    }
    if (!target && logic.defaultTo) target = logic.defaultTo;
    let i = idx + 1;
    if (target) {
      if (target === 'end') return { end: true };
      if (target.startsWith('end:')) return { end: target.slice(4) };
      const t = qs.findIndex((q) => q.id === target);
      if (t >= 0) i = t;
    }
    for (; i < qs.length; i++) if (isVisible(qs[i], ctx)) return { question: qs[i] };
    return { end: true };
  }

  function isRequiredSatisfied(q, answers) {
    if (q.type === 'statement') return true;
    if (q.type === 'contact') {
      const v = answers[q.id] || {};
      return (q.fields || []).every((f) => !f.required || isAnswered(v[f.key]));
    }
    return !q.required || isAnswered(answers[q.id]);
  }

  /** Refaz o caminho desde o início com as respostas atuais */
  function computePath(config, answers) {
    const path = [];
    let step = firstStep(config, answers);
    let guard = 0;
    while (step.question && guard++ < 500) {
      const q = step.question;
      if (path.includes(q.id)) break;
      path.push(q.id);
      const answered = q.type === 'statement' ? true : isAnswered(answers[q.id]);
      if (!answered && (q.required || q.type === 'contact')) return { path, ended: false, current: q.id };
      if (!answered) {
        // pergunta opcional: só segue se algo depois foi respondido
        const rest = (config.questions || []).slice((config.questions || []).indexOf(q) + 1);
        if (!rest.some((r) => isAnswered(answers[r.id]))) return { path, ended: false, current: q.id };
      }
      step = nextStep(config, answers, q.id);
    }
    return { path, ended: !!step.end, forcedEnding: typeof step.end === 'string' ? step.end : null };
  }

  function pruneAnswers(answers, path) {
    const out = {};
    for (const k of Object.keys(answers || {})) {
      const base = k.split(':')[0];
      if (path.includes(base)) out[k] = answers[k];
    }
    return out;
  }

  function extractContact(config, answers) {
    const c = { name: '', email: '', phone: '', phone_e164: '', phone_valid: false, state: '' };
    for (const q of config.questions || []) {
      const v = answers[q.id];
      if (!isAnswered(v)) continue;
      const take = (key, val) => {
        if (!isAnswered(val)) return;
        if (key === 'phone') {
          const p = BR.normalizePhone(val);
          if (p) { c.phone = p.display; c.phone_e164 = p.e164; c.phone_valid = !!p.valid; }
        } else if (key === 'state') c.state = String(val);
        else if (key === 'name') c.name = String(val).trim();
        else if (key === 'email') c.email = String(val).trim().toLowerCase();
      };
      if (q.type === 'contact') for (const f of q.fields || []) take(f.type || f.key, v[f.key]);
      else if (['name', 'email', 'phone', 'state'].includes(q.type)) take(q.type, v);
      else if (q.type === 'cep' && typeof v === 'object' && v.state && !c.state) c.state = v.state;
    }
    c.first_name = c.name ? c.name.split(/\s+/)[0] : '';
    return c;
  }

  function selectEnding(config, ctx, forcedId) {
    const endings = config.endings || [];
    if (forcedId) { const f = endings.find((e) => e.id === forcedId); if (f) return f; }
    for (const e of endings) if (e.when && e.when.items && e.when.items.length && evalCondition(e.when, ctx)) return e;
    return endings.find((e) => !e.when || !e.when.items || !e.when.items.length) || endings[0] || null;
  }

  /** Avaliação completa (autoridade no servidor) */
  function evaluate(config, answers) {
    const { path, ended, forcedEnding } = computePath(config, answers || {});
    const clean = pruneAnswers(answers || {}, path);
    const qmap = qmapOf(config);
    const score = computeScore(config, clean, path);
    const ctx = { answers: clean, qmap, score, qualified: false };
    const qualified = !!(config.qualification && config.qualification.enabled && config.qualification.rule && evalCondition(config.qualification.rule, ctx));
    ctx.qualified = qualified;
    const contact = extractContact(config, clean);
    const isLead = !!((contact.phone && contact.phone_valid) || BR.validEmail(contact.email));
    const ending = ended ? selectEnding(config, ctx, forcedEnding) : null;
    return { path, ended, answers: clean, score, classification: classify(config, score), qualified, contact, isLead, ending, ctx };
  }

  function optionLabel(q, id) {
    const o = (q.options || []).find((o) => o.id === id);
    return o ? o.label : String(id);
  }

  /** Texto legível de uma resposta */
  function formatAnswer(q, v) {
    if (!isAnswered(v)) return '';
    if (hasOptions(q)) return (Array.isArray(v) ? v : [v]).map((id) => optionLabel(q, id)).join(', ');
    if (q.type === 'state') {
      const s = BR.STATES.find((s) => s.uf === v) || (v === 'EX' ? BR.ABROAD : null);
      return s ? (s.uf === 'EX' ? s.name : `${s.name} (${s.uf})`) : String(v);
    }
    if (q.type === 'phone') { const p = BR.normalizePhone(v); return p ? p.display : String(v); }
    if (q.type === 'money') return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    if (q.type === 'contact') {
      return (q.fields || []).map((f) => {
        let x = v[f.key];
        if (!isAnswered(x)) return null;
        if ((f.type || f.key) === 'phone') { const p = BR.normalizePhone(x); x = p ? p.display : x; }
        return `${f.label}: ${x}`;
      }).filter(Boolean).join(' | ');
    }
    if (q.type === 'cep' && typeof v === 'object') return [v.cep, v.street, v.city, v.state].filter(Boolean).join(', ');
    if (q.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split('-').reverse().join('/');
    return String(v);
  }

  function pointsOf(q, v) {
    if (!hasOptions(q) || !isAnswered(v)) return null;
    return (Array.isArray(v) ? v : [v]).reduce((s, id) => {
      const o = (q.options || []).find((o) => o.id === id); return s + (o ? Number(o.points) || 0 : 0);
    }, 0);
  }

  /** Substitui {{nome}}, {{primeiro_nome}}, {{chave_da_pergunta}} */
  function interpolate(text, config, answers) {
    if (!text || text.indexOf('{{') < 0) return text || '';
    const contact = extractContact(config, answers || {});
    const qs = config.questions || [];
    let out = text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, k) => {
      if (k === 'nome') return contact.name;
      if (k === 'primeiro_nome') return contact.first_name;
      if (k === 'email') return contact.email;
      if (k === 'telefone') return contact.phone;
      const q = qs.find((q) => q.key === k || q.id === k);
      return q ? formatAnswer(q, (answers || {})[q.id]) : '';
    });
    // limpa sobras quando a variável está vazia ("Obrigado, !" → "Obrigado!")
    out = out.replace(/\s*,\s*([!?.])/g, '$1').replace(/^\s*,\s*/, '').replace(/\s{2,}/g, ' ');
    return out.charAt(0).toUpperCase() + out.slice(1);
  }

  /** Payload para CRM / n8n / webhooks */
  function buildPayload(config, form, row, extra) {
    const answers = row.answers || {};
    const qs = config.questions || [];
    const list = [];
    const byKey = {};
    for (const q of qs) {
      if (q.type === 'statement') continue;
      const v = answers[q.id];
      if (!isAnswered(v)) continue;
      const text = formatAnswer(q, v);
      const item = { id: q.id, key: q.key || q.id, question: q.title, answer: text, value: v };
      const pts = pointsOf(q, v); if (pts != null) item.points = pts;
      const ex = answers[q.id + ':extra'];
      if (isAnswered(ex)) item.extra = ex;
      list.push(item);
      byKey[q.key || q.id] = text;
      if (q.type === 'contact') for (const f of q.fields || []) if (isAnswered(v[f.key])) byKey[f.key] = (f.type || f.key) === 'phone' ? formatAnswer({ type: 'phone' }, v[f.key]) : v[f.key];
      if (isAnswered(ex)) byKey[(q.key || q.id) + '_complemento'] = ex;
    }
    const contact = row.contact || extractContact(config, answers);
    const tracking = row.tracking || {};
    const flatTracking = {};
    for (const k of Object.keys(tracking)) if (typeof tracking[k] !== 'object') flatTracking[k] = tracking[k];
    const payload = Object.assign({
      event: extra && extra.event,
      event_id: extra && extra.event_id,
      sent_at: new Date().toISOString(),
      form_id: form.id, form_name: form.name, form_slug: form.slug,
      response_id: row.id,
      status: row.status,
      is_lead: !!row.is_lead,
      is_qualified: !!row.is_qualified,
      qualification_status: row.is_qualified ? 'qualificado' : 'nao_qualificado',
      score: row.score || 0,
      classification: row.classification || null,
      ending: row.ending_name || null,
      completed: row.status === 'completed',
      name: contact.name, first_name: contact.first_name || (contact.name || '').split(' ')[0],
      email: contact.email, phone: contact.phone, phone_e164: contact.phone_e164,
      whatsapp: contact.phone_e164 ? contact.phone_e164.replace('+', '') : '',
      state: contact.state,
      answers: byKey,
      answers_list: list,
      answers_text: list.map((i) => `${i.question}: ${i.answer}${i.extra ? ' — ' + i.extra : ''}`).join('\n'),
      tracking: flatTracking,
      meeting: row.meeting || null,
      device: (row.meta && row.meta.device) || '', os: (row.meta && row.meta.os) || '', browser: (row.meta && row.meta.browser) || '',
      ip: (row.meta && row.meta.ip) || '',
      scheduled: !!row.scheduled_at,
      created_at: row.created_at, lead_at: row.lead_at || null, qualified_at: row.qualified_at || null,
      completed_at: row.completed_at || null, last_question: row.last_question_title || null
    }, {
      utm_source: flatTracking.utm_source || '', utm_medium: flatTracking.utm_medium || '',
      utm_campaign: flatTracking.utm_campaign || '', utm_content: flatTracking.utm_content || '',
      utm_term: flatTracking.utm_term || '', fbclid: flatTracking.fbclid || '', gclid: flatTracking.gclid || ''
    });
    return payload;
  }

  /** 'complete' (padrão): Lead Qualificado só ao terminar · 'asap': assim que a regra for atendida */
  const qualifyTiming = (config) => ((config.qualification || {}).timing === 'asap' ? 'asap' : 'complete');

  /** Operadores disponíveis por tipo de pergunta (usado no painel) */
  function operatorsFor(q) {
    if (!q) return [];
    if (q === '@score') return ['gte', 'gt', 'lte', 'lt', 'eq'];
    if (q === '@qualified') return ['eq'];
    const g = (TYPES[q.type] || {}).group;
    if (g === 'choice') return q.type === 'multiple' ? ['in', 'not_in', 'answered', 'not_answered', 'gte', 'lte'] : ['in', 'not_in', 'gte', 'lte', 'answered', 'not_answered'];
    if (g === 'state') return ['in', 'not_in', 'answered'];
    if (g === 'number') return ['gte', 'gt', 'lte', 'lt', 'eq', 'neq', 'answered', 'not_answered'];
    if (g === 'contact') return ['answered', 'not_answered', 'contains', 'in', 'not_in'];
    return ['contains', 'eq', 'neq', 'answered', 'not_answered'];
  }
  const OPERATOR_LABELS = {
    in: 'é uma de', not_in: 'não é nenhuma de', eq: 'é igual a', neq: 'é diferente de', contains: 'contém',
    gt: 'maior que', gte: 'maior ou igual a', lt: 'menor que', lte: 'menor ou igual a',
    answered: 'foi respondida', not_answered: 'não foi respondida'
  };

  return {
    TYPES, CHOICE_TYPES, hasOptions, isAnswered, evalCondition, computeScore, classify, makeCtx, isVisible,
    firstStep, nextStep, computePath, pruneAnswers, extractContact, selectEnding, evaluate, formatAnswer,
    interpolate, buildPayload, operatorsFor, qualifyTiming, OPERATOR_LABELS, isRequiredSatisfied, qmapOf
  };
});
