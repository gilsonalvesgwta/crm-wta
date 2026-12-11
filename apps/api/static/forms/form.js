/* WTA Forms — runtime do formulário público (portado para o CRM WTA; mudanças: rótulos ligados aos campos, para acessibilidade, e vídeo enviado pelo CRM) */
(function () {
  'use strict';
  const boot = JSON.parse(document.getElementById('boot').textContent);
  const E = window.FormEngine, BR = window.BR;
  const form = boot.form;
  const PREVIEW = !!boot.preview;
  let cfg = boot.config;
  const app = document.getElementById('app');
  const bg = document.getElementById('bg');
  const KEY = 'wtaf:' + form.id;
  const STANDARD_META = ['Lead', 'CompleteRegistration', 'Schedule', 'Contact', 'SubmitApplication', 'Subscribe', 'ViewContent', 'Purchase', 'InitiateCheckout', 'StartTrial', 'FindLocation', 'CustomizeProduct', 'Search', 'AddToCart'];

  const S = { answers: {}, history: [], current: null, rid: null, token: null, fired: {}, screen: 'welcome', endingId: null, meeting: null, completed: false };
  let chain = Promise.resolve();

  /* ---------- ícones ---------- */
  const I = {
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg>',
    party: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.8a3.5 3.5 0 010 6.4M18 14.8c1.8.7 3 2.5 3.5 5.2"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5h.01"/></svg>',
    whats: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.1 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.1 1.3z"/></svg>'
  };

  /* ---------- utilidades ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function md(text) {
    let s = esc(E.interpolate(text || '', cfg, S.answers));
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener" style="color:var(--primary)">$1</a>')
      .replace(/\n/g, '<br>');
    return s;
  }
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const qById = (id) => (cfg.questions || []).find((q) => q.id === id);
  const st = () => cfg.settings || {};
  const getCookie = (n) => { const m = document.cookie.match('(?:^|; )' + n.replace(/[.$?*|{}()[\]\\/+^]/g, '\\$&') + '=([^;]*)'); return m ? decodeURIComponent(m[1]) : ''; };
  const setCookie = (n, v, days) => { document.cookie = `${n}=${encodeURIComponent(v)}; path=/; max-age=${days * 86400}; SameSite=Lax`; };

  /* ---------- tema ---------- */
  function hexToRgb(hex) {
    const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(hex || ''); return m ? [1, 2, 3].map((i) => parseInt(m[i], 16)) : null;
  }
  function applyTheme() {
    const t = cfg.theme || {};
    const r = document.documentElement.style;
    r.setProperty('--primary', t.primary || '#C9A45C');
    r.setProperty('--bg', t.background || '#0E1116');
    r.setProperty('--text', t.text || '#F4F1EA');
    const rgb = hexToRgb(t.primary || '#C9A45C');
    const lum = rgb ? (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255 : 0.6;
    r.setProperty('--on-primary', lum > 0.6 ? '#111111' : '#ffffff');
    const trgb = hexToRgb(t.text || '#F4F1EA') || [244, 241, 234];
    const brgb = hexToRgb(t.background || '#0E1116') || [14, 17, 22];
    const light = (0.299 * brgb[0] + 0.587 * brgb[1] + 0.114 * brgb[2]) / 255 > 0.6;
    r.setProperty('--muted', `rgba(${trgb.join(',')},.64)`);
    r.setProperty('--surface', light ? 'rgba(255,255,255,.72)' : `rgba(${trgb.join(',')},.06)`);
    r.setProperty('--line', light ? `rgba(${trgb.join(',')},.14)` : `rgba(${trgb.join(',')},.13)`);
    r.setProperty('--radius', (t.radius != null ? t.radius : 14) + 'px');
    r.setProperty('--font', `'${t.font || 'Plus Jakarta Sans'}', system-ui, sans-serif`);
    r.setProperty('--hfont', `'${t.headingFont || t.font || 'Fraunces'}', Georgia, serif`);
    const ov = t.bgOverlay != null ? Number(t.bgOverlay) : 0.72;
    if (t.bgImage) {
      bg.style.backgroundImage = `url("${t.bgImage}")`;
      bg.classList.add('has-img');
      r.setProperty('--overlay', `rgba(${brgb.join(',')},${ov})`);
      bg.style.filter = t.bgBlur ? `blur(${t.bgBlur}px)` : '';
    } else { bg.style.backgroundImage = ''; bg.classList.remove('has-img'); r.setProperty('--overlay', 'transparent'); }
    document.body.classList.toggle('align-center', t.align === 'center');
  }

  /* ---------- rastreamento ---------- */
  const CLICK_IDS = ['fbclid', 'gclid', 'gbraid', 'wbraid', 'ttclid', 'msclkid', 'li_fat_id', 'twclid', 'sck', 'src', 'xcod', 'ref'];
  function collectTracking() {
    const p = new URLSearchParams(location.search);
    const t = {};
    p.forEach((v, k) => { if (k.length <= 60 && v.length <= 500) t[k] = v; });
    const stored = (() => { try { return JSON.parse(localStorage.getItem('wtaf:utm') || '{}'); } catch { return {}; } })();
    const utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id'];
    const hasUtm = utmKeys.some((k) => t[k]);
    if (hasUtm) { const save = {}; utmKeys.concat(CLICK_IDS).forEach((k) => { if (t[k]) save[k] = t[k]; }); save.ts = Date.now(); try { localStorage.setItem('wtaf:utm', JSON.stringify(save)); } catch {} }
    else if (stored.ts && Date.now() - stored.ts < 30 * 86400000) { for (const k of Object.keys(stored)) if (k !== 'ts' && !t[k]) { t[k] = stored[k]; } t.utm_origin = 'primeiro_toque_salvo'; }
    if (t.fbclid && !getCookie('_fbc')) setCookie('_fbc', `fb.1.${Date.now()}.${t.fbclid}`, 90);
    const ref = document.referrer;
    Object.assign(t, {
      page_url: location.href.slice(0, 900), landing_path: location.pathname, referrer: ref ? ref.slice(0, 500) : '',
      referrer_domain: ref ? (() => { try { return new URL(ref).hostname; } catch { return ''; } })() : '',
      language: navigator.language || '', timezone: (Intl.DateTimeFormat().resolvedOptions().timeZone || ''),
      screen: `${screen.width}x${screen.height}`, viewport: `${innerWidth}x${innerHeight}`, pixel_ratio: String(devicePixelRatio || 1)
    });
    if (!t.utm_source && ref) {
      const d = t.referrer_domain;
      t.source_inferred = /facebook|fb\.|instagram/.test(d) ? 'facebook' : /google\./.test(d) ? 'google' : /youtube/.test(d) ? 'youtube' : /tiktok/.test(d) ? 'tiktok' : d;
    } else if (!t.utm_source) t.source_inferred = 'direto';
    return t;
  }
  function lateTracking() {
    const t = {};
    const fbp = getCookie('_fbp'), fbc = getCookie('_fbc'), ga = getCookie('_ga');
    if (fbp) t.fbp = fbp; if (fbc) t.fbc = fbc;
    if (ga) t.ga_client_id = ga.split('.').slice(-2).join('.');
    const ttp = getCookie('_ttp'); if (ttp) t.ttp = ttp;
    return t;
  }
  const TRACK = PREVIEW ? {} : collectTracking();

  function contactData() {
    const c = E.extractContact(cfg, S.answers);
    const parts = (c.name || '').trim().split(/\s+/);
    return { c, fn: parts[0] || '', ln: parts.length > 1 ? parts[parts.length - 1] : '' };
  }

  function fire(kind, extra) {
    if (PREVIEW) return;
    const t = cfg.tracking || {};
    const names = t.events || {};
    const ev = E.evaluate(cfg, S.answers);
    const eid = S.rid ? `${S.rid}-${kind}` : undefined;
    const data = Object.assign({
      form_id: form.id, form_name: form.name, score: ev.score, qualified: ev.qualified, classification: ev.classification || undefined,
      utm_source: TRACK.utm_source, utm_campaign: TRACK.utm_campaign, utm_content: TRACK.utm_content, utm_term: TRACK.utm_term
    }, extra || {});
    const { c, fn, ln } = contactData();
    try {
      if (window.fbq && t.metaPixelId) {
        if (kind === 'lead' && !S.fired.am) {
          const am = { external_id: S.rid || undefined };
          if (c.email) am.em = c.email; if (c.phone_e164) am.ph = c.phone_e164.replace(/\D/g, '');
          if (fn) am.fn = fn.toLowerCase(); if (ln) am.ln = ln.toLowerCase();
          if (c.state && c.state !== 'EX') { am.st = c.state.toLowerCase(); am.country = 'br'; }
          window.fbq('init', t.metaPixelId, am); S.fired.am = 1;
        }
        const name = names[kind];
        if (name) window.fbq(STANDARD_META.includes(name) ? 'track' : 'trackCustom', name, data, eid ? { eventID: eid } : undefined);
      }
    } catch (e) { console.warn(e); }
    try {
      window.dataLayer = window.dataLayer || [];
      const map = { start: 'wta_form_start', lead: 'wta_lead', qualified: 'wta_qualified_lead', complete: 'wta_form_complete', schedule: 'wta_schedule', step: 'wta_step' };
      window.dataLayer.push(Object.assign({ event: map[kind] || 'wta_' + kind, event_id: eid, response_id: S.rid,
        user_data: c.email || c.phone_e164 ? { email: c.email || undefined, phone_number: c.phone_e164 || undefined, address: { first_name: fn || undefined, last_name: ln || undefined, region: c.state || undefined, country: 'BR' } } : undefined }, data));
    } catch (e) { console.warn(e); }
    try {
      if (window.gtag) {
        const gmap = { lead: 'generate_lead', qualified: 'qualify_lead', complete: 'form_complete', schedule: 'schedule_meeting', start: 'form_start' };
        if (gmap[kind]) window.gtag('event', gmap[kind], Object.assign({ event_id: eid }, data));
        if (t.googleAdsId && kind === 'lead' && t.googleAdsLeadLabel) window.gtag('event', 'conversion', { send_to: `${t.googleAdsId}/${t.googleAdsLeadLabel}`, transaction_id: eid });
        if (t.googleAdsId && kind === 'qualified' && t.googleAdsQualifiedLabel) window.gtag('event', 'conversion', { send_to: `${t.googleAdsId}/${t.googleAdsQualifiedLabel}`, transaction_id: eid });
      }
    } catch (e) { console.warn(e); }
    try {
      if (window.ttq) {
        const tmap = { lead: 'SubmitForm', complete: 'CompleteRegistration', qualified: 'Contact' };
        if (kind === 'lead' && (c.email || c.phone_e164)) window.ttq.identify({ email: c.email || undefined, phone_number: c.phone_e164 || undefined });
        if (tmap[kind]) window.ttq.track(tmap[kind], { content_name: form.name }, eid ? { event_id: eid } : undefined);
      }
    } catch (e) { console.warn(e); }
  }

  function checkEvents() {
    const ev = E.evaluate(cfg, S.answers);
    if (ev.isLead && !S.fired.lead) { S.fired.lead = 1; fire('lead'); }
    const timing = E.qualifyTiming(cfg);
    if (ev.isLead && ev.qualified && (timing === 'asap' || S.completed) && !S.fired.qualified) { S.fired.qualified = 1; fire('qualified'); }
    persist();
  }

  /* ---------- servidor ---------- */
  async function api(method, url, body, opts) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: JSON.stringify(body).length < 60000 });
        if (r.status >= 500 || r.status === 429) throw new Error('HTTP ' + r.status);
        if (r.status === 404 && opts && opts.gone) return { gone: true };
        return r.ok ? await r.json().catch(() => ({})) : null;
      } catch (e) { await new Promise((ok) => setTimeout(ok, 600 * (attempt + 1))); }
    }
    return null;
  }
  function sync(final) {
    if (PREVIEW) return Promise.resolve(null);
    chain = chain.then(async () => {
      const body = { answers: S.answers, last: S.current, path: S.history.concat(S.current ? [S.current] : []), final: !!final, tracking: Object.assign({}, TRACK, lateTracking()) };
      if (!S.rid) {
        const r = await api('POST', `/api/p/${form.id}/responses`, body);
        if (r && r.id) { S.rid = r.id; S.token = r.token; persist(); if (!S.fired.start) { S.fired.start = 1; fire('start'); } }
        return r;
      }
      const r = await api('PATCH', `/api/p/responses/${S.rid}`, Object.assign({}, body, { token: S.token }), { gone: true });
      if (r && r.gone) {
        // A resposta guardada neste aparelho não existe mais (respostas apagadas): começa uma nova com o que já foi respondido.
        S.rid = null; S.token = null; persist();
        const n = await api('POST', `/api/p/${form.id}/responses`, body);
        if (n && n.id) { S.rid = n.id; S.token = n.token; persist(); }
        return n;
      }
      return r;
    }).catch((e) => { console.warn(e); return null; });
    return chain;
  }

  function persist() {
    if (PREVIEW || !st().resume) return;
    try { localStorage.setItem(KEY, JSON.stringify({ rid: S.rid, token: S.token, answers: S.answers, history: S.history, current: S.current, fired: S.fired, screen: S.screen, endingId: S.endingId, meeting: S.meeting, completed: S.completed, ts: Date.now() })); } catch {}
  }
  function restore() {
    if (PREVIEW || !st().resume) return false;
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!s || Date.now() - s.ts > 7 * 86400000) return false;
      if (s.completed && Date.now() - s.ts > 3 * 3600000) { localStorage.removeItem(KEY); return false; }
      Object.assign(S, s);
      return true;
    } catch { return false; }
  }

  /* ---------- layout ---------- */
  function totalSteps() {
    const qs = cfg.questions || [];
    const ctx = E.makeCtx(cfg, S.answers);
    const cur = qs.findIndex((q) => q.id === S.current);
    let n = S.history.length + (cur >= 0 ? 1 : 0);
    for (let i = cur + 1; i < qs.length; i++) if (E.isVisible(qs[i], ctx)) n++;
    return Math.max(n, 1);
  }
  function chrome(showBack) {
    const t = cfg.theme || {};
    const set = st();
    const isQ = S.screen === 'question';
    const x = S.history.length + 1, n = totalSteps();
    const pct = isQ ? Math.round(((x - 1) / n) * 100) : S.screen === 'ending' || S.screen === 'confirm' ? 100 : 0;
    const label = (set.progressLabel || 'Etapa {x} de {n}').replace('{x}', x).replace('{n}', n);
    return `${set.progress !== 'none' && S.screen !== 'welcome' ? `<div class="progress"><i style="width:${pct}%"></i></div>` : ''}
      <div class="topbar">
        ${showBack && set.allowBack !== false ? `<button class="back" type="button" aria-label="Voltar" data-act="back">${I.back}</button>` : ''}
        ${t.logo ? `<img class="logo" src="${esc(t.logo)}" alt="">` : ''}
        ${isQ && set.progress === 'steps' ? `<div class="progress-wrap">${esc(label)}</div>` : ''}
      </div>`;
  }
  let lastDir = 1;
  function mount(inner, opts) {
    opts = opts || {};
    const old = $('.stage', app);
    const html = `${chrome(opts.back)}<div class="stage"><div class="card ${opts.cardClass || ''} ${lastDir < 0 ? 'enter-back' : 'enter'}">${inner}</div></div>${PREVIEW ? '<div class="badge-preview">PRÉ-VISUALIZAÇÃO</div>' : ''}`;
    const render = () => {
      app.innerHTML = html;
      $$('[data-act="back"]', app).forEach((b) => b.addEventListener('click', back));
      window.scrollTo({ top: 0 });
      if (opts.after) opts.after($('.card', app));
    };
    if (old && !opts.instant) { const c = $('.card', old); if (c) c.classList.add('leave'); setTimeout(render, 230); } else render();
  }

  /* ---------- boas-vindas ---------- */
  function renderWelcome() {
    S.screen = 'welcome';
    const w = cfg.welcome || {};
    const p = w.proof || {};
    const content = `<div class="stagger">
        ${w.eyebrow ? `<div><span class="eyebrow">${esc(w.eyebrow)}</span></div>` : ''}
        <h1>${md(w.title || form.name)}</h1>
        ${w.text ? `<p class="lead-text">${md(w.text)}</p>` : ''}
        ${w.note ? `<div class="note">${I.info}<span>${md(w.note)}</span></div>` : ''}
        ${p.enabled && (p.text || p.title) ? `<div class="proof">${p.image ? `<img src="${esc(p.image)}" alt="">` : ''}<div>${p.title ? `<b>${esc(p.title)}</b>` : ''}<p>${md(p.text)}</p></div></div>` : ''}
        <div class="cta-row"><button class="btn lg" type="button" data-act="start">${esc(w.buttonLabel || 'Começar')} ${I.arrow}</button>
        ${w.timeEstimate ? `<span class="time">${I.clock}${esc(w.timeEstimate)}</span>` : ''}</div>
      </div>`;
    const inner = w.image ? `<div class="welcome with-image"><div>${content}</div><div class="hero-img enter"><img src="${esc(w.image)}" alt=""></div></div>` : `<div class="welcome">${content}</div>`;
    mount(inner, {
      cardClass: w.image ? 'wide' : '', after: (card) => {
        if (w.image) card.style.maxWidth = '1120px';
        $('[data-act="start"]', card).addEventListener('click', () => { lastDir = 1; startQuestions(); });
      }
    });
  }

  function startQuestions() {
    const f = E.firstStep(cfg, S.answers);
    if (f.question) showQuestion(f.question.id); else finish(true);
  }

  /* ---------- perguntas ---------- */
  function showQuestion(id) {
    const q = qById(id);
    if (!q) return finish(true);
    S.screen = 'question'; S.current = id; persist();
    const v = S.answers[q.id];
    const needsButton = !(E.TYPES[q.type] || {}).auto || (q.extra && q.extra.enabled) || st().autoAdvance === false || q.type === 'dropdown' && (q.options || []).length > 8;
    const head = `<div class="q-head"><h1 class="q-title" id="q-title">${md(q.title)}${q.required && !needsButton ? '' : ''}</h1>${q.description ? `<p class="q-desc">${md(q.description)}</p>` : ''}</div>`;
    let body = '';
    switch (q.type) {
      case 'single': case 'yesno': case 'multiple': body = optionsHtml(q, v); break;
      case 'dropdown': body = (q.options || []).length > 8 ? selectHtml(q, v) : optionsHtml(q, v); break;
      case 'state': body = statesHtml(q, v); break;
      case 'contact': body = `<div class="fields">${(q.fields || []).map((f) => fieldHtml(f, (v || {})[f.key])).join('')}</div>`; break;
      case 'textarea': body = `<div class="field"><textarea class="input" data-in aria-labelledby="q-title" placeholder="${esc(q.placeholder || 'Digite sua resposta...')}">${esc(v || '')}</textarea><div class="err">${I.alert}<span></span></div></div>`; break;
      case 'rating': { const max = q.max || 5; body = `<div class="rating">${Array.from({ length: max }, (_, i) => `<button type="button" data-val="${i + 1}" class="${v >= i + 1 ? 'on' : ''}" aria-label="${i + 1}">${I.star}</button>`).join('')}</div>`; break; }
      case 'nps': body = `<div class="nps">${Array.from({ length: 11 }, (_, i) => `<button type="button" data-val="${i}" class="${v === i ? 'on' : ''}">${i}</button>`).join('')}</div><div class="nps-legend"><span>${esc(q.minLabel || 'Nada provável')}</span><span>${esc(q.maxLabel || 'Muito provável')}</span></div>`; break;
      case 'statement': body = ''; break;
      default: body = fieldHtml({ key: '_', type: q.type, placeholder: q.placeholder, big: true }, v);
    }
    const extra = q.extra && q.extra.enabled ? `<div class="field opt-other" style="margin-top:22px"><label for="q-extra">${esc(q.extra.label)}${q.extra.required ? '' : ' <span class="opt-tag">(opcional)</span>'}</label><textarea class="input" id="q-extra" data-extra rows="3" placeholder="${esc(q.extra.placeholder || '')}" style="min-height:96px">${esc(S.answers[q.id + ':extra'] || '')}</textarea></div>` : '';
    const btnLabel = q.buttonLabel || (q.type === 'statement' ? 'Continuar' : st().nextLabel || 'Continuar');
    const actions = needsButton || q.type === 'multiple' ? `<div class="actions"><button class="btn" type="button" data-act="next">${esc(btnLabel)} ${I.arrow}</button>${st().keyboardHints !== false ? `<span class="hint">ou pressione <kbd>Enter ↵</kbd></span>` : ''}</div>` : '';
    mount(`${head}<div class="q-body" data-q="${esc(q.id)}">${body}</div>${extra}<div class="err q-err">${I.alert}<span></span></div>${actions}`, {
      back: S.history.length > 0 || (cfg.welcome || {}).enabled, after: (card) => bindQuestion(q, card, needsButton)
    });
  }

  function optionsHtml(q, v) {
    const multi = q.type === 'multiple';
    const sel = Array.isArray(v) ? v : v ? [v] : [];
    const opts = q.options || [];
    const cols = opts.length >= 6 && opts.every((o) => (o.label || '').length < 22) ? ' cols-2' : '';
    return `<div class="options${cols}" role="${multi ? 'group' : 'radiogroup'}" aria-labelledby="q-title">${opts.map((o, i) => `
      <button type="button" class="opt${multi ? ' multi' : ''}${sel.includes(o.id) ? ' selected' : ''}" data-opt="${esc(o.id)}" role="${multi ? 'checkbox' : 'radio'}" aria-checked="${sel.includes(o.id)}">
        <span class="key">${i < 26 ? String.fromCharCode(65 + i) : ''}</span><span class="lbl">${esc(o.label)}</span><span class="tick">${I.check}</span>
      </button>`).join('')}</div>`;
  }
  function selectHtml(q, v) {
    return `<div class="field"><select class="input" data-in aria-labelledby="q-title"><option value="">${esc(q.placeholder || 'Selecione uma opção')}</option>${(q.options || []).map((o) => `<option value="${esc(o.id)}" ${v === o.id ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select><div class="err">${I.alert}<span></span></div></div>`;
  }
  function statesHtml(q, v) {
    const list = BR.STATES.slice();
    return `<div class="state-search"><input class="input" data-filter aria-label="Buscar estado" placeholder="Digite para buscar seu estado..." autocomplete="off"></div>
      <div class="states">${list.map((s) => `<button type="button" class="opt${v === s.uf ? ' selected' : ''}" data-opt="${s.uf}" data-name="${esc(s.name.toLowerCase())} ${s.uf.toLowerCase()}"><span class="uf">${s.uf}</span><span class="nm">${esc(s.name)}</span></button>`).join('')}
      ${q.abroad ? `<button type="button" class="opt abroad${v === 'EX' ? ' selected' : ''}" data-opt="EX" data-name="exterior fora"><span class="lbl">🌎 ${esc(BR.ABROAD.name)}</span></button>` : ''}</div>`;
  }

  function fieldHtml(f, v) {
    const type = f.type || f.key;
    // Acessibilidade (CRM): rótulo ligado ao campo; sem rótulo, o campo usa o título da pergunta.
    const fid = 'f-' + String(f.key).replace(/[^\w-]/g, '_');
    const lab = f.label ? `id="${fid}"` : `id="${fid}" aria-labelledby="q-title"`;
    const label = f.label ? `<label for="${fid}">${esc(f.label)}${f.required === false ? ' <span class="opt-tag">(opcional)</span>' : ''}</label>` : '';
    const big = f.big ? ' big' : '';
    const err = `<div class="err">${I.alert}<span></span></div>`;
    const attrs = `data-field="${esc(f.key)}" data-type="${esc(type)}"`;
    if (type === 'phone') {
      const val = v && typeof v === 'object' ? v : { country: '+55', number: v || '' };
      const country = val.country || '+55';
      let picked = false;
      const opts = BR.COUNTRIES.map((c) => { const s = !picked && c.dial === country; if (s) picked = true; return `<option value="${c.dial}" data-code="${c.code}" ${s ? 'selected' : ''}>${c.flag} ${c.dial}</option>`; }).join('');
      return `<div class="field" ${attrs}>${label}<div class="phone"><select class="input" data-country aria-label="País">${opts}</select>
        <div class="phone-in"><input class="input${big}" ${lab} type="tel" inputmode="tel" autocomplete="tel" data-in placeholder="${esc(f.placeholder || '(00) 00000-0000')}" value="${esc(country === '+55' ? BR.maskPhoneBR(val.number) : val.number || '')}"><span class="phone-ok" aria-hidden="true">${I.check}</span></div></div>${err}</div>`;
    }
    if (type === 'state') {
      return `<div class="field" ${attrs}>${label}<select class="input" ${lab} data-in autocomplete="address-level1"><option value="">${esc(f.placeholder || 'Selecione seu estado')}</option>
        ${BR.STATES.map((s) => `<option value="${s.uf}" ${v === s.uf ? 'selected' : ''}>${esc(s.name)} (${s.uf})</option>`).join('')}
        ${f.abroad ? `<option value="EX" ${v === 'EX' ? 'selected' : ''}>🌎 ${esc(BR.ABROAD.name)}</option>` : ''}</select>${err}</div>`;
    }
    if (type === 'select') {
      return `<div class="field" ${attrs}>${label}<select class="input" ${lab} data-in><option value="">${esc(f.placeholder || 'Selecione')}</option>${String(f.choices || '').split('\n').filter(Boolean).map((c) => `<option ${v === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>${err}</div>`;
    }
    if (type === 'textarea') return `<div class="field" ${attrs}>${label}<textarea class="input" ${lab} data-in placeholder="${esc(f.placeholder || '')}">${esc(v || '')}</textarea>${err}</div>`;
    const cfgs = {
      name: ['text', 'name', 'words', 'Seu nome completo'], email: ['email', 'email', 'off', 'voce@email.com'], cpf: ['text', 'off', 'off', '000.000.000-00', 'numeric'],
      cep: ['text', 'postal-code', 'off', '00000-000', 'numeric'], number: ['text', 'off', 'off', 'Digite um número', 'decimal'], money: ['text', 'off', 'off', 'R$ 0,00', 'numeric'],
      date: ['date', 'off', 'off', ''], text: ['text', 'off', 'sentences', 'Digite sua resposta...']
    };
    const [itype, ac, cap, ph, im] = cfgs[type] || cfgs.text;
    let val = v == null ? '' : v;
    if (type === 'money' && val !== '') val = BR.maskMoney(Math.round(Number(val) * 100));
    if (type === 'cep' && typeof val === 'object') val = val.cep || '';
    return `<div class="field" ${attrs}>${label}<input class="input${big}" ${lab} type="${itype}" ${im ? `inputmode="${im}"` : ''} autocomplete="${ac}" autocapitalize="${cap}" data-in placeholder="${esc(f.placeholder || ph)}" value="${esc(val)}">${type === 'email' ? '<div class="suggest" hidden></div>' : ''}${type === 'cep' ? '<div class="suggest" data-cep hidden></div>' : ''}${err}</div>`;
  }

  function bindQuestion(q, card, needsButton) {
    const body = $('.q-body', card);
    const nextBtn = $('[data-act="next"]', card);
    if (nextBtn) nextBtn.addEventListener('click', () => submit(q, card));

    // opções
    $$('.opt[data-opt]', body).forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.opt;
      if (q.type === 'multiple') {
        let sel = Array.isArray(S.answers[q.id]) ? S.answers[q.id].slice() : [];
        if (sel.includes(id)) sel = sel.filter((x) => x !== id);
        else { if (q.maxChoices && sel.length >= q.maxChoices) sel.shift(); sel.push(id); }
        S.answers[q.id] = sel;
        $$('.opt', body).forEach((o) => { const on = sel.includes(o.dataset.opt); o.classList.toggle('selected', on); o.setAttribute('aria-checked', on); });
        persist(); return;
      }
      S.answers[q.id] = id;
      $$('.opt', body).forEach((o) => { o.classList.toggle('selected', o === b); o.setAttribute('aria-checked', o === b); });
      b.classList.add('flash');
      persist();
      if (!needsButton) { clearTimeout(bindQuestion.t); bindQuestion.t = setTimeout(() => advance(q), 320); }
    }));

    // busca de estados
    const filter = $('[data-filter]', body);
    if (filter) {
      filter.addEventListener('input', () => {
        const term = filter.value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
        $$('.states .opt', body).forEach((o) => { o.style.display = !term || o.dataset.name.normalize('NFD').replace(/[̀-ͯ]/g, '').includes(term) ? '' : 'none'; });
      });
      filter.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { const vis = $$('.states .opt', body).filter((o) => o.style.display !== 'none'); if (vis.length === 1) vis[0].click(); e.preventDefault(); }
      });
    }

    // avaliação / NPS
    $$('.rating button, .nps button', body).forEach((b) => b.addEventListener('click', () => {
      const val = Number(b.dataset.val); S.answers[q.id] = val;
      $$('button', b.parentElement).forEach((x) => x.classList.toggle('on', q.type === 'rating' ? Number(x.dataset.val) <= val : x === b));
      persist(); if (!needsButton) setTimeout(() => advance(q), 300);
    }));

    // campos de texto
    $$('.field[data-field]', body).forEach((fld) => bindField(fld));
    const sel = $('select[data-in]', body);
    if (sel && q.type === 'dropdown') sel.addEventListener('change', () => { S.answers[q.id] = sel.value || undefined; persist(); });

    const extra = $('[data-extra]', card);
    if (extra) extra.addEventListener('input', () => { S.answers[q.id + ':extra'] = extra.value; persist(); });

    // foco
    const first = $('input[data-in]:not([type=date]), textarea[data-in]', body);
    if (first && matchMedia('(hover: hover)').matches) setTimeout(() => first.focus({ preventScroll: true }), 420);
  }

  function bindField(fld) {
    const type = fld.dataset.type;
    const input = $('[data-in]', fld);
    if (!input) return;
    const country = $('[data-country]', fld);
    const onInput = () => {
      fld.classList.remove('invalid');
      if (type === 'phone') formatPhone(fld, input, country);
      if (type === 'cpf') input.value = BR.maskCPF(input.value);
      if (type === 'cep') { input.value = BR.maskCEP(input.value); if (BR.digits(input.value).length === 8) lookupCep(fld, input.value); }
      if (type === 'money') input.value = BR.maskMoney(input.value);
      if (type === 'email') {
        const sug = $('.suggest', fld); const s = BR.suggestEmail(input.value);
        if (s && input.value.includes('.')) { sug.hidden = false; sug.innerHTML = `Você quis dizer <button type="button">${esc(s)}</button>?`; $('button', sug).onclick = () => { input.value = s; sug.hidden = true; input.focus(); }; }
        else sug.hidden = true;
      }
    };
    input.addEventListener('input', onInput);
    if (type === 'phone') formatPhone(fld, input, country, true);
    if (country) country.addEventListener('change', () => { formatPhone(fld, input, country, true); input.placeholder = country.value === '+55' ? '(00) 00000-0000' : 'Número com código de área'; input.focus(); });
    if (input.tagName === 'SELECT') input.addEventListener('change', () => fld.classList.remove('invalid'));
    if (type === 'name') input.addEventListener('blur', () => {
      input.value = input.value.replace(/\s+/g, ' ').trim().split(' ').map((w, i) => {
        const lw = w.toLocaleLowerCase('pt-BR');
        return i > 0 && /^(da|de|do|das|dos|e)$/.test(lw) ? lw : lw.charAt(0).toLocaleUpperCase('pt-BR') + lw.slice(1);
      }).join(' ');
    });
  }

  /* WhatsApp: aceita digitar ou colar em qualquer formato e mostra ✓ quando o número é válido */
  function formatPhone(fld, input, country, keepCaret) {
    const raw = input.value;
    const caret = input.selectionStart == null ? raw.length : input.selectionStart;
    const digitsBefore = BR.digits(raw.slice(0, caret)).length;
    const parsed = BR.parsePhoneInput(raw, country ? country.value : '+55');
    if (country && parsed.dial !== country.value && [...country.options].some((o) => o.value === parsed.dial)) country.value = parsed.dial;
    const br = parsed.dial === '+55';
    const out = br ? BR.maskPhoneBR(parsed.national) : parsed.national;
    if (out !== raw) {
      input.value = out;
      // posiciona o cursor depois do mesmo número de dígitos (ou no fim, se colou)
      let pos = out.length;
      const removed = BR.digits(raw).length - BR.digits(out).length;
      if (!keepCaret && removed <= 0) { let n = 0; for (pos = 0; pos < out.length && n < digitsBefore; pos++) if (/\d/.test(out[pos])) n++; }
      try { if (document.activeElement === input) input.setSelectionRange(pos, pos); } catch {}
    }
    const p = BR.normalizePhone(br ? out : { country: parsed.dial, number: parsed.national });
    fld.classList.toggle('valid', !!(p && p.valid));
  }

  async function lookupCep(fld, cep) {
    const sug = $('[data-cep]', fld);
    try {
      const r = await fetch(`https://viacep.com.br/ws/${BR.digits(cep)}/json/`).then((x) => x.json());
      if (r.erro) throw 0;
      fld.dataset.cep = JSON.stringify({ cep: BR.maskCEP(cep), street: r.logradouro, district: r.bairro, city: r.localidade, state: r.uf });
      sug.hidden = false; sug.textContent = `📍 ${[r.logradouro, r.bairro, r.localidade + '/' + r.uf].filter(Boolean).join(', ')}`;
    } catch { sug.hidden = false; sug.textContent = 'CEP não encontrado. Confira os números.'; delete fld.dataset.cep; }
  }

  function readField(fld) {
    const type = fld.dataset.type; const input = $('[data-in]', fld);
    const raw = input ? input.value.trim() : '';
    if (type === 'phone') { const c = $('[data-country]', fld); const dial = c ? c.value : '+55'; return raw ? (dial === '+55' ? raw : { country: dial, number: BR.digits(raw) }) : ''; }
    if (type === 'money') return BR.parseMoney(raw);
    if (type === 'number') { const n = Number(raw.replace(/\./g, '').replace(',', '.')); return raw === '' ? '' : isNaN(n) ? raw : n; }
    if (type === 'cep') return fld.dataset.cep ? JSON.parse(fld.dataset.cep) : raw;
    if (type === 'email') return raw.toLowerCase();
    return raw;
  }

  function validateField(type, val, required, f) {
    const empty = val === '' || val == null || (typeof val === 'object' && !E.isAnswered(val));
    if (empty) return required ? (type === 'state' ? 'Selecione seu estado' : 'Este campo é obrigatório') : null;
    if (type === 'email' && !BR.validEmail(val)) return 'Digite um e-mail válido';
    if (type === 'phone') { const p = BR.normalizePhone(val); if (!p || !p.valid) return 'Digite um WhatsApp válido com DDD'; }
    if (type === 'name' && String(val).trim().split(/\s+/).length < 2 && (!f || f.requireFull !== false)) return 'Digite nome e sobrenome';
    if (type === 'cpf' && !BR.validCPF(val)) return 'CPF inválido';
    if (type === 'number' && typeof val !== 'number') return 'Digite apenas números';
    return null;
  }

  function showErr(el, msg) {
    const e = $('.err span', el) || $('span', el); if (e) e.textContent = msg;
    el.classList.add('invalid', 'show-err');
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  }

  function submit(q, card) {
    const body = $('.q-body', card);
    const qerr = $('.q-err', card); qerr.classList.remove('show-err');
    let ok = true;
    if (q.type === 'contact') {
      const out = {};
      for (const fld of $$('.field[data-field]', body)) {
        const f = (q.fields || []).find((x) => x.key === fld.dataset.field) || {};
        const val = readField(fld);
        const msg = validateField(f.type || f.key, val, f.required !== false && f.required, f);
        if (msg) { showErr(fld, msg); if (ok) { const inp = $('[data-in]', fld); inp && inp.focus(); } ok = false; }
        if (val !== '' && val != null) out[f.key] = val;
      }
      if (!ok) return;
      S.answers[q.id] = out;
    } else if (['text', 'name', 'email', 'phone', 'number', 'money', 'date', 'cpf', 'cep', 'textarea'].includes(q.type)) {
      const fld = $('.field', body);
      const val = q.type === 'textarea' ? $('[data-in]', body).value.trim() : readField(fld);
      const msg = validateField(q.type, val, q.required, q);
      if (!msg && q.type === 'number' && val !== '') {
        if (q.min != null && q.min !== '' && val < Number(q.min)) { showErr(fld, `O valor mínimo é ${q.min}`); return; }
        if (q.max != null && q.max !== '' && val > Number(q.max)) { showErr(fld, `O valor máximo é ${q.max}`); return; }
      }
      if (msg) { showErr(fld, msg); return; }
      if (val === '' || val == null) delete S.answers[q.id]; else S.answers[q.id] = val;
    } else if (q.type === 'dropdown' && $('select[data-in]', body)) {
      const val = $('select[data-in]', body).value;
      if (!val && q.required) { showErr($('.field', body), st().requiredMessage || 'Selecione uma opção'); return; }
      S.answers[q.id] = val || undefined;
    } else if (q.type !== 'statement') {
      const v = S.answers[q.id];
      if (q.required && !E.isAnswered(v)) { showErr(qerr, q.type === 'multiple' ? 'Selecione pelo menos uma opção' : st().requiredMessage || 'Escolha uma opção para continuar'); return; }
      if (q.type === 'multiple' && q.minChoices && (v || []).length < q.minChoices) { showErr(qerr, `Selecione pelo menos ${q.minChoices} opções`); return; }
    }
    const extra = $('[data-extra]', card);
    if (extra) {
      if (q.extra.required && !extra.value.trim()) { showErr(extra.parentElement, 'Este campo é obrigatório'); return; }
      if (extra.value.trim()) S.answers[q.id + ':extra'] = extra.value.trim(); else delete S.answers[q.id + ':extra'];
    }
    advance(q);
  }

  function advance(q) {
    if (S.screen !== 'question' || S.current !== q.id) return;
    const step = E.nextStep(cfg, S.answers, q.id);
    S.history.push(q.id);
    try { if (!PREVIEW) { window.dataLayer = window.dataLayer || []; window.dataLayer.push({ event: 'wta_step', form_id: form.id, step: S.history.length, question_id: q.id, question_key: q.key || q.id }); } } catch {}
    lastDir = 1;
    if (step.question) {
      S.current = step.question.id;
      sync(false).then(checkEvents);
      showQuestion(step.question.id);
    } else {
      S.current = null;
      finish(step.end);
    }
  }

  function back() {
    if (S.screen !== 'question') return;
    lastDir = -1;
    if (!S.history.length) { if ((cfg.welcome || {}).enabled) renderWelcome(); return; }
    const prev = S.history.pop();
    showQuestion(prev);
  }

  /* ---------- final ---------- */
  function finish(endTarget) {
    const ctx = E.makeCtx(cfg, S.answers);
    const forced = typeof endTarget === 'string' ? endTarget : null;
    const ending = E.selectEnding(cfg, ctx, forced) || { id: 'default', type: 'message', title: 'Obrigado!', text: 'Recebemos suas respostas.' };
    S.endingId = ending.id; S.completed = true; S.screen = 'ending';
    persist();
    sync(true).then(() => { checkEvents(); if (!S.fired.complete) { S.fired.complete = 1; fire('complete'); persist(); } });
    renderEnding(ending);
  }

  function noticesHtml(ending, ctx) {
    return (ending.notices || []).filter((n) => n && n.text && (!n.when || E.evalCondition(n.when, ctx)))
      .map((n) => `<div class="notice">${I.users}<span>${md(n.text)}</span></div>`).join('');
  }
  function buttonsHtml(buttons) {
    const list = (buttons || []).filter((b) => b && b.label && b.url);
    return list.length ? `<div class="end-buttons">${list.map((b, i) => `<a class="btn ${i ? 'ghost' : ''}" href="${esc(withParams(b.url, b.passParams))}" target="${b.newTab ? '_blank' : '_top'}" rel="noopener">${esc(b.label)} ${I.arrow}</a>`).join('')}</div>` : '';
  }
  function withParams(url, pass) {
    if (!url) return url;
    if (pass === false) return url;
    try {
      const u = new URL(url, location.href);
      const c = E.extractContact(cfg, S.answers);
      ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid'].forEach((k) => { if (TRACK[k] && !u.searchParams.has(k)) u.searchParams.set(k, TRACK[k]); });
      if (pass) { if (c.name) u.searchParams.set('name', c.name); if (c.email) u.searchParams.set('email', c.email); if (c.phone_e164) u.searchParams.set('phone', c.phone_e164); if (S.rid) u.searchParams.set('rid', S.rid); }
      return u.toString();
    } catch { return url; }
  }

  function renderEnding(ending) {
    const ctx = E.makeCtx(cfg, S.answers);
    if (ending.type === 'calendar') return renderCalendar(ending, ctx);
    const r = ending.redirect || {};
    const redirect = (ending.type === 'redirect' || r.url) && r.url && !PREVIEW;
    const delay = ending.type === 'redirect' ? Math.max(0, Number(r.delay) || 0) : Math.max(1, Number(r.delay) || 4);
    mount(`<div class="stagger">
      <div class="end-icon">${I.party}</div>
      <h1 class="q-title">${md(ending.title || 'Obrigado!')}</h1>
      ${ending.text ? `<p class="end-text">${md(ending.text)}</p>` : ''}
      ${ending.image ? `<img class="end-img" src="${esc(ending.image)}" alt="">` : ''}
      ${videoHtml(ending.videoUrl)}
      ${noticesHtml(ending, ctx)}
      ${buttonsHtml(ending.buttons)}
      ${redirect ? `<div class="redirect-note">Redirecionando em <b data-count>${delay}</b>s...<div class="redirect-bar"><i></i></div></div>` : ''}
    </div>`, {
      after: (card) => {
        if (!redirect) return;
        const bar = $('.redirect-bar i', card);
        bar.style.transition = `width ${Math.max(delay, 0.6)}s linear`; requestAnimationFrame(() => { bar.style.width = '100%'; });
        let left = delay; const cnt = $('[data-count]', card);
        const t = setInterval(() => { left--; if (cnt) cnt.textContent = Math.max(left, 0); }, 1000);
        setTimeout(() => { clearInterval(t); chain.then(() => { location.href = withParams(r.url, r.passParams !== false); }); }, Math.max(delay * 1000, 700));
      }
    });
  }

  function videoHtml(url) {
    if (!url) return '';
    let m;
    if ((m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/.exec(url))) {
      const vertical = /shorts\//.test(url);
      return `<div class="video${vertical ? ' vertical' : ''}"><iframe src="https://www.youtube-nocookie.com/embed/${m[1]}?rel=0&modestbranding=1&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
    }
    if ((m = /vimeo\.com\/(?:video\/)?(\d+)/.exec(url))) return `<div class="video"><iframe src="https://player.vimeo.com/video/${m[1]}?dnt=1" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
    if (/\.(mp4|webm)(\?|$)/i.test(url) || url.startsWith('/uploads/') || url.includes('/files/download/')) return `<div class="video"><video src="${esc(url)}" controls playsinline preload="metadata"></video></div>`;
    return '';
  }

  function calendarUrl(ending) {
    const c = ending.calendar || {};
    let url = (c.url || '').trim();
    if (!url) return '';
    if (c.provider === 'google' && /calendar\.google\.com|calendar\.app\.google/.test(url) && !/gv=true/.test(url)) url += (url.includes('?') ? '&' : '?') + 'gv=true';
    return url;
  }

  /* ---------- agenda do CRM (horários livres do responsável, reserva na própria Agenda) ---------- */
  function previewSlots(a) {
    a = a || {};
    const wd = Array.isArray(a.weekdays) && a.weekdays.length ? a.weekdays.map(Number) : [1, 2, 3, 4, 5];
    const [fh, fm] = String(a.from || '09:00').split(':').map(Number), [th, tm] = String(a.to || '18:00').split(':').map(Number);
    const dur = Number(a.duration) || 45, step = Number(a.step) || 30, days = [];
    for (let i = 1; days.length < 5 && i < 30; i++) {
      const d = new Date(); d.setDate(d.getDate() + i); d.setHours(0, 0, 0, 0);
      if (!wd.includes(((d.getDay() + 6) % 7) + 1)) continue;
      const slots = [];
      for (let m = fh * 60 + fm; m + dur <= th * 60 + tm; m += step) { const t = new Date(d.getTime() + m * 60000); slots.push({ start: t.toISOString(), label: t.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }); }
      days.push({ date: d.toISOString().slice(0, 10), label: d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' }).replace(/\./g, ''), slots });
    }
    return { days };
  }

  function renderAgenda(ending, ctx) {
    const c = ending.calendar || {};
    mount(`<div class="stagger">
      <h1 class="q-title">${md(ending.title || 'Escolha o melhor horário')}</h1>
      ${ending.text ? `<p class="end-text">${md(ending.text)}</p>` : ''}
      ${noticesHtml(ending, ctx)}
      <div class="agenda" data-ag><div class="loading">Carregando horários disponíveis...</div></div>
    </div>`, {
      cardClass: 'cal-card', after: (card) => {
        const box = $('[data-ag]', card);
        let data = null, day = 0, pick = null, busy = false;
        const paint = (msg) => {
          if (!data || !data.days.length) { box.innerHTML = `<div class="loading">${esc(msg || 'Nenhum horário livre nos próximos dias. Fale com a gente pelo WhatsApp.')}</div>`; return; }
          const d = data.days[day] || data.days[0];
          box.innerHTML = `${msg ? `<p class="ag-msg" role="alert">${esc(msg)}</p>` : ''}
            <div class="ag-days" role="group" aria-label="Dia">${data.days.map((x, i) => `<button type="button" class="ag-day${i === day ? ' on' : ''}" aria-pressed="${i === day}" data-day="${i}">${esc(x.label)}</button>`).join('')}</div>
            <div class="ag-times" role="group" aria-label="Horário">${d.slots.map((x) => `<button type="button" class="ag-time${pick === x.start ? ' on' : ''}" aria-pressed="${pick === x.start}" data-start="${esc(x.start)}">${esc(x.label)}</button>`).join('')}</div>
            <div class="actions"><button class="btn" type="button" data-act="book" ${pick ? '' : 'disabled'}>${esc(c.crm && c.crm.confirmLabel || 'Confirmar horário')} ${I.check}</button></div>`;
          box.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => { day = Number(b.dataset.day); pick = null; paint(); }));
          box.querySelectorAll('[data-start]').forEach((b) => b.addEventListener('click', () => { pick = b.dataset.start; paint(); }));
          const go = $('[data-act="book"]', box);
          if (go) go.addEventListener('click', () => book());
        };
        const load = async (msg) => {
          if (PREVIEW || !S.rid) { data = previewSlots(c.crm); return paint(msg); }
          await chain;
          data = await api('POST', `/api/p/responses/${S.rid}/slots`, { token: S.token, endingId: ending.id });
          if (data && data.scheduled && data.meeting) { S.screen = 'confirm'; S.meeting = data.meeting; persist(); return renderConfirmation(ending, data.meeting); }
          paint(data ? msg : 'Não foi possível carregar a agenda. Tente de novo em instantes.');
        };
        const book = async () => {
          if (!pick || busy) return;
          busy = true;
          if (PREVIEW || !S.rid) { S.screen = 'confirm'; return renderConfirmation(ending, { start_time: pick, title: ending.title }); }
          await chain;
          const r = await api('POST', `/api/p/responses/${S.rid}/book`, { token: S.token, endingId: ending.id, start: pick });
          busy = false;
          if (!r || !r.meeting) { pick = null; return load('Este horário acabou de ser ocupado. Escolha outro.'); }
          S.screen = 'confirm';
          if (!S.fired.schedule) { S.fired.schedule = 1; fire('schedule'); }
          S.meeting = r.meeting; persist();
          renderConfirmation(ending, r.meeting);
        };
        load();
      }
    });
  }

  function renderCalendar(ending, ctx) {
    const c = ending.calendar || {};
    if (c.provider === 'crm') return renderAgenda(ending, ctx);
    const url = calendarUrl(ending);
    const contact = E.extractContact(cfg, S.answers);
    const showDone = c.provider !== 'calendly' || c.showDoneButton;
    mount(`<div class="stagger">
      <h1 class="q-title">${md(ending.title || 'Escolha o melhor horário')}</h1>
      ${ending.text ? `<p class="end-text">${md(ending.text)}</p>` : ''}
      ${noticesHtml(ending, ctx)}
      <div class="calendar" data-cal>${url ? '<div class="loading">Carregando horários disponíveis...</div>' : '<div class="loading">Agenda ainda não configurada.</div>'}</div>
      ${showDone && url ? `<div class="actions"><button class="btn" type="button" data-act="done">${esc(c.doneLabel || 'Já escolhi meu horário')} ${I.check}</button></div>` : ''}
    </div>`, {
      cardClass: 'cal-card', after: (card) => {
        card.style.maxWidth = '1000px';
        const box = $('[data-cal]', card);
        const done = $('[data-act="done"]', card);
        if (done) done.addEventListener('click', () => scheduled({ provider: c.provider || 'manual' }));
        if (!url) return;
        if (c.provider === 'calendly') {
          const go = () => {
            box.innerHTML = '';
            const u = new URL(url);
            u.searchParams.set('hide_gdpr_banner', '1');
            const prim = (cfg.theme || {}).primary; if (prim) u.searchParams.set('primary_color', prim.replace('#', ''));
            window.Calendly.initInlineWidget({
              url: u.toString(), parentElement: box,
              prefill: { name: contact.name || undefined, email: contact.email || undefined, customAnswers: contact.phone_e164 ? { a1: contact.phone_e164 } : undefined },
              utm: { utmSource: TRACK.utm_source, utmMedium: TRACK.utm_medium, utmCampaign: TRACK.utm_campaign, utmContent: TRACK.utm_content, utmTerm: TRACK.utm_term }
            });
            const fr = $('iframe', box); if (fr) fr.style.height = (c.height || 700) + 'px';
          };
          if (window.Calendly) go();
          else { const s = document.createElement('script'); s.src = 'https://assets.calendly.com/assets/external/widget.js'; s.async = true; s.onload = go; document.head.appendChild(s); }
        } else {
          box.innerHTML = `<iframe src="${esc(url)}" style="height:${Number(c.height) || 700}px" loading="lazy" title="Agenda"></iframe>`;
        }
      }
    });
  }

  window.addEventListener('message', (e) => {
    if (!/calendly\.com$/.test((() => { try { return new URL(e.origin).hostname; } catch { return ''; } })())) return;
    const d = e.data || {};
    if (d.event === 'calendly.event_scheduled') {
      const p = d.payload || {};
      scheduled({ provider: 'calendly', event_uri: p.event && p.event.uri, invitee_uri: p.invitee && p.invitee.uri });
    }
  });

  async function scheduled(info) {
    if (S.screen === 'confirm') return;
    const ending = (cfg.endings || []).find((x) => x.id === S.endingId) || {};
    S.screen = 'confirm';
    if (!S.fired.schedule) { S.fired.schedule = 1; fire('schedule'); }
    persist();
    let meeting = null;
    if (!PREVIEW && S.rid) {
      await chain;
      const r = await api('POST', `/api/p/responses/${S.rid}/scheduled`, Object.assign({ token: S.token }, info));
      meeting = r && r.meeting;
    }
    S.meeting = meeting; persist();
    renderConfirmation(ending, meeting);
  }

  function renderConfirmation(ending, meeting) {
    const c = ending.confirmation || {};
    const ctx = E.makeCtx(cfg, S.answers);
    let box = '';
    if (meeting && meeting.start_time) {
      const d = new Date(meeting.start_time);
      const tz = 'America/Sao_Paulo';
      const day = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', timeZone: tz });
      const hour = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: tz });
      const mon = d.toLocaleDateString('pt-BR', { month: 'short', timeZone: tz }).replace('.', '');
      const dd = d.toLocaleDateString('pt-BR', { day: '2-digit', timeZone: tz });
      const fmt = (x) => x.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const end = meeting.end_time ? new Date(meeting.end_time) : new Date(d.getTime() + 3600000);
      const gcal = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(meeting.title || ending.title || 'Reunião')}&dates=${fmt(d)}/${fmt(end)}&details=${encodeURIComponent(meeting.location || '')}&location=${encodeURIComponent(meeting.location || '')}`;
      box = `<div class="meeting-box"><div class="cal-ico">${esc(mon)}<b>${esc(dd)}</b></div><div><strong style="text-transform:capitalize">${esc(day)}</strong><span>às ${esc(hour)} (horário de Brasília)</span></div></div>
        <div class="end-buttons" style="margin-bottom:18px"><a class="btn ghost" href="${esc(gcal)}" target="_blank" rel="noopener">Adicionar ao Google Agenda ${I.arrow}</a></div>`;
    }
    mount(`<div class="stagger">
      <div class="end-icon">${I.party}</div>
      <h1 class="q-title">${md(c.title || 'Reunião confirmada!')}</h1>
      ${box}
      ${c.text ? `<p class="end-text">${md(c.text)}</p>` : ''}
      ${videoHtml(c.videoUrl)}
      ${c.notice ? `<div class="notice">${I.whats}<span>${md(c.notice)}</span></div>` : ''}
      ${noticesHtml({ notices: c.notices || [] }, ctx)}
      ${buttonsHtml(c.buttons)}
    </div>`);
  }

  /* ---------- teclado ---------- */
  document.addEventListener('keydown', (e) => {
    if (S.screen === 'welcome' && e.key === 'Enter') { const b = $('[data-act="start"]'); if (b) { e.preventDefault(); b.click(); } return; }
    if (S.screen !== 'question') return;
    const q = qById(S.current); if (!q) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (e.key === 'Enter' && !e.shiftKey) {
      if (tag === 'textarea' && !(e.ctrlKey || e.metaKey)) return;
      if (e.target.matches && e.target.matches('[data-filter]')) return;
      if (tag === 'button' && e.target.classList.contains('opt')) return;
      const nb = $('[data-act="next"]'); if (nb) { e.preventDefault(); nb.click(); }
      return;
    }
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[a-z]$/i.test(e.key) && E.hasOptions(q)) {
      const i = e.key.toUpperCase().charCodeAt(0) - 65;
      const b = $$('.options .opt')[i]; if (b) { e.preventDefault(); b.click(); }
    }
  });

  /* ---------- pré-visualização ao vivo (painel) ---------- */
  function previewFocus(focus) {
    S.answers = S.answers || {};
    lastDir = 1;
    if (!focus || focus === 'welcome') { if ((cfg.welcome || {}).enabled) return renderWelcome(); return startQuestions(); }
    if (focus.startsWith('end:')) {
      const e = (cfg.endings || []).find((x) => x.id === focus.slice(4));
      if (e) { S.screen = 'ending'; S.endingId = e.id; return renderEnding(e); }
    }
    if (focus.startsWith('confirm:')) {
      const e = (cfg.endings || []).find((x) => x.id === focus.slice(8));
      if (e) { S.screen = 'confirm'; S.endingId = e.id; return renderConfirmation(e, { start_time: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 13) + ':00:00Z' }); }
    }
    if (qById(focus)) { const idx = cfg.questions.findIndex((q) => q.id === focus); S.history = cfg.questions.slice(0, idx).map((q) => q.id); showQuestion(focus); }
  }
  if (PREVIEW) {
    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || !e.data || e.data.type !== 'wtaf:config') return;
      cfg = e.data.config; applyTheme();
      if (e.data.focus !== undefined) previewFocus(e.data.focus);
      else if (S.screen === 'question' && S.current) showQuestion(S.current);
      else if (S.screen === 'welcome') renderWelcome();
    });
    window.parent && window.parent.postMessage({ type: 'wtaf:ready' }, location.origin);
  }

  /* ---------- início ---------- */
  applyTheme();
  if (st().closed && !PREVIEW) {
    mount(`<div class="closed"><h1 class="q-title">${esc(st().closedMessage || 'Formulário fechado')}</h1></div>`);
    return;
  }
  if (!PREVIEW) {
    try { window.dataLayer = window.dataLayer || []; window.dataLayer.push({ event: 'wta_page_view', form_id: form.id, form_name: form.name, page_view_id: window.__wtafPv }); } catch {}
    // registra a visita e envia o PageView pela API de Conversões (mesmo ID do pixel → sem duplicar)
    let sent = false;
    const sendView = () => {
      if (sent) return; sent = true;
      const first = !sessionStorage.getItem('wtaf:v:' + form.id);
      try { sessionStorage.setItem('wtaf:v:' + form.id, '1'); } catch {}
      const body = JSON.stringify(Object.assign({ count: first, event_id: window.__wtafPv || null, page_url: location.href }, lateTracking()));
      try { navigator.sendBeacon ? navigator.sendBeacon(`/api/p/${form.id}/view`, new Blob([body], { type: 'application/json' })) : fetch(`/api/p/${form.id}/view`, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } }); } catch {}
    };
    setTimeout(sendView, 1200);
    addEventListener('pagehide', sendView);
  }
  const resumed = restore();
  if (resumed && S.completed && S.endingId) {
    const e = (cfg.endings || []).find((x) => x.id === S.endingId);
    if (e && S.screen === 'confirm') renderConfirmation(e, S.meeting);
    else if (e) renderEnding(e); else renderWelcome();
  } else if (resumed && S.current && qById(S.current)) {
    showQuestion(S.current);
  } else if ((cfg.welcome || {}).enabled) renderWelcome();
  else startQuestions();
})();
