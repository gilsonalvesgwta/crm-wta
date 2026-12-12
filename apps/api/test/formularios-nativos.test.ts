import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { base32Decode, totpAt } from '../src/domain/totp.js';
import * as BR0 from '../src/forms/engine/br.js';
import * as E0 from '../src/forms/engine/engine.js';
import * as T0 from '../src/forms/engine/templates.js';
import { readImport } from '../src/forms/forms.service.js';
import { csvSafe } from '../src/forms/forms-responses.service.js';
import { FormsCrmService, toUf } from '../src/forms/forms-crm.service.js';
import { FormsHooksService } from '../src/forms/forms-hooks.service.js';
import { DispatcherService } from '../src/crm/dispatcher.service.js';
import { AutomationsService, appointmentVars } from '../src/automations/automations.service.js';
import { Browser, createDatabase, createUser, dropDatabase, startApi, type Fixture } from './helpers.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

// O motor é JavaScript portado sem tipos (igual ao WTA Forms): nos testes, sem checagem de tipos.
const BR: any = BR0;
const E: any = E0;
const T: any = T0;

// Código original do WTA Forms (github.com/gilsonalvesgwta/wta-forms, versão em test/fixtures/wta-forms/VERSAO)
// e o formulário "Consultoria de Consórcio" exportado de lá: o motor do CRM tem de dar o mesmo resultado.
const FIX = resolve(process.cwd(), 'test/fixtures/wta-forms');
const req = createRequire(import.meta.url);
const Orig = req(resolve(FIX, 'engine.cjs')) as any;
const OrigBR = req(resolve(FIX, 'br.cjs')) as any;
const servocar = () => JSON.parse(readFileSync(resolve(FIX, 'consultoria-consorcio.json'), 'utf8'));

// ---------------------------------------------------------------------------
// Os 12 testes do motor do WTA Forms (test/engine.test.js), sem mudar nada.
// ---------------------------------------------------------------------------
describe('motor (testes portados do WTA Forms)', () => {
  const base = { q_objetivo: 'o_casa', q_prazo: 'p_agora', q_patrimonio: 'v_500', q_parcela: 'pa_2', q_reserva: 'r_nao' };
  const contato = { nome: 'João Silva', whatsapp: '(48) 99999-1234' };

  test('contato é a primeira pergunta e vira lead só com nome + WhatsApp', () => {
    const c = T.consorcio();
    assert.equal(c.questions[0].id, 'q_contato');
    assert.deepEqual(c.questions[0].fields.map((f: any) => f.type), ['name', 'phone']);
    const r = E.evaluate(c, { q_contato: contato });
    assert.equal(r.isLead, true);
    assert.equal(r.qualified, false, 'sem respostas ainda não qualifica');
    assert.equal(E.qualifyTiming(c), 'complete');
  });

  test('migração move o contato para o início em formulários antigos', () => {
    const old = T.consorcio();
    const [ct] = old.questions.splice(0, 1);
    ct.title = 'Coloque seus dados para agendar a consultoria';
    ct.fields.push({ key: 'estado', type: 'state', label: 'Estado' }, { key: 'email', type: 'email', label: 'E-mail' });
    old.questions.splice(5, 0, ct);
    old.integrations.webhooks = [{ events: ['lead.created', 'lead.qualified'] }];
    delete old.qualification.timing;
    const m = T.migrateConfig(old, 'f_consorcio');
    assert.equal(m.questions[0].id, 'q_contato');
    assert.equal(m.questions[0].fields.length, 2);
    assert.ok(m.integrations.webhooks[0].events.includes('lead.updated'));
    const old2 = JSON.parse(JSON.stringify(m)); old2.questions = old2.questions.filter((q: any) => q.id !== 'q_estado');
    const m2 = T.migrateConfigState(old2, 'f_consorcio');
    const ids = m2.questions.map((q: any) => q.id);
    assert.equal(ids[ids.length - 2], 'q_estado', 'estado entra antes de "Quem decide"');
    assert.equal(T.migrateConfigState(m2, 'f_consorcio').questions.filter((q: any) => q.type === 'state').length, 1, 'não duplica');
  });

  test('vira lead e qualificado ao informar WhatsApp válido', () => {
    const r = E.evaluate(T.consorcio(), { ...base, q_contato: contato });
    assert.equal(r.isLead, true);
    assert.equal(r.qualified, true);
    assert.equal(r.contact.phone_e164, '+5548999991234');
  });

  test('telefone inválido não gera lead', () => {
    const r = E.evaluate(T.consorcio(), { ...base, q_contato: { ...contato, whatsapp: '(00) 1234' } });
    assert.equal(r.isLead, false);
  });

  test('regra do documento: parcela >= 1000 OU reserva >= 50 mil, E não "apenas pesquisando"', () => {
    const c = T.consorcio();
    const ev = (a: any) => E.evaluate(c, { ...base, q_contato: contato, ...a }).qualified;
    assert.equal(ev({ q_parcela: 'pa_1', q_reserva: 'r_nao' }), false);
    assert.equal(ev({ q_parcela: 'pa_1', q_reserva: 'r_50' }), false);
    assert.equal(ev({ q_parcela: 'pa_1', q_reserva: 'r_100' }), true);
    assert.equal(ev({ q_parcela: 'pa_mais', q_reserva: 'r_nao' }), true);
    assert.equal(ev({ q_parcela: 'pa_mais', q_prazo: 'p_pesquisando' }), false);
  });

  test('tela final: qualificado → agenda, não qualificado → obrigado', () => {
    const c = T.consorcio();
    const full = { ...base, q_contato: contato, q_consorcio: 'c_nunca', q_estado: 'SC', q_decisor: 'd_sozinho' };
    assert.equal(E.evaluate(c, full).ending.id, 'e_agenda');
    assert.equal(E.evaluate(c, { ...full, q_prazo: 'p_pesquisando' }).ending.id, 'e_obrigado');
  });

  test('aviso condicional do cônjuge', () => {
    const c = T.consorcio();
    const notice = c.endings[0].notices[0];
    assert.equal(E.evalCondition(notice.when, E.makeCtx(c, { q_decisor: 'd_conjuge' })), true);
    assert.equal(E.evalCondition(notice.when, E.makeCtx(c, { q_decisor: 'd_sozinho' })), false);
  });

  test('salto condicional e pergunta suprimida', () => {
    const c = T.consorcio();
    const qi = (id: string) => c.questions.find((q: any) => q.id === id);
    qi('q_reserva').logic.jumps = [{ when: { op: 'and', items: [{ q: 'q_reserva', cmp: 'in', value: ['r_nao'] }] }, to: 'q_decisor' }];
    qi('q_consorcio').logic.showIf = { op: 'and', items: [{ q: 'q_objetivo', cmp: 'in', value: ['o_multiplicar'] }] };
    assert.equal(E.nextStep(c, { q_reserva: 'r_nao' }, 'q_reserva').question.id, 'q_decisor');
    assert.equal(E.nextStep(c, { q_reserva: 'r_50', q_objetivo: 'o_casa' }, 'q_reserva').question.id, 'q_estado');
    assert.equal(E.nextStep(c, { q_reserva: 'r_50', q_objetivo: 'o_multiplicar' }, 'q_reserva').question.id, 'q_consorcio');
    const r = E.evaluate(c, { ...base, q_objetivo: 'o_casa', q_reserva: 'r_50', q_contato: contato, q_consorcio: 'c_desisti', q_estado: 'SC', q_decisor: 'd_sozinho' });
    assert.equal(r.answers.q_consorcio, undefined);
    assert.equal(r.ended, true);
  });

  test('pontuação e classificação', () => {
    const c = T.consorcio();
    const r = E.evaluate(c, { ...base, q_contato: contato, q_consorcio: 'c_ativas', q_estado: 'SC', q_decisor: 'd_sozinho' });
    assert.equal(r.score, 10 + 30 + 10 + 10 + 0 + 10 + 10);
    assert.equal(r.classification, 'Morno');
  });

  test('WhatsApp colado em qualquer formato', () => {
    const n = (s: string) => BR.parsePhoneInput(s, '+55');
    assert.equal(n('+55 (48) 99999-1234').national, '48999991234');
    assert.equal(n('5548999991234').national, '48999991234');
    assert.equal(n('048 99999-1234').national, '48999991234');
    assert.equal(n('015 48 99999 1234').national, '48999991234');
    assert.equal(n('55 99999-1234').national, '55999991234', 'DDD 55 (RS) não é confundido com o código do país');
    assert.deepEqual(n('+351 912 345 678'), { dial: '+351', national: '912345678' });
    assert.equal(BR.normalizePhone('+55 48 99999-1234').valid, true);
    assert.equal(BR.normalizePhone('048999991234').e164, '+5548999991234');
  });

  test('telefones brasileiros e internacionais', () => {
    assert.equal(BR.normalizePhone('48999991234').valid, true);
    assert.equal(BR.normalizePhone('4833334444').valid, true);
    assert.equal(BR.normalizePhone('20999991234').valid, false);
    assert.equal(BR.normalizePhone({ country: '+351', number: '912345678' }).e164, '+351912345678');
    assert.equal(BR.suggestEmail('ana@gmial.com'), 'ana@gmail.com');
    assert.equal(BR.validCPF('529.982.247-25'), true);
    assert.equal(BR.validCPF('111.111.111-11'), false);
  });

  test('payload para CRM traz respostas por chave, contato e UTMs', () => {
    const c = T.consorcio();
    const r = E.evaluate(c, { ...base, q_contato: contato, q_consorcio: 'c_nunca', q_estado: 'SC', q_decisor: 'd_conjuge', 'q_decisor:extra': 'Ter 3 imóveis' });
    const p = E.buildPayload(c, { id: 'f', name: 'F', slug: 'f' }, { id: 'r1', answers: r.answers, contact: r.contact, tracking: { utm_content: 'P2-A' }, is_lead: 1, is_qualified: 1 }, { event: 'lead.created' });
    assert.equal(p.answers.parcela, 'R$1.000 a R$2.000');
    assert.equal(p.answers.quem_decide_complemento, 'Ter 3 imóveis');
    assert.equal(p.whatsapp, '5548999991234');
    assert.equal(p.utm_content, 'P2-A');
    assert.equal(p.qualification_status, 'qualificado');
  });
});

