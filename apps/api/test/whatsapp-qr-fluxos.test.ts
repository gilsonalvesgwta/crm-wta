import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { base32Decode, totpAt } from '../src/domain/totp.js';
import { DispatcherService } from '../src/crm/dispatcher.service.js';
import { Browser, createDatabase, createUser, dropDatabase, startApi, type Fixture } from './helpers.js';
import { FakeEvolution } from './fakes.js';

const KEY = 'chave-evolution-de-teste';

let f: Fixture;
let app: NestFastifyApplication;
let evo: FakeEvolution;
let admin: Browser;
let adminB: Browser;
let account: string;
let instance: string;
let token: string;
let flowId: string;
let tag: string;
let ip = 0;
let n = 0;

async function login(email: string): Promise<Browser> {
  const b = new Browser(app, `10.71.0.${++ip}`);
  assert.equal((await b.login(email)).status, 200);
  const s = await b.post('/api/v1/auth/mfa/setup');
  assert.equal((await b.post('/api/v1/auth/mfa/enable', { code: totpAt(base32Decode(s.body.secret), Date.now()) })).status, 200);
  return b;
}

const hook = (body: unknown) => new Browser(app, '10.71.9.9').req('POST', `/api/v1/webhooks/evolution/${token}`, body, { 'x-crm-request': 'x' });

