import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { base32Decode, totpAt } from '../src/domain/totp.js';
import { extractLeadForm, leadFormNote } from '../src/domain/lead-form.js';
import { Browser, createDatabase, createUser, dropDatabase, startApi, type Fixture } from './helpers.js';

let f: Fixture;
let app: NestFastifyApplication;
let ip = 0;
let admin: Browser;
let sales: Browser;
let adminB: Browser;
let pipelineId = '';
let stages: Record<string, string> = {};
let tagFb = '';

async function login(email: string, mfa: boolean): Promise<Browser> {
  const b = new Browser(app, `10.91.0.${++ip}`);
  assert.equal((await b.login(email)).status, 200);
  if (mfa) {
    const s = await b.post('/api/v1/auth/mfa/setup');
    assert.equal((await b.post('/api/v1/auth/mfa/enable', { code: totpAt(base32Decode(s.body.secret), Date.now()) })).status, 200);
  }
  return b;
}

/** Envio como a ferramenta do formulário faria (sem cookie, sem cabeçalho do CRM). */
async function send(url: string, payload: string, contentType: string, extra: Record<string, string> = {}, from = '203.0.113.10') {
  return app.inject({ method: 'POST', url: new URL(url).pathname, payload, remoteAddress: from, headers: { 'content-type': contentType, ...extra } });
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
  const p = await admin.post('/api/v1/pipelines', { name: 'Funil Central' });
  pipelineId = p.body.id;
  const pipe = (await admin.get('/api/v1/pipelines')).body.find((x: { id: string }) => x.id === pipelineId);
  stages = Object.fromEntries(pipe.stages.map((s: { name: string; id: string }) => [s.name, s.id]));
  tagFb = (await f.admin.query<{ id: string }>("insert into tags (tenant_id, name) values ($1, 'Lead Facebook') returning id", [f.tenantA])).rows[0]!.id;
});

after(async () => {
  await app?.close();
  await dropDatabase(f);
});

describe('formulários: leitura do envio', () => {
  test('formulário HTML simples / Elementor simples (nomes dos campos em português)', () => {
    const x = extractLeadForm({ Nome: 'Maria Souza', 'E-mail': 'maria@cliente.test', WhatsApp: '(11) 98765-4321', 'Qual seu objetivo?': 'Imóvel', utm_source: 'facebook', utm_campaign: 'dezembro', fbclid: 'abc', form_id: '7' });
    assert.equal(x.name, 'Maria Souza');
    assert.equal(x.email, 'maria@cliente.test');
    assert.equal(x.phone, '(11) 98765-4321');
    assert.equal(x.touch.source, 'facebook');
    assert.equal(x.touch.campaign, 'dezembro');
    assert.deepEqual(x.answers, [{ label: 'Qual seu objetivo?', value: 'Imóvel' }], 'técnicos (form_id, fbclid) ficam de fora');
    const note = leadFormNote('Página de captura', x);
    assert.match(note, /Qual seu objetivo\?: Imóvel/);
    assert.match(note, /Origem: origem facebook, campanha dezembro/);
  });
  test('Elementor (dados avançados), Typeform e Tally', () => {
    const el = extractLeadForm({ 'fields[name][title]': 'Nome', 'fields[name][value]': 'João', 'fields[phone][title]': 'Telefone', 'fields[phone][value]': '11999990000',
      'fields[renda][title]': 'Renda mensal', 'fields[renda][value]': 'R$ 5 mil' });
    assert.equal(el.name, 'João');
    assert.equal(el.phone, '11999990000');
    assert.deepEqual(el.answers, [{ label: 'Renda mensal', value: 'R$ 5 mil' }]);
    const tf = extractLeadForm({ event_type: 'form_response', form_response: {
      definition: { fields: [{ id: 'a', title: 'Como podemos te chamar?' }, { id: 'b', title: 'Seu melhor e-mail' }, { id: 'c', title: 'Prazo para comprar' }] },
      answers: [{ type: 'text', text: 'Carla', field: { id: 'a' } }, { type: 'email', email: 'carla@cliente.test', field: { id: 'b' } }, { type: 'choice', choice: { label: '6 meses' }, field: { id: 'c' } }],
      hidden: { utm_source: 'instagram' } } });
    assert.equal(tf.email, 'carla@cliente.test');
    assert.equal(tf.name, 'Carla', '"Como podemos te chamar?" vira o nome');
    assert.deepEqual(tf.answers.map((a) => a.value), ['6 meses']);
    assert.equal(tf.touch.source, 'instagram');
    const tally = extractLeadForm({ eventType: 'FORM_RESPONSE', data: { fields: [{ label: 'Nome completo', value: 'Davi Lima' }, { label: 'Celular', value: '+55 21 99999-1234' }, { label: 'Interesse', value: ['x1'], options: [{ id: 'x1', text: 'Carro' }] }] } });
    assert.equal(tally.name, 'Davi Lima');
    assert.equal(tally.phone, '+55 21 99999-1234');
    assert.deepEqual(tally.answers, [{ label: 'Interesse', value: 'Carro' }]);
  });
  test('campo isca e e-mail sem nome de campo conhecido', () => {
    assert.equal(extractLeadForm({ nome: 'Robô', _gotcha: 'spam' }).spam, true);
    const x = extractLeadForm({ first_name: 'Ana', last_name: 'Prado', contato: 'ana@cliente.test' });
    assert.equal(x.firstName, 'Ana');
    assert.equal(x.lastName, 'Prado');
    assert.equal(x.email, 'ana@cliente.test');
  });
});

