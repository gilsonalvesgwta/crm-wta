/* Webinários do CRM: página de inscrição e sala (vídeo travado no ponto da sessão,
   chat, suporte, oferta e avisos de compra). Sem dependências; o player do YouTube e o
   hls.js (Bunny) são carregados só quando precisam. */
(function () {
  'use strict';
  var boot = JSON.parse(document.getElementById('boot').textContent);
  var app = document.getElementById('app');
  var V = boot.view;
  var L = {
    pt: {
      name: 'Seu nome', email: 'Seu melhor e-mail', phone: 'Seu WhatsApp com DDD', choose: 'Escolha o horário', now: 'Assista agora',
      next: 'Próxima sessão', soon: 'A próxima sessão começa em poucos minutos', registered: 'Inscrição feita!', enter: 'Entrar na sala', already: 'Você já está inscrito.',
      startsIn: 'A aula começa em', starting: 'Começando…', ended: 'Esta sessão terminou.', replayOver: 'O replay não está mais disponível.',
      sound: 'Clique para ativar o som', chat: 'Chat', support: 'Suporte', send: 'Enviar', write: 'Escreva sua mensagem…',
      disabled: 'Comentários desativados…', supportHello: 'Tem alguma dúvida? Escreva aqui: só a nossa equipe vê.', you: 'Você', team: 'equipe',
      previous: 'turma anterior', watching: 'assistindo', atLive: 'no ao vivo', offerEnds: 'A condição termina em', bought: 'acabou de garantir a vaga!',
      play: 'Continuar', pause: 'Pausar', wait: 'Aguarde…', error: 'Não foi possível enviar. Tente de novo.', sessionOn: 'Sua sessão:',
      notYet: 'O chat abre quando a aula começar.', thanks: 'Recebemos sua mensagem. Já te respondemos por aqui.', required: 'Preencha este campo.'
    },
    en: {
      name: 'Your name', email: 'Your best email', phone: 'Your WhatsApp', choose: 'Choose a time', now: 'Watch now',
      next: 'Next session', soon: 'The next session starts in a few minutes', registered: 'You are in!', enter: 'Enter the room', already: 'You are already registered.',
      startsIn: 'Class starts in', starting: 'Starting…', ended: 'This session has ended.', replayOver: 'The replay is no longer available.',
      sound: 'Click to turn on the sound', chat: 'Chat', support: 'Support', send: 'Send', write: 'Write your message…',
      disabled: 'Comments are off…', supportHello: 'Any questions? Write here: only our team sees it.', you: 'You', team: 'team',
      previous: 'previous class', watching: 'watching', atLive: 'at the live', offerEnds: 'This offer ends in', bought: 'just got in!',
      play: 'Resume', pause: 'Pause', wait: 'Please wait…', error: 'Could not send. Try again.', sessionOn: 'Your session:',
      notYet: 'The chat opens when the class starts.', thanks: 'We got your message and will reply here.', required: 'Fill in this field.'
    },
    es: {
      name: 'Tu nombre', email: 'Tu mejor e-mail', phone: 'Tu WhatsApp', choose: 'Elige el horario', now: 'Mira ahora',
      next: 'Próxima sesión', soon: 'La próxima sesión empieza en pocos minutos', registered: '¡Inscripción hecha!', enter: 'Entrar a la sala', already: 'Ya estás inscrito.',
      startsIn: 'La clase empieza en', starting: 'Empezando…', ended: 'Esta sesión terminó.', replayOver: 'La repetición ya no está disponible.',
      sound: 'Haz clic para activar el sonido', chat: 'Chat', support: 'Soporte', send: 'Enviar', write: 'Escribe tu mensaje…',
      disabled: 'Comentarios desactivados…', supportHello: '¿Tienes dudas? Escribe aquí: solo nuestro equipo lo ve.', you: 'Tú', team: 'equipo',
      previous: 'grupo anterior', watching: 'viendo', atLive: 'en el directo', offerEnds: 'La oferta termina en', bought: '¡acaba de asegurar su lugar!',
      play: 'Continuar', pause: 'Pausar', wait: 'Espera…', error: 'No se pudo enviar. Inténtalo de nuevo.', sessionOn: 'Tu sesión:',
      notYet: 'El chat se abre cuando empiece la clase.', thanks: 'Recibimos tu mensaje. Te respondemos aquí.', required: 'Completa este campo.'
    }
  }[V.room.language || 'pt'];
  var LOCALE = { pt: 'pt-BR', en: 'en-US', es: 'es-ES' }[V.room.language || 'pt'];
  var KEY = 'wbn:' + boot.slug;

  // ---- utilidades -------------------------------------------------------------------
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'class') el.className = attrs[k];
      else if (k === 'text') el.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) el.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), credentials: 'omit' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.title || 'erro'); e.status = r.status; e.body = j; throw e; } return j; }); });
  }
  function store(v) { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch (e) { /* navegador sem armazenamento */ } }
  function stored() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function fmtDate(iso) {
    var d = new Date(iso);
    return d.toLocaleDateString(LOCALE, { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: V.schedule.timezone }) + ' · ' +
      d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', timeZone: V.schedule.timezone });
  }
  function clock(s) {
    s = Math.max(0, Math.floor(s));
    var hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
    return (hh ? hh + ':' : '') + (hh && mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss;
  }
  function track(ev, data) { try { if (window.fbq) window.fbq('track', ev, data || {}); if (window.gtag) window.gtag('event', ev, data || {}); } catch (e) { /* sem pixel */ } }
  function maskPhone(v) {
    var d = v.replace(/\D/g, '').slice(0, 11);
    if (d.length <= 2) return d.length ? '(' + d : '';
    if (d.length <= 7) return '(' + d.slice(0, 2) + ') ' + d.slice(2);
    return '(' + d.slice(0, 2) + ') ' + d.slice(2, d.length - 4) + '-' + d.slice(-4);
  }
  function utms() {
    var q = new URLSearchParams(location.search), out = {};
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'src', 'sck'].forEach(function (k) { if (q.get(k)) out[k] = q.get(k); });
    document.cookie.split(';').forEach(function (c) { var p = c.trim().split('='); if (p[0] === '_fbp' || p[0] === '_fbc') out[p[0].slice(1)] = p[1]; });
    out.page_url = location.href.slice(0, 300);
    return out;
  }
  function logo() { return V.room.logo ? h('img', { class: 'logo', src: V.room.logo, alt: '' }) : null; }

  // ---- inscrição ---------------------------------------------------------------------
  function registerPage() {
    var R = V.registration;
    var mine = stored();
    var chosen = boot.sessions && boot.sessions[0] ? boot.sessions[0] : null;
    var err = h('p', { class: 'form-error', role: 'alert' });
    var name = h('input', { id: 'f-name', name: 'name', autocomplete: 'name', required: 'required', maxlength: '120' });
    var email = R.askEmail ? h('input', { id: 'f-email', name: 'email', type: 'email', autocomplete: 'email', maxlength: '200', required: R.emailRequired ? 'required' : null }) : null;
    var phone = R.askPhone ? h('input', { id: 'f-phone', name: 'phone', type: 'tel', inputmode: 'tel', autocomplete: 'tel', required: R.phoneRequired ? 'required' : null, oninput: function () { phone.value = maskPhone(phone.value); } }) : null;
    var btn = h('button', { type: 'submit', class: 'btn-primary' }, [R.buttonText || L.enter]);
    function field(label, input, id) { return h('label', { class: 'field', for: id }, [h('span', { text: label }), input]); }
    var sessionPicker = null;
    if (V.schedule.mode === 'fixed' && boot.sessions && boot.sessions.length > 1) {
      sessionPicker = h('div', { class: 'sessions', role: 'radiogroup', 'aria-label': L.choose }, boot.sessions.map(function (s, i) {
        var input = h('input', { type: 'radio', name: 'session', value: s, checked: i === 0 ? 'checked' : null, onchange: function () { chosen = s; } });
        return h('label', { class: 'session' }, [input, h('span', { text: fmtDate(s) })]);
      }));
    }
    var when = V.schedule.mode === 'on_click' ? L.now : V.schedule.mode === 'jit' ? L.soon : (chosen ? fmtDate(chosen) : '');
    var form = h('form', { class: 'reg-form', novalidate: 'novalidate', onsubmit: function (e) {
      e.preventDefault();
      err.textContent = '';
      var missing = [name, email, phone].filter(function (i) { return i && i.required && !i.value.trim(); })[0];
      if (missing) { err.textContent = L.required; missing.focus(); return; }
      btn.disabled = true; btn.textContent = L.wait;
      post('/api/w/' + boot.slug + '/register', { name: name.value, email: email ? email.value : '', phone: phone ? phone.value : '', session: chosen, tracking: utms() })
        .then(function (r) {
          store({ id: r.id, token: r.token, sessionAt: r.sessionAt });
          track('Lead', { content_name: boot.name });
          location.href = '/w/' + boot.slug + '/sala';
        })
        .catch(function (e2) {
          var list = (e2.body && e2.body.errors) || [];
          err.textContent = list.length ? list.map(function (x) { return x.message; }).join(' ') : (e2.body && e2.body.title) || L.error;
          btn.disabled = false; btn.textContent = R.buttonText || L.enter;
        });
    } }, [
      field(L.name, name, 'f-name'), email ? field(L.email, email, 'f-email') : null, phone ? field(L.phone, phone, 'f-phone') : null,
      sessionPicker ? h('p', { class: 'muted small', text: L.choose }) : null, sessionPicker, err, btn
    ]);
    var already = mine && mine.sessionAt && Date.now() < new Date(mine.sessionAt).getTime() + V.video.durationSeconds * 1000 + (V.replay.enabled ? V.replay.hours * 3600000 : 0)
      ? h('div', { class: 'already' }, [h('span', { text: L.already }), h('a', { class: 'btn-ghost', href: '/w/' + boot.slug + '/sala' }, [L.enter])]) : null;
    app.innerHTML = '';
    app.appendChild(h('div', { class: 'reg' }, [
      h('header', { class: 'reg-top' }, [logo()]),
      h('section', { class: 'reg-hero' }, [
        h('div', { class: 'reg-copy' }, [
          when ? h('p', { class: 'eyebrow' }, [h('span', { class: 'dot' }), when]) : null,
          h('h1', { text: R.headline || V.room.title || boot.name }),
          R.subheadline ? h('p', { class: 'lead', text: R.subheadline }) : null,
          R.bullets && R.bullets.length ? h('ul', { class: 'bullets' }, R.bullets.map(function (b) { return h('li', { text: b }); })) : null,
          R.image ? h('img', { class: 'reg-image', src: R.image, alt: '' }) : null
        ]),
        h('div', { class: 'reg-card' }, [already, form])
      ])
    ]));
  }

  // ---- sala ---------------------------------------------------------------------------
  function roomPage() {
    var q = new URLSearchParams(location.search);
    var me = q.get('r') && q.get('t') ? { id: q.get('r'), token: q.get('t') } : stored();
    if (q.get('r') && q.get('t')) { store(me); history.replaceState(null, '', location.pathname); }
    if (!me || !me.id || !me.token) { location.href = '/w/' + boot.slug; return; }

    var S = { phase: null, position: 0, playing: false, since: null, supportSince: null, replayFrom: -1, shown: {}, sched: {}, purchases: {}, offerAt: null, ready: false, muted: true, lastLocal: Date.now(), basePos: 0 };
    var badge = h('span', { class: 'badge' }, [h('i', { class: 'live-dot' }), h('b', { text: V.room.badgeText })]);
    var viewers = h('span', { class: 'viewers', hidden: 'hidden' });
    var stage = h('div', { class: 'stage' });
    var shield = h('div', { class: 'shield', 'aria-hidden': 'true', oncontextmenu: function (e) { e.preventDefault(); } });
    var soundBtn = h('button', { class: 'sound', type: 'button', hidden: 'hidden', onclick: unmute }, [h('span', { class: 'sound-ico', 'aria-hidden': 'true', text: '🔊' }), L.sound]);
    var playBtn = h('button', { class: 'replay-play', type: 'button', hidden: 'hidden', onclick: togglePlay }, [L.pause]);
    var waiting = h('div', { class: 'waiting', hidden: 'hidden' });
    var videoBox = h('div', { class: 'video' }, [stage, shield, h('div', { class: 'video-top' }, [badge, viewers]), soundBtn, playBtn, waiting]);

    var chatList = h('div', { class: 'msgs', role: 'log', 'aria-live': 'polite' });
    var pinned = h('div', { class: 'pinned', hidden: 'hidden' });
    var chatInput = h('input', { class: 'chat-input', maxlength: '500', placeholder: L.write, 'aria-label': L.write });
    var chatForm = V.chat.allowComments
      ? h('form', { class: 'composer', onsubmit: function (e) { e.preventDefault(); sendChat(); } }, [chatInput, h('button', { class: 'btn-send', type: 'submit', 'aria-label': L.send }, ['➤'])])
      : h('div', { class: 'composer off', text: L.disabled });
    var supList = h('div', { class: 'msgs support', role: 'log', 'aria-live': 'polite' }, [h('p', { class: 'muted small center', text: L.supportHello })]);
    var supInput = h('input', { class: 'chat-input', maxlength: '800', placeholder: L.write, 'aria-label': L.write });
    var supForm = h('form', { class: 'composer', onsubmit: function (e) { e.preventDefault(); sendSupport(); } }, [supInput, h('button', { class: 'btn-send', type: 'submit', 'aria-label': L.send }, ['➤'])]);
    var tabChat = h('button', { type: 'button', role: 'tab', class: 'tab on', 'aria-selected': 'true', onclick: function () { tab('chat'); } }, [L.chat]);
    var tabSup = h('button', { type: 'button', role: 'tab', class: 'tab', 'aria-selected': 'false', onclick: function () { tab('support'); } }, [L.support]);
    var paneChat = h('div', { class: 'pane', role: 'tabpanel' }, [pinned, chatList, chatForm]);
    var paneSup = h('div', { class: 'pane', role: 'tabpanel', hidden: 'hidden' }, [supList, supForm]);
    var offerBox = h('div', { class: 'offer', hidden: 'hidden' });
    var toasts = h('div', { class: 'toasts', 'aria-live': 'polite' });
    var side = h('aside', { class: 'side' }, [
      V.chat.enabled || V.support.enabled ? h('div', { class: 'tabs', role: 'tablist' }, [V.chat.enabled ? tabChat : null, V.support.enabled ? tabSup : null]) : null,
      V.chat.enabled ? paneChat : null, V.support.enabled ? paneSup : null
    ]);
    if (!V.chat.enabled && V.support.enabled) { paneSup.hidden = false; tabSup.className = 'tab on'; }
    app.innerHTML = '';
    app.appendChild(h('div', { class: 'room' }, [
      h('header', { class: 'room-top' }, [logo(), h('h1', { text: V.room.title || boot.name }), V.room.presenter ? h('span', { class: 'muted small', text: V.room.presenter }) : null]),
      h('div', { class: 'room-body' }, [h('div', { class: 'main' }, [videoBox, offerBox]), side]),
      toasts
    ]));
    function tab(which) {
      var c = which === 'chat';
      paneChat.hidden = !c; paneSup.hidden = c;
      tabChat.className = 'tab' + (c ? ' on' : ''); tabSup.className = 'tab' + (c ? '' : ' on');
      tabChat.setAttribute('aria-selected', String(c)); tabSup.setAttribute('aria-selected', String(!c));
    }

    // -- player (YouTube ou HLS do Bunny), sem controles e sem avançar ---------------
    var P = null;
    function now() { return S.phase === 'live' ? S.basePos + (Date.now() - S.lastLocal) / 1000 : (P ? P.time() : 0); }
    function makePlayer(start) {
      if (V.video.provider === 'bunny' && V.video.hlsUrl) return hlsPlayer(start);
      return ytPlayer(start);
    }
    function hlsPlayer(start) {
      var v = h('video', { playsinline: 'playsinline', 'webkit-playsinline': 'true', muted: 'muted', autoplay: 'autoplay', preload: 'auto', disablepictureinpicture: 'true', controlslist: 'nodownload noplaybackrate', poster: V.video.poster || null });
      v.muted = true;
      stage.appendChild(v);
      function attach() {
        if (v.canPlayType('application/vnd.apple.mpegurl')) v.src = V.video.hlsUrl;
        else if (window.Hls && window.Hls.isSupported()) { var hls = new window.Hls({ startPosition: start }); hls.loadSource(V.video.hlsUrl); hls.attachMedia(v); }
        else v.src = V.video.hlsUrl;
        v.addEventListener('loadedmetadata', function () { try { v.currentTime = start; } catch (e) { /* ainda carregando */ } v.play().catch(function () { soundBtn.hidden = false; }); });
      }
      if (!v.canPlayType('application/vnd.apple.mpegurl') && !window.Hls) {
        var s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js'; s.onload = attach; document.head.appendChild(s);
      } else attach();
      v.addEventListener('ratechange', function () { if (v.playbackRate !== 1) v.playbackRate = 1; });
      v.addEventListener('ended', function () { onEnded(); });
      v.addEventListener('pause', function () { if (S.phase === 'live' && !v.ended) v.play().catch(function () {}); });
      return {
        time: function () { return v.currentTime || 0; },
        seek: function (t) { try { v.currentTime = t; } catch (e) { /* ignora */ } },
        play: function () { return v.play(); }, pause: function () { v.pause(); },
        unmute: function () { v.muted = false; v.volume = 1; v.play().catch(function () {}); },
        isMuted: function () { return v.muted; }, playing: function () { return !v.paused && !v.ended; }
      };
    }
    function ytPlayer(start) {
      var holder = h('div', { id: 'yt-' + Math.random().toString(36).slice(2) });
      stage.appendChild(h('div', { class: 'yt-crop' }, [holder]));
      var yt = null, readyFns = [];
      function create() {
        yt = new window.YT.Player(holder.id, {
          videoId: V.video.youtubeId, host: 'https://www.youtube-nocookie.com',
          playerVars: { autoplay: 1, mute: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, cc_load_policy: 0, start: Math.floor(start), origin: location.origin },
          events: {
            onReady: function () { yt.mute(); yt.seekTo(start, true); yt.playVideo(); S.ready = true; readyFns.forEach(function (f) { f(); }); },
            onStateChange: function (e) {
              if (e.data === 0) onEnded();
              if (e.data === 2 && S.phase === 'live') yt.playVideo();
              if (e.data === 1 && yt.getPlaybackRate && yt.getPlaybackRate() !== 1) yt.setPlaybackRate(1);
            }
          }
        });
      }
      if (window.YT && window.YT.Player) create();
      else {
        var prev = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = function () { if (prev) prev(); create(); };
        var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
      }
      return {
        time: function () { return yt && yt.getCurrentTime ? yt.getCurrentTime() || 0 : 0; },
        seek: function (t) { if (yt && yt.seekTo) yt.seekTo(t, true); },
        play: function () { if (yt && yt.playVideo) yt.playVideo(); return Promise.resolve(); },
        pause: function () { if (yt && yt.pauseVideo) yt.pauseVideo(); },
        unmute: function () { if (yt && yt.unMute) { yt.unMute(); yt.setVolume(100); yt.playVideo(); } else readyFns.push(function () { yt.unMute(); }); },
        isMuted: function () { return !yt || !yt.isMuted || yt.isMuted(); },
        playing: function () { return !!(yt && yt.getPlayerState && yt.getPlayerState() === 1); }
      };
    }
    function unmute() { if (P) P.unmute(); soundBtn.hidden = true; S.muted = false; }
    function togglePlay() {
      if (!P) return;
      if (P.playing()) { P.pause(); playBtn.textContent = L.play; } else { P.play(); playBtn.textContent = L.pause; }
    }
    function onEnded() {
      if (S.phase === 'replay') try { localStorage.removeItem(KEY + ':pos'); } catch (e) { /* sem armazenamento */ }
      showEnded(L.ended);
    }
    function showEnded(text) {
      stage.innerHTML = ''; P = null; soundBtn.hidden = true; playBtn.hidden = true;
      waiting.hidden = false; waiting.innerHTML = '';
      waiting.appendChild(h('div', { class: 'wait-box' }, [h('p', { class: 'wait-title', text: text })]));
    }

    // -- espera antes de começar ----------------------------------------------------
    var waitTimer = null;
    function showWaiting(startsIn, sessionAt) {
      waiting.hidden = false; badge.hidden = true;
      var target = Date.now() + startsIn * 1000;
      var num = h('p', { class: 'wait-clock' });
      waiting.innerHTML = '';
      waiting.appendChild(h('div', { class: 'wait-box' }, [
        V.video.poster ? h('img', { class: 'wait-poster', src: V.video.poster, alt: '' }) : null,
        h('p', { class: 'muted', text: L.sessionOn + ' ' + fmtDate(sessionAt) }), h('p', { class: 'wait-title', text: L.startsIn }), num
      ]));
      clearInterval(waitTimer);
      function tick() { var s = (target - Date.now()) / 1000; num.textContent = s > 0 ? clock(s) : L.starting; if (s <= 0) { clearInterval(waitTimer); poll(); } }
      tick(); waitTimer = setInterval(tick, 1000);
    }

    // -- chat --------------------------------------------------------------------------
    function addMsg(list, m, cls) {
      if (m.id && S.shown[m.id]) return;
      if (m.id) S.shown[m.id] = 1;
      var stick = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
      list.appendChild(h('div', { class: 'msg ' + (cls || '') }, [
        h('span', { class: 'who' }, [m.author, cls && cls.indexOf('team') >= 0 ? h('em', { class: 'tag', text: L.team }) : null,
          cls && cls.indexOf('previous') >= 0 ? h('em', { class: 'tag soft', title: L.previous, text: '↺' }) : null]),
        h('span', { class: 'txt', text: m.text })
      ]));
      while (list.children.length > 300) list.removeChild(list.firstChild);
      if (stick) list.scrollTop = list.scrollHeight;
    }
    function scheduledUpTo(pos, catchUp) {
      var due = (boot.scheduled || []).map(function (m, i) { return { i: i, m: m }; }).filter(function (x) { return x.m.at <= pos && !S.sched[x.i]; });
      if (catchUp) due = due.slice(-25);
      due.forEach(function (x) {
        S.sched[x.i] = 1;
        if (x.m.pinned) { pinned.hidden = false; pinned.innerHTML = ''; pinned.appendChild(h('span', { class: 'pin', text: '📌' })); pinned.appendChild(h('b', { text: x.m.author + ': ' })); pinned.appendChild(document.createTextNode(x.m.text)); }
        else addMsg(chatList, { author: x.m.author, text: x.m.text }, 'team');
      });
      (boot.scheduled || []).forEach(function (m, i) { if (m.at <= pos) S.sched[i] = 1; });
    }
    function sendChat() {
      var t = chatInput.value.trim(); if (!t) return;
      chatInput.value = '';
      post('/api/w/r/' + me.id + '/chat', { token: me.token, text: t, position: Math.floor(now()) })
        .then(function () { poll(); })
        .catch(function (e) { chatInput.value = t; toast(e.status === 409 ? L.notYet : (e.body && e.body.title) || L.error); });
    }
    function sendSupport() {
      var t = supInput.value.trim(); if (!t) return;
      supInput.value = '';
      addMsg(supList, { author: L.you, text: t }, 'mine');
      post('/api/w/r/' + me.id + '/support', { token: me.token, text: t })
        .then(function (r) { if (!r.answered) addMsg(supList, { author: L.support, text: L.thanks }, 'team note'); poll(); })
        .catch(function (e) { toast((e.body && e.body.title) || L.error); });
    }

    // -- oferta ------------------------------------------------------------------------
    var offerTimer = null, offerState = null;
    function renderOffer(o, pos) {
      var show = o.enabled && pos >= o.showAt && (o.hideAt == null || pos < o.hideAt);
      if (!show) { offerBox.hidden = true; offerState = null; clearInterval(offerTimer); return; }
      if (!offerBox.hidden && offerState) return;
      offerBox.hidden = false; offerBox.innerHTML = '';
      var count = h('span', { class: 'count' });
      var btn = h('button', { type: 'button', class: 'btn-offer', onclick: function () {
        btn.disabled = true;
        track('InitiateCheckout', { content_name: boot.name });
        var win = window.open('', '_blank');
        post('/api/w/r/' + me.id + '/offer', { token: me.token }).then(function (r) {
          if (win) win.location.href = r.url; else location.href = r.url;
        }).catch(function () { if (win) win.close(); toast(L.error); }).then(function () { btn.disabled = false; });
      } }, [o.buttonText]);
      offerBox.appendChild(h('div', { class: 'offer-card' }, [
        h('div', { class: 'offer-info' }, [
          h('p', { class: 'offer-title', text: o.title }),
          o.description ? h('p', { class: 'offer-desc', text: o.description }) : null,
          h('p', { class: 'offer-price' }, [o.oldPrice ? h('s', { text: o.oldPrice }) : null, o.price ? h('b', { text: o.price }) : null, o.installments ? h('span', { text: o.installments }) : null]),
          o.countdownMinutes ? h('p', { class: 'offer-count' }, [L.offerEnds + ' ', count]) : null
        ]), btn
      ]));
      offerState = { o: o };
      clearInterval(offerTimer);
      if (o.countdownMinutes) {
        offerTimer = setInterval(function () {
          var left = o.showAt + o.countdownMinutes * 60 - now();
          count.textContent = clock(Math.max(0, left));
        }, 500);
      }
      if (!S.offerSeen) { S.offerSeen = true; track('ViewContent', { content_name: boot.name }); }
    }

    function toast(text) {
      var t = h('div', { class: 'toast', text: text });
      toasts.appendChild(t);
      setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 400); }, 4500);
    }

    // -- sincronia com o servidor ------------------------------------------------------
    var busy = false, timer = null, firstState = true;
    function poll() {
      if (busy) return; busy = true;
      var pos = P ? P.time() : 0;
      post('/api/w/r/' + me.id + '/state', {
        token: me.token, position: Math.floor(pos), playing: !!(P && P.playing()), since: S.since, supportSince: S.supportSince, replayFrom: S.replayFrom
      }).then(apply).catch(function (e) {
        if (e.status === 404) { store(null); location.href = '/w/' + boot.slug; }
      }).then(function () { busy = false; });
    }
    function apply(st) {
      var prevPhase = S.phase;
      S.phase = st.phase;
      if (st.liveViewers != null) { viewers.hidden = false; viewers.textContent = '👁 ' + st.liveViewers.toLocaleString(LOCALE) + ' ' + L.atLive; viewers.title = st.liveViewers + ' ' + L.atLive; }
      else if (st.viewers != null && V.room.showViewers) { viewers.hidden = false; viewers.textContent = '👁 ' + st.viewers.toLocaleString(LOCALE); viewers.title = st.viewers + ' ' + L.watching; }
      else viewers.hidden = true;
      if (st.phase === 'waiting') { showWaiting(st.startsIn, st.sessionAt); }
      else if (st.phase === 'ended') { showEnded(L.replayOver); }
      else {
        waiting.hidden = true; badge.hidden = false;
        badge.className = 'badge ' + (st.phase === 'replay' ? 'replay' : 'live');
        badge.querySelector('b').textContent = st.phase === 'replay' ? V.room.replayBadgeText : V.room.badgeText;
        if (st.phase === 'live') {
          // Relógio da sessão: a posição vem do servidor (todos no mesmo ponto).
          S.basePos = st.position; S.lastLocal = Date.now();
          if (!P) { P = makePlayer(st.position); soundBtn.hidden = false; }
          else if (Math.abs(P.time() - st.position) > 4 && S.ready !== false) P.seek(st.position);
          playBtn.hidden = true;
        } else if (st.phase === 'replay' && (!P || prevPhase !== 'replay')) {
          stage.innerHTML = ''; var start = 0;
          try { start = Number(localStorage.getItem(KEY + ':pos')) || 0; } catch (e) { start = 0; }
          P = makePlayer(start); soundBtn.hidden = false; playBtn.hidden = false;
        }
      }
      var pos = st.phase === 'live' ? st.position : (P ? P.time() : 0);
      if (st.phase === 'replay') try { localStorage.setItem(KEY + ':pos', String(Math.floor(pos))); } catch (e) { /* sem armazenamento */ }
      (st.chat || []).forEach(function (m) { addMsg(chatList, { id: m.id, author: m.mine ? L.you : m.author, text: m.text }, m.kind === 'team' ? 'team' : m.mine ? 'mine' : ''); S.since = m.at; });
      (st.replayed || []).forEach(function (m) { addMsg(chatList, { id: m.id, author: m.author, text: m.text }, 'previous'); });
      (st.live || []).forEach(function (m) { addMsg(chatList, { id: m.id, author: m.author, text: m.text }, ''); });
      if (st.phase === 'live' || st.phase === 'replay') { S.replayFrom = Math.max(S.replayFrom, Math.floor(pos)); scheduledUpTo(pos, firstState); }
      (st.support || []).forEach(function (m) { if (m.from === 'team') addMsg(supList, { id: m.id, author: m.author, text: m.text }, 'team'); else S.shown[m.id] = 1; S.supportSince = m.at; });
      (st.purchases || []).forEach(function (p) { if (S.purchases[p.id]) return; S.purchases[p.id] = 1; if (!firstState) toast('🎉 ' + p.name + ' ' + L.bought); });
      if (st.offer) { S.lastOffer = st.offer; renderOffer(st.offer, pos); }
      firstState = false;
    }
    // Entre as consultas, as mensagens programadas e a oferta acompanham o vídeo.
    setInterval(function () {
      if (S.phase !== 'live' && S.phase !== 'replay') return;
      var pos = now();
      scheduledUpTo(pos, false);
      if (offerState || S.lastOffer) renderOffer((offerState && offerState.o) || S.lastOffer, pos);
    }, 1000);
    document.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (['ArrowLeft', 'ArrowRight', 'j', 'l', 'k', ' ', '>', '<', ',', '.'].indexOf(e.key) >= 0) e.preventDefault();
    }, true);
    poll();
    timer = setInterval(poll, 4000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
  }

  if (boot.page === 'room') roomPage(); else registerPage();
})();