/** Mensagem que chega pelo WhatsApp por QR code (Evolution). */
async function inbound(from: string, text: string, fromMe = false, name = 'Cliente') {
  const r = await hook({
    event: 'messages.upsert', instance, destination: 'x', date_time: new Date().toISOString(), server_url: 'x', apikey: 'x',
    data: { key: { remoteJid: `${from}@s.whatsapp.net`, fromMe, id: `IN-QR-${++n}` }, pushName: name, message: { conversation: text }, messageType: 'conversation', messageTimestamp: Math.floor(Date.now() / 1000) },
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
}

/** Textos mandados pelo número de QR code para alguém. */
const sentTo = (number: string) => evo.sent.filter((s) => s.instance === instance && String(s.body.number).replace(/\D/g, '') === number);
const texts = (number: string) => sentTo(number).map((s) => String(s.body.text ?? s.body.caption ?? ''));

const btn = (id: string, title: string, keywords: string[] = [], url: string | null = null) => ({ id, title, url, keywords });
const text = (id: string, x: number, body: string, buttons: ReturnType<typeof btn>[] = [], extra: Record<string, unknown> = {}) =>
  ({ id, type: 'text', position: { x, y: 0 }, data: { text: body, buttons, retryText: 'Não entendi 😅 Responda com o número:', timeoutHours: null, ...extra } });

/** Desenho: pergunta com opções; 1 marca etiqueta e responde; 2 responde; "Outra resposta" vai para a equipe. */
function graph(trigger: 'wa_keyword' | 'wa_broadcast', withOther = false) {
  return {
    nodes: [
      { id: 'trigger', type: 'trigger', position: { x: 0, y: 0 }, data: { type: trigger, posts: 'any', postIds: [], match: trigger === 'wa_keyword' ? 'contains' : 'any', keywords: ['promo'], frequency: 'every' } },
      text('n1', 300, 'Oi, {{primeiro_nome}}! Quer saber da Black Friday?', [btn('b1', 'Quero saber', ['sim', 'quero']), btn('b2', 'Agora não', ['nao']), btn('l1', 'Ver oferta', [], 'https://exemplo.com/bf')]),
      { id: 'a1', type: 'action', position: { x: 600, y: 0 }, data: { ops: [{ kind: 'add_tag', tagId: tag }] } },
      text('n2', 900, 'Ótimo! Já te passo os detalhes.'),
      text('n3', 600, 'Tudo bem! Se mudar de ideia, responda QUERO.'),
      text('n4', 600, 'Vou chamar alguém da equipe para te ajudar.'),
      { id: 'n5', type: 'action', position: { x: 900, y: 0 }, data: { ops: [{ kind: 'opt_out' }] } },
    ],
    edges: [
      { id: 'e1', source: 'trigger', sourceHandle: 'next', target: 'n1' },
      { id: 'e2', source: 'n1', sourceHandle: 'btn:b1', target: 'a1' },
      { id: 'e3', source: 'a1', sourceHandle: 'next', target: 'n2' },
      { id: 'e4', source: 'n1', sourceHandle: 'btn:b2', target: 'n3' },
      { id: 'e5', source: 'n3', sourceHandle: 'next', target: 'n5' },
      ...(withOther ? [{ id: 'e6', source: 'n1', sourceHandle: 'other', target: 'n4' }] : []),
    ],
  };
}

async function dispatch(campaignId: string) {
  for (let i = 0; i < 6; i++) {
    await f.admin.query("update campaigns set next_at = now() - interval '1 second' where id = $1 and status = 'sending'", [campaignId]);
    await app.get(DispatcherService).runOnce();
  }
}

before(async () => {
  f = await createDatabase();
  evo = new FakeEvolution(KEY);
  await evo.start();
  ({ app } = await startApi(f, { EVOLUTION_URL: `${evo.url}/`, EVOLUTION_API_KEY: KEY, CHANNEL_ALLOW_PRIVATE_HOSTS: 'true' }));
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
  tag = (await admin.post('/api/v1/tags', { name: 'Quer Black Friday' })).body.id;
});

after(async () => {
  await app?.close();
  await evo?.stop();
  if (f) await dropDatabase(f);
});

describe('Fluxos no WhatsApp por QR code', () => {
  test('o número de QR code aparece para os fluxos e o fluxo novo já vem com um exemplo pronto', async () => {
    const accs = await admin.get('/api/v1/whatsapp/accounts');
    assert.equal(accs.status, 200);
    assert.deepEqual(accs.body.map((a: { id: string; mode: string }) => [a.id, a.mode]), [[account, 'qr']]);
    const c = await admin.post('/api/v1/whatsapp/flows', { accountId: account, name: 'Black Friday', triggerType: 'wa_broadcast' });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    assert.equal(c.body.mode, 'qr');
    const first = c.body.draft.nodes.find((x: { id: string }) => x.id === 'n1');
    assert.equal(first.type, 'text', 'no QR code a campanha começa por mensagem, sem modelo aprovado');
    assert.equal(first.data.buttons.length, 3);
    assert.deepEqual(c.body.issues.filter((i: { level: string }) => i.level === 'error'), []);
    // Modelo aprovado não existe no QR code: erro que impede publicar.
    const g = { ...c.body.draft, nodes: [...c.body.draft.nodes, { id: 'tp', type: 'template', position: { x: 0, y: 400 }, data: { templateId: null, name: null, params: [], buttons: [] } }] };
    const saved = await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft: g });
    assert.ok(saved.body.issues.some((i: { nodeId: string; level: string }) => i.nodeId === 'tp' && i.level === 'error'));
    assert.equal((await admin.post(`/api/v1/whatsapp/flows/${c.body.id}/publish`)).status, 422);
    // Outra empresa não vê o fluxo.
    assert.equal((await adminB.get(`/api/v1/whatsapp/flows/${c.body.id}`)).status, 404);
  });

  test('palavra-chave: mensagem com opções numeradas e "digitando…"; o número escolhe o caminho', async () => {
    const c = await admin.post('/api/v1/whatsapp/flows', { accountId: account, name: 'Promo', triggerType: 'wa_keyword' });
    flowId = c.body.id;
    const s = await admin.patch(`/api/v1/whatsapp/flows/${flowId}`, { draft: graph('wa_keyword') });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    const p = await admin.post(`/api/v1/whatsapp/flows/${flowId}/publish`);
    assert.equal(p.status, 200, JSON.stringify(p.body));

    await inbound('5521911112222', 'oi, vi a promo!', false, 'Ana Souza');
    const first = sentTo('5521911112222');
    assert.equal(first.length, 1);
    assert.equal(first[0]!.body.text, 'Oi, Ana! Quer saber da Black Friday?\n\n1️⃣ Quero saber\n2️⃣ Agora não\n\n🔗 Ver oferta: https://exemplo.com/bf');
    assert.ok(Number(first[0]!.body.delay) >= 1000, 'mostra "digitando…" antes de mandar');

    await inbound('5521911112222', '1');
    assert.equal(texts('5521911112222').at(-1), 'Ótimo! Já te passo os detalhes.');
    const tagged = await f.admin.query(
      "select 1 from contact_tags ct join contact_phones p on p.contact_id = ct.contact_id where p.e164 = '+5521911112222' and ct.tag_id = $1", [tag]);
    assert.equal(tagged.rowCount, 1, 'a ação do caminho rodou');
  });

  test('aceita o nome ou uma palavra da opção; resposta fora das opções pede de novo (até 2 vezes)', async () => {
    await inbound('5521933334444', 'PROMO', false, 'Beto');
    await inbound('5521933334444', 'Sim, quero!');
    assert.equal(texts('5521933334444').at(-1), 'Ótimo! Já te passo os detalhes.');

    await inbound('5521955556666', 'promo', false, 'Carla');
    await inbound('5521955556666', 'quanto custa?');
    assert.equal(texts('5521955556666').at(-1), 'Não entendi 😅 Responda com o número:\n\n1️⃣ Quero saber\n2️⃣ Agora não');
    await inbound('5521955556666', 'hein');
    await inbound('5521955556666', 'de novo');
    assert.equal(sentTo('5521955556666').length, 3, 'pede de novo só 2 vezes');
    await inbound('5521955556666', '2️⃣');
    assert.equal(texts('5521955556666').at(-1), 'Tudo bem! Se mudar de ideia, responda QUERO.');
    // "Tirar das campanhas" rodou: o número entra na lista de supressão.
    const sup = await f.admin.query("select 1 from suppression_list where channel = 'whatsapp' and value = '+5521955556666'");
    assert.equal(sup.rowCount, 1);
  });

  test('com a saída "Outra resposta" ligada, segue por ela; a equipe respondendo pelo celular para o fluxo', async () => {
    await admin.patch(`/api/v1/whatsapp/flows/${flowId}`, { draft: graph('wa_keyword', true) });
    assert.equal((await admin.post(`/api/v1/whatsapp/flows/${flowId}/publish`)).status, 200);
    await inbound('5521977778888', 'promo', false, 'Dani');
    await inbound('5521977778888', 'tenho uma dúvida');
    assert.equal(texts('5521977778888').at(-1), 'Vou chamar alguém da equipe para te ajudar.');

    await inbound('5521999990000', 'promo', false, 'Edu');
    await inbound('5521999990000', 'Oi Edu, aqui é o Rhus!', true);
    const run = await f.admin.query("select status, last_error from ig_flow_runs where ig_user_id like '%999990000' order by updated_at desc limit 1");
    assert.equal(run.rows[0].status, 'canceled');
    assert.equal(run.rows[0].last_error, 'A equipe assumiu a conversa');
    await inbound('5521999990000', '1');
    assert.equal(sentTo('5521999990000').length, 1, 'depois que a equipe assumiu, o fluxo não responde');
  });

  test('campanha com fluxo pelo QR code: manda a primeira mensagem para a base e a resposta continua', async () => {
    const audience = (await admin.post('/api/v1/tags', { name: 'Base BF' })).body.id;
    for (const [name, phone] of [['Fábio', '+55 31 97777-1111'], ['Gabi', '+55 31 96666-2222']] as const) {
      const c = await admin.post('/api/v1/contacts', { firstName: name, phones: [{ number: phone }], allowDuplicate: true });
      await f.admin.query('insert into contact_tags (tenant_id, contact_id, tag_id) values ($1, $2, $3)', [f.tenantA, c.body.id, audience]);
    }
    const fl = await admin.post('/api/v1/whatsapp/flows', { accountId: account, name: 'BF campanha', triggerType: 'wa_broadcast' });
    await admin.patch(`/api/v1/whatsapp/flows/${fl.body.id}`, { draft: graph('wa_broadcast') });
    const base = { name: 'Black Friday', channel: 'whatsapp', accountId: account, audience: { tagIds: [audience] }, perMinute: 120 };
    const k = await admin.post('/api/v1/campaigns', { ...base, flowId: fl.body.id });
    assert.equal(k.status, 201, JSON.stringify(k.body));
    assert.equal((await admin.post(`/api/v1/campaigns/${k.body.id}/start`, {})).status, 422, 'fluxo ainda não publicado');
    assert.equal((await admin.post(`/api/v1/whatsapp/flows/${fl.body.id}/publish`)).status, 200);
    const s = await admin.post(`/api/v1/campaigns/${k.body.id}/start`, {});
    assert.equal(s.status, 200, JSON.stringify(s.body));
    await dispatch(k.body.id);
    const got = await admin.get(`/api/v1/campaigns/${k.body.id}`);
    assert.equal(got.body.stats.sent, 2, JSON.stringify(got.body.stats));
    assert.match(texts('5531977771111')[0]!, /^Oi, Fábio! Quer saber da Black Friday\?\n\n1️⃣ Quero saber/);
    await inbound('5531977771111', '1');
    assert.equal(texts('5531977771111').at(-1), 'Ótimo! Já te passo os detalhes.');
  });
});

