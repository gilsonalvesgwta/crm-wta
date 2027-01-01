import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { base32Decode, totpAt } from '../src/domain/totp.js';
import { DispatcherService } from '../src/crm/dispatcher.service.js';
import { Browser, createDatabase, createUser, dropDatabase, startApi, type Fixture } from './helpers.js';
import { FakeMeta } from './fakes.js';

const TOKEN = 'EAAtokenDeAnunciosDeTeste123456';
let f: Fixture;
let app: NestFastifyApplication;
let meta: FakeMeta;
let ip = 0;
let admin: Browser;
let sales: Browser;
let viewer: Browser;
let adminB: Browser;

async function login(email: string, mfa: boolean): Promise<Browser> {
  const b = new Browser(app, `10.65.0.${++ip}`);
  assert.equal((await b.login(email)).status, 200);
  if (mfa) {
    const s = await b.post('/api/v1/auth/mfa/setup');
    assert.equal((await b.post('/api/v1/auth/mfa/enable', { code: totpAt(base32Decode(s.body.secret), Date.now()) })).status, 200);
  }
  return b;
}

/** Dia (AAAA-MM-DD) no fuso de São Paulo, n dias atrás. */
const day = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() - n * 86_400_000));
/** Meio-dia de São Paulo, n dias atrás. */
const noon = (n: number, h = 12) => new Date(`${day(n)}T${String(h).padStart(2, '0')}:00:00-03:00`).toISOString();

before(async () => {
  f = await createDatabase();
  meta = new FakeMeta([TOKEN]);
  await meta.start();
  ({ app } = await startApi(f, { META_GRAPH_URL: meta.url, META_INSTAGRAM_URL: meta.url }));
  await createUser(f, 'admin@a.test', [{ tenant: f.tenantA, role: 'admin' }]);
  await createUser(f, 'vendas@a.test', [{ tenant: f.tenantA, role: 'sales' }]);
  await createUser(f, 'leitor@a.test', [{ tenant: f.tenantA, role: 'viewer' }]);
  await createUser(f, 'admin@b.test', [{ tenant: f.tenantB, role: 'admin' }]);
  admin = await login('admin@a.test', true);
  sales = await login('vendas@a.test', false);
  viewer = await login('leitor@a.test', false);
  adminB = await login('admin@b.test', true);
});

after(async () => {
  await app?.close();
  await meta?.stop();
  if (f) await dropDatabase(f);
});

test('investimento lançado à mão: criar, mudar, apagar e quem pode', async () => {
  const bad = await admin.post('/api/v1/ads/spend', { platform: 'google', firstDay: day(1), lastDay: day(3), amountCents: 100 });
  assert.equal(bad.status, 422);
  assert.equal(bad.body.errors[0].field, 'lastDay');
  const r = await admin.post('/api/v1/ads/spend', { platform: 'google', description: 'Pesquisa', firstDay: day(13), lastDay: day(7), amountCents: 70_000 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.amountCents, 70_000);
  const tmp = await admin.post('/api/v1/ads/spend', { platform: 'other', firstDay: day(2), lastDay: day(2), amountCents: 5_000 });
  const up = await admin.patch(`/api/v1/ads/spend/${tmp.body.id}`, { platform: 'tiktok', firstDay: day(2), lastDay: day(2), amountCents: 6_000 });
  assert.equal(up.body.platform, 'tiktok');
  assert.equal(up.body.amountCents, 6_000);
  assert.equal((await admin.req('DELETE', `/api/v1/ads/spend/${tmp.body.id}`)).status, 204);

  // Leitor vê, mas não lança; o comercial (só os próprios números) não vê os KPIs da empresa.
  assert.equal((await viewer.get(`/api/v1/ads/spend?from=${day(30)}&to=${day(0)}`)).body.length, 1);
  assert.equal((await viewer.post('/api/v1/ads/spend', { platform: 'meta', firstDay: day(1), lastDay: day(1), amountCents: 1 })).status, 403);
  assert.equal((await sales.get(`/api/v1/dashboard/kpis?from=${day(13)}&to=${day(0)}&step=7`)).status, 403);
  assert.equal((await adminB.get(`/api/v1/ads/spend?from=${day(30)}&to=${day(0)}`)).body.length, 0, 'outra empresa não vê');
});

test('Meta Ads: liga a conta, importa o gasto por dia e atualiza', async () => {
  meta.adSpend.set(day(3), 150);
  meta.adSpend.set(day(2), 50.5);
  meta.adSpend.set(day(200), 999); // fora dos 90 dias da primeira importação
  const wrong = await admin.post('/api/v1/ads/accounts/meta', { accountId: 'act_1234567', token: 'token-errado-com-mais-de-20' });
  assert.equal(wrong.status, 422);
  assert.equal(wrong.body.errors[0].field, 'token');
  assert.equal((await admin.post('/api/v1/ads/accounts/meta', { accountId: 'abc', token: TOKEN })).status, 422);
  const ok = await admin.post('/api/v1/ads/accounts/meta', { accountId: 'act_1234567', token: TOKEN });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.name, 'Anúncios Empresa Teste');
  assert.equal(ok.body.status, 'connected');
  assert.ok(ok.body.lastSyncAt);
  assert.equal(JSON.stringify(ok.body).includes(TOKEN), false, 'o token não volta');
  const stored = (await f.admin.query('select secret from ad_accounts where id = $1', [ok.body.id])).rows[0];
  assert.equal(stored.secret.toString('utf8').includes(TOKEN), false, 'o token fica cifrado');
  assert.equal((await admin.post('/api/v1/ads/accounts/meta', { accountId: '1234567', token: TOKEN })).status, 422, 'a mesma conta não entra duas vezes');

  let list = (await admin.get(`/api/v1/ads/spend?from=${day(300)}&to=${day(0)}`)).body as { platform: string; amountCents: number; firstDay: string; account: unknown }[];
  const imported = list.filter((s) => s.account);
  assert.deepEqual(imported.map((s) => [s.firstDay, s.amountCents]).sort(), [[day(3), 15_000], [day(2), 5_050]].sort());
  const one = imported[0] as unknown as { id: string };
  assert.equal((await admin.patch(`/api/v1/ads/spend/${one.id}`, { platform: 'meta', firstDay: day(2), lastDay: day(2), amountCents: 1 })).status, 409);

  // A Meta ajustou o gasto de um dia: a próxima importação troca o valor.
  meta.adSpend.set(day(2), 60);
  assert.equal((await admin.post(`/api/v1/ads/accounts/${ok.body.id}/sync`)).status, 200);
  list = (await admin.get(`/api/v1/ads/spend?from=${day(30)}&to=${day(0)}`)).body;
  assert.equal(list.find((s) => s.account && s.firstDay === day(2))!.amountCents, 6_000);

  // O despachante importa sozinho quando a conta vence; token inválido fica registrado.
  await f.admin.query("update ad_accounts set sync_after = now() - interval '1 minute'");
  meta.tokens.delete(TOKEN);
  await app.get(DispatcherService).runOnce();
  const acc = (await admin.get('/api/v1/ads/accounts')).body.find((a: { id: string }) => a.id === ok.body.id);
  assert.equal(acc.status, 'error');
  assert.match(acc.lastError, /token/i);
  meta.tokens.add(TOKEN);
  assert.equal((await admin.post(`/api/v1/ads/accounts/${ok.body.id}/sync`)).body.status, 'connected');

  // Painel: ao abrir, só importa se passou de 15 min; o botão força (mais de 1 min).
  assert.equal((await admin.post('/api/v1/ads/refresh', {})).body.refreshed, 0, 'acabou de importar');
  await f.admin.query("update ad_accounts set last_sync_at = now() - interval '20 minutes'");
  const r = await admin.post('/api/v1/ads/refresh', {});
  assert.equal(r.body.refreshed, 1);
  assert.equal(r.body.accounts[0].status, 'connected');
  assert.equal((await admin.post('/api/v1/ads/refresh', { force: true })).body.refreshed, 0, 'clicar de novo em seguida não pede à Meta');
  await f.admin.query("update ad_accounts set last_sync_at = now() - interval '2 minutes'");
  assert.equal((await admin.post('/api/v1/ads/refresh', { force: true })).body.refreshed, 1);
  assert.equal((await sales.post('/api/v1/ads/refresh', {})).status, 403, 'vendedor não vê os números da empresa');
});

