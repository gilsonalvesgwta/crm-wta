import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { base32Decode, totpAt } from '../src/domain/totp.js';
import { DispatcherService } from '../src/crm/dispatcher.service.js';
import { Browser, createDatabase, createUser, dropDatabase, startApi, type Fixture } from './helpers.js';
import { FakeEvolution, FakeSmtp } from './fakes.js';

const KEY = 'chave-global-de-teste';

let f: Fixture;
let app: NestFastifyApplication;
let evo: FakeEvolution;
let smtp: FakeSmtp;
let ip = 0;
let admin: Browser;
let marketing: Browser;
let sales: Browser;
let adminB: Browser;
let instance: string;
let token: string;
let wa: string;
let mail: string;
let vip: string;
let cold: string;

async function login(email: string, mfa: boolean): Promise<Browser> {
  const b = new Browser(app, `10.62.0.${++ip}`);
  assert.equal((await b.login(email)).status, 200);
  if (mfa) {
    const s = await b.post('/api/v1/auth/mfa/setup');
    assert.equal((await b.post('/api/v1/auth/mfa/enable', { code: totpAt(base32Decode(s.body.secret), Date.now()) })).status, 200);
  }
  return b;
}

const hook = (body: unknown) => new Browser(app, '10.62.9.9').req('POST', `/api/v1/webhooks/evolution/${token}`, body, { 'x-crm-request': 'x' });
const run = () => app.get(DispatcherService).runOnce();
/** Roda o despachante até a campanha terminar (ou desistir). */
async function drain(campaignId: string) {
  for (let i = 0; i < 20; i++) {
    await f.admin.query("update campaigns set next_at = now() - interval '1 second' where id = $1 and status = 'sending'", [campaignId]);
    await run();
    const s = await f.admin.query<{ status: string }>('select status from campaigns where id = $1', [campaignId]);
    if (s.rows[0]!.status !== 'sending' && s.rows[0]!.status !== 'scheduled') return s.rows[0]!.status;
  }
  return 'sending';
}

async function contact(body: Record<string, unknown>): Promise<string> {
  const r = await admin.post('/api/v1/contacts', { allowDuplicate: true, ...body });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
}

before(async () => {
  f = await createDatabase();
  evo = new FakeEvolution(KEY);
  await evo.start();
  smtp = new FakeSmtp('vendas@empresa-a.test', 'senha-da-caixa');
  await smtp.start();
  ({ app } = await startApi(f, { EVOLUTION_URL: `${evo.url}/`, EVOLUTION_API_KEY: KEY, CHANNEL_ALLOW_PRIVATE_HOSTS: 'true' }));
  await createUser(f, 'admin@a.test', [{ tenant: f.tenantA, role: 'admin' }]);
  await createUser(f, 'mkt@a.test', [{ tenant: f.tenantA, role: 'marketing' }]);
  await createUser(f, 'vendas@a.test', [{ tenant: f.tenantA, role: 'sales' }]);
  await createUser(f, 'admin@b.test', [{ tenant: f.tenantB, role: 'admin' }]);
  admin = await login('admin@a.test', true);
  marketing = await login('mkt@a.test', false);
  sales = await login('vendas@a.test', false);
  adminB = await login('admin@b.test', true);

  const r = await admin.post('/api/v1/channels/whatsapp', { name: 'Comercial' });
  instance = r.body.account.instance;
  wa = r.body.account.id;
  token = /\/evolution\/([A-Za-z0-9_-]{43})$/.exec(evo.instances.get(instance)!.webhook)![1]!;
  await hook({ event: 'connection.update', instance, data: { instance, state: 'open', wuid: '5511988887777@s.whatsapp.net', statusReason: 200 } });
  const m = await admin.post('/api/v1/channels/email', {
    name: 'Vendas', host: '127.0.0.1', port: smtp.port, secure: false, user: 'vendas@empresa-a.test', pass: 'senha-da-caixa',
    fromName: 'Empresa A', address: 'vendas@empresa-a.test',
  });
  mail = m.body.id;

  vip = (await admin.post('/api/v1/tags', { name: 'VIP' })).body.id;
  cold = (await admin.post('/api/v1/tags', { name: 'Frio' })).body.id;
  const tagged = async (name: string, phone: string | null, email: string | null, tags: string[]) => {
    const id = await contact({ firstName: name, phones: phone ? [{ number: phone }] : [], emails: email ? [{ email }] : [] });
    for (const t of tags) await f.admin.query('insert into contact_tags (tenant_id, contact_id, tag_id) values ($1, $2, $3)', [f.tenantA, id, t]);
    return id;
  };
  await tagged('Ana', '+55 11 91111-0001', 'ana@cliente.test', [vip]);
  await tagged('Bia', '+55 11 91111-0002', 'bia@cliente.test', [vip]);
  await tagged('Caio', null, 'caio@cliente.test', [vip]);
  await tagged('Duda', '+55 11 91111-0004', null, [vip, cold]);
  const eva = await tagged('Eva', '+55 11 91111-0005', 'eva@cliente.test', [vip]);
  await f.admin.query(`insert into consents (tenant_id, contact_id, channel, purpose, status, source) values ($1, $2, 'whatsapp', 'marketing', 'revoked', 'pediu')`, [f.tenantA, eva]);
  await f.admin.query(`insert into suppression_list (tenant_id, channel, value, reason) values ($1, 'whatsapp', '+5511911110002', 'opt_out')`, [f.tenantA]);
});

after(async () => {
  await app?.close();
  await evo?.stop();
  await smtp?.stop();
  if (f) await dropDatabase(f);
});