describe('Palavra-chave, teste no próprio celular e conversa completa', () => {
  const cupom = () => ({
    nodes: [
      { id: 'trigger', type: 'trigger', position: { x: 0, y: 0 }, data: { type: 'wa_keyword', posts: 'any', postIds: [], match: 'exact', keywords: ['#01'], frequency: 'every' } },
      text('c1', 300, 'Seu cupom é BF10 🎉'),
    ],
    edges: [{ id: 'c-e1', source: 'trigger', sourceHandle: 'next', target: 'c1' }],
  });

  test('palavra-chave exata ("#01") começa o fluxo mesmo com outro fluxo esperando resposta', async () => {
    const c = await admin.post('/api/v1/whatsapp/flows', { accountId: account, name: 'Cupom', triggerType: 'wa_keyword' });
    assert.equal((await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft: cupom() })).status, 200);
    assert.equal((await admin.post(`/api/v1/whatsapp/flows/${c.body.id}/publish`)).status, 200);
    await inbound('5521922223333', 'promo', false, 'Edu');
    assert.match(texts('5521922223333').at(-1)!, /Quer saber da Black Friday/);
    await inbound('5521922223333', '#01');
    assert.equal(texts('5521922223333').at(-1), 'Seu cupom é BF10 🎉');
    // O fluxo anterior parou de esperar: "1" agora não segue o outro caminho.
    const waiting = await f.admin.query(`select 1 from ig_flow_runs where ig_user_id = '5521922223333' and status = 'waiting'`);
    assert.equal(waiting.rowCount, 0);
  });

  test('mensagem para si mesmo no celular conectado também testa o fluxo', async () => {
    await inbound('5511988887777', '#01', true, 'Eu');
    assert.equal(texts('5511988887777').at(-1), 'Seu cupom é BF10 🎉');
  });

  test('diagnóstico: o que aconteceu com cada mensagem que chegou', async () => {
    await inbound('5521900001111', 'mensagem qualquer', false, 'Fábio');
    const r = await admin.get(`/api/v1/instagram/accounts/${account}/events`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const last = r.body.items[0];
    assert.equal(last.summary, 'mensagem qualquer');
    assert.equal(last.outcome, 'nenhum fluxo para este gatilho');
    assert.ok(r.body.items.some((x: { outcome: string }) => /fluxo "Cupom"/.test(x.outcome ?? '')));
    assert.equal((await adminB.get(`/api/v1/instagram/accounts/${account}/events`)).status, 404);
  });

  test('endereço privado (@lid): aprende o número e mostra também o que foi mandado pelo celular', async () => {
    const ts = Math.floor(Date.now() / 1000);
    let r = await hook({ event: 'messages.upsert', instance, data: {
      key: { remoteJid: '987654321098765@lid', remoteJidAlt: '5521944445555@s.whatsapp.net', fromMe: false, id: 'LID-IN-1' },
      pushName: 'Gabi', message: { conversation: 'Oi, tudo bem?' }, messageType: 'conversation', messageTimestamp: ts } });
    assert.equal(r.status, 200);
    r = await hook({ event: 'messages.upsert', instance, data: {
      key: { remoteJid: '987654321098765@lid', fromMe: true, id: 'LID-OUT-1' },
      message: { conversation: 'Tudo ótimo! Respondi pelo celular.' }, messageType: 'conversation', messageTimestamp: ts + 1 } });
    assert.equal(r.status, 200);
    const msgs = await f.admin.query<{ direction: string; body: string }>(
      `select m.direction, m.body from messages m join contact_phones p on p.contact_id = m.contact_id where p.e164 = '+5521944445555' order by m.created_at`);
    assert.deepEqual(msgs.rows.map((x) => [x.direction, x.body]), [['in', 'Oi, tudo bem?'], ['out', 'Tudo ótimo! Respondi pelo celular.']]);
  });

  test('sincronizar com o celular: traz para a conversa o que o aviso não trouxe, em ordem', async () => {
    const contact = (await f.admin.query<{ contact_id: string }>(`select contact_id from contact_phones where e164 = '+5521944445555'`)).rows[0]!.contact_id;
    const conv = await admin.post('/api/v1/conversations', { contactId: contact, channel: 'whatsapp' });
    assert.ok(conv.status === 200 || conv.status === 201, JSON.stringify(conv.body));
    const t0 = Math.floor(Date.now() / 1000) + 10;
    const rec = (id: string, fromMe: boolean, body: string, at: number) => ({
      key: { remoteJid: '5521944445555@s.whatsapp.net', fromMe, id }, pushName: fromMe ? null : 'Gabi', message: { conversation: body }, messageType: 'conversation', messageTimestamp: at,
    });
    evo.stored.set('PHONE-1', rec('PHONE-1', true, 'Mandei pelo celular e o aviso não chegou', t0));
    evo.stored.set('PHONE-2', rec('PHONE-2', false, 'Recebi, obrigado!', t0 + 5));
    evo.stored.set('LID-IN-1', { ...rec('LID-IN-1', false, 'Oi, tudo bem?', t0 - 100) });
    const s = await admin.post(`/api/v1/conversations/${conv.body.id}/sync?force=1`, {});
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.equal(s.body.added, 2, 'a que já estava no CRM não duplica');
    const h = await admin.get(`/api/v1/conversations/${conv.body.id}/messages`);
    assert.deepEqual(h.body.items.map((m: { body: string }) => m.body).slice(-2), ['Mandei pelo celular e o aviso não chegou', 'Recebi, obrigado!']);
    assert.equal((await adminB.post(`/api/v1/conversations/${conv.body.id}/sync`, {})).status, 404);
    // Sincronizar não dispara fluxos.
    assert.ok(!texts('5521944445555').length);
  });
});