test('KPIs por período: funil, no-show, custos, ROAS e conversão', async () => {
  const pipes = await admin.get('/api/v1/pipelines');
  const pipelineId = pipes.body[0]?.id ?? (await admin.post('/api/v1/pipelines', { name: 'Vendas' })).body.id;
  const person = async (name: string) => (await admin.post('/api/v1/contacts', { firstName: name })).body.id as string;
  const call = async (contactId: string, outcome: 'held' | 'no_show') => {
    const a = await admin.post('/api/v1/activities', { type: 'meeting', title: 'Reunião', startsAt: noon(1), contactId });
    assert.equal(a.status, 201, JSON.stringify(a.body));
    await admin.post(`/api/v1/activities/${a.body.id}/status`, { status: 'done', outcome });
  };
  const [c1, c2, c3] = [await person('Ana'), await person('Beto'), await person('Caio')];
  await call(c1, 'held');
  await call(c2, 'no_show');
  await call(c3, 'held');
  const d = await admin.post('/api/v1/deals', { pipelineId, title: 'Consórcio', contactId: c1 });
  await f.admin.query("update deals set status = 'won', closed_at = $2, value_cents = 300000 where id = $1", [d.body.id, noon(1, 15)]);

  const r = await admin.get(`/api/v1/dashboard/kpis?from=${day(13)}&to=${day(0)}&step=7`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.periods.length, 2);
  const [p1, p2] = r.body.periods;
  assert.deepEqual([p1.from, p1.to, p2.from, p2.to], [day(13), day(7), day(6), day(0)]);
  assert.equal(p1.spendCents, 70_000, 'Google: R$ 700 em 7 dias, todo na primeira semana');
  assert.equal(p2.spendCents, 21_000, 'Meta: R$ 150 + R$ 60 na segunda semana');
  assert.equal(p2.leads, 3);
  assert.equal(p2.prospected, 2);
  assert.equal(p2.scheduled, 3);
  assert.equal(p2.held, 2);
  assert.equal(p2.noShow, 1);
  assert.equal(p2.noShowRate, 1 / 3);
  assert.equal(p2.sales, 1);
  assert.equal(p2.salesOnCall, 1);
  assert.equal(p2.revenueCents, 300_000);
  assert.equal(p2.averageTicketCents, 300_000);
  assert.equal(p2.costPerLeadCents, 7_000);
  assert.equal(p2.costPerHeldCents, 10_500);
  assert.equal(p2.costPerSaleCents, 21_000);
  assert.equal(p2.onCallConversion, 0.5);
  assert.equal(p2.meetingsPerSale, 2);
  assert.equal(p2.roas, 300_000 / 21_000);
  const t = r.body.totals;
  assert.equal(t.spendCents, 91_000);
  assert.deepEqual(t.spendByPlatform.map((x: { platform: string }) => x.platform).sort(), ['google', 'meta']);
  assert.equal(t.leads, 3);

  // Planilha diária: 14 linhas; o gasto de R$ 700 vira R$ 100 por dia.
  const daily = await admin.get(`/api/v1/dashboard/kpis?from=${day(13)}&to=${day(0)}&step=1`);
  assert.equal(daily.body.periods.length, 14);
  assert.equal(daily.body.periods[0].spendCents, 10_000);
  assert.equal(daily.body.periods.at(-2).held, 2);

  // A cada 3 dias: o último período fica mais curto.
  const three = await admin.get(`/api/v1/dashboard/kpis?from=${day(13)}&to=${day(0)}&step=3`);
  assert.equal(three.body.periods.length, 5);
  assert.equal(three.body.periods.at(-1).days, 2);

  // Outra empresa não vê nada; período inválido é recusado.
  const other = await adminB.get(`/api/v1/dashboard/kpis?from=${day(13)}&to=${day(0)}&step=7`);
  assert.equal(other.body.totals.leads, 0);
  assert.equal(other.body.totals.spendCents, 0);
  assert.equal((await admin.get(`/api/v1/dashboard/kpis?from=${day(0)}&to=${day(3)}&step=7`)).status, 422);
});