describe('campanha de WhatsApp', () => {
  let id: string;

  test('o público mostra quem recebe e por que alguns ficam de fora', async () => {
    const r = await marketing.post('/api/v1/campaigns/preview', { channel: 'whatsapp', audience: { tagIds: [vip], excludeTagIds: [cold] } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    // VIP sem "Frio": Ana, Bia, Caio, Eva. Caio sem telefone; Bia pediu para sair; Eva revogou.
    const { missing, oddNames: _o, oddCount: _c, ...rest } = r.body;
    assert.deepEqual(rest, { total: 4, eligible: 1, noAddress: 1, revoked: 1, noConsent: 0, suppressed: 1, sample: ['Ana'], fromOrganization: 0, duplicates: 0 });
    assert.deepEqual(missing.map((m: { name: string; twin: string | null }) => [m.name, m.twin]), [['Caio', null]], 'mostra quem está sem telefone');
    const e = await marketing.post('/api/v1/campaigns/preview', { channel: 'email', audience: { tagIds: [vip] } });
    assert.equal(e.body.eligible, 4, 'por e-mail: Ana, Bia, Caio e Eva');
    assert.equal((await sales.post('/api/v1/campaigns/preview', { channel: 'whatsapp', audience: {} })).status, 403);
  });

  test('qualquer telefone vale (fixo também); sem telefone, usa o da organização e aponta o provável duplicado', async () => {
    const t = (await admin.post('/api/v1/tags', { name: 'Base importada' })).body.id;
    const org = await admin.post('/api/v1/organizations', { name: 'Clínica Sol', phone: '(11) 3333-4444' });
    assert.equal(org.status, 201, JSON.stringify(org.body));
    const fixo = await contact({ firstName: 'Fixo', phones: [{ number: '(11) 3222-1111', label: 'home' }] });
    const semTel = await contact({ firstName: 'Gil Org', organizationId: org.body.id });
    const dup = await contact({ firstName: 'Hugo Prado' });
    const twin = await contact({ firstName: 'Hugo Prado', phones: [{ number: '+55 11 95555-0009' }], allowDuplicate: true });
    for (const id of [fixo, semTel, dup]) await f.admin.query('insert into contact_tags (tenant_id, contact_id, tag_id) values ($1, $2, $3)', [f.tenantA, id, t]);
    const r = await marketing.post('/api/v1/campaigns/preview', { channel: 'whatsapp', audience: { tagIds: [t] } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.eligible, 2, 'o fixo e o da organização');
    assert.equal(r.body.fromOrganization, 1);
    assert.equal(r.body.noAddress, 1);
    assert.equal(r.body.duplicates, 1);
    assert.deepEqual(r.body.missing, [{ id: dup, name: 'Hugo Prado', twin }]);
    // A página do contato também avisa o duplicado pelo nome.
    const d = await admin.get(`/api/v1/contacts/${dup}/duplicates`);
    assert.deepEqual(d.body.map((x: { id: string; matchedBy: string[] }) => [x.id, x.matchedBy]), [[twin, ['name']]]);
    // Contatos: filtro "sem telefone".
    const sem = await admin.get('/api/v1/contacts?phone=none&pageSize=100');
    assert.equal(sem.status, 200);
    const ids = sem.body.items.map((x: { id: string }) => x.id);
    assert.ok(ids.includes(dup) && ids.includes(semTel) && !ids.includes(fixo));
  });

  test('o marketing cria o rascunho; só quem aprova inicia o envio', async () => {
    const r = await marketing.post('/api/v1/campaigns', {
      name: 'Black Friday', description: 'Oferta para VIPs', channel: 'whatsapp', accountId: wa,
      audience: { tagIds: [vip, cold] }, body: 'Oi {{primeiro_nome}}, a {{empresa}} tem uma oferta!', perMinute: 120,
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    id = r.body.id;
    assert.equal(r.body.status, 'draft');
    assert.equal(r.body.stats.total, 0);
    assert.equal((await marketing.post(`/api/v1/campaigns/${id}/start`, {})).status, 403, 'marketing não aprova');
    assert.equal((await marketing.patch(`/api/v1/campaigns/${id}`, { ...r.body, accountId: mail, audience: { tagIds: [vip, cold] } })).status, 422, 'conta de outro canal');
    assert.equal((await adminB.get(`/api/v1/campaigns/${id}`)).status, 404);
    assert.equal((await sales.get('/api/v1/campaigns')).status, 200, 'o comercial vê as campanhas');
  });

  test('aprovada, o despachante monta o público e envia no ritmo, com variáveis e o "responda SAIR"', async () => {
    const before = evo.sent.length;
    const s = await admin.post(`/api/v1/campaigns/${id}/start`, {});
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.equal(s.body.status, 'scheduled');
    assert.equal((await admin.patch(`/api/v1/campaigns/${id}`, {
      name: 'X', channel: 'whatsapp', audience: {}, body: 'x',
    })).status, 200, 'agendada ainda pode ser editada');
    // Volta ao público original.
    await admin.patch(`/api/v1/campaigns/${id}`, { name: 'Black Friday', channel: 'whatsapp', accountId: wa, audience: { tagIds: [vip] }, body: 'Oi {{primeiro_nome}}, a {{empresa}} tem uma oferta!', perMinute: 120 });
    assert.equal(await drain(id), 'done');
    const sent = evo.sent.slice(before);
    // VIP com telefone: Ana, Duda (Bia na supressão, Eva revogou, Caio sem telefone).
    assert.deepEqual(sent.map((x) => x.body.number).sort(), ['5511911110001', '5511911110004']);
    const ana = sent.find((x) => x.body.number === '5511911110001')!;
    assert.equal(ana.body.text, 'Oi Ana, a Empresa A tem uma oferta!\n\nPara não receber mais mensagens, responda SAIR.');
    const g = await admin.get(`/api/v1/campaigns/${id}`);
    assert.equal(g.body.status, 'done');
    assert.equal(g.body.stats.total, 2);
    assert.equal(g.body.stats.sent, 2);
    assert.ok(g.body.finishedAt);
    const rec = await admin.get(`/api/v1/campaigns/${id}/recipients?status=sent`);
    assert.deepEqual(rec.body.items.map((x: { name: string }) => x.name).sort(), ['Ana', 'Duda']);
    const msgs = await f.admin.query('select count(*)::int as n from messages where campaign_id = $1', [id]);
    assert.equal(msgs.rows[0].n, 2, 'as mensagens ficam no histórico, ligadas à campanha');
  });

  test('quem responde SAIR vai para a supressão e não recebe a próxima', async () => {
    await hook({
      event: 'messages.upsert', instance, destination: 'x', date_time: new Date().toISOString(), server_url: 'x', apikey: 'x',
      data: { key: { remoteJid: '5511911110001@s.whatsapp.net', fromMe: false, id: 'SAIR-1' }, message: { conversation: 'Sair' }, messageType: 'conversation', messageTimestamp: Math.floor(Date.now() / 1000) + 2 },
    });
    const s = await f.admin.query("select reason from suppression_list where channel = 'whatsapp' and value = '+5511911110001'");
    assert.equal(s.rows[0]?.reason, 'opt_out');
    const g = await admin.get(`/api/v1/campaigns/${id}`);
    assert.equal(g.body.stats.replied, 1, 'a resposta conta como resposta da campanha');
    const p = await admin.post('/api/v1/campaigns/preview', { channel: 'whatsapp', audience: { tagIds: [vip] } });
    assert.deepEqual(p.body.sample, ['Duda']);
  });

  test('duplicar, editar só antes do envio e excluir só o que não está em andamento', async () => {
    assert.equal((await admin.patch(`/api/v1/campaigns/${id}`, { name: 'Y', channel: 'whatsapp', audience: {}, body: 'x' })).status, 409);
    const d = await admin.post(`/api/v1/campaigns/${id}/duplicate`);
    assert.equal(d.status, 201);
    assert.equal(d.body.name, 'Black Friday (cópia)');
    assert.equal(d.body.status, 'draft');
    assert.equal((await admin.del(`/api/v1/campaigns/${d.body.id}`)).status, 204);
  });
});

describe('campanha de e-mail, pausa e conta desconectada', () => {
  test('e-mail com assunto, variáveis e link para sair que funciona', async () => {
    const r = await admin.post('/api/v1/campaigns', {
      name: 'Novidades', channel: 'email', accountId: mail, audience: { tagIds: [vip], consentOnly: false },
      subject: 'Novidades para {{primeiro_nome}}', body: 'Olá {{nome}}!\nConfira.', perMinute: 120,
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal((await admin.post(`/api/v1/campaigns/${r.body.id}/start`, {})).status, 200);
    const before = smtp.mails.length;
    assert.equal(await drain(r.body.id), 'done');
    const got = smtp.mails.slice(before).map((m) => ({ to: m.to.join(','), raw: m.data.replace(/\r\n[ \t]+/g, ' ') }));
    assert.equal(got.length, 4);
    const caio = got.find((m) => m.to.includes('caio@cliente.test'))!;
    assert.match(caio.raw, /Subject: Novidades para Caio/);
    assert.match(caio.raw, /List-Unsubscribe: <https:\/\/crm\.teste\.local\/api\/v1\/public\/descadastrar\/[^>]+>/);
    const link = /descadastrar\/([A-Za-z0-9_.-]+)>/.exec(caio.raw)![1]!;
    const anon = new Browser(app, '10.62.9.10');
    const page = await anon.raw(`/api/v1/public/descadastrar/${link}`);
    assert.equal(page.status, 200);
    assert.match(String(page.body), /não vai mais receber/);
    const s = await f.admin.query("select 1 from suppression_list where tenant_id = $1 and channel = 'email' and value = 'caio@cliente.test'", [f.tenantA]);
    assert.equal(s.rowCount, 1);
    assert.equal((await anon.raw(`/api/v1/public/descadastrar/${link.slice(0, -2)}xx`)).status, 404, 'link alterado não vale');
  });

  test('sem conteúdo ou com público vazio não inicia; agendar para o passado também não', async () => {
    const c = await admin.post('/api/v1/campaigns', { name: 'Vazia', channel: 'whatsapp', audience: {} });
    const s = await admin.post(`/api/v1/campaigns/${c.body.id}/start`, {});
    assert.equal(s.status, 422);
    assert.deepEqual(s.body.errors.map((e: { field: string }) => e.field).sort(), ['accountId', 'body']);
    await admin.patch(`/api/v1/campaigns/${c.body.id}`, { name: 'Vazia', channel: 'whatsapp', accountId: wa, body: 'x', audience: { tagIds: ['00000000-0000-4000-8000-000000000000'] } });
    const e = await admin.post(`/api/v1/campaigns/${c.body.id}/start`, {});
    assert.equal(e.status, 422);
    assert.equal(e.body.errors[0].field, 'audience');
    await admin.patch(`/api/v1/campaigns/${c.body.id}`, { name: 'Vazia', channel: 'whatsapp', accountId: wa, body: 'x', audience: { tagIds: [vip] } });
    const past = await admin.post(`/api/v1/campaigns/${c.body.id}/start`, { scheduledAt: new Date(Date.now() - 3_600_000).toISOString() });
    assert.equal(past.status, 422);
    const future = await admin.post(`/api/v1/campaigns/${c.body.id}/start`, { scheduledAt: new Date(Date.now() + 3_600_000).toISOString() });
    assert.equal(future.status, 200);
    await run();
    assert.equal((await admin.get(`/api/v1/campaigns/${c.body.id}`)).body.status, 'scheduled', 'espera a hora marcada');
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/cancel`)).body.status, 'canceled');
  });

  test('WhatsApp desconectado no meio: a campanha pausa e retoma depois', async () => {
    const extra = [];
    for (let i = 0; i < 3; i++) extra.push(await contact({ firstName: `Lote ${i}`, phones: [{ number: `+55 21 92222-000${i}` }] }));
    const c = await admin.post('/api/v1/campaigns', { name: 'Lote', channel: 'whatsapp', accountId: wa, body: 'Oi', audience: { contactIds: extra }, perMinute: 60 });
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/start`, {})).status, 200);
    await run();
    let g = await admin.get(`/api/v1/campaigns/${c.body.id}`);
    assert.equal(g.body.stats.sent, 1, 'um por vez no ritmo de 60 por minuto');
    await f.admin.query("update channel_accounts set status = 'disconnected' where id = $1", [wa]);
    await f.admin.query("update campaigns set next_at = now() where id = $1", [c.body.id]);
    await run();
    g = await admin.get(`/api/v1/campaigns/${c.body.id}`);
    assert.equal(g.body.status, 'paused');
    assert.match(g.body.lastError, /não está conectado/);
    assert.equal(g.body.stats.pending, 2, 'ninguém é perdido');
    await f.admin.query("update channel_accounts set status = 'connected' where id = $1", [wa]);
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/resume`)).body.status, 'sending');
    assert.equal(await drain(c.body.id), 'done');
    g = await admin.get(`/api/v1/campaigns/${c.body.id}`);
    assert.equal(g.body.stats.sent, 3);
  });

  test('limite por hora: envia até o limite, espera e continua de onde parou; pausa programada', async () => {
    const extra = [];
    for (let i = 0; i < 3; i++) extra.push(await contact({ firstName: `Limite ${i}`, phones: [{ number: `+55 21 93333-000${i}` }] }));
    const c = await admin.post('/api/v1/campaigns', { name: 'Limite', channel: 'whatsapp', accountId: wa, body: 'Oi', audience: { contactIds: extra }, perMinute: 120, maxPerHour: 1, windowDays: [1, 2, 3, 4, 5, 6, 7] });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    assert.equal(c.body.maxPerHour, 1);
    assert.deepEqual(c.body.windowDays, [1, 2, 3, 4, 5, 6, 7]);
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/start`, {})).status, 200);
    for (let i = 0; i < 3; i++) { await f.admin.query('update campaigns set next_at = now() where id = $1', [c.body.id]); await run(); }
    let g = await admin.get(`/api/v1/campaigns/${c.body.id}`);
    assert.equal(g.body.stats.sent, 1, 'para no limite da hora');
    assert.equal(g.body.status, 'sending');
    assert.match(g.body.lastError, /^Limite de 1 por hora/);
    // Muda o limite com a campanha andando e marca uma pausa para já.
    const p = await admin.patch(`/api/v1/campaigns/${c.body.id}/pace`, { perMinute: 120, maxPerHour: null, pauseAt: new Date(Date.now() - 1000).toISOString() });
    assert.equal(p.status, 200, JSON.stringify(p.body));
    assert.equal((await marketing.patch(`/api/v1/campaigns/${c.body.id}/pace`, { perMinute: 10 })).status, 403, 'só quem aprova muda o ritmo');
    await run();
    g = await admin.get(`/api/v1/campaigns/${c.body.id}`);
    assert.equal(g.body.status, 'paused');
    assert.equal(g.body.lastError, 'Pausa programada');
    assert.equal(g.body.stats.pending, 2, 'ninguém é perdido');
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/resume`)).body.status, 'sending');
    assert.equal(await drain(c.body.id), 'done');
    g = await admin.get(`/api/v1/campaigns/${c.body.id}`);
    assert.equal(g.body.stats.sent, 3);
  });

  test('público por funil e várias etapas, com exclusão por etapa e por etiqueta, e etiquetas "todas"', async () => {
    const pl = (await admin.post('/api/v1/pipelines', { name: 'Funil campanha' })).body as { id: string; stages: { id: string; kind: string }[] };
    const open = pl.stages.filter((s) => s.kind === 'open');
    assert.ok(open.length >= 3);
    const [s0, s1, s2] = open.map((s) => s.id) as [string, string, string];
    const t = (await admin.post('/api/v1/tags', { name: 'Já comprou' })).body.id;
    const u = (await admin.post('/api/v1/tags', { name: 'Indicação' })).body.id;
    const mk = async (name: string, phone: string, stageId: string, tags: string[]) => {
      const id = await contact({ firstName: name, phones: [{ number: phone }] });
      const d = await admin.post('/api/v1/deals', { pipelineId: pl.id, stageId, title: `Negócio ${name}`, contactId: id, valueCents: 100000 });
      assert.equal(d.status, 201, JSON.stringify(d.body));
      for (const x of tags) await f.admin.query('insert into contact_tags (tenant_id, contact_id, tag_id) values ($1, $2, $3)', [f.tenantA, id, x]);
      return id;
    };
    await mk('Alfa', '+55 21 94444-0001', s0, []);
    await mk('Beta', '+55 21 94444-0002', s1, [t]);
    await mk('Gama', '+55 21 94444-0003', s2, []);
    await mk('Delta', '+55 21 94444-0004', s1, [t, u]);
    const names = async (a: Record<string, unknown>) => {
      const r = await marketing.post('/api/v1/campaigns/preview', { channel: 'whatsapp', audience: a });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      return [r.body.eligible, r.body.sample] as [number, string[]];
    };
    assert.deepEqual(await names({ deals: [{ pipelineId: pl.id, stageIds: [s0, s1] }] }), [3, ['Alfa', 'Beta', 'Delta']], 'etapas a e b');
    assert.deepEqual(await names({ deals: [{ pipelineId: pl.id, stageIds: [s0, s1] }], excludeTagIds: [t] }), [1, ['Alfa']], 'menos quem tem a etiqueta');
    assert.deepEqual(await names({ deals: [{ pipelineId: pl.id }], excludeDeals: [{ pipelineId: pl.id, stageIds: [s2] }] }), [3, ['Alfa', 'Beta', 'Delta']], 'o funil todo menos uma etapa');
    assert.deepEqual(await names({ tagIds: [t], excludeDeals: [{ pipelineId: pl.id, stageIds: [s1] }] }), [0, []], 'etiqueta menos quem está na etapa');
    assert.deepEqual(await names({ tagIds: [t, u], deals: [{ pipelineId: pl.id }] }), [2, ['Beta', 'Delta']], 'alguma das etiquetas');
    assert.deepEqual(await names({ tagIds: [t, u], tagMode: 'all', deals: [{ pipelineId: pl.id }] }), [1, ['Delta']], 'todas as etiquetas');
    assert.deepEqual(await names({ deals: [{ pipelineId: pl.id, status: 'won' }] }), [0, []], 'só ganhos');
    // Formato antigo (um funil e uma etapa) continua valendo.
    assert.deepEqual(await names({ pipelineId: pl.id, stageId: s2 }), [1, ['Gama']]);
  });

  test('etiqueta de quem recebeu com sucesso: na hora do envio e depois, para quem já recebeu', async () => {
    const ok1 = await contact({ firstName: 'Recebe 1', phones: [{ number: '+55 21 95555-0001' }] });
    const ok2 = await contact({ firstName: 'Recebe 2', phones: [{ number: '+55 21 95555-0002' }] });
    const tag = (await admin.post('/api/v1/tags', { name: 'Recebeu Black Friday' })).body.id;
    assert.equal((await admin.post('/api/v1/campaigns', { name: 'X', channel: 'whatsapp', accountId: wa, body: 'Oi', audience: { contactIds: [ok1] }, successTagId: '00000000-0000-4000-8000-000000000000' })).status, 422);
    const c = await admin.post('/api/v1/campaigns', { name: 'Com etiqueta', channel: 'whatsapp', accountId: wa, body: 'Oi', audience: { contactIds: [ok1, ok2] }, perMinute: 120, successTagId: tag });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    assert.equal(c.body.successTag.name, 'Recebeu Black Friday');
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/start`, {})).status, 200);
    assert.equal(await drain(c.body.id), 'done');
    const has = async (tagId: string) => (await f.admin.query('select contact_id from contact_tags where tag_id = $1 order by contact_id', [tagId])).rows.map((x) => x.contact_id).sort();
    assert.deepEqual(await has(tag), [ok1, ok2].sort());
    // Depois do envio: outra etiqueta marca quem já recebeu.
    const later = (await admin.post('/api/v1/tags', { name: 'Campanha novembro' })).body.id;
    const r = await marketing.patch(`/api/v1/campaigns/${c.body.id}/success-tag`, { tagId: later });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.tagged, 2);
    assert.deepEqual(await has(later), [ok1, ok2].sort());
    assert.equal((await sales.patch(`/api/v1/campaigns/${c.body.id}/success-tag`, { tagId: null })).status, 403);
    // Filtrar depois: o público da próxima campanha pela etiqueta.
    const pv = await marketing.post('/api/v1/campaigns/preview', { channel: 'whatsapp', audience: { tagIds: [later] } });
    assert.equal(pv.body.eligible, 2);
  });

  test('excluir campanhas: uma ou várias (rascunhos de teste); em andamento fica', async () => {
    const mk = async (name: string) => (await admin.post('/api/v1/campaigns', { name, channel: 'whatsapp', accountId: wa, body: 'Oi', audience: { contactIds: [] } })).body.id as string;
    const t1 = await mk('Teste 1');
    const t2 = await mk('Teste 2');
    const agendada = await mk('Agendada');
    await f.admin.query("update campaigns set status = 'scheduled', scheduled_at = now() + interval '1 day' where id = $1", [agendada]);
    const andando = await mk('Andando');
    await f.admin.query("update campaigns set status = 'sending' where id = $1", [andando]);
    assert.equal((await sales.post('/api/v1/campaigns/bulk-delete', { ids: [t1] })).status, 403);
    const r = await marketing.post('/api/v1/campaigns/bulk-delete', { ids: [t1, t2, agendada, andando] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body, { deleted: 3, kept: [andando] });
    assert.equal((await admin.del(`/api/v1/campaigns/${andando}`)).status, 409, 'em andamento: cancele antes');
    assert.equal((await adminB.post('/api/v1/campaigns/bulk-delete', { ids: [andando] })).body.deleted, 0, 'outra empresa não apaga');
    const a = await f.admin.query("select count(*)::int as n from audit_log where action = 'campaign.delete' and tenant_id = $1", [f.tenantA]);
    assert.ok(a.rows[0].n >= 3);
  });
});