describe('formulários: endereço exclusivo, sem chave e sem n8n', () => {
  let form: { id: string; url: string };

  test('cria o formulário (só quem administra integrações) e o endereço aparece sempre', async () => {
    assert.equal((await sales.post('/api/v1/lead-forms', { name: 'X' })).status, 403);
    const bad = await admin.post('/api/v1/lead-forms', { name: 'X', pipelineId, stageId: stages['Ganho'] });
    assert.equal(bad.status, 422, 'etapa de ganho não serve');
    const c = await admin.post('/api/v1/lead-forms', { name: 'Página de captura', pipelineId, stageId: stages['Contato feito'], tagIds: [tagFb] });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    form = c.body;
    assert.match(form.url, /\/api\/v1\/public\/formularios\/[0-9a-f-]{36}\.[A-Za-z0-9_-]{32}$/);
    const list = await admin.get('/api/v1/lead-forms');
    assert.equal(list.body.items[0].url, form.url);
    assert.equal(list.body.items[0].stageName, 'Contato feito');
    assert.equal((await adminB.get('/api/v1/lead-forms')).body.items.length, 0, 'outra empresa não vê');
    assert.equal((await adminB.req('PUT', `/api/v1/lead-forms/${form.id}`, { name: 'Y' })).status, 404);
  });

  test('envio em JSON: contato, negócio na etapa, etiqueta, origem e as respostas na nota', async () => {
    const r = await send(form.url, JSON.stringify({ nome: 'Helena Prado', email: 'helena@cliente.test', telefone: '(11) 97654-3210', 'Valor da carta': '300 mil', utm_source: 'facebook', utm_campaign: 'dezembro' }), 'application/json');
    assert.equal(r.statusCode, 200, r.body);
    assert.deepEqual(JSON.parse(r.body), { ok: true });
    assert.equal(r.headers['access-control-allow-origin'], '*');
    const c = (await f.admin.query<{ id: string; first_name: string; last_name: string }>(
      `select c.id, c.first_name, c.last_name from contacts c join contact_emails e on e.contact_id = c.id where e.email = 'helena@cliente.test'`)).rows[0]!;
    assert.equal(c.first_name, 'Helena');
    assert.equal(c.last_name, 'Prado');
    const d = (await f.admin.query<{ id: string; stage_id: string; title: string }>('select id, stage_id, title from deals where contact_id = $1', [c.id])).rows;
    assert.equal(d.length, 1);
    assert.equal(d[0]!.stage_id, stages['Contato feito']);
    assert.equal(d[0]!.title, 'Página de captura – Helena Prado');
    assert.ok((await f.admin.query('select 1 from contact_tags where contact_id = $1 and tag_id = $2', [c.id, tagFb])).rowCount, 'etiqueta no contato');
    const note = (await f.admin.query<{ body: string }>('select body from notes where deal_id = $1', [d[0]!.id])).rows[0]!.body;
    assert.match(note, /Valor da carta: 300 mil/);
    assert.match(note, /campanha dezembro/);
    assert.equal((await f.admin.query<{ source: string }>('select source from attribution_touches where contact_id = $1', [c.id])).rows[0]!.source, 'facebook');
    const item = (await admin.get('/api/v1/lead-forms')).body.items[0];
    assert.equal(item.receivedCount, 1);
    assert.ok(item.lastFields.some((x: { label: string }) => x.label === 'Valor da carta'), 'campos do último envio para conferir');

    // De novo com o mesmo telefone: sem negócio repetido, a nota vai para o negócio em andamento.
    const again = await send(form.url, JSON.stringify({ nome: 'Helena', telefone: '11 97654-3210', 'Valor da carta': '500 mil' }), 'application/json');
    assert.equal(again.statusCode, 200, again.body);
    assert.equal((await f.admin.query('select 1 from deals where contact_id = $1', [c.id])).rowCount, 1);
    const notes = (await f.admin.query<{ body: string }>('select body from notes where deal_id = $1 order by created_at', [d[0]!.id])).rows;
    assert.equal(notes.length, 2);
    assert.match(notes[1]!.body, /500 mil/);
  });

  test('formulário HTML enviado pelo navegador: página de obrigado (ou a página escolhida)', async () => {
    const html = await send(form.url, 'nome=Igor+Reis&email=igor%40cliente.test&whatsapp=11955554444', 'application/x-www-form-urlencoded', { accept: 'text/html' });
    assert.equal(html.statusCode, 200);
    assert.match(html.headers['content-type'] as string, /text\/html/);
    assert.match(html.body, /Recebemos seus dados/);
    const u = await admin.req('PUT', `/api/v1/lead-forms/${form.id}`, { name: 'Página de captura', pipelineId, stageId: stages['Contato feito'], tagIds: [tagFb], redirectUrl: 'https://site.test/obrigado' });
    assert.equal(u.status, 200, JSON.stringify(u.body));
    const go = await send(form.url, 'nome=Julia&email=julia%40cliente.test', 'application/x-www-form-urlencoded', { accept: 'text/html,application/xhtml+xml' });
    assert.equal(go.statusCode, 303);
    assert.equal(go.headers.location, 'https://site.test/obrigado');
    assert.equal((await f.admin.query(`select 1 from contact_emails where email = 'julia@cliente.test'`)).rowCount, 1);
    const pre = await app.inject({ method: 'OPTIONS', url: new URL(form.url).pathname, headers: { origin: 'https://site.test', 'access-control-request-method': 'POST' } });
    assert.equal(pre.statusCode, 204);
    assert.equal(pre.headers['access-control-allow-origin'], '*');
  });

  test('erros claros, robô, desativado e novo endereço', async () => {
    const none = await send(form.url, JSON.stringify({ mensagem: 'oi' }), 'application/json');
    assert.equal(none.statusCode, 422);
    assert.match(JSON.parse(none.body).title, /nome, e-mail ou telefone/);
    assert.match((await admin.get('/api/v1/lead-forms')).body.items[0].lastError, /nome, e-mail ou telefone/, 'o erro aparece na tela');
    const before = (await f.admin.query('select count(*)::int as n from contacts where tenant_id = $1', [f.tenantA])).rows[0].n;
    const bot = await send(form.url, JSON.stringify({ nome: 'Robô', email: 'bot@spam.test', _gotcha: 'x' }), 'application/json');
    assert.equal(bot.statusCode, 200, 'robô não percebe');
    assert.equal((await f.admin.query('select count(*)::int as n from contacts where tenant_id = $1', [f.tenantA])).rows[0].n, before, 'e não cadastra');
    const wrong = form.url.slice(0, -3) + 'abc';
    assert.equal((await send(wrong, '{"nome":"X","email":"x@x.test"}', 'application/json')).statusCode, 404);

    const rot = await admin.post(`/api/v1/lead-forms/${form.id}/new-url`);
    assert.equal(rot.status, 200);
    assert.notEqual(rot.body.url, form.url);
    assert.equal((await send(form.url, '{"nome":"X","email":"x@x.test"}', 'application/json')).statusCode, 404, 'endereço antigo para de valer');
    assert.equal((await send(rot.body.url, '{"nome":"Lia","email":"lia@cliente.test"}', 'application/json')).statusCode, 200);

    await admin.req('PUT', `/api/v1/lead-forms/${form.id}`, { name: 'Página de captura', active: false });
    assert.equal((await send(rot.body.url, '{"nome":"Mel","email":"mel@cliente.test"}', 'application/json')).statusCode, 410);

    // Muitos envios seguidos do mesmo IP: segura.
    await admin.req('PUT', `/api/v1/lead-forms/${form.id}`, { name: 'Página de captura', active: true });
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await send(rot.body.url, JSON.stringify({ nome: `P${i}`, email: `p${i}@cliente.test` }), 'application/json', {}, '198.51.100.7')).statusCode;
    assert.equal(last, 429);
    assert.equal((await admin.del(`/api/v1/lead-forms/${form.id}`)).status, 204);
    assert.equal((await send(rot.body.url, '{"nome":"X","email":"x@x.test"}', 'application/json')).statusCode, 404);
  });
});