test('KPIs fiéis: um painel por funil, conferência e tirar da conta', async () => {
  const q = `from=${day(13)}&to=${day(0)}&step=7`;
  const traffic = (await admin.post('/api/v1/tags', { name: 'Lead anúncio' })).body;
  const prosp = (await admin.post('/api/v1/tags', { name: 'Prospecção' })).body;
  const contacts = (await admin.get('/api/v1/contacts?q=&limit=50')).body.items as { id: string; name: string }[];
  const by = (n: string) => contacts.find((c) => c.name.startsWith(n))!;
  const [ana, beto, caio] = [by('Ana'), by('Beto'), by('Caio')];
  assert.equal((await admin.patch(`/api/v1/contacts/${ana.id}`, { tagIds: [traffic.id] })).status, 200);
  assert.equal((await admin.patch(`/api/v1/contacts/${beto.id}`, { tagIds: [traffic.id] })).status, 200);
  assert.equal((await admin.patch(`/api/v1/contacts/${caio.id}`, { tagIds: [prosp.id] })).status, 200);

  // Sem funil: a empresa toda, com o aviso na tela.
  let r = await admin.get(`/api/v1/dashboard/kpis?${q}`);
  assert.equal(r.body.leadRule, 'new-contacts');
  assert.equal(r.body.funnel, null);

  // Só quem gerencia relatórios cria funis; nome e etiqueta são obrigatórios.
  assert.equal((await viewer.post('/api/v1/dashboard/kpis/funnels', { name: 'X', tagIds: [traffic.id] })).status, 403);
  assert.equal((await admin.post('/api/v1/dashboard/kpis/funnels', { name: 'Sem etiqueta', tagIds: [] })).status, 422);
  const paid = (await admin.post('/api/v1/dashboard/kpis/funnels', { name: 'Tráfego pago', tagIds: [traffic.id], receivesAdSpend: true })).body;
  const active = (await admin.post('/api/v1/dashboard/kpis/funnels', { name: 'Prospecção ativa', tagIds: [prosp.id], manualProspecting: true })).body;
  assert.equal((await admin.post('/api/v1/dashboard/kpis/funnels', { name: 'tráfego PAGO', tagIds: [prosp.id] })).status, 422, 'nome repetido');

  // Tráfego pago (o primeiro, por receber o investimento): só os leads da etiqueta dele.
  r = await admin.get(`/api/v1/dashboard/kpis?${q}`);
  assert.equal(r.body.funnel.id, paid.id);
  assert.deepEqual(r.body.funnels.map((x: { name: string }) => x.name), ['Tráfego pago', 'Prospecção ativa']);
  let t = r.body.totals;
  assert.deepEqual([t.leads, t.scheduled, t.held, t.noShow, t.sales, t.revenueCents], [2, 2, 1, 1, 1, 300_000], 'Ana e Beto; a reunião do Caio não entra');
  assert.equal(t.spendCents, 91_000, 'o investimento é do tráfego pago');
  assert.equal(t.costPerHeldCents, 91_000);

  // Prospecção ativa: o Caio, sem investimento, e a prospecção lançada pelo vendedor.
  r = await admin.get(`/api/v1/dashboard/kpis?${q}&funnelId=${active.id}`);
  t = r.body.totals;
  assert.deepEqual([t.leads, t.scheduled, t.held, t.noShow, t.sales, t.spendCents], [1, 1, 1, 0, 0, 0]);
  assert.equal(t.prospected, 1);
  const mine = await sales.get('/api/v1/dashboard/kpis/prospecting/mine');
  assert.deepEqual(mine.body.funnels.map((x: { name: string }) => x.name), ['Prospecção ativa'], 'só funis com prospecção lançada à mão');
  assert.equal((await sales.req('PUT', '/api/v1/dashboard/kpis/prospecting', { funnelId: active.id, day: day(0), count: 40 })).status, 200);
  assert.equal((await sales.req('PUT', '/api/v1/dashboard/kpis/prospecting', { funnelId: active.id, day: day(1), count: 25 })).status, 200);
  assert.equal((await sales.req('PUT', '/api/v1/dashboard/kpis/prospecting', { funnelId: active.id, day: day(0), count: 45 })).status, 200, 'corrigir o dia troca o número');
  assert.equal((await sales.req('PUT', '/api/v1/dashboard/kpis/prospecting', { funnelId: active.id, day: day(10), count: 5 })).status, 422, 'vendedor: até 7 dias para trás');
  assert.equal((await sales.req('PUT', '/api/v1/dashboard/kpis/prospecting', { funnelId: paid.id, day: day(0), count: 5 })).status, 422, 'funil sem prospecção manual');
  const adminMember = (await f.admin.query("select m.id from memberships m join users u on u.id = m.user_id where u.email = 'admin@a.test'")).rows[0].id;
  assert.equal((await sales.req('PUT', '/api/v1/dashboard/kpis/prospecting', { funnelId: active.id, day: day(0), count: 1, membershipId: adminMember })).status, 403, 'não lança pelo outro');
  assert.equal((await admin.req('PUT', '/api/v1/dashboard/kpis/prospecting', { funnelId: active.id, day: day(10), count: 10 })).status, 200, 'o gestor lança qualquer dia');
  assert.deepEqual((await sales.get('/api/v1/dashboard/kpis/prospecting/mine')).body.funnels[0].entries.map((e: { count: number }) => e.count).sort(), [25, 45]);
  r = await admin.get(`/api/v1/dashboard/kpis?${q}&funnelId=${active.id}`);
  assert.equal(r.body.totals.prospected, 1 + 45 + 25 + 10);
  assert.equal(r.body.totals.prospectedManual, 80);
  const pd = await admin.get(`/api/v1/dashboard/kpis/details?from=${day(13)}&to=${day(0)}&metric=prospected&funnelId=${active.id}`);
  assert.deepEqual(pd.body.items.map((i: { title: string }) => i.title), ['Caio']);
  assert.equal(pd.body.manual.reduce((s: number, m: { count: number }) => s + m.count, 0), 80);
  // E nada disso entra no tráfego pago.
  assert.equal((await admin.get(`/api/v1/dashboard/kpis?${q}`)).body.totals.prospectedManual, 0);

  // Editar o contato não muda a data em que ele virou lead.
  const before = (await f.admin.query('select created_at from contact_tags where contact_id = $1', [ana.id])).rows[0].created_at;
  await admin.patch(`/api/v1/contacts/${ana.id}`, { jobTitle: 'Gerente', tagIds: [traffic.id] });
  assert.deepEqual((await f.admin.query('select created_at from contact_tags where contact_id = $1', [ana.id])).rows[0].created_at, before);

  // Conferência: a lista bate com o número do funil.
  const leads = await admin.get(`/api/v1/dashboard/kpis/details?from=${day(13)}&to=${day(0)}&metric=leads`);
  assert.deepEqual(leads.body.items.map((i: { title: string }) => i.title).sort(), ['Ana', 'Beto']);
  const salesList = await admin.get(`/api/v1/dashboard/kpis/details?from=${day(13)}&to=${day(0)}&metric=sales`);
  assert.equal(salesList.body.items.length, 1);
  assert.equal(salesList.body.items[0].valueCents, 300_000);
  const held = await admin.get(`/api/v1/dashboard/kpis/details?from=${day(13)}&to=${day(0)}&metric=held`);
  assert.equal(held.body.items.length, 1);

  // Tirar da conta: o contato sai dos leads; o negócio sai das vendas e do ticket.
  assert.equal((await viewer.post('/api/v1/dashboard/kpis/exclusions', { kind: 'contact', id: beto.id, excluded: true })).status, 403);
  assert.equal((await admin.post('/api/v1/dashboard/kpis/exclusions', { kind: 'contact', id: beto.id, excluded: true })).status, 204);
  assert.equal((await admin.post('/api/v1/dashboard/kpis/exclusions', { kind: 'deal', id: salesList.body.items[0].id, excluded: true })).status, 204);
  r = await admin.get(`/api/v1/dashboard/kpis?${q}`);
  assert.equal(r.body.totals.leads, 1);
  assert.equal(r.body.totals.sales, 0);
  assert.equal(r.body.totals.averageTicketCents, null);
  const again = await admin.get(`/api/v1/dashboard/kpis/details?from=${day(13)}&to=${day(0)}&metric=leads`);
  assert.deepEqual(again.body.items.map((i: { title: string; excluded: boolean }) => [i.title, i.excluded]), [['Ana', false], ['Beto', true]], 'o tirado aparece marcado, para voltar');
  assert.equal((await admin.post('/api/v1/dashboard/kpis/exclusions', { kind: 'activity', id: held.body.items[0].id, excluded: true })).status, 204);
  assert.equal((await admin.get(`/api/v1/dashboard/kpis?${q}`)).body.totals.held, 0);
  await admin.post('/api/v1/dashboard/kpis/exclusions', { kind: 'contact', id: beto.id, excluded: false });
  await admin.post('/api/v1/dashboard/kpis/exclusions', { kind: 'deal', id: salesList.body.items[0].id, excluded: false });
  await admin.post('/api/v1/dashboard/kpis/exclusions', { kind: 'activity', id: held.body.items[0].id, excluded: false });
  r = await admin.get(`/api/v1/dashboard/kpis?${q}`);
  assert.deepEqual([r.body.totals.leads, r.body.totals.sales, r.body.totals.held], [2, 1, 1]);

  // Só um funil recebe o investimento: marcar outro tira do primeiro.
  const moved = await admin.patch(`/api/v1/dashboard/kpis/funnels/${active.id}`, { name: 'Prospecção ativa', tagIds: [prosp.id], manualProspecting: true, receivesAdSpend: true });
  assert.equal(moved.body.receivesAdSpend, true);
  assert.equal((await admin.get(`/api/v1/dashboard/kpis?${q}&funnelId=${paid.id}`)).body.totals.spendCents, 0);
  await admin.patch(`/api/v1/dashboard/kpis/funnels/${paid.id}`, { name: 'Tráfego pago', tagIds: [traffic.id], receivesAdSpend: true });
  assert.equal((await admin.get(`/api/v1/dashboard/kpis?${q}&funnelId=${active.id}`)).body.totals.spendCents, 0);

  // Funil de outra empresa não existe aqui; apagar o funil não apaga contatos.
  assert.equal((await adminB.get('/api/v1/dashboard/kpis/funnels')).body.length, 0);
  assert.equal((await adminB.get(`/api/v1/dashboard/kpis?${q}&funnelId=${paid.id}`)).status, 404);
  assert.equal((await admin.req('DELETE', `/api/v1/dashboard/kpis/funnels/${active.id}`)).status, 204);
  assert.equal((await admin.get(`/api/v1/contacts/${caio.id}`)).status, 200);
  assert.equal((await f.admin.query('select count(*)::int as n from kpi_prospecting where funnel_id = $1', [active.id])).rows[0].n, 0);
});