describe('corrigir a mensagem com a campanha pausada e nome estranho no cadastro', () => {
  test('{{Nome}} em maiúscula, alternativa {{primeiro_nome|amigo}} e vírgula sem espaço sobrando', async () => {
    const { render } = await import('../src/domain/automations.js');
    assert.equal(render('Oi {{Nome}}!', { nome: 'Ana' }), 'Oi Ana!');
    assert.equal(render('Olá {{primeiro_nome|amigo}}, tudo bem?', { primeiro_nome: '' }), 'Olá amigo, tudo bem?');
    assert.equal(render('Olá {{primeiro_nome}}, tudo bem?', { primeiro_nome: '' }), 'Olá, tudo bem?');
    const { cleanFirstName, nameProblem } = await import('../src/domain/names.js');
    assert.equal(nameProblem('Sem nome - Deus é fiel'), 'sem nome');
    assert.equal(nameProblem('Loja do Zé'), 'parece frase ou empresa');
    assert.equal(nameProblem('Pedro 99'), 'tem números');
    assert.equal(cleanFirstName('REINALDO', 'REINALDO LIMA'), 'Reinaldo');
    // Frase no lugar do nome (WhatsApp): não vira "Oi, Preciso!".
    assert.equal(cleanFirstName('Preciso', 'Preciso de Milagres!!!'), '');
    assert.equal(nameProblem('Eu sou de Jesus'), 'parece frase ou empresa');
    assert.equal(nameProblem('Tudo bem?'), 'parece frase');
    assert.equal(cleanFirstName('Maria', 'Maria das Graças'), 'Maria');
    assert.equal(cleanFirstName('Vitória', 'Vitória Souza'), 'Vitória');
    assert.equal(cleanFirstName(null, 'maria da silva'), 'Maria');
  });

  test('pausada: mostra os nomes estranhos da fila, edita o texto e retoma com o texto novo', async () => {
    // Campanhas que ficaram andando nos testes anteriores (público "todos") não podem mandar para os contatos daqui.
    await f.admin.query(`update campaigns set status = 'canceled' where tenant_id = $1 and status in ('sending', 'scheduled', 'paused')`, [f.tenantA]);
    const tag = (await admin.post('/api/v1/tags', { name: 'Correção' })).body.id;
    const add = async (name: string, phone: string) => {
      const id = await contact({ firstName: name, phones: [{ number: phone }] });
      await f.admin.query('insert into contact_tags (tenant_id, contact_id, tag_id) values ($1, $2, $3)', [f.tenantA, id, tag]);
      return id;
    };
    const odd = await add('Sem nome - Deus é fiel', '+55 11 97777-1001');
    await add('REINALDO LIMA', '+55 11 97777-1002');
    const c = await marketing.post('/api/v1/campaigns', { name: 'Correção', channel: 'whatsapp', accountId: wa, audience: { tagIds: [tag] }, body: 'Olá {{Nome}}, oferta!', perMinute: 120 });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    const pv = await marketing.post('/api/v1/campaigns/preview', { channel: 'whatsapp', audience: { tagIds: [tag] } });
    assert.equal(pv.body.oddCount, 1);
    assert.deepEqual(pv.body.oddNames, [{ id: odd, name: 'Sem nome - Deus é fiel', problem: 'sem nome' }]);
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/start`, {})).status, 200);
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/pause`, {})).status, 200);
    const n = await marketing.get(`/api/v1/campaigns/${c.body.id}/odd-names`);
    assert.equal(n.status, 200);
    assert.deepEqual(n.body.items.map((x: { name: string }) => x.name), ['Sem nome - Deus é fiel']);
    assert.equal((await marketing.patch(`/api/v1/campaigns/${c.body.id}/content`, { body: '  ' })).status, 422);
    assert.equal((await sales.patch(`/api/v1/campaigns/${c.body.id}/content`, { body: 'x' })).status, 403);
    const e = await marketing.patch(`/api/v1/campaigns/${c.body.id}/content`, { body: 'Olá {{primeiro_nome|amigo}}, oferta!' });
    assert.equal(e.status, 200, JSON.stringify(e.body));
    assert.equal(e.body.body, 'Olá {{primeiro_nome|amigo}}, oferta!');
    assert.equal(e.body.status, 'paused', 'continua pausada até retomar');
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/resume`, {})).status, 200);
    assert.equal((await marketing.patch(`/api/v1/campaigns/${c.body.id}/content`, { body: 'x' })).status, 409, 'enviando: pause antes');
    const before = evo.sent.length;
    assert.equal(await drain(c.body.id), 'done');
    // Só as mensagens desta campanha (outra campanha de teste pode estar terminando junto).
    const texts = evo.sent.slice(before).filter((x) => ['5511977771001', '5511977771002'].includes(String(x.body.number)))
      .map((x) => String(x.body.text).split('\n')[0]).sort();
    assert.deepEqual(texts, ['Olá Reinaldo, oferta!', 'Olá amigo, oferta!']);
    assert.equal((await marketing.patch(`/api/v1/campaigns/${c.body.id}/content`, { body: 'x' })).status, 409, 'terminada não muda');
  });
});

describe('editar a campanha inteira com ela pausada', () => {
  test('público, mensagem e ritmo mudam; a fila segue o público novo; quem já recebeu não muda; o canal fica', async () => {
    await f.admin.query(`update campaigns set status = 'canceled' where tenant_id = $1 and status in ('sending', 'scheduled', 'paused')`, [f.tenantA]);
    const t1 = (await admin.post('/api/v1/tags', { name: 'Edição antes' })).body.id;
    const t2 = (await admin.post('/api/v1/tags', { name: 'Edição depois' })).body.id;
    const add = async (name: string, phone: string, tags: string[]) => {
      const id = await contact({ firstName: name, phones: [{ number: phone }] });
      for (const t of tags) await f.admin.query('insert into contact_tags (tenant_id, contact_id, tag_id) values ($1, $2, $3)', [f.tenantA, id, t]);
      return id;
    };
    const a = await add('Ed A', '+55 11 96666-2001', [t1]);
    const b = await add('Ed B', '+55 11 96666-2002', [t1]);
    const cc = await add('Ed C', '+55 11 96666-2003', [t1, t2]);
    const d = await add('Ed D', '+55 11 96666-2004', [t2]);
    const base = { name: 'Edição', channel: 'whatsapp', accountId: wa, body: 'Primeiro texto', perMinute: 1 };
    const c = await marketing.post('/api/v1/campaigns', { ...base, audience: { tagIds: [t1] } });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/start`, {})).status, 200);
    for (let i = 0; i < 5; i++) {
      await run();
      if ((await f.admin.query("select 1 from campaign_recipients where campaign_id = $1 and status = 'sent'", [c.body.id])).rowCount) break;
      await f.admin.query('update campaigns set next_at = now() where id = $1', [c.body.id]);
    }
    assert.equal((await marketing.patch(`/api/v1/campaigns/${c.body.id}`, { ...base, audience: { tagIds: [t2] } })).status, 409, 'enviando: pause antes');
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/pause`, {})).status, 200);
    const status = async () => Object.fromEntries((await f.admin.query<{ contact_id: string; status: string }>(
      'select contact_id, status from campaign_recipients where campaign_id = $1', [c.body.id])).rows.map((r) => [r.contact_id, r.status]));
    const before = await status();
    const sent = Object.entries(before).filter(([, s]) => s === 'sent').map(([id]) => id);
    assert.ok(sent.length >= 1, JSON.stringify(before));
    assert.equal((await marketing.patch(`/api/v1/campaigns/${c.body.id}`, { ...base, channel: 'email', accountId: null, subject: 'x', audience: { tagIds: [t2] } })).status, 422, 'canal não muda');
    const e = await marketing.patch(`/api/v1/campaigns/${c.body.id}`, { ...base, body: 'Texto novo', perMinute: 120, audience: { tagIds: [t2] } });
    assert.equal(e.status, 200, JSON.stringify(e.body));
    assert.deepEqual([e.body.status, e.body.body, e.body.perMinute], ['paused', 'Texto novo', 120]);
    const after = await status();
    assert.equal(after[d], 'pending', 'quem entrou no público vai para a fila');
    for (const id of [a, b]) assert.equal(after[id], sent.includes(id) ? 'sent' : 'skipped', 'quem saiu não recebe; quem já recebeu não muda');
    assert.equal(after[cc], sent.includes(cc) ? 'sent' : 'pending');
    assert.equal(e.body.queue.added, 1);
    // Voltar ao público antigo devolve à fila quem tinha saído.
    const back = await marketing.patch(`/api/v1/campaigns/${c.body.id}`, { ...base, body: 'Texto novo', perMinute: 120, audience: { tagIds: [t1, t2] } });
    assert.equal(back.status, 200);
    for (const id of [a, b]) assert.equal((await status())[id], sent.includes(id) ? 'sent' : 'pending');
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/resume`, {})).status, 200);
    assert.equal(await drain(c.body.id), 'done');
  });
});