// ---------------------------------------------------------------------------
// Equivalência: o motor do CRM e o original dão o mesmo resultado em centenas de respostas.
// ---------------------------------------------------------------------------
describe('motor: mesmo resultado que o WTA Forms', () => {
  // Gerador pseudoaleatório com semente fixa: os mesmos casos em toda execução.
  let seed = 20261210;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = <X>(xs: X[]): X => xs[Math.floor(rnd() * xs.length)]!;
  const phones = ['(48) 99999-1234', '+55 (48) 98888-7777', '5548988887777', '048 98888 7777', '015 48 98888 7777', '(00) 1234', '20999991234', '+351 912 345 678', ''];
  const names = ['Maria da Silva', 'joão', '  Ana  Souza ', ''];

  function randomAnswers(cfg: any) {
    const a: any = {};
    for (const q of cfg.questions) {
      if (rnd() < 0.12) continue; // pergunta sem resposta (parou no meio)
      if (q.type === 'contact') a[q.id] = Object.fromEntries((q.fields ?? []).map((f: any) => [f.key, f.type === 'phone' ? pick(phones) : f.type === 'name' ? pick(names) : 'ana@gmial.com']));
      else if (E.hasOptions(q)) a[q.id] = q.type === 'multiple' ? (q.options ?? []).filter(() => rnd() < 0.5).map((o: any) => o.id) : pick<any>(q.options ?? [{ id: 'x' }]).id;
      else if (q.type === 'state') a[q.id] = pick(['SC', 'SP', 'EX', 'RS']);
      else a[q.id] = pick(['10', 'texto', '']);
      if (q.extra?.enabled && rnd() < 0.5) a[`${q.id}:extra`] = 'Ter 3 imóveis';
    }
    return a;
  }

  function variants() {
    const s = servocar().config;
    const j = servocar().config;
    j.questions.find((q: any) => q.id === 'q_reserva').logic.jumps = [{ when: { op: 'and', items: [{ q: 'q_reserva', cmp: 'in', value: ['r_nao'] }] }, to: 'q_decisor' }];
    j.questions.find((q: any) => q.id === 'q_consorcio').logic.showIf = { op: 'and', items: [{ q: 'q_objetivo', cmp: 'in', value: ['o_multiplicar'] }] };
    j.questions.find((q: any) => q.id === 'q_parcela').logic.jumps = [{ when: { op: 'or', items: [{ q: '@score', cmp: 'gte', value: 50 }, { q: 'q_patrimonio', cmp: 'gte', value: 1000000 }] }, to: 'end:e_obrigado' }];
    j.qualification.timing = 'asap';
    return [s, j, T.consorcio(), T.blank()];
  }

  const strip = (p: any) => { const { sent_at: _s, ...rest } = p; return rest; };

  test('evaluate, próximo passo, textos, variáveis e payload idênticos', () => {
    let n = 0;
    for (const cfg of variants()) {
      for (let i = 0; i < 150; i++) {
        const a = randomAnswers(cfg);
        const mine = E.evaluate(cfg, a);
        const orig = Orig.evaluate(cfg, a);
        assert.deepEqual(JSON.parse(JSON.stringify(mine)), JSON.parse(JSON.stringify(orig)), `evaluate ${i}`);
        for (const q of cfg.questions) {
          assert.deepEqual(E.nextStep(cfg, a, q.id), Orig.nextStep(cfg, a, q.id));
          assert.equal(E.formatAnswer(q, a[q.id]), Orig.formatAnswer(q, a[q.id]));
          assert.deepEqual(E.operatorsFor(q), Orig.operatorsFor(q));
        }
        for (const e of cfg.endings ?? []) assert.equal(E.interpolate(e.title, cfg, a), Orig.interpolate(e.title, cfg, a));
        const row = { id: `r${i}`, answers: mine.answers, contact: mine.contact, tracking: { utm_content: 'P2-A', fbclid: 'x' }, is_lead: mine.isLead, is_qualified: mine.qualified, score: mine.score };
        const form = { id: 'f', name: 'F', slug: 'f' };
        assert.deepEqual(strip(E.buildPayload(cfg, form, row, { event: 'lead.updated' })), strip(Orig.buildPayload(cfg, form, row, { event: 'lead.updated' })));
        n++;
      }
    }
    for (const p of phones) {
      assert.deepEqual(BR.normalizePhone(p), OrigBR.normalizePhone(p));
      assert.deepEqual(BR.parsePhoneInput(p, '+55'), OrigBR.parsePhoneInput(p, '+55'));
    }
    assert.equal(n, 600);
  });
});

// ---------------------------------------------------------------------------
// Formulário no CRM: importação, página pública e respostas parciais.
// ---------------------------------------------------------------------------
let f: Fixture;
let app: NestFastifyApplication;
let ip = 0;
let admin: Browser;
let sales: Browser;
let adminB: Browser;
let tenantSlug = '';

async function login(email: string, mfa: boolean): Promise<Browser> {
  const b = new Browser(app, `10.92.0.${++ip}`);
  assert.equal((await b.login(email)).status, 200);
  if (mfa) {
    const s = await b.post('/api/v1/auth/mfa/setup');
    assert.equal((await b.post('/api/v1/auth/mfa/enable', { code: totpAt(base32Decode(s.body.secret), Date.now()) })).status, 200);
  }
  return b;
}

/** Como o navegador de quem responde faria, no endereço dos formulários (sem cookie do CRM). */
async function visitor(method: 'GET' | 'POST' | 'PATCH', url: string, body?: unknown, from = '203.0.113.20') {
  const r = await app.inject({ method, url, remoteAddress: from, headers: body ? { 'content-type': 'application/json' } : {}, payload: body ? JSON.stringify(body) : undefined });
  let parsed: any = r.body;
  try { parsed = JSON.parse(r.body); } catch { /* HTML */ }
  return { status: r.statusCode, body: parsed, headers: r.headers };
}

// Calendly de mentira: token "tok-ok", reuniões em `cal.events` (o teste muda a lista).
const CAL = 'https://api.calendly.com';
const cal: { events: any[]; invitees: Record<string, any> } = { events: [], invitees: {} };
let calServer: Server;
const SCOPED = `h.${Buffer.from(JSON.stringify({ user_uuid: 'U1', scope: 'scheduled_events:read event_types:read' })).toString('base64url')}.s`;
function calendlyFake(): Promise<string> {
  calServer = createServer((req, res) => {
    const send = (code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    const url = new URL(req.url ?? '/', 'http://x');
    const p = url.pathname;
    // Token com permissões escolhidas (sem users:read): só lê as reuniões do próprio usuário.
    if (req.headers.authorization === `Bearer ${SCOPED}`) {
      if (p === '/scheduled_events' && url.searchParams.get('user') === `${CAL}/users/U1`) return send(200, { collection: [], pagination: { next_page: null } });
      return send(403, { title: 'Permission Denied' });
    }
    if (req.headers.authorization !== 'Bearer tok-ok') return send(401, { title: 'Unauthenticated' });
    if (p === '/users/me') return send(200, { resource: { uri: `${CAL}/users/U1`, name: 'Rhus Moreira' } });
    if (p === '/event_types/T1') return send(200, { resource: { uri: `${CAL}/event_types/T1`, scheduling_url: 'https://calendly.com/servocarconsorcios/consultoriapatrimonial' } });
    if (p === '/event_types/T2') return send(200, { resource: { uri: `${CAL}/event_types/T2`, scheduling_url: 'https://calendly.com/servocarconsorcios/outra-coisa' } });
    if (p === '/scheduled_events') return send(200, { collection: cal.events, pagination: { next_page: null } });
    let m = /^\/scheduled_events\/([^/]+)\/invitees$/.exec(p);
    if (m) return send(200, { collection: cal.invitees[m[1]!] ? [cal.invitees[m[1]!]] : [] });
    m = /^\/scheduled_events\/([^/]+)\/invitees\/([^/]+)$/.exec(p);
    if (m) return cal.invitees[m[1]!] ? send(200, { resource: cal.invitees[m[1]!] }) : send(404, {});
    m = /^\/scheduled_events\/([^/]+)$/.exec(p);
    if (m) { const ev = cal.events.find((e) => e.uri === `${CAL}/scheduled_events/${m![1]}`); return ev ? send(200, { resource: ev }) : send(404, {}); }
    send(404, {});
  });
  return new Promise((ok) => calServer.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${(calServer.address() as AddressInfo).port}`)));
}
function calEvent(id: string, start: string, opts: { status?: string; type?: string; invitee?: any } = {}) {
  const uri = `${CAL}/scheduled_events/${id}`;
  const ev = { uri, name: 'Consultoria patrimonial', start_time: start, end_time: new Date(new Date(start).getTime() + 45 * 60_000).toISOString(),
    status: opts.status ?? 'active', event_type: `${CAL}/event_types/${opts.type ?? 'T1'}`, location: { join_url: 'https://meet.test/abc' } };
  cal.events = [...cal.events.filter((e) => e.uri !== uri), ev];
  cal.invitees[id] = { uri: `${uri}/invitees/I${id}`, name: 'Maria Teste', email: 'maria@cliente.test', status: opts.status === 'canceled' ? 'canceled' : 'active',
    cancel_url: 'https://calendly.com/cancel/x', reschedule_url: 'https://calendly.com/reschedule/x', ...(opts.invitee ?? {}) };
  return ev;
}

// Destino dos webhooks e API de Conversões de mentira: guarda o que chegou.
type Hit = { path: string; query: URLSearchParams; headers: Record<string, unknown>; body: any };
const hits: Hit[] = [];
const hookState = { failing: true };
let hookServer: Server;
let hookUrl = '';
function hookFake(): Promise<string> {
  hookServer = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const u = new URL(req.url ?? '/', 'http://x');
      let body: any = null;
      try { body = JSON.parse(raw); } catch { /* vazio */ }
      hits.push({ path: u.pathname, query: u.searchParams, headers: req.headers, body });
      const fail = u.pathname === '/hook-500' && hookState.failing;
      res.writeHead(fail ? 500 : 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(u.pathname.endsWith('/events') ? { events_received: 1 } : { ok: !fail }));
    });
  });
  return new Promise((ok) => hookServer.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${(hookServer.address() as AddressInfo).port}`)));
}