describe('Nome do contato e primeira_resposta no fluxo', () => {
  const publish = async (name: string, draft: unknown) => {
    const c = await admin.post('/api/v1/whatsapp/flows', { accountId: account, name, triggerType: 'wa_keyword' });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    const p = await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft });
    assert.equal(p.status, 200, JSON.stringify(p.body));
    const pub = await admin.post(`/api/v1/whatsapp/flows/${c.body.id}/publish`);
    assert.equal(pub.status, 200, JSON.stringify(pub.body));
  };
  const trig = (kw: string) => ({ id: 'trigger', type: 'trigger', position: { x: 0, y: 0 }, data: { type: 'wa_keyword', posts: 'any', postIds: [], match: 'exact', keywords: [kw], frequency: 'every' } });
  const wake = async (number: string) => {
    await f.admin.query(`update ig_flow_runs set wake_at = now() - interval '1 second' where ig_user_id = $1 and status = 'waiting' and wait_kind = 'delay'`, [number]);
    await app.get(DispatcherService).runOnce();
  };

  test('pergunta que guarda a resposta no nome do contato; ação "Atualizar o nome"', async () => {
    await publish('Nome', {
      nodes: [
        trig('#nome'),
        { id: 'q1', type: 'question', position: { x: 300, y: 0 }, data: { text: 'Qual o seu nome?', saveTo: 'name', key: 'nome_informado', validate: 'text', retryText: 'De novo?', timeoutHours: null } },
        text('t1', 600, 'Prazer, {{primeiro_nome}}!'),
        { id: 'a1', type: 'action', position: { x: 900, y: 0 }, data: { ops: [{ kind: 'set_name', value: '{{nome_informado}} Souza' }] } },
        text('t2', 1200, 'Anotado: {{nome_completo}}'),
      ],
      edges: [
        { id: 'e1', source: 'trigger', sourceHandle: 'next', target: 'q1' },
        { id: 'e2', source: 'q1', sourceHandle: 'next', target: 't1' },
        { id: 'e3', source: 't1', sourceHandle: 'next', target: 'a1' },
        { id: 'e4', source: 'a1', sourceHandle: 'next', target: 't2' },
      ],
    });
    await inbound('5531944445555', '#nome', false, 'sem nome');
    assert.equal(texts('5531944445555').at(-1), 'Qual o seu nome?');
    await inbound('5531944445555', 'MARIA LIMA');
    assert.equal(texts('5531944445555').at(-2), 'Prazer, Maria!');
    assert.equal(texts('5531944445555').at(-1), 'Anotado: Maria Lima Souza');
    const c = await f.admin.query<{ first_name: string; last_name: string }>(
      `select c.first_name, c.last_name from contacts c join contact_phones p on p.contact_id = c.id where p.e164 = '+5531944445555'`);
    assert.deepEqual(c.rows[0], { first_name: 'Maria', last_name: 'Lima Souza' });
  });

  test('primeira_resposta: vazia segue o lembrete; com valor (respondeu durante a espera) segue o agradecimento', async () => {
    await publish('Lembrete', {
      nodes: [
        trig('#lembrete'),
        text('l1', 300, 'Oi! Responda quando puder.'),
        { id: 'w1', type: 'wait', position: { x: 600, y: 0 }, data: { amount: 30, unit: 'minutes' } },
        { id: 'c1', type: 'condition', position: { x: 900, y: 0 }, data: { match: 'all', rules: [{ kind: 'var_empty', key: 'primeira_resposta' }] } },
        text('l2', 1200, 'Ainda está por aí?'),
        text('l3', 1200, 'Obrigado pela resposta: {{primeira_resposta}}'),
      ],
      edges: [
        { id: 'e1', source: 'trigger', sourceHandle: 'next', target: 'l1' },
        { id: 'e2', source: 'l1', sourceHandle: 'next', target: 'w1' },
        { id: 'e3', source: 'w1', sourceHandle: 'next', target: 'c1' },
        { id: 'e4', source: 'c1', sourceHandle: 'yes', target: 'l2' },
        { id: 'e5', source: 'c1', sourceHandle: 'no', target: 'l3' },
      ],
    });
    await inbound('5541911112222', '#lembrete', false, 'Sem Resposta');
    await inbound('5541933334444', '#lembrete', false, 'Respondeu');
    await inbound('5541933334444', 'Tenho interesse');
    const v = await f.admin.query<{ vars: Record<string, string> }>(`select vars from ig_flow_runs where ig_user_id = '5541933334444' and status = 'waiting'`);
    assert.equal(v.rows[0]!.vars.primeira_resposta, 'Tenho interesse');
    await wake('5541911112222');
    await wake('5541933334444');
    assert.equal(texts('5541911112222').at(-1), 'Ainda está por aí?');
    assert.equal(texts('5541933334444').at(-1), 'Obrigado pela resposta: Tenho interesse');
  });
});