test('desligar a conta da Meta tira o gasto importado', async () => {
  const acc = (await admin.get('/api/v1/ads/accounts')).body[0];
  assert.equal((await admin.req('DELETE', `/api/v1/ads/accounts/${acc.id}`)).status, 204);
  const list = (await admin.get(`/api/v1/ads/spend?from=${day(30)}&to=${day(0)}`)).body as { account: unknown }[];
  assert.equal(list.filter((s) => s.account).length, 0);
  assert.equal(list.length, 1, 'o lançamento manual fica');
});

test('KPIs por anúncio: investimento da Meta, leads pelo ad_id ou pelo nome e custos', async () => {
  const row = (d: number, adId: string, name: string, spend: string, clicks: string) => ({
    date_start: day(d), ad_id: adId, ad_name: name, adset_id: '2302', adset_name: 'Público aberto', campaign_id: '2301', campaign_name: 'Dezembro',
    spend, impressions: '5000', inline_link_clicks: clicks,
  });
  meta.adRows.push(row(2, '120200000111', 'P2-A', '100.00', '120'), row(1, '120200000111', 'P2-A', '50.00', '80'), row(1, '120200000222', 'P3-B', '30.00', '40'));
  meta.adRows.push(row(150, '120200000111', 'P2-A', '999.00', '1')); // fora dos 90 dias
  const acc = await admin.post('/api/v1/ads/accounts/meta', { accountId: 'act_7654321', token: TOKEN });
  assert.equal(acc.status, 201, JSON.stringify(acc.body));
  const stored = (await f.admin.query<{ n: number }>('select count(*)::int as n from ad_insights where ad_account_id = $1', [acc.body.id])).rows[0]!.n;
  assert.equal(stored, 3, 'só os últimos 90 dias');

  const c1 = await admin.post('/api/v1/contacts', { firstName: 'Ana Anúncio', touch: { source: 'facebook', content: 'P2-A', clickIds: { ad_id: '120200000111' } } });
  assert.equal(c1.status, 201, JSON.stringify(c1.body));
  assert.equal((await admin.post('/api/v1/contacts', { firstName: 'Beto Nome', touch: { source: 'facebook', content: 'P3-B' } })).status, 201);
  assert.equal((await admin.post('/api/v1/contacts', { firstName: 'Caio Sem Anúncio', touch: { source: 'google' } })).status, 201);

  assert.equal((await sales.get(`/api/v1/ads/by-ad?from=${day(10)}&to=${day(0)}`)).status, 403);
  const r = await admin.get(`/api/v1/ads/by-ad?from=${day(10)}&to=${day(0)}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.accounts, 1);
  const p2 = r.body.items.find((x: { adId: string }) => x.adId === '120200000111');
  assert.equal(p2.spendCents, 15_000);
  assert.equal(p2.clicks, 200);
  assert.equal(p2.adName, 'P2-A');
  assert.equal(p2.campaignName, 'Dezembro');
  assert.equal(p2.leads, 1, 'lead pelo ad_id');
  const p3 = r.body.items.find((x: { adId: string }) => x.adId === '120200000222');
  assert.equal(p3.spendCents, 3_000);
  assert.equal(p3.leads, 1, 'lead pelo nome do anúncio (utm_content)');
  assert.equal(r.body.items.length, 2);
  const only1 = (await admin.get(`/api/v1/ads/by-ad?from=${day(1)}&to=${day(1)}`)).body.items.find((x: { adId: string }) => x.adId === '120200000111');
  assert.equal(only1.spendCents, 5_000, 'só o dia escolhido');
});

test('Funil de campanhas: números da Meta + vendas pela UTM e pelo WhatsApp, order bump no anúncio do pedido', async () => {
  // Anúncios com as ações que a Meta conta (visualização da página, checkout, compra, conversa).
  const act = (pairs: [string, string][]) => pairs.map(([action_type, value]) => ({ action_type, value }));
  meta.adRows.length = 0;
  meta.adRows.push(
    { date_start: day(1), ad_id: '130000000001', ad_name: 'Criativo Vídeo 1', adset_id: '130000000010', adset_name: 'Conjunto 8', campaign_id: '130000000100',
      campaign_name: 'Campanha 5', objective: 'OUTCOME_SALES', spend: '200.00', impressions: '10000', inline_link_clicks: '300',
      actions: act([['landing_page_view', '250'], ['omni_initiated_checkout', '40'], ['initiate_checkout', '40'], ['omni_purchase', '6'], ['purchase', '6']]),
      action_values: act([['omni_purchase', '582.00']]) },
    { date_start: day(1), ad_id: '130000000002', ad_name: 'Criativo WhatsApp', adset_id: '130000000020', adset_name: 'Conjunto Conversas', campaign_id: '130000000200',
      campaign_name: 'Vendas WhatsApp', objective: 'OUTCOME_ENGAGEMENT', spend: '100.00', impressions: '8000', inline_link_clicks: '90',
      actions: act([['onsite_conversion.messaging_conversation_started_7d', '30']]) },
  );
  const acc = await admin.post('/api/v1/ads/accounts/meta', { accountId: 'act_5550001', token: TOKEN });
  assert.equal(acc.status, 201, JSON.stringify(acc.body));

  const hook = (await f.admin.query<{ id: string }>(`insert into sales_webhooks (tenant_id) values ($1) returning id`, [f.tenantA])).rows[0]!.id;
  const contact = async (name: string) => (await admin.post('/api/v1/contacts', { firstName: name })).body.id as string;
  const zap = await contact('Zeca Zap');
  const ch = (await f.admin.query<{ id: string }>(`insert into channel_accounts (tenant_id, kind, name) values ($1, 'email_smtp', 'canal teste') returning id`, [f.tenantA])).rows[0]!.id;
  await f.admin.query(`insert into whatsapp_ad_clicks (tenant_id, channel_account_id, contact_id, ctwa_clid, source_id, source_type, clicked_at)
                       values ($1, $2, $3, 'clid-funil', '130000000002', 'ad', $4)`, [f.tenantA, ch, zap, noon(2)]);
  const sale = (fp: string, saleId: string, product: string, cents: number, email: string, when: string, extra: Record<string, unknown> = {}) => f.admin.query(
    `insert into sales_events (tenant_id, webhook_id, fingerprint, kind, event_type, status, product_id, product_name, sale_id, amount_cents, customer_email,
                               contact_id, received_at, utm_source, utm_campaign, utm_content, utm_medium)
     values ($1, $2, $3, $4, 'sale', $5, $6, 'Produto', $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
    [f.tenantA, hook, fp, extra.kind ?? 'greenn.paid', extra.status ?? 'paid', product, saleId, cents, email, extra.contact ?? null, when,
      extra.source ?? null, extra.campaign ?? null, extra.content ?? null, extra.medium ?? null]);
  // Página: UTM no padrão da Meta (nome|id); o order bump do mesmo pedido, sem UTM, fica no mesmo anúncio.
  await sale('fn-1', '9101', '777', 9700, 'ana@f.test', noon(1, 10), { source: 'FB', campaign: 'Campanha 5|130000000100', content: 'Criativo Vídeo 1|130000000001' });
  await sale('fn-2', '9102', '888', 2700, 'ana@f.test', noon(1, 10).replace(':00:00', ':05:00'));
  // UTM só com nomes; depois reembolsada.
  await sale('fn-3', '9103', '777', 9700, 'bia@f.test', noon(1, 14), { campaign: 'Campanha 5', medium: 'Conjunto 8', content: 'Criativo Vídeo 1' });
  await sale('fn-4', '9103', '777', 9700, 'bia@f.test', noon(0, 9), { kind: 'greenn.refunded', status: 'refunded' });
  // WhatsApp: sem UTM, quem comprou clicou no anúncio de conversa.
  await sale('fn-5', '9104', '777', 9700, 'zeca@f.test', noon(1, 16), { contact: zap });
  // Sem origem.
  await sale('fn-6', '9105', '777', 9700, 'caio@f.test', noon(1, 18));
  await f.admin.query(`insert into sales_products (tenant_id, product_id, role) values ($1, '888', 'order_bump') on conflict (tenant_id, product_id) do update set role = 'order_bump'`, [f.tenantA]);

  assert.equal((await sales.get(`/api/v1/funnel?from=${day(3)}&to=${day(0)}`)).status, 403);
  const r = await admin.get(`/api/v1/funnel?from=${day(3)}&to=${day(0)}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const c5 = r.body.rows.find((x: { id: string }) => x.id === '130000000100');
  assert.equal(c5.name, 'Campanha 5');
  assert.equal(c5.objective, 'OUTCOME_SALES');
  assert.deepEqual([c5.spendCents, c5.impressions, c5.clicks, c5.landingPageViews, c5.checkouts, c5.metaPurchases, c5.metaPurchaseCents],
    [20000, 10000, 300, 250, 40, 6, 58200], 'omni_ não soma duas vezes');
  assert.deepEqual([c5.sales, c5.bumps, c5.revenueCents, c5.refundedCents], [2, 1, 22100, 9700], 'UTM com id e com nomes; bump herdado');
  const wa = r.body.rows.find((x: { id: string }) => x.id === '130000000200');
  assert.deepEqual([wa.conversations, wa.sales, wa.revenueCents, wa.crmLeads], [30, 1, 9700, 1], 'venda pelo clique no anúncio de WhatsApp');
  assert.deepEqual([r.body.unattributed.sales, r.body.unattributed.byOrigin.page], [1, 1]);
  assert.equal(r.body.totals.spendCents, r.body.rows.reduce((n: number, x: { spendCents: number }) => n + x.spendCents, 0));

  // Nível anúncio, filtrando a campanha.
  const ads = await admin.get(`/api/v1/funnel?from=${day(3)}&to=${day(0)}&level=ad&campaignId=130000000100`);
  assert.deepEqual(ads.body.rows.map((x: { id: string }) => x.id), ['130000000001']);
  assert.equal(ads.body.rows[0].name, 'Criativo Vídeo 1');
  assert.equal(ads.body.rows[0].adsetName, 'Conjunto 8');
  assert.equal(ads.body.options.campaigns.length >= 2, true);
});

test('Imobiliária: escolher o nicho cria funil e campos uma vez; painel com leads por anúncio, visitas, propostas e VGV', async () => {
  const on = await admin.req('PATCH', '/api/v1/tenant', { niche: 'imobiliaria' });
  assert.equal(on.status, 200, JSON.stringify(on.body));
  assert.deepEqual(on.body.setup, { pipelineCreated: true, fieldsCreated: 5 });
  const again = await admin.req('PATCH', '/api/v1/tenant', { niche: 'imobiliaria' });
  assert.deepEqual(again.body.setup, { pipelineCreated: false, fieldsCreated: 0 }, 'não duplica');
  assert.equal((await admin.get('/api/v1/auth/me')).body.niche, 'imobiliaria');
  const pipe = (await admin.get('/api/v1/pipelines')).body.find((x: { name: string }) => x.name === 'Imobiliária');
  assert.deepEqual(pipe.stages.map((s: { name: string }) => s.name), ['Novo lead', 'Em atendimento', 'Visita agendada', 'Visita feita', 'Proposta', 'Fechado', 'Perdido']);
  const st = Object.fromEntries(pipe.stages.map((s: { name: string; id: string }) => [s.name, s.id])) as Record<string, string>;

  // Lead do anúncio (WhatsApp) que visitou, fez proposta e comprou; outro só agendou visita.
  meta.adRows.length = 0;
  meta.adRows.push({ date_start: day(1), ad_id: '140000000001', ad_name: 'Apê 2 quartos Centro', adset_id: '140000000010', adset_name: 'Centro 25-45',
    campaign_id: '140000000100', campaign_name: 'Lançamento Centro', objective: 'OUTCOME_ENGAGEMENT', spend: '300.00', impressions: '9000', inline_link_clicks: '200',
    actions: [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '40' }] });
  assert.equal((await admin.post('/api/v1/ads/accounts/meta', { accountId: 'act_5550002', token: TOKEN })).status, 201);
  const lead = async (name: string) => (await admin.post('/api/v1/contacts', { firstName: name, touch: { source: 'facebook', content: 'Apê 2 quartos Centro', clickIds: { ad_id: '140000000001' } } })).body.id as string;
  const marta = await lead('Marta Compradora');
  const joao = await lead('João Visita');
  const d1 = (await admin.post('/api/v1/deals', { pipelineId: pipe.id, title: 'Apê Centro', contactId: marta, valueCents: 45_000_000, custom: { negocio_imovel: 'compra', bairro: 'Centro' } })).body.id as string;
  for (const s of ['Visita agendada', 'Visita feita', 'Proposta', 'Fechado']) assert.equal((await admin.post(`/api/v1/deals/${d1}/move`, { stageId: st[s] })).status, 200, s);
  const d2 = (await admin.post('/api/v1/deals', { pipelineId: pipe.id, title: 'Visita João', contactId: joao })).body.id as string;
  assert.equal((await admin.post(`/api/v1/deals/${d2}/move`, { stageId: st['Visita agendada'] })).status, 200);

  assert.equal((await sales.get(`/api/v1/realestate-metrics?from=${day(3)}&to=${day(0)}`)).status, 403);
  const r = await admin.get(`/api/v1/realestate-metrics?from=${day(3)}&to=${day(0)}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.pipeline.name, 'Imobiliária');
  const t = r.body.totals;
  assert.deepEqual([t.scheduled, t.visited, t.proposals, t.sales, t.rents, t.vgvCents], [2, 1, 1, 1, 0, 45_000_000]);
  assert.equal(t.leads >= 2, true);
  const ad = r.body.ads.find((x: { adId: string }) => x.adId === '140000000001');
  assert.deepEqual([ad.adName, ad.campaignName, ad.spendCents, ad.leads, ad.scheduled, ad.proposals, ad.won, ad.vgvCents],
    ['Apê 2 quartos Centro', 'Lançamento Centro', 30_000, 2, 2, 1, 1, 45_000_000]);
  await admin.req('PATCH', '/api/v1/tenant', { niche: 'consorcio' });
});

test('Painel do cliente: impostos e taxas no lucro, público da Meta, blocos escondidos no link, link desligável', async () => {
  meta.audienceRows.length = 0;
  meta.audienceRows.push(
    { date_start: day(1), age: '25-34', spend: '60.00', impressions: '3000', inline_link_clicks: '90', actions: [{ action_type: 'purchase', value: '3' }] },
    { date_start: day(1), age: '35-44', spend: '40.00', impressions: '2000', inline_link_clicks: '40', actions: [{ action_type: 'purchase', value: '1' }] },
    { date_start: day(1), gender: 'female', spend: '70.00', impressions: '3500', inline_link_clicks: '100' },
    { date_start: day(1), gender: 'male', spend: '30.00', impressions: '1500', inline_link_clicks: '30' },
  );
  assert.equal((await admin.post('/api/v1/ads/accounts/meta', { accountId: 'act_5550003', token: TOKEN })).status, 201);

  const q = `from=${day(3)}&to=${day(0)}`;
  const s0 = await admin.get('/api/v1/client-report/settings');
  assert.equal(s0.status, 200, JSON.stringify(s0.body));
  assert.deepEqual([s0.body.shared, s0.body.blocks.audience, s0.body.taxPercent], [false, true, 0]);
  assert.deepEqual([s0.body.blocks.finance, s0.body.funnels], [false, ['leads', 'whatsapp']], 'quem capta leads começa sem faturamento e com cadastro + WhatsApp');
  assert.equal((await sales.req('PUT', '/api/v1/client-report/settings', { taxPercent: 10 })).status, 403);
  assert.equal((await admin.req('PUT', '/api/v1/client-report/settings', { taxPercent: 150 })).status, 422);
  const saved = await admin.req('PUT', '/api/v1/client-report/settings', { title: 'Louvor Fácil — Resultados', taxPercent: 10, feePercent: 5, feeFixedCents: 100, blocks: { audience: false, finance: true }, funnels: ['sales', 'leads'] });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));

  const r = await admin.get(`/api/v1/client-report?${q}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.brand.primary, /^#[0-9a-fA-F]{6}$/, 'painel na cor da marca');
  const fin = r.body.finance.now;
  assert.equal(fin.taxCents, Math.round(fin.grossCents * 0.10));
  assert.equal(saved.body.feeFixedCents ?? (await admin.get('/api/v1/client-report/settings')).body.feeFixedCents, 100);
  assert.ok(fin.sales > 0 && fin.feeCount > 0 && fin.feeCount <= fin.sales, 'taxa fixa por pagamento: bumps do mesmo checkout contam 1');
  assert.equal(fin.feeCents, Math.round(fin.grossCents * 0.05) + 100 * fin.feeCount, '4,99% + R$ 1,00 por pagamento');
  assert.equal(r.body.finance.feeFixedCents, 100);
  assert.equal((await admin.req('PUT', '/api/v1/client-report/settings', { feeFixedCents: -1 })).status, 422);
  assert.equal((await admin.req('PUT', '/api/v1/client-report/settings', { feeFixedPer: 'sale' })).status, 200);
  const perSale = (await admin.get(`/api/v1/client-report?${q}`)).body.finance.now;
  assert.equal(perSale.feeCount, perSale.sales, 'por produto vendido: cada venda conta');
  assert.equal(perSale.feeCents, Math.round(perSale.grossCents * 0.05) + 100 * perSale.sales);
  assert.equal((await admin.req('PUT', '/api/v1/client-report/settings', { feeFixedPer: 'payment' })).status, 200);
  assert.equal(fin.profitCents, fin.netCents - fin.spendCents - fin.taxCents - fin.feeCents);
  assert.ok(r.body.audience, 'no CRM o gestor vê todos os blocos');
  const age = Object.fromEntries(r.body.audience.age.map((x: { value: string; purchases: number }) => [x.value, x.purchases]));
  assert.deepEqual([age['25-34'], age['35-44']], [3, 1]);
  assert.deepEqual(r.body.audience.gender.map((x: { value: string }) => x.value), ['female', 'male']);
  assert.equal(r.body.title, 'Louvor Fácil — Resultados');
  assert.ok(Array.isArray(r.body.campaigns.rows) && Array.isArray(r.body.daily));
  assert.deepEqual(r.body.funnel.show, ['sales', 'leads']);
  assert.ok(r.body.funnel.now.sales && r.body.funnel.now.whatsapp && typeof r.body.funnel.now.newContacts === 'number');
  assert.equal(r.body.campaigns.totals.sales, r.body.campaigns.rows.reduce((n: number, x: { sales: number }) => n + x.sales, 0) + r.body.campaigns.unattributed.sales, 'campanhas + sem origem = total');

  const anon = new Browser(app, '10.62.9.77');
  const on = await admin.req('POST', '/api/v1/client-report/share', { enabled: true });
  assert.equal(on.status, 200);
  const token = on.body.token as string;
  assert.match(token, /^[A-Za-z0-9_-]{20,64}$/);
  assert.equal((await admin.get('/api/v1/client-report/settings')).body.token, token, 'o gestor copia o link de novo depois');
  const pub = await anon.req('GET', `/api/v1/public/client-report/${token}?${q}`);
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  assert.equal(pub.body.audience, null, 'bloco desligado não vai para o cliente');
  assert.equal(pub.body.finance.now.profitCents, fin.profitCents);
  assert.equal((await anon.req('GET', `/api/v1/public/client-report/${token.slice(0, -2)}xx?${q}`)).status, 404);

  // Novo link: o anterior para de abrir. Desligar: nenhum abre.
  const again = await admin.req('POST', '/api/v1/client-report/share', { enabled: true });
  assert.notEqual(again.body.token, token);
  assert.equal((await anon.req('GET', `/api/v1/public/client-report/${token}?${q}`)).status, 404);
  await admin.req('POST', '/api/v1/client-report/share', { enabled: false });
  assert.equal((await anon.req('GET', `/api/v1/public/client-report/${again.body.token}?${q}`)).status, 404);
});

test('Importar a planilha da Greenn: confere antes, entra nos números, não repete e não duplica o que veio pelo webhook', async () => {
  const head = '"Código da venda",Data,"Nome do cliente","Email do cliente","Método de pagamento","Valor Bruto",Telefone,"Nome do produto","Código do Produto","Status da venda","Data de pagamento","Data de reembolso"';
  const d = (n: number) => { const [y, m, dd] = day(n).split('-'); return `${dd}/${m}/${y}`; };
  // A venda 9101 já chegou pelo webhook (teste do funil): não entra de novo.
  const csv = [head,
    `9101,"${d(1)} 10:00:00","Ana",ana@f.test,PIX,97,,"Produto",777,paid,"${d(1)} 10:00:30",`,
    `880001,"${d(2)} 09:00:00","Planilha Um",um@planilha.test,PIX,47,+5511955550001,"Produto",777,paid,"${d(2)} 09:01:00",`,
    `880002,"${d(2)} 09:00:00","Planilha Um",um@planilha.test,PIX,19,+5511955550001,"Bump",888,paid,"${d(2)} 09:01:00",`,
    `880003,"${d(3)} 11:00:00","Planilha Dois",dois@planilha.test,CREDIT_CARD,47,,"Produto",777,refunded,"${d(3)} 11:00:10","${d(2)} 12:00:00"`,
  ].join('\n');
  const metricsUrl = `/api/v1/sales-metrics?from=${encodeURIComponent(new Date(Date.now() - 6 * 86_400_000).toISOString())}&to=${encodeURIComponent(new Date(Date.now() + 86_400_000).toISOString())}`;
  assert.equal((await sales.post('/api/v1/greenn-sales/import', { csv, dryRun: true })).status, 403);
  const before = (await admin.get(metricsUrl)).body;
  const dry = await admin.post('/api/v1/greenn-sales/import', { csv, dryRun: true });
  assert.equal(dry.status, 200, JSON.stringify(dry.body));
  assert.deepEqual([dry.body.lines, dry.body.newPaid, dry.body.newRefunds, dry.body.skipped, dry.body.imported], [4, 3, 1, 1, 0]);
  assert.equal(dry.body.newPaidCents, 4700 + 1900 + 4700);
  assert.equal((await admin.get(metricsUrl)).body.kpis.sales, before.kpis.sales, 'conferir não grava');

  const run = await admin.post('/api/v1/greenn-sales/import', { csv, dryRun: false });
  assert.equal(run.status, 200, JSON.stringify(run.body));
  assert.equal(run.body.imported, 4);
  const after = (await admin.get(metricsUrl)).body;
  assert.equal(after.kpis.grossCents - before.kpis.grossCents, 4700 + 1900 + 4700);
  assert.equal(after.kpis.refundedCents - before.kpis.refundedCents, 4700);
  const again = await admin.post('/api/v1/greenn-sales/import', { csv, dryRun: false });
  assert.deepEqual([again.body.imported, again.body.newEvents], [0, 0], 'a mesma planilha duas vezes não duplica');
  const contacts = (await f.admin.query(`select count(*)::int as n from contact_emails where email like '%@planilha.test'`)).rows[0]!.n;
  assert.equal(contacts, 0, 'não cria contato');
});

test('Compras por produto: contatos criados da planilha, ficha de compras e público "comprou X e não comprou Y"', async () => {
  const head = '"Código da venda",Data,"Nome do cliente","Email do cliente","Método de pagamento","Valor Bruto",Telefone,"Nome do produto","Código do Produto","Status da venda","Data de pagamento","Data de reembolso"';
  const d = (n: number) => { const [y, m, dd] = day(n).split('-'); return `${dd}/${m}/${y}`; };
  const csv = [head,
    `770001,"${d(2)} 09:00:00","Compra Só Principal",so.principal@compras.test,PIX,47,+5511955560001,"Principal",210565,paid,"${d(2)} 09:01:00",`,
    `770002,"${d(2)} 10:00:00","Compra Com Bump",com.bump@compras.test,PIX,47,+5511955560002,"Principal",210565,paid,"${d(2)} 10:01:00",`,
    `770003,"${d(2)} 10:00:00","Compra Com Bump",com.bump@compras.test,PIX,19,+5511955560002,"Bump Um",210817,paid,"${d(2)} 10:01:00",`,
    `770004,"${d(3)} 10:00:00","Compra Reembolsada",reembolso@compras.test,PIX,47,+5511955560003,"Principal",210565,refunded,"${d(3)} 10:01:00","${d(2)} 08:00:00"`,
  ].join('\n');
  const dry = await admin.post('/api/v1/greenn-sales/import', { csv, dryRun: true });
  assert.equal(dry.body.buyersWithoutContact, 3);
  const run = await admin.post('/api/v1/greenn-sales/import', { csv, dryRun: false, createContacts: true });
  assert.equal(run.status, 200, JSON.stringify(run.body));
  assert.equal(run.body.contactsCreated, 3);
  assert.equal((await admin.post('/api/v1/greenn-sales/import', { csv, dryRun: false, createContacts: true })).body.contactsCreated, 0, 'não cria duas vezes');
  const runs = (await f.admin.query(`select count(*)::int as n from timeline_entries where kind = 'contact.created' and contact_id in (select contact_id from contact_emails where email like '%@compras.test')`)).rows[0]!.n;
  assert.equal(runs, 0, 'contato criado pela planilha não dispara "contato novo"');

  const products = (await admin.get('/api/v1/purchases/products')).body.items as { id: string; name: string }[];
  assert.ok(products.some((p) => p.id === '210565') && products.some((p) => p.id === '210817'));
  const idOf = async (email: string) => (await f.admin.query<{ id: string }>('select contact_id as id from contact_emails where email = $1', [email])).rows[0]!.id;
  const bump = await idOf('com.bump@compras.test');
  const mine = (await admin.get(`/api/v1/contacts/${bump}/purchases`)).body.items as { productId: string; refunded: boolean }[];
  assert.deepEqual(mine.map((x) => x.productId).sort(), ['210565', '210817']);
  const ref = (await admin.get(`/api/v1/contacts/${await idOf('reembolso@compras.test')}/purchases`)).body.items as { refunded: boolean }[];
  assert.deepEqual(ref.map((x) => x.refunded), [true]);

  // Público: comprou o principal e ainda não comprou o bump → só quem comprou só o principal (reembolsado não conta).
  const prev = await admin.post('/api/v1/campaigns/preview', { channel: 'whatsapp', audience: { bought: ['210565'], notBought: ['210817'], contactIds: [await idOf('so.principal@compras.test'), bump, await idOf('reembolso@compras.test')] } });
  assert.equal(prev.status, 200, JSON.stringify(prev.body));
  assert.deepEqual(prev.body.sample, ['Compra Só Principal']);
  const all = await admin.post('/api/v1/campaigns/preview', { channel: 'whatsapp', audience: { bought: ['210565', '210817'], boughtMode: 'all' } });
  assert.deepEqual(all.body.sample, ['Compra Com Bump']);
});

test('Público "foi ao checkout e não pagou" + "nunca comprou nada"', async () => {
  const hook = (await f.admin.query<{ id: string }>(`select id from sales_webhooks where tenant_id = $1 limit 1`, [f.tenantA])).rows[0]!.id;
  const mk = async (name: string, email: string) => {
    const r = await admin.post('/api/v1/contacts', { firstName: name, emails: [{ email }], phones: [{ number: `+55119${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}` }], allowDuplicate: true });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.id as string;
  };
  const ab1 = await mk('Abandonou Nunca', 'ab.nunca@checkout.test');
  const ab2 = await mk('Abandonou Comprou', 'ab.comprou@checkout.test');
  const pix = await mk('Pix Pendente', 'pix@checkout.test');
  const ev = (fp: string, kind: string, status: string, email: string, product: string, sale: string, daysAgo: number) => f.admin.query(
    `insert into sales_events (tenant_id, webhook_id, fingerprint, kind, event_type, status, product_id, product_name, sale_id, amount_cents, customer_email, received_at)
     values ($1, $2, $3, $4, 'sale', $5, $6, 'Prod', $7, 4700, $8, now() - make_interval(days => $9))`,
    [f.tenantA, hook, fp, kind, status, product, sale, email, daysAgo]);
  await ev('ck-1', 'greenn.abandoned', 'abandoned', 'ab.nunca@checkout.test', '210565', 'ck1', 2);
  await ev('ck-2', 'greenn.abandoned', 'abandoned', 'ab.comprou@checkout.test', '210565', 'ck2', 2);
  await ev('ck-3', 'greenn.paid', 'paid', 'ab.comprou@checkout.test', '210565', 'ck3', 1);
  await ev('ck-4', 'greenn.waiting_payment', 'waiting_payment', 'pix@checkout.test', '210817', 'ck4', 40);
  const ids = [ab1, ab2, pix];
  const pv = async (au: Record<string, unknown>) => {
    const r = await admin.post('/api/v1/campaigns/preview', { channel: 'whatsapp', audience: { contactIds: ids, ...au } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return (r.body.sample as string[]).sort();
  };
  assert.deepEqual(await pv({ checkoutKinds: ['abandoned'], notBoughtAny: true }), ['Abandonou Nunca']);
  assert.deepEqual(await pv({ checkoutKinds: ['abandoned'] }), ['Abandonou Comprou', 'Abandonou Nunca']);
  assert.deepEqual(await pv({ checkoutKinds: ['abandoned', 'unpaid'], notBoughtAny: true }), ['Abandonou Nunca', 'Pix Pendente']);
  assert.deepEqual(await pv({ checkoutKinds: ['abandoned', 'unpaid'], notBoughtAny: true, checkoutDays: 7 }), ['Abandonou Nunca'], 'só os últimos 7 dias');
  assert.deepEqual(await pv({ checkoutKinds: ['unpaid'], checkoutProducts: ['210817'] }), ['Pix Pendente']);
  assert.equal((await admin.post('/api/v1/campaigns/preview', { channel: 'whatsapp', audience: { checkoutDays: 999 } })).status, 422);
});

test('Escola: escolher o nicho cria o funil Matrículas e os campos do aluno; painel com visitas, matrículas e série', async () => {
  const on = await admin.req('PATCH', '/api/v1/tenant', { niche: 'escola' });
  assert.equal(on.status, 200, JSON.stringify(on.body));
  assert.deepEqual(on.body.setup, { pipelineCreated: true, fieldsCreated: 7 });
  assert.deepEqual((await admin.req('PATCH', '/api/v1/tenant', { niche: 'escola' })).body.setup, { pipelineCreated: false, fieldsCreated: 0 });
  const pipe = (await admin.get('/api/v1/pipelines')).body.find((x: { name: string }) => x.name === 'Matrículas');
  assert.deepEqual(pipe.stages.map((s: { name: string }) => s.name), ['Novo lead', 'Em atendimento', 'Visita agendada', 'Visita realizada', 'Matrícula em negociação', 'Matriculado', 'Perdido']);
  const st = Object.fromEntries(pipe.stages.map((s: { name: string; id: string }) => [s.name, s.id])) as Record<string, string>;
  const c = (await admin.post('/api/v1/contacts', { firstName: 'Mãe da Bia' })).body.id as string;
  const d = (await admin.post('/api/v1/deals', { pipelineId: pipe.id, title: 'Bia – 1º ano', contactId: c, custom: { serie_interesse: '1_ano', turno: 'manha' } })).body;
  assert.ok(d.id, JSON.stringify(d));
  for (const s of ['Visita agendada', 'Visita realizada', 'Matriculado']) assert.equal((await admin.post(`/api/v1/deals/${d.id}/move`, { stageId: st[s] })).status, 200, s);
  const before = (await admin.get(`/api/v1/school-metrics?from=${day(3)}&to=${day(0)}`)).body.totals.leads;
  // Conversa comum (suporte, administrativo): contato sem anúncio, formulário nem negócio não é lead.
  assert.ok((await admin.post('/api/v1/contacts', { firstName: 'Fornecedor da cantina' })).body.id);
  assert.equal((await admin.get(`/api/v1/school-metrics?from=${day(3)}&to=${day(0)}`)).body.totals.leads, before, 'conversa comum não vira lead');
  assert.equal((await sales.get(`/api/v1/school-metrics?from=${day(3)}&to=${day(0)}`)).status, 403);
  const r = await admin.get(`/api/v1/school-metrics?from=${day(3)}&to=${day(0)}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.totals.scheduled, r.body.totals.visited, r.body.totals.enrolled], [1, 1, 1]);
  const g = r.body.grades.find((x: { grade: string }) => x.grade === '1º ano');
  assert.deepEqual([g.leads, g.visited, g.enrolled], [1, 1, 1]);
  await admin.req('PATCH', '/api/v1/tenant', { niche: 'consorcio' });
});