before(async () => {
  f = await createDatabase();
  const calUrl = await calendlyFake();
  hookUrl = await hookFake();
  ({ app } = await startApi(f, { CALENDLY_API_URL: calUrl, META_GRAPH_URL: hookUrl, CHANNEL_ALLOW_PRIVATE_HOSTS: 'true' }));
  await createUser(f, 'admin@a.test', [{ tenant: f.tenantA, role: 'admin' }]);
  await createUser(f, 'vendas@a.test', [{ tenant: f.tenantA, role: 'sales' }]);
  await createUser(f, 'admin@b.test', [{ tenant: f.tenantB, role: 'admin' }]);
  admin = await login('admin@a.test', true);
  sales = await login('vendas@a.test', false);
  adminB = await login('admin@b.test', true);
  tenantSlug = (await f.admin.query<{ slug: string }>('select slug from tenants where id = $1', [f.tenantA])).rows[0]!.slug;
});

after(async () => {
  await app?.close();
  calServer?.close();
  hookServer?.close();
  await dropDatabase(f);
});

describe('formulários do CRM', () => {
  let form: any;

  test('importar do WTA Forms: o mesmo formulário, sem webhooks nem tokens', async () => {
    const exp = servocar();
    exp.config.tracking.metaCapiToken = 'segredo';
    exp.config.integrations.webhooks = [{ url: 'https://n8n.test/x' }];
    exp.config.integrations.calendlyToken = 'tok';
    assert.equal((await sales.post('/api/v1/forms/import', exp)).status, 403, 'só quem administra');
    assert.equal((await admin.post('/api/v1/forms/import', { nada: 1 })).status, 422);
    const r = await admin.post('/api/v1/forms/import', exp);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    form = r.body;
    assert.equal(form.name, 'Consultoria de Consórcio — Servocar');
    assert.equal(form.slug, 'consultoria-consorcio');
    assert.equal(form.status, 'draft');
    assert.equal(form.url, `https://f.wtatech.com.br/${tenantSlug}/consultoria-consorcio`);
    const clean = readImport(servocar()).config;
    assert.deepEqual(form.config.questions, clean.questions, 'perguntas, chaves, lógica e pontos iguais');
    assert.deepEqual(form.config.qualification, clean.qualification);
    assert.deepEqual(form.config.endings, clean.endings);
    assert.deepEqual(form.config.theme, clean.theme);
    assert.equal(form.config.tracking.metaCapiToken, '');
    assert.deepEqual(form.config.integrations.webhooks, []);
    assert.equal(form.config.integrations.calendlyToken, '');
    assert.equal((await adminB.get(`/api/v1/forms/${form.id}`)).status, 404, 'outra empresa não vê');
    assert.equal((await adminB.get('/api/v1/forms')).body.items.length, 0);
    // De novo: outro final de link.
    const again = await admin.post('/api/v1/forms/import', servocar());
    assert.equal(again.body.slug, 'consultoria-consorcio-2');
    assert.equal((await admin.del(`/api/v1/forms/${again.body.id}`)).status, 204);
  });

  test('rascunho não abre; publicado abre no endereço dos formulários', async () => {
    const path = `/${tenantSlug}/consultoria-consorcio`;
    assert.equal((await visitor('GET', path)).status, 404, 'rascunho não abre');
    const pre = await admin.get(`/api/v1/forms/${form.id}/preview`);
    assert.equal(pre.status, 200);
    assert.match(String(pre.body), /"preview":true/);
    assert.equal((await visitor('GET', `/api/v1/forms/${form.id}/preview`)).status, 401, 'pré-visualização só com login');

    assert.equal((await admin.post(`/api/v1/forms/${form.id}/publish`)).status, 200);
    const page = await visitor('GET', `${path}?utm_source=facebook&utm_content=P2-A`);
    assert.equal(page.status, 200);
    assert.match(page.headers['content-type'] as string, /text\/html/);
    assert.match(page.body, /Sua estratégia patrimonial com consórcio/);
    assert.match(page.body, /property="og:title"/);
    assert.match(page.body, /\/api\/p\/assets\/engine\.js/);
    assert.ok(!page.body.includes('segredo') && !page.body.includes('n8n.test'), 'segredos não vão para a página');
    assert.equal(page.headers['x-frame-options'], undefined, 'pode ser incorporado (iframe)');
    assert.match(page.headers['content-security-policy'] as string, /frame-ancestors \*/);
    for (const a of ['form.js', 'form.css', 'engine.js', 'br.js']) {
      const r = await visitor('GET', `/api/p/assets/${a}`);
      assert.equal(r.status, 200, a);
    }
    assert.match((await visitor('GET', '/api/p/assets/engine.js')).body, /from '\.\/br\.js'/, 'motor como módulo do navegador');
    assert.equal((await visitor('GET', '/qualquer-coisa')).status, 404);
    assert.equal((await visitor('GET', `/${tenantSlug}/nao-existe`)).status, 404);
  });

  test('respostas parciais: lead no contato, atualização a cada pergunta, qualificado só ao terminar', async () => {
    const tracking = { utm_source: 'facebook', utm_content: 'P2-A', fbclid: 'abc' };
    const a: any = { q_contato: { nome: 'Maria Teste', whatsapp: '+55 (48) 98888-7777' } };
    const c1 = await visitor('POST', `/api/p/${form.id}/responses`, { answers: a, last: 'q_objetivo', tracking });
    assert.equal(c1.status, 201, JSON.stringify(c1.body));
    assert.equal(c1.body.isLead, true);
    assert.equal(c1.body.qualified, false);
    const { id, token } = c1.body;
    assert.ok(token && token.length > 20);
    assert.equal((await visitor('PATCH', `/api/p/responses/${id}`, { token: 'errado', answers: a })).status, 404, 'só com o token da resposta');
    for (const [k, v] of [['q_objetivo', 'o_casa'], ['q_prazo', 'p_agora'], ['q_patrimonio', 'v_1m'], ['q_parcela', 'pa_4'], ['q_reserva', 'r_nao']] as const) {
      a[k] = v;
      const r = await visitor('PATCH', `/api/p/responses/${id}`, { token, answers: a, last: k });
      assert.equal(r.status, 200);
      assert.equal(r.body.qualified, false, 'qualificado não dispara no meio');
    }
    const partial = await admin.get(`/api/v1/forms/${form.id}/responses?filter=partial_lead`);
    assert.equal(partial.body.total, 1, 'aparece em "Parou no meio"');
    assert.equal(partial.body.items[0].phoneE164, '+5548988887777');
    assert.equal(partial.body.items[0].utmContent, 'P2-A');

    Object.assign(a, { q_consorcio: 'c_nunca', q_estado: 'SC', q_decisor: 'd_conjuge' });
    const fin = await visitor('PATCH', `/api/p/responses/${id}`, { token, answers: a, last: null, final: true });
    assert.equal(fin.body.completed, true);
    assert.equal(fin.body.qualified, true);
    assert.equal(fin.body.ending, 'e_agenda');
    // Repetir o último envio não dispara nada de novo.
    await visitor('PATCH', `/api/p/responses/${id}`, { token, answers: a, last: null, final: true });
    const s = await visitor('POST', `/api/p/responses/${id}/scheduled`, { token, provider: 'calendly', event_uri: 'https://api.calendly.com/scheduled_events/x' });
    assert.equal(s.status, 200);
    await visitor('POST', `/api/p/responses/${id}/scheduled`, { token, provider: 'calendly' });

    const events = (await f.admin.query<{ type: string }>('select type from qual_form_events where response_id = $1 order by created_at', [id])).rows.map((r) => r.type);
    assert.deepEqual(events.filter((e) => e !== 'lead.updated'), ['lead.created', 'response.started', 'lead.qualified', 'response.completed', 'meeting.scheduled']);
    assert.equal(events.filter((e) => e === 'lead.updated').length, 5, 'uma atualização por pergunta');
    const row = (await f.admin.query<any>('select * from qual_form_responses where id = $1', [id])).rows[0];
    assert.equal(row.score, 10 + 30 + 15 + 20 + 0 + 5 + 5);
    assert.equal(row.classification, 'Morno');
    assert.equal(row.tracking.utm_content, 'P2-A');
    assert.equal(row.meta.device, 'desktop');
    assert.ok(row.scheduled_at);
    const list = await admin.get(`/api/v1/forms/${form.id}/responses?filter=qualified`);
    assert.equal(list.body.total, 1);
    const daily = (await f.admin.query<{ starts: number }>('select starts from qual_form_daily where form_id = $1', [form.id])).rows[0]!;
    assert.equal(daily.starts, 1);
    assert.equal((await visitor('POST', `/api/p/${form.id}/view`, { count: true })).status, 204);
    assert.equal((await admin.get('/api/v1/forms')).body.items[0].qualified, 1);
  });

  test('não qualificado vai para a tela de obrigado; sem contato não vira lead', async () => {
    const a = { q_contato: { nome: 'Pedro', whatsapp: '(00) 123' } };
    const c = await visitor('POST', `/api/p/${form.id}/responses`, { answers: a });
    assert.equal(c.body.isLead, false);
    const ok = { q_contato: { nome: 'Rita Lima', whatsapp: '11977776666' }, q_objetivo: 'o_casa', q_prazo: 'p_pesquisando', q_patrimonio: 'v_300', q_parcela: 'pa_mais', q_reserva: 'r_mais', q_consorcio: 'c_nunca', q_estado: 'SP', q_decisor: 'd_sozinho' };
    const c2 = await visitor('POST', `/api/p/${form.id}/responses`, { answers: ok, final: true });
    assert.equal(c2.body.completed, true);
    assert.equal(c2.body.qualified, false);
    assert.equal(c2.body.ending, 'e_obrigado');
    assert.equal((await admin.get(`/api/v1/forms/${form.id}/responses?filter=no_contact`)).body.total, 1);
    assert.equal((await admin.get(`/api/v1/forms/${form.id}/responses?filter=not_qualified`)).body.total, 1);
  });

  test('link curto, pausar e tirar do ar', async () => {
    const r = await admin.req('PUT', `/api/v1/forms/${form.id}`, { shortSlug: 'consultoria-consorcio' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.shortUrl, 'https://f.wtatech.com.br/consultoria-consorcio');
    assert.equal((await visitor('GET', '/consultoria-consorcio')).status, 200, 'mesmo link já divulgado');
    assert.equal((await visitor('GET', '/f/consultoria-consorcio')).status, 200);
    const other = await adminB.post('/api/v1/forms', { name: 'Outro', template: 'blank' });
    assert.equal(other.status, 201);
    assert.equal((await adminB.req('PUT', `/api/v1/forms/${other.body.id}`, { shortSlug: 'consultoria-consorcio' })).status, 422, 'link curto único na plataforma');
    assert.equal((await visitor('GET', `/${tenantSlug}/outro`)).status, 404, 'formulário de outra empresa não abre no endereço desta');

    assert.equal((await admin.post(`/api/v1/forms/${form.id}/pause`)).status, 200);
    const closed = await visitor('GET', '/consultoria-consorcio');
    assert.equal(closed.status, 410);
    assert.match(closed.body, /não está recebendo respostas/);
    assert.equal((await visitor('POST', `/api/p/${form.id}/responses`, { answers: {} })).status, 410);
    assert.equal((await admin.post(`/api/v1/forms/${form.id}/resume`)).status, 200);
    assert.equal((await visitor('GET', '/consultoria-consorcio')).status, 200);
    assert.equal((await admin.post(`/api/v1/forms/${form.id}/unpublish`)).status, 200);
    assert.equal((await visitor('GET', '/consultoria-consorcio')).status, 404);
    assert.equal((await admin.post(`/api/v1/forms/${form.id}/publish`)).status, 200);
  });

  test('novo a partir do modelo e limite de formulários do plano', async () => {
    const c = await admin.post('/api/v1/forms', { name: 'Consultoria nova', template: 'consorcio' });
    assert.equal(c.status, 201);
    assert.equal(c.body.config.questions[0].id, 'q_contato');
    assert.equal((await admin.req('PUT', `/api/v1/forms/${c.body.id}`, { slug: 'Com Espaço' })).status, 422);
    assert.equal((await admin.req('PUT', `/api/v1/forms/${c.body.id}`, { slug: 'consultoria-consorcio' })).status, 422, 'final em uso na empresa');
    const plan = (await f.admin.query<{ id: string }>(`insert into plans (name, limits) values ('Pequeno', '{"max_forms": 2}') returning id`)).rows[0]!.id;
    await f.admin.query('insert into tenant_subscriptions (tenant_id, plan_id, status) values ($1, $2, $3) on conflict (tenant_id) do update set plan_id = $2', [f.tenantA, plan, 'active']);
    const over = await admin.post('/api/v1/forms', { name: 'Terceiro', template: 'blank' });
    assert.equal(over.status, 403);
    assert.match(over.body.title, /Formulários do CRM/);
  });
});

// ---------------------------------------------------------------------------
// Entrega 2: destino no CRM (sem duplicar), automações, parou no meio e Calendly → Agenda.
// ---------------------------------------------------------------------------
describe('formulários do CRM: destino no CRM', () => {
  let form: any;
  let pipelineId = '';
  const st: Record<string, string> = {};
  const tag: Record<string, string> = {};
  let adminMember = '';
  const q1 = async <T = any>(sql: string, params: unknown[] = []) => (await f.admin.query<any>(sql, params)).rows as T[];

  test('configura o destino: funil, etapas, responsável, etiquetas, campos e Calendly', async () => {
    await q1('delete from tenant_subscriptions where tenant_id = $1', [f.tenantA]); // sem o limite de formulários do teste anterior
    const p = await admin.post('/api/v1/pipelines', { name: 'Funil Formulário' });
    pipelineId = p.body.id;
    const pipe = (await admin.get('/api/v1/pipelines')).body.find((x: { id: string }) => x.id === pipelineId);
    for (const s of pipe.stages) st[s.name] = s.id;
    st['Reunião agendada'] = (await q1(`insert into pipeline_stages (tenant_id, pipeline_id, name, position, kind) values ($1, $2, 'Reunião agendada', 2, 'open') returning id`, [f.tenantA, pipelineId]))[0].id;
    for (const n of ['Lead formulário', 'Qualificado', 'Agendou', 'Parou no meio', 'Morno', 'Quente', 'Boas-vindas']) {
      tag[n] = (await q1(`insert into tags (tenant_id, name) values ($1, $2) returning id`, [f.tenantA, n]))[0].id;
    }
    await q1(`insert into custom_field_definitions (tenant_id, entity, key, label, type, options) values ($1, 'deal', 'objetivo', 'Objetivo', 'select', $2)`,
      [f.tenantA, JSON.stringify([{ value: 'imovel', label: 'Comprar meu imóvel e sair do aluguel' }, { value: 'renda', label: 'Ter renda de aluguel / me aposentar com imóveis' }])]);
    adminMember = (await q1(`select m.id from memberships m join users u on u.id = m.user_id where u.email = 'admin@a.test'`))[0].id;

    const imp = await admin.post('/api/v1/forms/import', { ...servocar(), form: { name: 'Destino CRM', slug: 'destino-crm' } });
    form = imp.body;
    assert.equal((await admin.post(`/api/v1/forms/${form.id}/publish`)).status, 200);
    const crm = {
      pipelineId, stageId: st['Qualificação'], stages: { qualified: st['Contato feito'], notQualified: null, scheduled: st['Reunião agendada'] },
      owner: { mode: 'fixed', membershipIds: [adminMember] },
      tags: { lead: [tag['Lead formulário']], qualified: [tag['Qualificado']], scheduled: [tag['Agendou']], abandoned: [tag['Parou no meio']],
        classes: { Morno: [tag['Morno']], Quente: [tag['Quente']] }, utmContent: true },
      fields: [{ questionId: 'q_objetivo', target: 'deal.custom.objetivo' }],
    };
    assert.equal((await sales.req('PUT', `/api/v1/forms/${form.id}/crm`, { crm })).status, 403);
    assert.equal((await admin.req('PUT', `/api/v1/forms/${form.id}/crm`, { crm: { ...crm, stageId: st['Ganho'] } })).status, 422, 'etapa de ganho não serve');
    const wrong = await admin.req('PUT', `/api/v1/forms/${form.id}/crm`, { crm, calendlyToken: 'tok-errado' });
    assert.equal(wrong.status, 200, 'token recusado não impede salvar o destino');
    assert.equal(wrong.body.calendlyConfigured, false, 'token recusado não é guardado');
    assert.match(wrong.body.calendlyError, /não aceitou/);
    assert.equal(wrong.body.crm.pipelineId, pipelineId);
    assert.equal((await admin.req('PUT', `/api/v1/forms/${form.id}/crm`, { crm })).status, 200, 'sem token: salva normalmente');
    const r = await admin.req('PUT', `/api/v1/forms/${form.id}/crm`, { crm, calendlyToken: 'tok-ok' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.calendlyConfigured, true);
    assert.equal(r.body.calendlyAccount, 'Rhus Moreira');
    assert.equal(r.body.calendlyError, null);
    assert.equal(r.body.crm.stages.scheduled, st['Reunião agendada']);
    assert.ok(!JSON.stringify(r.body).includes('tok-ok'), 'o token não volta para a tela');
    const secret = (await q1('select secrets from qual_forms where id = $1', [form.id]))[0].secrets as Buffer;
    assert.ok(!secret.toString('latin1').includes('tok-ok'), 'token guardado cifrado');
  });

  test('uma pessoa = um contato e um negócio, atualizados a cada resposta', async () => {
    // Automação "Formulário: lead criado" deste formulário.
    const rule = await admin.post('/api/v1/automations', {
      name: 'Boas-vindas do formulário', active: true, trigger: { type: 'form.lead_created', formId: form.id }, filters: {},
      actions: [{ type: 'add_tag', tagId: tag['Boas-vindas'] }],
    });
    assert.equal(rule.status, 201, JSON.stringify(rule.body));

    const tracking = { utm_source: 'facebook', utm_campaign: 'dez', utm_content: 'P2-A', fbclid: 'abc' };
    const a: any = { q_contato: { nome: 'Maria Teste', whatsapp: '+55 (48) 97777-1111' } };
    const c1 = await visitor('POST', `/api/p/${form.id}/responses`, { answers: a, last: 'q_objetivo', tracking }, '203.0.113.30');
    assert.equal(c1.status, 201);
    const { id, token } = c1.body;
    const contacts = async () => q1(`select c.id, c.first_name, c.last_name, c.owner_membership_id from contacts c join contact_phones p on p.contact_id = c.id where p.e164 = '+5548977771111'`);
    let cs = await contacts();
    assert.equal(cs.length, 1, 'contato na hora, só com nome e WhatsApp');
    assert.equal(cs[0].first_name, 'Maria');
    assert.equal(cs[0].last_name, 'Teste');
    const contactId = cs[0].id;
    const deals = async () => q1('select id, stage_id, title, owner_membership_id, custom from deals where contact_id = $1', [contactId]);
    let ds = await deals();
    assert.equal(ds.length, 1);
    assert.equal(ds[0].stage_id, st['Qualificação']);
    assert.equal(ds[0].title, 'Destino CRM – Maria Teste');
    assert.equal(ds[0].owner_membership_id, adminMember);
    const dealId = ds[0].id;
    const tagsOf = async () => (await q1('select t.name from contact_tags ct join tags t on t.id = ct.tag_id where ct.contact_id = $1 order by t.name', [contactId])).map((x) => x.name);
    assert.deepEqual(await tagsOf(), ['Lead formulário', 'P2-A'], 'etiqueta do lead e do anúncio');
    assert.equal((await q1('select 1 from deal_tags where deal_id = $1 and tag_id = $2', [dealId, tag['Lead formulário']])).length, 1, 'etiqueta também no negócio');
    const touch = (await q1('select source, content, campaign, click_ids, deal_id from attribution_touches where contact_id = $1 order by occurred_at', [contactId]));
    assert.equal(touch[0].content, 'P2-A');
    assert.equal(touch[0].click_ids.fbclid, 'abc');
    assert.ok(touch.some((t) => t.deal_id === dealId), 'origem também no negócio');

    for (const [k, v] of [['q_objetivo', 'o_casa'], ['q_prazo', 'p_agora'], ['q_patrimonio', 'v_1m'], ['q_parcela', 'pa_4'], ['q_reserva', 'r_nao']] as const) {
      a[k] = v;
      assert.equal((await visitor('PATCH', `/api/p/responses/${id}`, { token, answers: a, last: k }, '203.0.113.30')).status, 200);
    }
    cs = await contacts();
    ds = await deals();
    assert.equal(cs.length, 1, 'sem contato repetido');
    assert.equal(ds.length, 1, 'sem negócio repetido');
    assert.equal(ds[0].custom.objetivo, 'imovel', 'pergunta ligada ao campo do negócio (lista de opções)');
    const notes = await q1('select body from notes where deal_id = $1', [dealId]);
    assert.equal(notes.length, 1, 'uma nota só, atualizada');
    assert.match(notes[0].body, /Qual parcela mensal caberia no seu planejamento\?: R\$2\.000 a R\$4\.000/);
    assert.match(notes[0].body, /Situação: Respondendo/);
    assert.match(notes[0].body, /anúncio P2-A/);
    const tl = async (kind: string) => (await q1('select count(*)::int as n from timeline_entries where contact_id = $1 and kind = $2', [contactId, kind]))[0].n;
    assert.equal(await tl('form.lead_created'), 1);
    assert.equal(await tl('form.answered'), 5);
    assert.equal(ds[0].stage_id, st['Qualificação'], 'qualificado só ao terminar: não muda de etapa no meio');

    Object.assign(a, { q_consorcio: 'c_nunca', q_estado: 'SC', q_decisor: 'd_conjuge' });
    const fin = await visitor('PATCH', `/api/p/responses/${id}`, { token, answers: a, last: null, final: true }, '203.0.113.30');
    assert.equal(fin.body.qualified, true);
    ds = await deals();
    assert.equal(ds[0].stage_id, st['Contato feito'], 'qualificado: muda para a etapa escolhida');
    assert.deepEqual(await tagsOf(), ['Lead formulário', 'Morno', 'P2-A', 'Qualificado']);
    assert.equal(await tl('form.qualified'), 1);
    assert.equal(await tl('form.completed'), 1);
    assert.equal(await tl('form.not_qualified'), 0);
    assert.match((await q1('select body from notes where deal_id = $1', [dealId]))[0].body, /Lead qualificado: Sim[\s\S]*Concluiu o formulário/);
    assert.equal((await q1('select address from contacts where id = $1', [contactId]))[0].address.state, 'SC', 'estado respondido vai para o endereço do contato');

    // Agendou pelo Calendly: compromisso na Agenda do responsável, ligado ao contato e ao negócio.
    const start = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 16) + ':00.000Z';
    calEvent('E1', start);
    const sch = await visitor('POST', `/api/p/responses/${id}/scheduled`, { token, provider: 'calendly', event_uri: `${CAL}/scheduled_events/E1`, invitee_uri: `${CAL}/scheduled_events/E1/invitees/IE1` }, '203.0.113.30');
    assert.equal(sch.status, 200);
    const acts = async () => q1(`select id, type, status, starts_at, owner_membership_id, contact_id, deal_id, reminder_minutes from activities where contact_id = $1 and type = 'meeting'`, [contactId]);
    let ac = await acts();
    assert.equal(ac.length, 1, 'compromisso criado');
    const emails = await q1('select email, is_primary from contact_emails where contact_id = $1', [contactId]);
    assert.deepEqual(emails.map((x: any) => [x.email, x.is_primary]), [['maria@cliente.test', true]], 'e-mail do Calendly entra no contato como principal');
    assert.equal((await q1('select email from qual_form_responses where id = $1', [id]))[0].email, 'maria@cliente.test');
    assert.equal(new Date(ac[0].starts_at).toISOString(), start);
    assert.equal(ac[0].owner_membership_id, adminMember);
    assert.equal(ac[0].deal_id, dealId);
    assert.equal(ac[0].reminder_minutes, 60);
    ds = await deals();
    assert.equal(ds[0].stage_id, st['Reunião agendada'], 'agendou: muda para a etapa escolhida');
    assert.ok((await tagsOf()).includes('Agendou'));
    assert.equal(await tl('form.scheduled'), 1);
    assert.match((await q1('select body from notes where deal_id = $1', [dealId]))[0].body, /Reunião agendada: \d{2}\/\d{2}\/\d{4}/);
    const row = (await q1('select meeting from qual_form_responses where id = $1', [id]))[0];
    assert.equal(row.meeting.start_time, start);

    // Remarcou no Calendly: o mesmo compromisso muda de horário (não fica um cancelado e outro novo).
    const start2 = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 16) + ':00.000Z';
    calEvent('E1', start, { status: 'canceled', invitee: { rescheduled: true } });
    calEvent('E2', start2, { invitee: { old_invitee: `${CAL}/scheduled_events/E1/invitees/IE1` } });
    await app.get(FormsCrmService).pollCalendly(true);
    ac = await acts();
    assert.equal(ac.length, 1, 'um compromisso só');
    assert.equal(ac[0].status, 'open');
    assert.equal(new Date(ac[0].starts_at).toISOString(), start2);
    await app.get(FormsCrmService).pollCalendly(true);
    assert.equal((await acts())[0].status, 'open', 'a reunião antiga cancelada não cancela o compromisso remarcado');

    // Cancelou no Calendly: o compromisso fica cancelado.
    calEvent('E2', start2, { status: 'canceled', invitee: { old_invitee: `${CAL}/scheduled_events/E1/invitees/IE1` } });
    await app.get(FormsCrmService).pollCalendly(true);
    assert.equal((await acts())[0].status, 'canceled');

    // Reunião marcada direto no link do Calendly (pessoa nova): contato novo com o compromisso. Outro tipo de evento não entra.
    calEvent('E3', start2, { invitee: { name: 'João Direto', email: 'joao@direto.test', text_reminder_number: '+55 48 96666-2222' } });
    calEvent('E4', start2, { type: 'T2', invitee: { name: 'Pessoal', email: 'pessoal@x.test' } });
    await app.get(FormsCrmService).pollCalendly(true);
    const joao = await q1(`select c.id from contacts c join contact_emails e on e.contact_id = c.id where e.email = 'joao@direto.test'`);
    assert.equal(joao.length, 1);
    assert.equal((await q1(`select 1 from activities where contact_id = $1 and type = 'meeting'`, [joao[0].id])).length, 1);
    assert.equal((await q1(`select 1 from contact_emails where email = 'pessoal@x.test'`)).length, 0, 'reunião de outro tipo de evento fica de fora');

    // A automação "Formulário: lead criado" rodou (uma vez).
    await new Promise((ok) => setTimeout(ok, 2200));
    const disp = app.get(DispatcherService);
    await disp.runOnce();
    await disp.runOnce();
    assert.ok((await tagsOf()).includes('Boas-vindas'), 'automação do formulário');
    assert.equal((await q1(`select count(*)::int as n from automation_runs where rule_id = $1`, [rule.body.id]))[0].n, 1);
  });

  test('contato que já existe (mesmo WhatsApp) é reaproveitado, com o nome do cadastro', async () => {
    const existing = await admin.post('/api/v1/contacts', { firstName: 'Carlos', lastName: 'Antigo', phones: [{ number: '+5548955553333', isPrimary: true }] });
    assert.equal(existing.status, 201, JSON.stringify(existing.body));
    const c = await visitor('POST', `/api/p/${form.id}/responses`, { answers: { q_contato: { nome: 'Carlos Novo', whatsapp: '48 95555-3333' } } }, '203.0.113.31');
    assert.equal(c.body.isLead, true);
    const rows = await q1(`select c.id, c.first_name, c.last_name from contacts c join contact_phones p on p.contact_id = c.id where p.e164 = '+5548955553333'`);
    assert.equal(rows.length, 1, 'não duplica');
    assert.equal(rows[0].id, existing.body.id);
    assert.equal(rows[0].last_name, 'Antigo', 'o nome que já estava no cadastro fica');
    assert.equal((await q1('select 1 from deals where contact_id = $1', [existing.body.id])).length, 1);
  });

  test('parou no meio: etiqueta e gatilho depois dos minutos do formulário', async () => {
    const c = await visitor('POST', `/api/p/${form.id}/responses`, { answers: { q_contato: { nome: 'Paula Parada', whatsapp: '48 94444-5555' } }, last: 'q_objetivo' }, '203.0.113.32');
    const contactId = (await q1(`select contact_id from qual_form_responses where id = $1`, [c.body.id]))[0].contact_id;
    assert.ok(contactId);
    const svc = app.get(FormsCrmService);
    await svc.sweepAbandoned();
    assert.equal((await q1('select abandoned_at from qual_form_responses where id = $1', [c.body.id]))[0].abandoned_at, null, 'ainda dentro dos 20 minutos');
    await f.admin.query(`set session_replication_role = replica`);
    await f.admin.query(`update qual_form_responses set updated_at = now() - interval '25 minutes' where id = $1`, [c.body.id]);
    await f.admin.query(`set session_replication_role = origin`);
    await svc.sweepAbandoned();
    assert.ok((await q1('select abandoned_at from qual_form_responses where id = $1', [c.body.id]))[0].abandoned_at);
    assert.equal((await q1('select 1 from contact_tags where contact_id = $1 and tag_id = $2', [contactId, tag['Parou no meio']])).length, 1);
    assert.equal((await q1(`select 1 from timeline_entries where contact_id = $1 and kind = 'form.abandoned'`, [contactId])).length, 1);
    await svc.sweepAbandoned();
    assert.equal((await q1(`select 1 from timeline_entries where contact_id = $1 and kind = 'form.abandoned'`, [contactId])).length, 1, 'uma vez só');
    const list = await admin.get(`/api/v1/forms/${form.id}/responses?filter=partial_lead`);
    assert.ok(list.body.items.some((x: any) => x.contactId === contactId && x.dealId), 'na lista, com o contato e o negócio');
  });
});