describe('Nome do contato novo vindo do WhatsApp', () => {
  const nameOf = async (e164: string) => (await f.admin.query<{ first_name: string; last_name: string | null }>(
    'select c.first_name, c.last_name from contacts c join contact_phones p on p.contact_id = c.id where p.e164 = $1', [e164])).rows[0];
  const until = async (e164: string, first: string) => {
    for (let i = 0; i < 40 && (await nameOf(e164))?.first_name !== first; i++) await new Promise((r) => setTimeout(r, 50));
    return nameOf(e164);
  };

  test('nome do perfil vira nome e sobrenome; conversa começada pelo nosso celular busca o nome na Evolution', async () => {
    await inbound('5511955550101', 'Olá', false, 'ROBERTA SILVA');
    assert.deepEqual(await nameOf('+5511955550101'), { first_name: 'Roberta', last_name: 'Silva' });
    evo.profiles.set('5511955550202', 'Rafael Prado');
    await inbound('5511955550202', 'Oi, aqui é da loja', true, 'Nós');
    assert.deepEqual(await until('+5511955550202', 'Rafael'), { first_name: 'Rafael', last_name: 'Prado' });
    // Nome do perfil que não é nome (só emoji): busca na Evolution.
    evo.profiles.set('5511955550303', 'Lia Souza');
    await inbound('5511955550303', 'oi', false, '😀🔥');
    assert.deepEqual(await until('+5511955550303', 'Lia'), { first_name: 'Lia', last_name: 'Souza' });
    // Contato com nome de verdade não é trocado.
    evo.profiles.set('5511955550101', 'Outro Nome');
    await inbound('5511955550101', 'de novo', false, 'Beta');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal((await nameOf('+5511955550101'))!.first_name, 'Roberta');
  });
});