describe('cumprimento automático e 3 versões da mensagem', () => {
  test('{{saudacao}} vira Bom dia/Boa tarde/Boa noite; cada contato recebe uma das 3 versões', async () => {
    const ids: string[] = [];
    const nomes = ['Lucas', 'Marta', 'Pedro', 'Sofia', 'Tiago', 'Vera', 'Bruno', 'Clara', 'Diego', 'Elisa', 'Fabio', 'Gisele'];
    for (let i = 0; i < 12; i++) ids.push(await contact({ firstName: nomes[i], phones: [{ number: `+55 31 95555-${String(3000 + i)}` }] }));
    const base = { name: 'Versões', channel: 'whatsapp', accountId: wa, perMinute: 120, audience: { contactIds: ids }, optOutHint: false, body: '{{saudacao}}, {{primeiro_nome}}! Versão A.' };
    const many = await admin.post('/api/v1/campaigns', { ...base, bodyVariants: ['{{saudacao}}! Oi {{primeiro_nome}}, versão B.', 'Olá {{primeiro_nome}}, {{saudacao}}. Versão C.', 'quarta'] });
    assert.equal(many.status, 422, 'no máximo 2 versões extras');
    const ok = await admin.post('/api/v1/campaigns', { ...base, bodyVariants: ['{{saudacao}}! Oi {{primeiro_nome}}, versão B.', 'Olá {{primeiro_nome}}, {{saudacao}}. Versão C.'] });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.bodyVariants.length, 2);
    assert.equal((await admin.post(`/api/v1/campaigns/${ok.body.id}/start`, {})).status, 200);
    assert.equal(await drain(ok.body.id), 'done');
    const texts = (await f.admin.query<{ body: string }>('select body from messages where campaign_id = $1', [ok.body.id])).rows.map((r) => r.body);
    assert.equal(texts.length, 12);
    for (const t of texts) {
      assert.match(t, /(Bom dia|Boa tarde|Boa noite)/, t);
      assert.ok(!t.includes('{{'), t);
      assert.match(t, /(Lucas|Marta|Pedro|Sofia|Tiago|Vera|Bruno|Clara|Diego|Elisa|Fabio|Gisele)/, t);
    }
    const variants = new Set((await f.admin.query<{ variant: number }>('select variant from campaign_recipients where campaign_id = $1', [ok.body.id])).rows.map((r) => r.variant));
    assert.ok(!variants.has(null as unknown as number), 'versão registrada para cada contato');
    assert.ok(variants.size >= 2, `sorteio usou mais de uma versão: ${[...variants].join(',')}`);
    // Duplicar leva as versões junto.
    const dup = await admin.post(`/api/v1/campaigns/${ok.body.id}/duplicate`);
    assert.equal(dup.body.bodyVariants.length, 2);
    assert.equal((await admin.del(`/api/v1/campaigns/${dup.body.id}`)).status, 204);
  });
});