// ---------------------------------------------------------------------------
// Entrega 3: painel de edição (rascunho, descartar, duplicar e imagens/vídeos das telas).
// ---------------------------------------------------------------------------
describe('formulários do CRM: painel de edição', () => {
  test('rascunho salvo, publicar alterações e descartar', async () => {
    const f0 = (await admin.post('/api/v1/forms/import', { ...servocar(), form: { name: 'Edição', slug: 'edicao' } })).body;
    await admin.post(`/api/v1/forms/${f0.id}/publish`);
    const cfg = JSON.parse(JSON.stringify(f0.config));
    cfg.questions[1].title = 'Qual é o seu principal objetivo hoje?';
    const r = await admin.req('PUT', `/api/v1/forms/${f0.id}`, { config: cfg });
    assert.equal(r.status, 200);
    assert.equal(r.body.hasDraftChanges, true, 'rascunho diferente do publicado');
    assert.equal(r.body.published.questions[1].title, 'Qual é o seu principal objetivo?', 'o público continua vendo a versão publicada');
    const d = await admin.post(`/api/v1/forms/${f0.id}/discard`);
    assert.equal(d.status, 200);
    assert.equal(d.body.hasDraftChanges, false);
    assert.equal(d.body.config.questions[1].title, 'Qual é o seu principal objetivo?');
    const bad = await admin.req('PUT', `/api/v1/forms/${f0.id}`, { config: { semPerguntas: true } });
    assert.equal(bad.status, 422);
  });

  test('duplicar leva a configuração e o destino no CRM (sem link curto e sem token)', async () => {
    const src = (await admin.get('/api/v1/forms')).body.items.find((x: any) => x.slug === 'destino-crm');
    const r = await admin.post(`/api/v1/forms/${src.id}/duplicate`);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.name, 'Destino CRM (cópia)');
    assert.equal(r.body.status, 'draft');
    assert.equal(r.body.shortSlug, null);
    assert.equal(r.body.calendlyConfigured, false);
    assert.ok(r.body.crm.pipelineId, 'destino no CRM copiado');
    assert.equal(r.body.config.questions.length, 9);
  });

  test('imagens e vídeos das telas: endereço público, sem SVG', async () => {
    const f0 = (await admin.get('/api/v1/forms')).body.items[0];
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const up = await admin.upload(`/api/v1/forms/${f0.id}/uploads`, 'foto.png', png, 'image/png');
    assert.equal(up.status, 201, JSON.stringify(up.body));
    assert.match(up.body.url, /\/api\/v1\/files\/download\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    const got = await app.inject({ method: 'GET', url: new URL(up.body.url).pathname });
    assert.equal(got.statusCode, 200, 'abre sem login (página pública do formulário)');
    assert.match(String(got.headers['content-type']), /image\/png/);
    const svg = await admin.upload(`/api/v1/forms/${f0.id}/uploads`, 'logo.svg', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'image/svg+xml');
    assert.equal(svg.status, 422, 'SVG não entra');
    assert.equal((await sales.upload(`/api/v1/forms/${f0.id}/uploads`, 'foto.png', png, 'image/png')).status, 403);
  });
});