describe('Buscar nomes no WhatsApp (uma vez, devagar)', () => {
  test('completa só os contatos sem nome, cada um uma vez; não repete a busca', async () => {
    const mk = async (firstName: string, number: string) => {
      const r = await admin.post('/api/v1/contacts', { firstName, phones: [{ number }] });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      return r.body.id as string;
    };
    const numero = await mk('+55 11 98888-0101', '+55 11 98888-0101');
    const semNome = await mk('sem nome', '+55 11 98888-0202');
    const comNome = await mk('Paula', '+55 11 98888-0303');
    evo.profiles.set('5511988880101', 'Joana Prado');
    evo.profiles.set('5511988880303', 'Outra Pessoa');
    const st = await admin.get('/api/v1/whatsapp-names');
    assert.equal(st.status, 200);
    assert.ok(st.body.eligible >= 2, JSON.stringify(st.body));
    assert.equal(st.body.job, null);
    const s1 = await admin.post('/api/v1/whatsapp-names', { accountId: account });
    assert.equal(s1.status, 200, JSON.stringify(s1.body));
    assert.equal(s1.body.job.intervalS, 20);
    assert.equal((await admin.post('/api/v1/whatsapp-names', { accountId: account })).status, 409, 'uma vez só');
    for (let i = 0; i < st.body.eligible + 5; i++) {
      await f.admin.query('update whatsapp_name_jobs set next_at = now()');
      await app.get(DispatcherService).runOnce();
      if ((await admin.get('/api/v1/whatsapp-names')).body.job.status === 'done') break;
    }
    const job = (await admin.get('/api/v1/whatsapp-names')).body.job;
    assert.equal(job.status, 'done', JSON.stringify(job));
    assert.ok(job.updated >= 1);
    const row = async (id: string) => (await f.admin.query<{ first_name: string; last_name: string | null; whatsapp_name_checked_at: Date | null }>(
      'select first_name, last_name, whatsapp_name_checked_at from contacts where id = $1', [id])).rows[0]!;
    assert.deepEqual([(await row(numero)).first_name, (await row(numero)).last_name], ['Joana', 'Prado']);
    assert.equal((await row(semNome)).first_name, 'sem nome', 'sem nome no WhatsApp: fica como está');
    assert.ok((await row(semNome)).whatsapp_name_checked_at, 'mas não é consultado de novo');
    assert.deepEqual([(await row(comNome)).first_name, (await row(comNome)).whatsapp_name_checked_at], ['Paula', null], 'quem tem nome não é consultado');
    assert.equal((await admin.post('/api/v1/whatsapp-names/pause')).status, 409);
  });
});