test('Nicho deixa à vista só os campos dele; zerar dados apaga contatos e negócios e mantém as configurações', async () => {
  const deal = async () => Object.fromEntries(((await adminB.get('/api/v1/custom-fields?entity=deal')).body as { key: string; archived: boolean }[]).map((x) => [x.key, x.archived]));
  assert.equal((await adminB.req('PATCH', '/api/v1/tenant', { niche: 'imobiliaria' })).status, 200);
  assert.equal((await adminB.req('PATCH', '/api/v1/tenant', { niche: 'escola' })).status, 200);
  let m = await deal();
  assert.equal(m.tipo_imovel, true, 'campo de imobiliária arquivado na escola');
  assert.equal(m.serie_interesse, false);
  assert.equal((await adminB.req('PATCH', '/api/v1/tenant', { niche: 'imobiliaria' })).status, 200);
  m = await deal();
  assert.deepEqual([m.tipo_imovel, m.serie_interesse], [false, true]);
  assert.equal((await adminB.req('PATCH', '/api/v1/tenant', { niche: 'escola' })).status, 200);

  const pipe = (await adminB.get('/api/v1/pipelines')).body.find((x: { name: string }) => x.name === 'Matrículas');
  const c = (await adminB.post('/api/v1/contacts', { firstName: 'Teste Formulário' })).body.id as string;
  assert.ok((await adminB.post('/api/v1/deals', { pipelineId: pipe.id, title: 'Teste', contactId: c })).body.id);
  const pv = await adminB.get('/api/v1/tenant/reset-data');
  assert.equal(pv.status, 200, JSON.stringify(pv.body));
  assert.deepEqual([pv.body.contacts, pv.body.deals], [1, 1]);
  assert.equal((await adminB.post('/api/v1/tenant/reset-data', { confirm: 'Empresa A' })).status, 422, 'nome errado');
  const r = await adminB.post('/api/v1/tenant/reset-data', { confirm: ' empresa b ' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.deepEqual([r.body.deleted.contacts, r.body.deleted.deals], [1, 1]);
  assert.equal((await adminB.get('/api/v1/tenant/reset-data')).body.contacts, 0);
  assert.ok((await adminB.get('/api/v1/pipelines')).body.some((x: { name: string }) => x.name === 'Matrículas'), 'funil continua');
  assert.ok((await admin.get('/api/v1/contacts')).body.total > 0, 'outra empresa não é afetada');
  assert.equal((await sales.get('/api/v1/tenant/reset-data')).status, 403);
});