describe('formulários do CRM: rastreamento e integrações', () => {
  let form: any;
  const sha = (v: string) => createHash('sha256').update(v).digest('hex');
  const wait = async (pred: () => boolean, ms = 4000) => {
    const t0 = Date.now();
    while (!pred() && Date.now() - t0 < ms) await new Promise((ok) => setTimeout(ok, 25));
    return pred();
  };
  const hooks = () => app.get(FormsHooksService);
  const graph = (name: string) => hits.filter((h) => h.path.endsWith('/123456789012345/events') && h.body?.data?.[0]?.event_name === name);

  test('configura webhooks e a API de Conversões (token e cabeçalhos cifrados)', async () => {
    const imp = await admin.post('/api/v1/forms/import', { ...servocar(), form: { name: 'Rastreio', slug: 'rastreio' } });
    form = imp.body;
    const cfg = JSON.parse(JSON.stringify(form.config));
    cfg.tracking.metaPixelId = '123456789012345';
    assert.equal((await admin.req('PUT', `/api/v1/forms/${form.id}`, { config: cfg })).status, 200);
    assert.equal((await admin.post(`/api/v1/forms/${form.id}/publish`)).status, 200);

    const body = {
      metaCapiToken: 'capi-tok', metaTestCode: 'TEST1',
      webhooks: [
        { id: 'w_ok', name: 'n8n', url: `${hookUrl}/hook-ok`, events: [], active: true, headers: [{ key: 'Authorization', value: 'Bearer seg' }] },
        { id: 'w_500', name: 'Make', url: `${hookUrl}/hook-500`, events: ['lead.created'], active: true, headers: [] },
      ],
    };
    assert.equal((await sales.req('PUT', `/api/v1/forms/${form.id}/integrations`, body)).status, 403);
    assert.equal((await adminB.get(`/api/v1/forms/${form.id}/integrations`)).status, 404, 'outra empresa não vê');
    const bad = await admin.req('PUT', `/api/v1/forms/${form.id}/integrations`, { webhooks: [{ name: 'x', url: 'file:///etc/passwd' }] });
    assert.equal(bad.status, 422);
    const r = await admin.req('PUT', `/api/v1/forms/${form.id}/integrations`, body);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.capiConfigured, true);
    assert.equal(r.body.pixelId, '123456789012345');
    assert.equal(r.body.metaTestCode, 'TEST1');
    assert.deepEqual(r.body.webhooks[0].headers, [{ key: 'Authorization', hasValue: true }]);
    assert.ok(!JSON.stringify(r.body).includes('capi-tok') && !JSON.stringify(r.body).includes('Bearer seg'), 'segredos não voltam para a tela');
    const row = (await f.admin.query<any>('select hooks, secrets from qual_forms where id = $1', [form.id])).rows[0];
    assert.ok(!JSON.stringify(row.hooks).includes('Bearer seg'));
    assert.ok(!row.secrets.toString('latin1').includes('capi-tok'), 'token guardado cifrado');

    // Salvar de novo sem o valor do cabeçalho e sem o token mantém os dois; o Calendly não apaga a API de Conversões.
    const again = await admin.req('PUT', `/api/v1/forms/${form.id}/integrations`, { ...body, metaCapiToken: undefined, webhooks: body.webhooks.map((w) => ({ ...w, headers: w.headers.map((h) => ({ key: h.key, value: null })) })) });
    assert.equal(again.body.webhooks[0].headers[0].hasValue, true);
    assert.equal(again.body.capiConfigured, true);
    const crm = await admin.req('PUT', `/api/v1/forms/${form.id}/crm`, { crm: {}, calendlyToken: 'tok-ok' });
    assert.equal(crm.status, 200, JSON.stringify(crm.body));
    assert.equal(crm.body.calendlyConfigured, true);
    assert.equal((await admin.get(`/api/v1/forms/${form.id}/integrations`)).body.capiConfigured, true);
    const page = await visitor('GET', `/${tenantSlug}/rastreio`);
    assert.ok(!String(page.body).includes('capi-tok') && !String(page.body).includes('hook-ok'), 'nada disso vai para a página pública');
    assert.match(String(page.body), /fbq\('init','123456789012345'\)/);
  });

  test('PageView pela API de Conversões com o mesmo ID do pixel', async () => {
    const v = await visitor('POST', `/api/p/${form.id}/view`, { count: true, event_id: 'pv.abc', page_url: 'https://f.test/rastreio?utm_source=fb', fbp: 'fb.1.1.2' }, '203.0.113.50');
    assert.equal(v.status, 204);
    assert.ok(await wait(() => graph('PageView').length === 1), 'PageView enviado');
    const h = graph('PageView')[0]!;
    assert.equal(h.query.get('access_token'), 'capi-tok');
    assert.equal(h.body.test_event_code, 'TEST1');
    assert.equal(h.body.data[0].event_id, 'pv.abc');
    assert.equal(h.body.data[0].user_data.fbp, 'fb.1.1.2');
    assert.equal(h.body.data[0].user_data.client_ip_address, '203.0.113.50');
  });

  test('cada evento vai aos webhooks e ao Meta, em ordem, sem duplicar', async () => {
    const a: any = { q_contato: { nome: 'Joana Rastreio', whatsapp: '+55 (48) 96666-2222' } };
    const c1 = await visitor('POST', `/api/p/${form.id}/responses`, { answers: a, last: 'q_objetivo', tracking: { utm_campaign: 'dez', fbp: 'fb.1.1.9', page_url: 'https://f.test/rastreio' } }, '203.0.113.51');
    assert.equal(c1.status, 201);
    const { id, token } = c1.body;
    await hooks().idle();
    const ok = () => hits.filter((h) => h.path === '/hook-ok');
    assert.deepEqual(ok().map((h) => h.body.event), ['lead.created'], 'response.started não está nos eventos padrão');
    const first = ok()[0]!;
    assert.equal(first.headers.authorization, 'Bearer seg');
    assert.equal(first.body.response_id, id);
    assert.equal(first.body.name, 'Joana Rastreio');
    assert.equal(first.body.whatsapp, '5548966662222');
    assert.equal(first.body.utm_campaign, 'dez');
    assert.equal(first.body.event_id, `${id}-lead`);
    const lead = graph('Lead');
    assert.equal(lead.length, 1);
    assert.equal(lead[0]!.body.data[0].event_id, `${id}-lead`, 'mesmo ID do pixel do navegador');
    assert.deepEqual(lead[0]!.body.data[0].user_data.ph, [sha('5548966662222')]);
    assert.deepEqual(lead[0]!.body.data[0].user_data.fn, [sha('joana')]);
    assert.equal(lead[0]!.body.data[0].user_data.fbp, 'fb.1.1.9');
    assert.equal(lead[0]!.body.data[0].custom_data.utm_campaign, 'dez');

    a.q_objetivo = 'o_casa';
    assert.equal((await visitor('PATCH', `/api/p/responses/${id}`, { token, answers: a, last: 'q_prazo' }, '203.0.113.51')).status, 200);
    await hooks().idle();
    assert.deepEqual(ok().map((h) => h.body.event), ['lead.created', 'lead.updated']);
    assert.equal(ok()[1]!.body.answers_text.includes('Comprar meu imóvel'), true, 'payload com as respostas até ali');
    assert.equal(graph('Lead').length, 1, 'atualização não vai ao Meta');

    const list = await admin.get(`/api/v1/forms/${form.id}/deliveries`);
    assert.equal(list.status, 200);
    const failed = list.body.items.find((d: any) => d.targetName === 'Make');
    assert.equal(failed.status, 'pending', 'erro 500: tenta de novo mais tarde');
    assert.equal(failed.attempts, 1);
    assert.equal(failed.lastError, 'HTTP 500');
    assert.equal(failed.name, 'Joana Rastreio');
    const capi = list.body.items.find((d: any) => d.kind === 'capi' && d.event === 'lead.created');
    const det = await admin.get(`/api/v1/forms/${form.id}/deliveries/${capi.id}`);
    assert.equal(det.body.status, 'success');
    assert.ok(!JSON.stringify(det.body).includes('capi-tok'), 'o token não fica no histórico');
    assert.equal((await sales.get(`/api/v1/forms/${form.id}/deliveries`)).status, 403);

    // "Reenviar": o destino voltou a responder.
    hookState.failing = false;
    assert.equal((await admin.post(`/api/v1/forms/${form.id}/deliveries/${failed.id}/retry`)).status, 200);
    await hooks().idle();
    const after = (await admin.get(`/api/v1/forms/${form.id}/deliveries/${failed.id}`)).body;
    assert.equal(after.status, 'success');
    assert.equal(after.attempts, 2);

    // Despachante: novas tentativas cuja hora chegou.
    hookState.failing = true;
    const c2 = await visitor('POST', `/api/p/${form.id}/responses`, { answers: { q_contato: { nome: 'Rui Fila', whatsapp: '+55 (48) 95555-3333' } }, last: 'q_objetivo' }, '203.0.113.52');
    assert.equal(c2.status, 201);
    await hooks().idle();
    const pend = (await f.admin.query<any>(`select id from qual_form_deliveries where response_id = $1 and target_id = 'w_500'`, [c2.body.id])).rows[0];
    hookState.failing = false;
    await f.admin.query(`update qual_form_deliveries set next_attempt_at = now() - interval '1 minute' where id = $1`, [pend.id]);
    assert.ok((await hooks().dispatch()) >= 1);
    assert.equal((await f.admin.query<any>('select status from qual_form_deliveries where id = $1', [pend.id])).rows[0].status, 'success');
  });

  test('"Enviar teste" e exemplo dos dados', async () => {
    const before = hits.length;
    const t = await admin.req('POST', `/api/v1/forms/${form.id}/webhooks/test`, { url: `${hookUrl}/hook-ok`, webhookId: 'w_ok', event: 'lead.qualified', headers: [{ key: 'Authorization', value: null }] });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    assert.equal(t.body.ok, true);
    assert.equal(t.body.status, 200);
    const h = hits.slice(before).find((x) => x.path === '/hook-ok')!;
    assert.equal(h.headers.authorization, 'Bearer seg', 'usa o valor guardado');
    assert.equal(h.body.test, true);
    assert.equal(h.body.event, 'lead.qualified');
    const s = await admin.get(`/api/v1/forms/${form.id}/payload-sample`);
    assert.equal(s.status, 200);
    assert.ok(s.body.response_id && s.body.answers && 'utm_source' in s.body);
  });
});