describe('Fluxo com espera em segundos e "digitando…"', () => {
  test('espera antes da primeira mensagem e entre mensagens, com "digitando…" no QR code', async () => {
    const c = await admin.post('/api/v1/whatsapp/flows', { accountId: account, name: 'Humano', triggerType: 'wa_keyword' });
    const draft = {
      nodes: [
        { id: 'trigger', type: 'trigger', position: { x: 0, y: 0 }, data: { type: 'wa_keyword', posts: 'any', postIds: [], match: 'exact', keywords: ['#humano'], frequency: 'every', startDelaySeconds: 1 } },
        text('h1', 300, 'Oi! Tudo bem?'),
        { id: 'w1', type: 'wait', position: { x: 600, y: 0 }, data: { amount: 1, unit: 'seconds' } },
        text('h2', 900, 'Já te explico tudo.'),
      ],
      edges: [
        { id: 'h-e1', source: 'trigger', sourceHandle: 'next', target: 'h1' },
        { id: 'h-e2', source: 'h1', sourceHandle: 'next', target: 'w1' },
        { id: 'h-e3', source: 'w1', sourceHandle: 'next', target: 'h2' },
      ],
    };
    const s = await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.equal((await admin.post(`/api/v1/whatsapp/flows/${c.body.id}/publish`)).status, 200);

    await inbound('5521966660001', '#humano', false, 'Lia');
    assert.equal(sentTo('5521966660001').length, 0, 'não responde na hora');
    await new Promise((r) => setTimeout(r, 1600));
    assert.deepEqual(texts('5521966660001'), ['Oi! Tudo bem?'], 'primeira mensagem depois da espera do gatilho');
    await new Promise((r) => setTimeout(r, 1600));
    assert.deepEqual(texts('5521966660001'), ['Oi! Tudo bem?', 'Já te explico tudo.'], 'espera de 1 segundo entre as mensagens');
    const typing = evo.presence.filter((p) => p.number === '5521966660001');
    assert.ok(typing.length >= 2 && typing.every((p) => p.presence === 'composing' && p.delay >= 1000), JSON.stringify(typing));
  });

  test('anúncio no número por QR code: a mensagem com os dados do anúncio começa o fluxo "Quando a pessoa chega por um anúncio"', async () => {
    const c = await admin.post('/api/v1/whatsapp/flows', { accountId: account, name: 'Leads do anúncio', triggerType: 'wa_ad' });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    const draft = {
      nodes: [
        { id: 'trigger', type: 'trigger', position: { x: 0, y: 0 }, data: { type: 'wa_ad', posts: 'any', postIds: [], match: 'any', keywords: [], frequency: 'once_per_contact' } },
        { id: 'a1', type: 'action', position: { x: 300, y: 0 }, data: { ops: [{ kind: 'add_tag', tagId: tag }] } },
      ],
      edges: [{ id: 'e1', source: 'trigger', sourceHandle: 'next', target: 'a1' }],
    };
    assert.equal((await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft })).status, 200);
    const p = await admin.post(`/api/v1/whatsapp/flows/${c.body.id}/publish`);
    assert.equal(p.status, 200, JSON.stringify(p.body));
    const r = await hook({
      event: 'messages.upsert', instance, destination: 'x', date_time: new Date().toISOString(), server_url: 'x', apikey: 'x',
      data: { key: { remoteJid: '5521977778888@s.whatsapp.net', fromMe: false, id: `IN-QR-AD-${++n}` }, pushName: 'Lucas',
        message: { extendedTextMessage: { text: 'Olá! Gostaria de agendar uma visita.', contextInfo: { externalAdReply: {
          title: 'Matrículas 2027', sourceType: 'ad', sourceId: '120000000555', sourceUrl: 'https://fb.me/x', ctwaClid: 'ARAkQR123' } } } },
        messageType: 'extendedTextMessage', messageTimestamp: Math.floor(Date.now() / 1000) },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const tagged = await f.admin.query(
      `select 1 from contact_tags ct join contact_phones p on p.contact_id = ct.contact_id where p.e164 = '+5521977778888' and ct.tag_id = $1`, [tag]);
    assert.equal(tagged.rowCount, 1, 'fluxo do anúncio rodou no QR code');
    const touch = await f.admin.query<{ source: string; content: string }>(
      `select t.source, t.content from attribution_touches t join contact_phones p on p.contact_id = t.contact_id where p.e164 = '+5521977778888' and t.recorded_via = 'api'`);
    assert.deepEqual(touch.rows[0], { source: 'facebook', content: 'Matrículas 2027|120000000555' });
  });

  test('mensagem que chega atrasada: o contato fica com a data da mensagem, não a da chegada', async () => {
    const ontem = Math.floor(Date.now() / 1000) - 86_400;
    const r = await hook({
      event: 'messages.upsert', instance, destination: 'x', date_time: new Date().toISOString(), server_url: 'x', apikey: 'x',
      data: { key: { remoteJid: '5521966665555@s.whatsapp.net', fromMe: false, id: `IN-ATRASO-${++n}` }, pushName: 'Marcela',
        message: { conversation: 'Olá! Gostaria de agendar uma visita.' }, messageType: 'conversation', messageTimestamp: ontem },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const c = (await f.admin.query<{ created: string; touch: string }>(
      `select extract(epoch from c.created_at)::bigint::text as created,
              (select extract(epoch from min(t.occurred_at))::bigint::text from attribution_touches t where t.contact_id = c.id) as touch
         from contacts c join contact_phones p on p.contact_id = c.id where p.e164 = '+5521966665555'`)).rows[0]!;
    assert.ok(Math.abs(Number(c.created) - ontem) <= 1, `contato criado na data da mensagem (${c.created} x ${ontem})`);
    assert.ok(Math.abs(Number(c.touch) - ontem) <= 1, 'origem na data da mensagem');
  });
  test('avisar a equipe: sininho do CRM e WhatsApp de avisos do usuário; número de fora da equipe só no WhatsApp', async () => {
    const me = (await f.admin.query<{ id: string }>(
      `select m.id from memberships m join users u on u.id = m.user_id where u.email = 'admin@a.test' and m.tenant_id = $1`, [f.tenantA])).rows[0]!.id;
    await f.admin.query(`update memberships set notify_phone = '+5511977776666' where id = $1`, [me]);
    const c = await admin.post('/api/v1/whatsapp/flows', { accountId: account, name: 'Aviso da equipe', triggerType: 'wa_keyword' });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    const draft = {
      nodes: [
        { id: 'trigger', type: 'trigger', position: { x: 0, y: 0 }, data: { type: 'wa_keyword', posts: 'any', postIds: [], match: 'contains', keywords: ['#avisar'], frequency: 'every' } },
        { id: 'a1', type: 'action', position: { x: 300, y: 0 }, data: { ops: [
          { kind: 'notify', membershipId: me, text: '{{nome_completo}} quer visitar.', whatsapp: true },
          { kind: 'notify', membershipId: null, text: 'Novo lead: {{nome_completo}}', phone: '(19) 98888-7777' },
        ] } },
      ],
      edges: [{ id: 'e1', source: 'trigger', sourceHandle: 'next', target: 'a1' }],
    };
    const s = await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.deepEqual(s.body.issues.filter((x: { level: string }) => x.level === 'error'), [], JSON.stringify(s.body.issues));
    const bad = await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft: { ...draft, nodes: [draft.nodes[0], { ...draft.nodes[1], data: { ops: [{ kind: 'notify', membershipId: null, text: 'x', phone: '123' }] } }] } });
    assert.ok(bad.body.issues.some((x: { message: string }) => /Complete as ações/.test(x.message)), 'número inválido avisa');
    assert.equal((await admin.patch(`/api/v1/whatsapp/flows/${c.body.id}`, { draft })).status, 200);
    assert.equal((await admin.post(`/api/v1/whatsapp/flows/${c.body.id}/publish`)).status, 200);

    await inbound('5521955554444', 'Quero #avisar', false, 'Beatriz Lima');
    const mine = texts('5511977776666');
    assert.equal(mine.length, 1, JSON.stringify(evo.sent.slice(-3)));
    assert.match(mine[0]!, /Beatriz Lima quer visitar\./);
    assert.match(mine[0]!, /Aviso da equipe/);
    assert.match(mine[0]!, /\/contatos\//);
    const other = texts('5519988887777');
    assert.equal(other.length, 1, 'número de fora da equipe (DDD sem +55) recebe');
    assert.match(other[0]!, /Novo lead: Beatriz Lima/);
    const bell = await f.admin.query(`select 1 from notifications where membership_id = $1 and kind = 'whatsapp.flow' and body like 'Beatriz Lima%'`, [me]);
    assert.equal(bell.rowCount, 1, 'também no sininho do CRM');
    await f.admin.query(`update memberships set notify_phone = null where id = $1`, [me]);
  });
});
