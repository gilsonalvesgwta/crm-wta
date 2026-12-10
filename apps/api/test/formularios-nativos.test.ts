import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { base32Decode, totpAt } from '../src/domain/totp.js';
import * as BR0 from '../src/forms/engine/br.js';
import * as E0 from '../src/forms/engine/engine.js';
import * as T0 from '../src/forms/engine/templates.js';
import { readImport } from '../src/forms/forms.service.js';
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

before(async () => {
  f = await createDatabase();
  ({ app } = await startApi(f));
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