describe('formulários do CRM: respostas e análise', () => {
  let form: any;
  let joana = '';
  let rui = '';
  let today = '';

  test('lista com busca, período e contagens', async () => {
    form = (await admin.get('/api/v1/forms')).body.items.find((x: any) => x.slug === 'rastreio');
    today = (await f.admin.query<any>(`select to_char((now() at time zone timezone)::date, 'YYYY-MM-DD') as d from tenants where id = $1`, [f.tenantA])).rows[0].d;
    const all = await admin.get(`/api/v1/forms/${form.id}/responses`);
    assert.equal(all.status, 200);
    assert.equal(all.body.counts.all, 2);
    assert.equal(all.body.counts.leads, 2);
    const byName = await admin.get(`/api/v1/forms/${form.id}/responses?q=joana`);
    assert.equal(byName.body.total, 1);
    joana = byName.body.items[0].id;
    assert.ok(byName.body.items[0].progress > 0 && byName.body.items[0].progress < 100);
    const byPhone = await admin.get(`/api/v1/forms/${form.id}/responses?q=95555`);
    assert.equal(byPhone.body.total, 1, 'busca pelos números do WhatsApp');
    rui = byPhone.body.items[0].id;
    assert.equal((await admin.get(`/api/v1/forms/${form.id}/responses?from=${today}&to=${today}`)).body.total, 2);
    assert.equal((await admin.get(`/api/v1/forms/${form.id}/responses?from=2020-01-01&to=2020-01-31`)).body.total, 0);
    assert.equal((await admin.get(`/api/v1/forms/${form.id}/responses?q=%25`)).body.total, 0, '% é texto, não curinga');
  });

  test('detalhe: respostas, origem, linha do tempo e envios', async () => {
    const d = await admin.get(`/api/v1/forms/${form.id}/responses/${joana}`);
    assert.equal(d.status, 200, JSON.stringify(d.body));
    assert.equal(d.body.name, 'Joana Rastreio');
    assert.equal(d.body.tracking.utm_campaign, 'dez');
    const obj = d.body.qa.find((x: any) => x.id === 'q_objetivo');
    assert.equal(obj.answer, 'Comprar meu imóvel e sair do aluguel');
    assert.equal(obj.points, 10);
    assert.ok(d.body.qa.some((x: any) => !x.answered), 'perguntas ainda não respondidas aparecem');
    assert.ok(d.body.events.some((e: any) => e.type === 'lead.created'));
    assert.ok(d.body.deliveries.length >= 2);
    assert.equal((await sales.get(`/api/v1/forms/${form.id}/responses/${joana}`)).status, 403);
    assert.equal((await adminB.get(`/api/v1/forms/${form.id}/responses/${joana}`)).status, 404);
  });

  test('reenviar às integrações', async () => {
    const before = hits.filter((h) => h.path === '/hook-ok').length;
    const r = await admin.post(`/api/v1/forms/${form.id}/responses/${joana}/resend`, {});
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.event, 'lead.created');
    assert.ok(r.body.queued >= 2);
    await app.get(FormsHooksService).idle();
    const ok = hits.filter((h) => h.path === '/hook-ok');
    assert.equal(ok.length, before + 1);
    assert.equal(ok[ok.length - 1]!.body.response_id, joana);
  });

  test('planilha (CSV) com os filtros, sem fórmulas', async () => {
    assert.equal(csvSafe('=HYPERLINK("x")'), `'=HYPERLINK("x")`);
    assert.equal(csvSafe('+5548966662222'), '+5548966662222');
    assert.equal(csvSafe('-texto'), `'-texto`);
    const r = await admin.raw(`/api/v1/forms/${form.id}/export.csv?q=joana`);
    const text = r.body.toString('utf8');
    assert.equal(r.status, 200, text);
    assert.match(String(r.headers['content-type']), /text\/csv/);
    assert.match(String(r.headers['content-disposition']), /respostas-rastreio-/);
    assert.ok(text.startsWith('\uFEFF'));
    const lines = text.trim().split('\r\n');
    assert.equal(lines.length, 2, 'cabeçalho + 1 resposta');
    assert.ok(lines[0]!.includes('WhatsApp (E.164)') && lines[0]!.includes('utm_campaign'));
    assert.ok(lines[1]!.includes('Joana Rastreio') && lines[1]!.includes('+5548966662222') && lines[1]!.includes('Comprar meu imóvel'));
  });

  test('análise do período', async () => {
    const a = await admin.get(`/api/v1/forms/${form.id}/analytics`);
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.equal(a.body.to, today);
    assert.equal(a.body.series.length, 30);
    assert.equal(a.body.totals.starts, 2);
    assert.equal(a.body.totals.leads, 2);
    assert.ok(a.body.totals.views >= 1);
    assert.equal(a.body.funnel.length, servocar().config.questions.length);
    assert.ok(a.body.dimensions.utm_campaign.some((x: any) => x.value === 'dez' && x.leads === 1));
    const obj = a.body.distribution.find((x: any) => x.id === 'q_objetivo');
    assert.equal(obj.options.find((o: any) => o.label === 'Comprar meu imóvel e sair do aluguel').count, 1);
    assert.equal((await admin.get(`/api/v1/forms/${form.id}/analytics?from=2026-12-10&to=2026-01-01`)).status, 422);
    assert.equal((await admin.get(`/api/v1/forms/${form.id}/analytics?from=2020-01-01&to=2026-01-01`)).status, 422, 'até 1 ano');
  });

  test('excluir a resposta (o contato continua)', async () => {
    assert.equal((await sales.req('DELETE', `/api/v1/forms/${form.id}/responses/${rui}`)).status, 403);
    const contact = (await f.admin.query<any>('select contact_id from qual_form_responses where id = $1', [rui])).rows[0].contact_id;
    assert.equal((await admin.req('DELETE', `/api/v1/forms/${form.id}/responses/${rui}`)).status, 204);
    assert.equal((await admin.get(`/api/v1/forms/${form.id}/responses/${rui}`)).status, 404);
    assert.equal((await admin.get(`/api/v1/forms/${form.id}/responses`)).body.total, 1);
    if (contact) assert.equal((await f.admin.query('select 1 from contacts where id = $1', [contact])).rowCount, 1);
    assert.equal((await f.admin.query('select 1 from qual_form_deliveries where response_id = $1', [rui])).rowCount, 0, 'histórico fica, sem a ligação');
  });
});