describe('várias etiquetas: quem recebeu e filtro de exclusão por "alguma" ou "todas"', () => {
  test('excluir quem tem alguma ou só quem tem todas as etiquetas; marcar com várias etiquetas', async () => {
    const t1 = (await admin.post('/api/v1/tags', { name: 'Excluir 1' })).body.id;
    const t2 = (await admin.post('/api/v1/tags', { name: 'Excluir 2' })).body.id;
    const ambas = await contact({ firstName: 'Ambas', phones: [{ number: '+55 41 96666-0001' }] });
    const uma = await contact({ firstName: 'Uma', phones: [{ number: '+55 41 96666-0002' }] });
    const nenhuma = await contact({ firstName: 'Nenhuma', phones: [{ number: '+55 41 96666-0003' }] });
    for (const [c, t] of [[ambas, t1], [ambas, t2], [uma, t1]] as const) {
      await f.admin.query('insert into contact_tags (tenant_id, contact_id, tag_id) values ($1, $2, $3)', [f.tenantA, c, t]);
    }
    const prev = async (excludeTagMode?: 'any' | 'all') => {
      const r = await admin.post('/api/v1/campaigns/preview', { channel: 'whatsapp', audience: { contactIds: [ambas, uma, nenhuma], excludeTagIds: [t1, t2], ...(excludeTagMode ? { excludeTagMode } : {}) } });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      return r.body.eligible as number;
    };
    assert.equal(await prev(), 1, 'padrão: tira quem tem alguma delas');
    assert.equal(await prev('any'), 1);
    assert.equal(await prev('all'), 2, 'tira só quem tem todas');

    const s1 = (await admin.post('/api/v1/tags', { name: 'Recebeu A' })).body.id;
    const s2 = (await admin.post('/api/v1/tags', { name: 'Recebeu B' })).body.id;
    const s3 = (await admin.post('/api/v1/tags', { name: 'Recebeu C' })).body.id;
    assert.equal((await admin.post('/api/v1/campaigns', { name: 'X', channel: 'whatsapp', accountId: wa, body: 'Oi', audience: { contactIds: [uma] }, successTagIds: [s1, '00000000-0000-4000-8000-000000000000'] })).status, 422);
    const c = await admin.post('/api/v1/campaigns', { name: 'Várias etiquetas', channel: 'whatsapp', accountId: wa, body: 'Oi', audience: { contactIds: [uma, nenhuma] }, perMinute: 120, successTagIds: [s1, s2] });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    assert.deepEqual(c.body.successTagIds, [s1, s2]);
    assert.deepEqual(c.body.successTags.map((x: { name: string }) => x.name), ['Recebeu A', 'Recebeu B']);
    assert.equal(c.body.successTagId, s1, 'a primeira continua no campo antigo');
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/start`, {})).status, 200);
    assert.equal(await drain(c.body.id), 'done');
    const has = async (tagId: string) => (await f.admin.query('select contact_id from contact_tags where tag_id = $1', [tagId])).rows.map((x) => x.contact_id).sort();
    assert.deepEqual(await has(s1), [uma, nenhuma].sort());
    assert.deepEqual(await has(s2), [uma, nenhuma].sort());
    // Depois do envio: trocar as etiquetas marca quem já recebeu.
    const r = await admin.patch(`/api/v1/campaigns/${c.body.id}/success-tag`, { tagIds: [s2, s3] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.tagged, 2);
    assert.deepEqual(r.body.successTagIds, [s2, s3]);
    assert.deepEqual(await has(s3), [uma, nenhuma].sort());
    // Duplicar leva as etiquetas; o formato antigo (tagId) continua valendo.
    const dup = await admin.post(`/api/v1/campaigns/${c.body.id}/duplicate`);
    assert.deepEqual(dup.body.successTagIds, [s2, s3]);
    assert.equal((await admin.del(`/api/v1/campaigns/${dup.body.id}`)).status, 204);
    const old = await admin.patch(`/api/v1/campaigns/${c.body.id}/success-tag`, { tagId: null });
    assert.equal(old.status, 200);
    assert.deepEqual(old.body.successTagIds, []);
  });
});

describe('público conferido de novo antes de cada envio e ao retomar', () => {
  test('quem ganhou a etiqueta excluída (recebeu por outra campanha) sai da fila; ao retomar entra quem passou a fazer parte', async () => {
    const x = (await admin.post('/api/v1/tags', { name: 'Recebeu X' })).body.id;
    const ids: string[] = [];
    for (const [n, ph] of [['Paula', '0101'], ['Renan', '0102'], ['Sara', '0103']] as const) ids.push(await contact({ firstName: n, phones: [{ number: `+55 51 97777-${ph}` }] }));
    const [paula, renan, sara] = ids as [string, string, string];
    const grupo = (await admin.post('/api/v1/tags', { name: 'Grupo filtro vivo' })).body.id;
    for (const c of [paula, renan]) await f.admin.query('insert into contact_tags (tenant_id, contact_id, tag_id) values ($1, $2, $3)', [f.tenantA, c, grupo]);
    // Uma por minuto: cada rodada manda um.
    const c = await admin.post('/api/v1/campaigns', { name: 'Filtro vivo', channel: 'whatsapp', accountId: wa, perMinute: 1, body: 'Oi {{primeiro_nome}}', optOutHint: false,
      audience: { tagIds: [grupo], excludeTagIds: [x] }, successTagIds: [x] });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/start`, {})).status, 200);
    await f.admin.query("update campaigns set next_at = now() - interval '1 second' where id = $1", [c.body.id]);
    await run();
    const first = (await f.admin.query<{ contact_id: string }>(`select contact_id from campaign_recipients where campaign_id = $1 and status = 'sent'`, [c.body.id])).rows;
    assert.equal(first.length, 1, 'uma por rodada');
    const other = first[0]!.contact_id === paula ? renan : paula;
    // Outra campanha entregou para o outro contato e marcou com a etiqueta X: esta não manda mais.
    await f.admin.query('insert into contact_tags (tenant_id, contact_id, tag_id) values ($1, $2, $3)', [f.tenantA, other, x]);
    // Pausa; Sara entra no grupo; ao retomar, ela vai para a fila.
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/pause`, {})).status, 200);
    await f.admin.query('insert into contact_tags (tenant_id, contact_id, tag_id) values ($1, $2, $3)', [f.tenantA, sara, grupo]);
    assert.equal((await admin.post(`/api/v1/campaigns/${c.body.id}/resume`, {})).status, 200);
    assert.equal(await drain(c.body.id), 'done');
    const rows = (await f.admin.query<{ contact_id: string; status: string; reason: string | null }>(
      'select contact_id, status, reason from campaign_recipients where campaign_id = $1', [c.body.id])).rows;
    const by = (id: string) => rows.find((r) => r.contact_id === id)!;
    assert.equal(by(other).status, 'skipped');
    assert.match(by(other).reason!, /Saiu do público/);
    assert.equal(by(sara).status, 'sent', 'entrou no público ao retomar');
    assert.equal(rows.filter((r) => r.status === 'sent').length, 2);
  });
});
