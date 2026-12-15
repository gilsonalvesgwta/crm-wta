import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { base32Decode, totpAt } from '../src/domain/totp.js';
import { Browser, createDatabase, createUser, dropDatabase, startApi, type Fixture } from './helpers.js';
import { FakeEvolution } from './fakes.js';

const KEY = 'chave-evolution-de-teste';
const CLAUDE_KEY = 'sk-ant-chave-de-teste-0000000000000wxyz';

/** Anthropic de mentira: confere a chave e devolve as respostas da fila, na ordem. */
class FakeClaude {
  server: Server | null = null;
  url = '';
  replies: unknown[] = [];
  calls: { system: string; user: string; model: string }[] = [];

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        if (req.headers['x-api-key'] !== CLAUDE_KEY) {
          res.writeHead(401, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'authentication_error' } }));
          return;
        }
        if (req.method === 'GET' && req.url === '/v1/models') {
          res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'claude-haiku-5-5' }] }));
          return;
        }
        if (req.method === 'POST' && req.url === '/v1/messages') {
          const body = JSON.parse(raw) as { system: string; model: string; messages: { content: string }[] };
          this.calls.push({ system: body.system, user: body.messages[0]!.content, model: body.model });
          const next = this.replies.shift();
          if (next === undefined) { res.writeHead(529).end(); return; }
          res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(next) }] }));
          return;
        }
        res.writeHead(404).end();
      });
    });
    await new Promise<void>((r) => this.server!.listen(0, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/v1`;
  }

  async stop(): Promise<void> {
    await new Promise<void>((r) => (this.server ? this.server.close(() => r()) : r()));
  }
}

const CAL_TOKEN = 'token-pessoal-calendly-de-teste-000000';
const CAL = 'https://api.calendly.com';

/** Calendly de mentira: usuário, um tipo de evento e horários livres amanhã. */
class FakeCalendly {
  server: Server | null = null;
  url = '';
  slots: string[] = [];
  async start(): Promise<void> {
    const day = new Date(Date.now() + 2 * 86_400_000);
    day.setUTCHours(13, 0, 0, 0);
    this.slots = [0, 1, 2, 3].map((h) => new Date(day.getTime() + h * 3600_000).toISOString().replace('.000Z', 'Z'));
    this.server = createServer((req, res) => {
      const send = (status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
      if (req.headers.authorization !== `Bearer ${CAL_TOKEN}`) return send(401, { title: 'Unauthenticated' });
      const u = new URL(req.url ?? '/', 'http://x');
      if (u.pathname === '/users/me') return send(200, { resource: { uri: `${CAL}/users/U1`, name: 'Rhus' } });
      if (u.pathname === '/event_types') return send(200, { collection: [{ uri: `${CAL}/event_types/E1`, name: 'Reunião de consórcio', duration: 30, scheduling_url: 'https://calendly.com/rhus/consorcio' }] });
      if (u.pathname === '/event_type_available_times' && u.searchParams.get('event_type') === `${CAL}/event_types/E1`) {
        return send(200, { collection: this.slots.map((t) => ({ status: 'available', start_time: t, invitees_remaining: 1, scheduling_url: `https://calendly.com/rhus/consorcio/${t}` })) });
      }
      return send(404, { title: 'Not found' });
    });
    await new Promise<void>((r) => this.server!.listen(0, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
  async stop(): Promise<void> {
    await new Promise<void>((r) => (this.server ? this.server.close(() => r()) : r()));
  }
}

let calendly: FakeCalendly;
let f: Fixture;
let app: NestFastifyApplication;
let evo: FakeEvolution;
let claude: FakeClaude;
let admin: Browser;
let adminB: Browser;
let account: string;
let instance: string;
let token: string;
let tag: string;
let ip = 0;
let n = 0;

async function login(email: string): Promise<Browser> {
  const b = new Browser(app, `10.72.0.${++ip}`);
  assert.equal((await b.login(email)).status, 200);
  const s = await b.post('/api/v1/auth/mfa/setup');
  assert.equal((await b.post('/api/v1/auth/mfa/enable', { code: totpAt(base32Decode(s.body.secret), Date.now()) })).status, 200);
  return b;
}

const hook = (body: unknown) => new Browser(app, '10.72.9.9').req('POST', `/api/v1/webhooks/evolution/${token}`, body, { 'x-crm-request': 'x' });

async function inbound(from: string, text: string, fromMe = false, name = 'Cliente') {
  const r = await hook({
    event: 'messages.upsert', instance, destination: 'x', date_time: new Date().toISOString(), server_url: 'x', apikey: 'x',
    data: { key: { remoteJid: `${from}@s.whatsapp.net`, fromMe, id: `IN-IA-${++n}` }, pushName: name, message: { conversation: text }, messageType: 'conversation', messageTimestamp: Math.floor(Date.now() / 1000) },
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
}

const texts = (number: string) => evo.sent
  .filter((s) => s.instance === instance && String(s.body.number).replace(/\D/g, '') === number)
  .map((s) => String(s.body.text ?? ''));

const run = async (number: string) => (await f.admin.query<{ status: string; vars: Record<string, string>; context: { aiChat?: { replies: number } } }>(
  'select status, vars, context from ig_flow_runs where ig_user_id = $1 order by started_at desc limit 1', [number])).rows[0]!;

function graph(maxReplies: number, firstMessage = '') {
  return {
    nodes: [
      { id: 'trigger', type: 'trigger', position: { x: 0, y: 0 }, data: { type: 'wa_keyword', posts: 'any', postIds: [], match: 'contains', keywords: ['consorcio'], frequency: 'every' } },
      {
        id: 'ia', type: 'ai_chat', position: { x: 300, y: 0 },
        data: { firstMessage, instructions: 'Você é a Ana, da Servocar Consórcios. Pergunte o bem e o valor.', goal: 'a pessoa aceitar uma ligação', maxReplies, timeoutHours: null },
      },
      { id: 'ok', type: 'action', position: { x: 600, y: 0 }, data: { ops: [{ kind: 'add_tag', tagId: tag }] } },
      { id: 'eq', type: 'text', position: { x: 600, y: 200 }, data: { text: 'Já avisei a equipe. Resumo: {{ia_resumo}}', buttons: [] } },
      { id: 'lim', type: 'text', position: { x: 600, y: 400 }, data: { text: 'Vou pedir para um consultor continuar com você.', buttons: [] } },
    ],
    edges: [
      { id: 'e1', source: 'trigger', sourceHandle: 'next', target: 'ia' },
      { id: 'e2', source: 'ia', sourceHandle: 'goal', target: 'ok' },
      { id: 'e3', source: 'ia', sourceHandle: 'human', target: 'eq' },
      { id: 'e4', source: 'ia', sourceHandle: 'limit', target: 'lim' },
    ],
  };
}

before(async () => {
  f = await createDatabase();
  evo = new FakeEvolution(KEY);
  await evo.start();
  claude = new FakeClaude();
  await claude.start();
  calendly = new FakeCalendly();
  await calendly.start();
  ({ app } = await startApi(f, { EVOLUTION_URL: `${evo.url}/`, EVOLUTION_API_KEY: KEY, CHANNEL_ALLOW_PRIVATE_HOSTS: 'true', ANTHROPIC_BASE_URL: claude.url, CALENDLY_API_URL: calendly.url }));
  await createUser(f, 'admin@a.test', [{ tenant: f.tenantA, role: 'admin' }]);
  await createUser(f, 'admin@b.test', [{ tenant: f.tenantB, role: 'admin' }]);
  admin = await login('admin@a.test');
  adminB = await login('admin@b.test');
  const r = await admin.post('/api/v1/channels/whatsapp', { name: 'Comercial QR' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  account = r.body.account.id;
  instance = r.body.account.instance;
  token = /\/webhooks\/evolution\/([A-Za-z0-9_-]+)$/.exec(evo.instances.get(instance)!.webhook)![1]!;
  await hook({ event: 'connection.update', instance, data: { instance, state: 'open', wuid: '5511988887777@s.whatsapp.net', statusReason: 200 } });
  evo.instances.get(instance)!.state = 'open';
  tag = (await admin.post('/api/v1/tags', { name: 'Aceitou ligação' })).body.id;
});

after(async () => {
  await app?.close();
  await evo?.stop();
  await claude?.stop();
  await calendly?.stop();
  if (f) await dropDatabase(f);
});

describe('Conversa com IA nos fluxos (Claude)', () => {
  test('IA da empresa: escolher o Claude confere a chave e guarda cifrada', async () => {
    const s = await admin.get('/api/v1/integrations/ai');
    assert.equal(s.status, 200);
    assert.equal(s.body.provider, 'openai');
    assert.deepEqual(s.body.anthropic, { configured: false, hint: null, model: 'claude-haiku-5-5' });
    assert.equal((await admin.put('/api/v1/integrations/ai', { provider: 'anthropic' })).status, 422, 'precisa da chave');
    assert.equal((await admin.put('/api/v1/integrations/ai', { provider: 'anthropic', anthropicKey: 'sk-chave-da-openai-000000000000' })).status, 422, 'chave com outro formato');
    const bad = await admin.put('/api/v1/integrations/ai', { provider: 'anthropic', anthropicKey: 'sk-ant-chave-errada-00000000000000' });
    assert.equal(bad.status, 422);
    assert.match(JSON.stringify(bad.body), /recusou a chave/);
    const ok = await admin.put('/api/v1/integrations/ai', { provider: 'anthropic', anthropicKey: CLAUDE_KEY, anthropicModel: 'claude-sonnet-5-5' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.provider, 'anthropic');
    assert.deepEqual(ok.body.anthropic, { configured: true, hint: 'wxyz', model: 'claude-sonnet-5-5' });
    const row = await f.admin.query('select anthropic_key from ai_settings where tenant_id = $1', [f.tenantA]);
    assert.ok(!row.rows[0].anthropic_key.toString('latin1').includes('sk-ant'), 'o banco guarda a chave cifrada');
    // Outra empresa não vê a configuração.
    assert.equal((await adminB.get('/api/v1/integrations/ai')).body.anthropic.configured, false);
    // Volta para o modelo mais barato (o resto do teste).
    assert.equal((await admin.put('/api/v1/integrations/ai', { provider: 'anthropic', anthropicModel: 'claude-haiku-5-5' })).status, 200, 'mantém a chave guardada');
  });

  test('a IA escreve a primeira mensagem, conversa e, no objetivo, segue pela saída "Objetivo atingido"', async () => {
    const c = await admin.post('/api/v1/whatsapp/flows', { accountId: account, name: 'Consórcio com IA', triggerType: 'wa_keyword' });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    const s = await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft: graph(3) });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.deepEqual(s.body.issues.filter((i: { level: string }) => i.level === 'error'), []);
    assert.equal((await admin.post(`/api/v1/whatsapp/flows/${c.body.id}/publish`)).status, 200);

    claude.replies.push({ resposta: 'Oi, Ana! Tudo bem? Vi que você quer saber do consórcio. É para imóvel ou carro?' });
    await inbound('5521977700001', 'quero saber do consorcio', false, 'Ana Lima');
    assert.equal(texts('5521977700001').at(-1), 'Oi, Ana! Tudo bem? Vi que você quer saber do consórcio. É para imóvel ou carro?');
    assert.equal(claude.calls.at(-1)!.model, 'claude-haiku-5-5');
    assert.match(claude.calls.at(-1)!.system, /Você é a Ana, da Servocar Consórcios/);
    assert.match(claude.calls.at(-1)!.user, /Nome da pessoa: Ana/);
    assert.equal((await run('5521977700001')).status, 'waiting');

    claude.replies.push({ status: 'continuar', resposta: 'Ótimo! E qual valor de imóvel você imagina?', resumo: 'Quer um imóvel.' });
    await inbound('5521977700001', 'imóvel');
    assert.equal(texts('5521977700001').at(-1), 'Ótimo! E qual valor de imóvel você imagina?');
    assert.match(claude.calls.at(-1)!.user, /Empresa: Oi, Ana! .*\nPessoa: imóvel/);

    claude.replies.push({ status: 'objetivo', resposta: 'Perfeito! Um consultor te liga ainda hoje 😊', resumo: 'Imóvel de 300 mil; aceitou a ligação.' });
    await inbound('5521977700001', 'uns 300 mil, pode me ligar');
    assert.equal(texts('5521977700001').at(-1), 'Perfeito! Um consultor te liga ainda hoje 😊');
    assert.match(claude.calls.at(-1)!.user, /Pessoa: imóvel\nEmpresa: Ótimo! E qual valor de imóvel você imagina\?\nPessoa: uns 300 mil, pode me ligar/);
    const r = await run('5521977700001');
    assert.equal(r.status, 'done');
    assert.equal(r.vars.ia_resumo, 'Imóvel de 300 mil; aceitou a ligação.');
    const tagged = await f.admin.query(
      "select 1 from contact_tags ct join contact_phones p on p.contact_id = ct.contact_id where p.e164 = '+5521977700001' and ct.tag_id = $1", [tag]);
    assert.equal(tagged.rowCount, 1, 'a ação da saída "Objetivo atingido" rodou');
  });

  test('pediu alguém da equipe: a IA avisa e o fluxo segue pela saída da equipe, com o resumo', async () => {
    claude.replies.push({ resposta: 'Oi! Posso te ajudar com o consórcio?' });
    await inbound('5521977700002', 'consorcio', false, 'Bruno');
    claude.replies.push({ status: 'humano', resposta: 'Claro! Vou pedir para alguém da equipe falar com você.', resumo: 'Quer falar com um atendente.' });
    await inbound('5521977700002', 'quero falar com uma pessoa de verdade');
    assert.deepEqual(texts('5521977700002').slice(-2), [
      'Claro! Vou pedir para alguém da equipe falar com você.',
      'Já avisei a equipe. Resumo: Quer falar com um atendente.',
    ]);
    assert.equal((await run('5521977700002')).status, 'done');
  });

  test('primeira mensagem escrita, limite de respostas e IA fora do ar seguem pela saída "Limite"', async () => {
    const c = await admin.post('/api/v1/whatsapp/flows', { accountId: account, name: 'Consórcio limite', triggerType: 'wa_keyword' });
    const g = graph(1, 'Oi, {{primeiro_nome}}! Posso te fazer duas perguntas rápidas?');
    g.nodes[0] = { ...g.nodes[0]!, data: { ...g.nodes[0]!.data, keywords: ['carta'] } } as typeof g.nodes[0];
    assert.equal((await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft: g })).status, 200);
    assert.equal((await admin.post(`/api/v1/whatsapp/flows/${c.body.id}/publish`)).status, 200);

    const before = claude.calls.length;
    await inbound('5521977700003', 'quero uma carta', false, 'Carla Souza');
    assert.equal(texts('5521977700003').at(-1), 'Oi, Carla! Posso te fazer duas perguntas rápidas?');
    assert.equal(claude.calls.length, before, 'com a primeira mensagem escrita, a IA não é chamada');
    claude.replies.push({ status: 'continuar', resposta: 'Legal! É para carro ou imóvel?', resumo: 'Topou responder.' });
    await inbound('5521977700003', 'pode');
    assert.equal(texts('5521977700003').at(-1), 'Legal! É para carro ou imóvel?');
    assert.equal((await run('5521977700003')).context.aiChat?.replies, 1);
    await inbound('5521977700003', 'carro');
    assert.equal(claude.calls.length, before + 1, 'no limite, a IA não é chamada de novo');
    assert.equal(texts('5521977700003').at(-1), 'Vou pedir para um consultor continuar com você.');
    assert.equal((await run('5521977700003')).status, 'done');

    // A IA não respondeu (fila vazia: erro 529): segue pelo "Limite" em vez de deixar a pessoa sem resposta.
    await inbound('5521977700004', 'carta', false, 'Davi');
    await inbound('5521977700004', 'oi?');
    assert.equal(texts('5521977700004').at(-1), 'Vou pedir para um consultor continuar com você.');
    const ev = await f.admin.query<{ data: { reason?: string } }>(
      `select e.data from ig_flow_events e join ig_flow_runs r on r.id = e.run_id where r.ig_user_id = '5521977700004' and e.kind = 'answered'`);
    assert.equal(ev.rows[0]?.data.reason, 'a IA não respondeu');
  });

  test('alguém da equipe respondendo pelo celular para a conversa com IA', async () => {
    claude.replies.push({ resposta: 'Oi! Quer saber do consórcio?' });
    await inbound('5521977700005', 'consorcio', false, 'Eva');
    await inbound('5521977700005', 'Oi Eva, aqui é o Rhus!', true);
    const calls = claude.calls.length;
    await inbound('5521977700005', 'oi Rhus');
    assert.equal(claude.calls.length, calls, 'a IA não responde mais');
    assert.equal((await run('5521977700005')).status, 'canceled');
  });

  test('a mesma palavra-chave não pode estar em dois fluxos do mesmo número', async () => {
    const c = await admin.post('/api/v1/whatsapp/flows', { accountId: account, name: 'Consórcio repetido', triggerType: 'wa_keyword' });
    const g = graph(3);
    g.nodes[0] = { ...g.nodes[0]!, data: { ...g.nodes[0]!.data, keywords: ['CONSÓRCIO', 'outra'] } } as typeof g.nodes[0];
    const s = await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft: g });
    const clash = s.body.issues.find((i: { level: string; message: string }) => i.level === 'error' && /"CONSÓRCIO".*Consórcio com IA/.test(i.message));
    assert.ok(clash, JSON.stringify(s.body.issues));
    const p = await admin.post(`/api/v1/whatsapp/flows/${c.body.id}/publish`);
    assert.equal(p.status, 422);
    assert.match(JSON.stringify(p.body), /já está no fluxo/);
    // Trocando a palavra, publica.
    g.nodes[0] = { ...g.nodes[0]!, data: { ...g.nodes[0]!.data, keywords: ['outra'] } } as typeof g.nodes[0];
    await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft: g });
    assert.equal((await admin.post(`/api/v1/whatsapp/flows/${c.body.id}/publish`)).status, 200);
    await admin.post(`/api/v1/whatsapp/flows/${c.body.id}/pause`);
  });

  test('Agenda do CRM: a IA oferece horários livres e marca a reunião escolhida', async () => {
    const member = (await f.admin.query<{ id: string }>(
      `select m.id from memberships m join users u on u.id = m.user_id where u.email = 'admin@a.test' and m.tenant_id = $1`, [f.tenantA])).rows[0]!.id;
    const g = graph(5, 'Oi, {{primeiro_nome}}! Quer marcar uma conversa?');
    g.nodes[0] = { ...g.nodes[0]!, data: { ...g.nodes[0]!.data, keywords: ['agenda'] } } as typeof g.nodes[0];
    g.nodes[1] = { ...g.nodes[1]!, data: { ...g.nodes[1]!.data, scheduling: {
      provider: 'crm', memberIds: [member], duration: 30, days: 3, notice: 60, weekdays: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '23:59', title: 'Consórcio – {{nome}}', location: 'Google Meet',
    } } } as unknown as typeof g.nodes[1];
    (g.nodes as unknown[]).push({ id: 'ag', type: 'text', position: { x: 600, y: 600 }, data: { text: 'Marcado: {{compromisso_data}} às {{compromisso_hora}}', buttons: [] } });
    (g.edges as unknown[]).push({ id: 'e5', source: 'ia', sourceHandle: 'scheduled', target: 'ag' });
    const c = await admin.post('/api/v1/whatsapp/flows', { accountId: account, name: 'Agenda', triggerType: 'wa_keyword' });
    const sv = await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft: g });
    assert.deepEqual(sv.body.issues.filter((i: { level: string }) => i.level === 'error'), [], JSON.stringify(sv.body.issues));
    assert.equal((await admin.post(`/api/v1/whatsapp/flows/${c.body.id}/publish`)).status, 200);

    await inbound('5521977700006', 'agenda', false, 'Fabi Rocha');
    claude.replies.push({ status: 'agendar', horario: 2, resposta: 'Combinado, está marcado! 😊', resumo: 'Quer conversar sobre consórcio.' });
    await inbound('5521977700006', 'pode ser o segundo horário');
    const sys = claude.calls.at(-1)!.system;
    assert.match(sys, /\[1\] .+ às \d{2}:\d{2}/, 'a IA recebe os horários livres');
    assert.match(sys, /\[2\] /);
    const t = texts('5521977700006');
    assert.equal(t.at(-2), 'Combinado, está marcado! 😊');
    assert.match(t.at(-1)!, /^Marcado: \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}$/);
    const act = await f.admin.query<{ title: string; owner_membership_id: string; minutes: number; type: string }>(
      `select a.title, a.owner_membership_id, a.type, extract(epoch from a.ends_at - a.starts_at)::int / 60 as minutes
         from activities a join contact_phones p on p.contact_id = a.contact_id where p.e164 = '+5521977700006'`);
    assert.equal(act.rowCount, 1, 'a reunião entrou na Agenda do CRM');
    assert.deepEqual([act.rows[0]!.title, act.rows[0]!.owner_membership_id, act.rows[0]!.type, act.rows[0]!.minutes], ['Consórcio – Fabi Rocha', member, 'meeting', 30]);
    assert.equal((await run('5521977700006')).status, 'done');
  });

  test('Calendly: a IA oferece os horários do Calendly e manda o link do horário escolhido', async () => {
    assert.equal((await admin.put('/api/v1/integrations/calendly', { token: 'token-errado-do-calendly-0000000' })).status, 422);
    const ok = await admin.put('/api/v1/integrations/calendly', { token: CAL_TOKEN });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.calendly.configured, true);
    const types = await admin.get('/api/v1/integrations/calendly/event-types');
    assert.deepEqual(types.body.items.map((x: { name: string }) => x.name), ['Reunião de consórcio']);

    const g = graph(5, 'Oi! Quer marcar pelo Calendly?');
    g.nodes[0] = { ...g.nodes[0]!, data: { ...g.nodes[0]!.data, keywords: ['calendly'] } } as typeof g.nodes[0];
    g.nodes[1] = { ...g.nodes[1]!, data: { ...g.nodes[1]!.data, scheduling: { provider: 'calendly', eventType: `${CAL}/event_types/E1`, eventName: 'Reunião de consórcio', notice: 60 } } } as unknown as typeof g.nodes[1];
    (g.edges as unknown[]).push({ id: 'e5', source: 'ia', sourceHandle: 'scheduled', target: 'ok' });
    const c = await admin.post('/api/v1/whatsapp/flows', { accountId: account, name: 'Calendly', triggerType: 'wa_keyword' });
    await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft: g });
    assert.equal((await admin.post(`/api/v1/whatsapp/flows/${c.body.id}/publish`)).status, 200);

    await inbound('5521977700007', 'calendly', false, 'Gui Prado');
    claude.replies.push({ status: 'agendar', horario: 3, resposta: 'Ótimo, separei esse horário!', resumo: 'Quer marcar.' });
    await inbound('5521977700007', 'o terceiro');
    assert.match(claude.calls.at(-1)!.system, /\[4\] /, 'os 4 horários livres do Calendly');
    const last = texts('5521977700007').at(-1)!;
    assert.match(last, /^Ótimo, separei esse horário!\n\nPara confirmar, é só tocar no link e concluir: https:\/\/calendly\.com\/rhus\/consorcio\//);
    assert.ok(last.includes(encodeURIComponent(calendly.slots[2]!).replace(/%3A/g, ':')) || last.includes(calendly.slots[2]!), last);
    assert.match(last, /name=Gui\+Prado/);
    const r = await run('5521977700007');
    assert.equal(r.status, 'done');
    assert.match(r.vars.compromisso_link ?? '', /^https:\/\/calendly\.com\//);
  });
});