describe('formulários do CRM: agendamento só com a reunião marcada', () => {
  test('Calendly sem o evento, ou com reunião que não existe, não conta como agendado', async () => {
    const form = (await admin.get('/api/v1/forms')).body.items.find((x: any) => x.slug === 'rastreio');
    const c = await visitor('POST', `/api/p/${form.id}/responses`, { answers: { q_contato: { nome: 'Ana Agenda', whatsapp: '+55 (48) 94444-1212' } }, last: 'q_objetivo' }, '203.0.113.60');
    assert.equal(c.status, 201);
    const { id, token } = c.body;
    const sched = async () => (await f.admin.query<any>('select scheduled_at from qual_form_responses where id = $1', [id])).rows[0].scheduled_at;
    assert.equal((await visitor('POST', `/api/p/responses/${id}/scheduled`, { token, provider: 'calendly' }, '203.0.113.60')).status, 422, 'só abrir a agenda não é agendar');
    assert.equal(await sched(), null);
    const missing = await visitor('POST', `/api/p/responses/${id}/scheduled`, { token, provider: 'calendly', event_uri: `${CAL}/scheduled_events/NAO-EXISTE` }, '203.0.113.60');
    assert.equal(missing.status, 422, 'o Calendly (com o token do formulário) diz que a reunião não existe');
    assert.equal(await sched(), null);
    calEvent('E9', new Date(Date.now() + 3 * 86_400_000).toISOString());
    const ok = await visitor('POST', `/api/p/responses/${id}/scheduled`, { token, provider: 'calendly', event_uri: `${CAL}/scheduled_events/E9` }, '203.0.113.60');
    assert.equal(ok.status, 200);
    assert.ok(await sched(), 'reunião confirmada: agendado');
    await app.get(FormsHooksService).idle();
  });
});

describe('formulários do CRM: token do Calendly com permissões escolhidas', () => {
  test('token sem users:read é aceito pelas reuniões do próprio usuário', async () => {
    const form = (await admin.get('/api/v1/forms')).body.items.find((x: any) => x.slug === 'rastreio');
    const r = await admin.req('PUT', `/api/v1/forms/${form.id}/crm`, { crm: {}, calendlyToken: SCOPED });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.calendlyError, null);
    assert.equal(r.body.calendlyConfigured, true);
    const bad = await admin.req('PUT', `/api/v1/forms/${form.id}/crm`, { crm: {}, calendlyToken: 'h.e30.s' });
    assert.match(bad.body.calendlyError, /scheduled_events:read/);
  });
});

describe('formulários do CRM: agenda do CRM e lembrete antes do compromisso', () => {
  let form: any;
  let adminMember = '';
  const q1 = async <T = any>(sql: string, params: unknown[] = []) => (await f.admin.query<any>(sql, params)).rows as T[];
  const full = (nome: string, fone: string) => ({
    q_contato: { nome, whatsapp: fone }, q_objetivo: 'o_casa', q_prazo: 'p_agora', q_patrimonio: 'v_1m', q_parcela: 'pa_4', q_reserva: 'r_nao',
    q_consorcio: 'c_nunca', q_estado: 'SC', q_decisor: 'd_conjuge',
  });
  async function answer(nome: string, fone: string, from: string) {
    const a: any = full(nome, fone);
    const c = await visitor('POST', `/api/p/${form.id}/responses`, { answers: a, last: null, final: true }, from);
    assert.equal(c.status, 201, JSON.stringify(c.body));
    assert.equal(c.body.ending, 'e_agenda');
    return c.body as { id: string; token: string };
  }

  test('tela final com a agenda do CRM: horários livres do responsável', async () => {
    adminMember = (await q1(`select m.id from memberships m join users u on u.id = m.user_id where u.email = 'admin@a.test' and m.tenant_id = $1`, [f.tenantA]))[0].id;
    const cfg = servocar().config;
    const end = cfg.endings.find((e: any) => e.id === 'e_agenda');
    end.calendar = { provider: 'crm', crm: { duration: 60, buffer: 0, notice: 0, days: 7, step: 60, weekdays: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '23:59', title: 'Consultoria – {{nome}}', location: 'https://meet.test/x' } };
    form = (await admin.post('/api/v1/forms/import', { config: cfg, form: { name: 'Agenda CRM', slug: 'agenda-crm' } })).body;
    assert.equal((await admin.post(`/api/v1/forms/${form.id}/publish`)).status, 200);
    assert.equal((await admin.req('PUT', `/api/v1/forms/${form.id}/crm`, { crm: { owner: { mode: 'fixed', membershipIds: [adminMember] } } })).status, 200);
  });

  test('reserva: compromisso na Agenda, agendado, sem marcar o mesmo horário duas vezes', async () => {
    const r1 = await answer('Bia Agenda', '+55 (48) 93333-1111', '203.0.113.70');
    assert.equal((await visitor('POST', `/api/p/responses/${r1.id}/slots`, { token: 'errado' }, '203.0.113.70')).status, 404);
    const s1 = await visitor('POST', `/api/p/responses/${r1.id}/slots`, { token: r1.token }, '203.0.113.70');
    assert.equal(s1.status, 200, JSON.stringify(s1.body));
    const all = s1.body.days.flatMap((d: any) => d.slots.map((x: any) => x.start));
    assert.ok(all.length > 20, 'vários horários nos próximos dias');
    assert.match(s1.body.days[0].slots[0].label, /^\d{2}:\d{2}$/);

    // Horário com reunião na Agenda do responsável some da lista.
    const busy = all[3];
    await q1(`insert into activities (tenant_id, type, title, starts_at, ends_at, owner_membership_id) values ($1, 'meeting', 'Ocupado', $2, $3, $4)`,
      [f.tenantA, busy, new Date(new Date(busy).getTime() + 60 * 60_000).toISOString(), adminMember]);
    const s2 = await visitor('POST', `/api/p/responses/${r1.id}/slots`, { token: r1.token }, '203.0.113.70');
    const all2 = s2.body.days.flatMap((d: any) => d.slots.map((x: any) => x.start));
    assert.ok(!all2.includes(busy), 'horário ocupado não aparece');

    assert.equal((await visitor('POST', `/api/p/responses/${r1.id}/scheduled`, { token: r1.token, provider: 'crm' }, '203.0.113.70')).status, 422, 'só pela agenda');
    assert.equal((await visitor('POST', `/api/p/responses/${r1.id}/book`, { token: r1.token, start: busy }, '203.0.113.70')).status, 409);
    const pick = all2[5];
    const b = await visitor('POST', `/api/p/responses/${r1.id}/book`, { token: r1.token, start: pick }, '203.0.113.70');
    assert.equal(b.status, 200, JSON.stringify(b.body));
    assert.equal(b.body.meeting.provider, 'crm');
    assert.equal(b.body.meeting.start_time, pick);
    const row = (await q1('select scheduled_at, contact_id, deal_id from qual_form_responses where id = $1', [r1.id]))[0];
    assert.ok(row.scheduled_at);
    const act = (await q1(`select title, type, starts_at, ends_at, owner_membership_id, contact_id, status, description from activities where id = $1`, [b.body.meeting.activity_id]))[0];
    assert.equal(act.title, 'Consultoria – Bia Agenda');
    assert.equal(act.type, 'meeting');
    assert.equal(new Date(act.starts_at).toISOString(), pick);
    assert.equal(new Date(act.ends_at).getTime() - new Date(act.starts_at).getTime(), 60 * 60_000);
    assert.equal(act.owner_membership_id, adminMember);
    assert.equal(act.contact_id, row.contact_id, 'ligado ao contato');
    assert.match(act.description, /Local: https:\/\/meet\.test\/x/);
    const again = await visitor('POST', `/api/p/responses/${r1.id}/book`, { token: r1.token, start: all2[6] }, '203.0.113.70');
    assert.equal(again.body.meeting.start_time, pick, 'já agendado: não marca outro');
    const ev = await q1(`select count(*)::int as n from qual_form_events where response_id = $1 and type = 'meeting.scheduled'`, [r1.id]);
    assert.equal(ev[0].n, 1);

    // Outra pessoa não consegue o mesmo horário.
    const r2 = await answer('Caio Agenda', '+55 (48) 93333-2222', '203.0.113.71');
    const s3 = await visitor('POST', `/api/p/responses/${r2.id}/slots`, { token: r2.token }, '203.0.113.71');
    assert.ok(!s3.body.days.flatMap((d: any) => d.slots.map((x: any) => x.start)).includes(pick));
    assert.equal((await visitor('POST', `/api/p/responses/${r2.id}/book`, { token: r2.token, start: pick }, '203.0.113.71')).status, 409);
  });

  test('automação "antes do compromisso" com data e hora na mensagem', async () => {
    const v = appointmentVars({ title: 'Consultoria', starts_at: new Date('2026-12-11T17:30:00Z'), location: 'https://meet.test/x' }, 'America/Sao_Paulo');
    assert.equal(v.compromisso_hora, '14:30');
    assert.match(v.compromisso_data ?? "", /sexta-feira, 11\/12/);
    const tag = (await q1(`insert into tags (tenant_id, name) values ($1, 'Lembrete enviado') returning id`, [f.tenantA]))[0].id;
    const rule = await admin.post('/api/v1/automations', {
      name: 'Lembrete', active: true, trigger: { type: 'activity.before', minutes: 20160, activityType: 'meeting' }, filters: {},
      actions: [{ type: 'add_tag', tagId: tag }],
    });
    assert.equal(rule.status, 201, JSON.stringify(rule.body));
    assert.equal((await admin.post('/api/v1/automations', { name: 'x', active: true, trigger: { type: 'activity.before', minutes: 1 }, filters: {}, actions: [{ type: 'add_tag', tagId: tag }] })).status, 422);
    await app.get(AutomationsService).dispatch(5000);
    const contact = (await q1(`select contact_id from qual_form_responses r join qual_forms f on f.id = r.form_id where f.slug = 'agenda-crm' and r.name = 'Bia Agenda'`))[0].contact_id;
    const tagged = await q1('select 1 from contact_tags where contact_id = $1 and tag_id = $2', [contact, tag]);
    assert.equal(tagged.length, 1, 'a automação agiu para o contato do compromisso');
  });
});

describe('formulários do CRM: apagar todas as respostas antes da campanha', () => {
  test('zera respostas, envios e visitas; o formulário e os contatos continuam', async () => {
    const form = (await admin.get('/api/v1/forms')).body.items.find((x: any) => x.slug === 'rastreio');
    const q1 = async (sql: string, params: unknown[] = []) => (await f.admin.query<any>(sql, params)).rows;
    const before = (await q1('select count(*)::int as n from qual_form_responses where form_id = $1', [form.id]))[0].n;
    assert.ok(before > 0);
    const contacts = (await q1('select count(*)::int as n from contacts'))[0].n;
    const one = (await q1('select id from qual_form_responses where form_id = $1 limit 1', [form.id]))[0].id;
    assert.equal((await sales.post(`/api/v1/forms/${form.id}/responses/reset`, { confirm: 'APAGAR' })).status, 403);
    assert.equal((await admin.post(`/api/v1/forms/${form.id}/responses/reset`, { confirm: 'sim' })).status, 422, 'precisa digitar APAGAR');
    const r = await admin.post(`/api/v1/forms/${form.id}/responses/reset`, { confirm: 'apagar' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.deleted, before);
    assert.equal((await admin.get(`/api/v1/forms/${form.id}/responses`)).body.total, 0);
    assert.equal((await q1('select count(*)::int as n from qual_form_deliveries where form_id = $1', [form.id]))[0].n, 0);
    assert.equal((await q1('select count(*)::int as n from qual_form_daily where form_id = $1', [form.id]))[0].n, 0);
    assert.equal((await admin.get(`/api/v1/forms/${form.id}/analytics`)).body.totals.views, 0);
    assert.equal((await q1('select count(*)::int as n from contacts'))[0].n, contacts, 'contatos do CRM continuam');
    assert.equal((await admin.get(`/api/v1/forms/${form.id}`)).body.status, 'published', 'formulário continua no ar');
    assert.equal((await visitor('PATCH', `/api/p/responses/${one}`, { token: 'x', answers: {} })).status, 404, 'resposta antiga não existe mais');
  });
});

test('estado do formulário para a sigla do endereço do contato', () => {
  assert.equal(toUf('sc'), 'SC');
  assert.equal(toUf('Santa Catarina (SC)'), 'SC');
  assert.equal(toUf('sao paulo'), 'SP');
  assert.equal(toUf('Paraná'), 'PR');
  assert.equal(toUf('EX'), null, 'fora do Brasil não vira estado');
  assert.equal(toUf('Lisboa'), null);
});
