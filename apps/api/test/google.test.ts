import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { base32Decode, totpAt } from '../src/domain/totp.js';
import { phoneKeys } from '../src/crm/google.service.js';
import { Browser, createDatabase, createUser, dropDatabase, startApi, type Fixture } from './helpers.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

// Google de mentira: OAuth, Agenda (uma agenda) e Contatos (uma conta).
const CAL_SCOPES = 'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly';
const CON_SCOPES = 'openid email https://www.googleapis.com/auth/contacts';
const g = {
  events: new Map<string, any>(),
  people: new Map<string, any>(),
  calls: [] as string[],
  n: 0,
  badRefresh: false,
};
const touch = (e: any) => { e.updated = new Date(Date.now() + ++g.n).toISOString(); return e; };
let server: Server;
let base = '';

function fake(): Promise<string> {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const u = new URL(req.url ?? '/', 'http://x');
      const p = u.pathname;
      const send = (code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      const body = (): any => { try { return JSON.parse(raw); } catch { return Object.fromEntries(new URLSearchParams(raw)); } };
      g.calls.push(`${req.method} ${p}`);
      if (p === '/token') {
        const b = body();
        if (b.client_id !== '123-abc.apps.googleusercontent.com' || b.client_secret !== 'segredo-do-cliente') return send(401, { error: 'invalid_client' });
        if (b.grant_type === 'authorization_code') {
          if (b.code === 'code-cal') return send(200, { access_token: 'acc-cal', refresh_token: 'ref-cal', expires_in: 3600, scope: CAL_SCOPES });
          if (b.code === 'code-cal2') return send(200, { access_token: 'acc-cal2', refresh_token: 'ref-cal2', expires_in: 3600, scope: CAL_SCOPES });
          if (b.code === 'code-con') return send(200, { access_token: 'acc-con', refresh_token: 'ref-con', expires_in: 3600, scope: CON_SCOPES });
          if (b.code === 'code-sem-escopo') return send(200, { access_token: 'acc-x', refresh_token: 'ref-x', expires_in: 3600, scope: 'openid email' });
          return send(400, { error: 'invalid_grant' });
        }
        if (g.badRefresh) return send(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' });
        return send(200, { access_token: b.refresh_token === 'ref-con' ? 'acc-con' : b.refresh_token === 'ref-cal2' ? 'acc-cal2' : 'acc-cal', expires_in: 3600 });
      }
      if (p === '/revoke') return send(200, {});
      const auth = req.headers.authorization;
      if (p === '/userinfo') return send(200, { email: auth === 'Bearer acc-con' ? 'rhus@gmail.test' : auth === 'Bearer acc-cal2' ? 'pessoal@gmail.test' : 'agenda@servocar.test' });
      if (p === '/calendar/users/me/calendarList') return send(200, { items: [{ id: 'primary-id', summary: 'agenda@servocar.test', primary: true }, { id: 'equipe', summary: 'Equipe' }] });
      let m = /^\/calendar\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(p);
      if (m) {
        const id = m[2] ? decodeURIComponent(m[2]) : null;
        if (req.method === 'GET' && !id) {
          const since = u.searchParams.get('updatedMin');
          return send(200, { items: [...g.events.values()].filter((e) => !since || e.updated >= since) });
        }
        if (req.method === 'POST') { const e = touch({ ...body(), id: `ev${++g.n}`, status: 'confirmed' }); g.events.set(e.id, e); return send(200, e); }
        const e = id ? g.events.get(id) : null;
        if (!e) return send(404, { error: { message: 'Not Found' } });
        if (req.method === 'PATCH') { Object.assign(e, body()); touch(e); return send(200, e); }
        if (req.method === 'DELETE') { e.status = 'cancelled'; touch(e); res.writeHead(204); return res.end(); }
      }
      if (p === '/people/people/me/connections') return send(200, { connections: [...g.people.values()] });
      if (p === '/people/people:createContact') {
        const rn = `people/c${++g.n}`;
        const person = { ...body(), resourceName: rn, etag: `e${g.n}` };
        g.people.set(rn, person);
        return send(200, person);
      }
      m = /^\/people\/(people\/c\d+):updateContact$/.exec(p);
      if (m) {
        const cur = g.people.get(m[1]!);
        if (!cur) return send(404, { error: { message: 'Not Found' } });
        const b = body();
        if (b.etag && b.etag !== cur.etag) return send(400, { error: { message: 'etag mismatch', status: 'FAILED_PRECONDITION' } });
        Object.assign(cur, b, { etag: `e${++g.n}` });
        return send(200, cur);
      }
      m = /^\/people\/(people\/c\d+)$/.exec(p);
      if (m) return g.people.has(m[1]!) ? send(200, g.people.get(m[1]!)) : send(404, {});
      send(404, { error: { message: `sem rota ${p}` } });
    });
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

let f: Fixture;
let app: NestFastifyApplication;
let admin: Browser;
let sales: Browser;
let adminB: Browser;
let ip = 0;

async function login(email: string, mfa: boolean): Promise<Browser> {
  const b = new Browser(app, `10.93.0.${++ip}`);
  assert.equal((await b.login(email)).status, 200);
  if (mfa) {
    const s = await b.post('/api/v1/auth/mfa/setup');
    assert.equal((await b.post('/api/v1/auth/mfa/enable', { code: totpAt(base32Decode(s.body.secret), Date.now()) })).status, 200);
  }
  return b;
}

/** Faz o caminho do navegador: pede o endereço do Google e volta com o código. */
async function connect(b: Browser, purpose: 'calendar' | 'contacts', code: string) {
  const r = await b.post('/api/v1/google/connect', { purpose });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const url = new URL(r.body.url);
  assert.equal(url.origin + url.pathname, `${base}/auth`);
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.equal(url.searchParams.get('client_id'), '123-abc.apps.googleusercontent.com', 'credencial da empresa');
  const back = await b.raw(`/api/v1/google/callback?code=${code}&state=${encodeURIComponent(url.searchParams.get('state')!)}`);
  assert.equal(back.status, 302);
  return String(back.headers.location);
}

const q1 = async (sql: string, params: unknown[] = []) => (await f.admin.query<any>(sql, params)).rows;

before(async () => {
  f = await createDatabase();
  base = await fake();
  ({ app } = await startApi(f, { GOOGLE_BASE_URL: base }));
  await createUser(f, 'admin@a.test', [{ tenant: f.tenantA, role: 'admin' }]);
  await createUser(f, 'vendas@a.test', [{ tenant: f.tenantA, role: 'sales' }]);
  await createUser(f, 'admin@b.test', [{ tenant: f.tenantB, role: 'admin' }]);
  admin = await login('admin@a.test', true);
  sales = await login('vendas@a.test', false);
  adminB = await login('admin@b.test', true);
});

after(async () => {
  await app?.close();
  server?.close();
  await dropDatabase(f);
});

test('telefones para comparar com o Google', () => {
  assert.deepEqual(phoneKeys('+5548999990001'), ['5548999990001', '554899990001']);
  assert.deepEqual(phoneKeys('(48) 99999-0001'), ['5548999990001', '554899990001']);
});

test('credencial do Google de cada empresa: cifrada, só dela, só administrador', async () => {
  const st0 = (await admin.get('/api/v1/google')).body;
  assert.equal(st0.configured, false, 'sem credencial da empresa, sem integração');
  assert.equal((await admin.post('/api/v1/google/connect', { purpose: 'calendar' })).status, 409);
  assert.equal((await sales.req('PUT', '/api/v1/google/credential', { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'segredo' })).status, 403);
  assert.equal((await admin.req('PUT', '/api/v1/google/credential', { clientId: 'qualquer-coisa', clientSecret: 'segredo' })).status, 422);
  assert.equal((await admin.req('PUT', '/api/v1/google/credential', { clientId: '123-abc.apps.googleusercontent.com' })).status, 422, 'primeira vez precisa da chave');
  const r = await admin.req('PUT', '/api/v1/google/credential', { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'segredo-do-cliente' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.configured, true);
  assert.equal(r.body.credential.clientId, '123-abc.apps.googleusercontent.com');
  assert.ok(!JSON.stringify(r.body).includes('segredo-do-cliente'), 'a chave não volta');
  const row = (await q1('select client_secret from google_settings where tenant_id = $1', [f.tenantA]))[0];
  assert.ok(!row.client_secret.toString('latin1').includes('segredo-do-cliente'), 'chave guardada cifrada');
  assert.equal((await admin.req('PUT', '/api/v1/google/credential', { clientId: '123-abc.apps.googleusercontent.com', clientSecret: null })).status, 200, 'sem chave: mantém a guardada');
  assert.equal((await adminB.get('/api/v1/google')).body.configured, false, 'a outra empresa não usa a credencial desta');
  assert.equal((await adminB.post('/api/v1/google/connect', { purpose: 'calendar' })).status, 409);
});

test('Google Agenda: conecta, envia compromissos do CRM e traz os eventos do Google', async () => {
  const st0 = (await admin.get('/api/v1/google')).body;
  assert.equal(st0.configured, true);
  assert.equal(st0.calendar, null);
  assert.match(await connect(admin, 'calendar', 'code-sem-escopo'), /google=erro/, 'sem a permissão da agenda não conecta');
  assert.match(await connect(admin, 'calendar', 'code-cal'), /\/conta\?google=ok/);
  const st = (await admin.get('/api/v1/google')).body;
  assert.equal(st.calendar.email, 'agenda@servocar.test');
  assert.equal(st.calendar.calendarEnabled, true);
  const row = (await q1(`select secret from google_connections where purpose = 'calendar'`))[0];
  assert.ok(!row.secret.toString('latin1').includes('ref-cal'), 'token guardado cifrado');
  assert.equal((await admin.get('/api/v1/google/calendars')).body.items.length, 2);

  // Compromisso do CRM vai para o Google.
  const start = new Date(Date.now() + 2 * 86_400_000);
  start.setUTCMinutes(0, 0, 0);
  const act = await admin.post('/api/v1/activities', { type: 'meeting', title: 'Reunião com cliente', startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 3_600_000).toISOString() });
  assert.equal(act.status, 201, JSON.stringify(act.body));
  await admin.post('/api/v1/google/sync', { purpose: 'calendar' });
  const sent = [...g.events.values()].find((e) => e.extendedProperties?.private?.crmActivityId === act.body.id);
  assert.ok(sent, 'evento criado no Google');
  assert.equal(sent.summary, 'Reunião com cliente');
  assert.equal(new Date(sent.start.dateTime).getTime(), start.getTime());

  // Mudou no CRM: muda no Google (sem criar outro).
  assert.equal((await admin.patch(`/api/v1/activities/${act.body.id}`, { title: 'Reunião remarcada' })).status, 200);
  await admin.post('/api/v1/google/sync', { purpose: 'calendar' });
  assert.equal((await q1('select type from activities where id = $1', [act.body.id]))[0].type, 'meeting', 'editar o título não muda o tipo');
  assert.equal(sent.summary, 'Reunião remarcada');
  assert.equal([...g.events.values()].filter((e) => e.extendedProperties?.private?.crmActivityId === act.body.id).length, 1);

  // Movido no Google: o CRM acompanha.
  const moved = new Date(start.getTime() + 2 * 3_600_000);
  Object.assign(sent, { start: { dateTime: moved.toISOString() }, end: { dateTime: new Date(moved.getTime() + 3_600_000).toISOString() } });
  touch(sent);
  await admin.post('/api/v1/google/sync', { purpose: 'calendar' });
  assert.equal(new Date((await q1('select starts_at from activities where id = $1', [act.body.id]))[0].starts_at).getTime(), moved.getTime());
  const before = sent.updated;
  await admin.post('/api/v1/google/sync', { purpose: 'calendar' });
  assert.equal(sent.updated, before, 'sem ida e volta infinita');

  // Evento do Google entra no CRM como compromisso "outro", ocupando o horário.
  const gs = new Date(Date.now() + 3 * 86_400_000);
  gs.setUTCMinutes(0, 0, 0);
  g.events.set('g1', touch({ id: 'g1', status: 'confirmed', summary: 'Dentista', start: { dateTime: gs.toISOString() }, end: { dateTime: new Date(gs.getTime() + 3_600_000).toISOString() } }));
  g.events.set('g2', touch({ id: 'g2', status: 'confirmed', summary: 'Livre', transparency: 'transparent', start: { dateTime: gs.toISOString() }, end: { dateTime: gs.toISOString() } }));
  await admin.post('/api/v1/google/sync', { purpose: 'calendar' });
  const imp = await q1(`select a.id, a.type, a.title, a.status, a.starts_at, a.owner_membership_id from activities a join google_event_links l on l.activity_id = a.id where l.event_id = 'g1'`);
  assert.equal(imp.length, 1);
  assert.equal(imp[0].type, 'other');
  assert.equal(imp[0].title, 'Dentista');
  assert.equal((await q1(`select 1 from google_event_links where event_id = 'g2'`)).length, 0, 'evento "livre" não ocupa');
  assert.equal([...g.events.values()].filter((e) => e.summary === 'Dentista').length, 1, 'evento importado não volta para o Google');

  // Cancelado no Google: cancelado no CRM.
  const g1 = g.events.get('g1');
  g1.status = 'cancelled';
  touch(g1);
  await admin.post('/api/v1/google/sync', { purpose: 'calendar' });
  assert.equal((await q1('select status from activities where id = $1', [imp[0].id]))[0].status, 'canceled');

  // Cancelado no CRM: sai do Google.
  assert.equal((await admin.post(`/api/v1/activities/${act.body.id}/status`, { status: 'canceled' })).status, 200);
  await admin.post('/api/v1/google/sync', { purpose: 'calendar' });
  assert.equal(sent.status, 'cancelled');

  // Evento do Google excluído no CRM: sai do Google também.
  g.events.set('g3', touch({ id: 'g3', status: 'confirmed', summary: 'Visita técnica', start: { dateTime: gs.toISOString() }, end: { dateTime: new Date(gs.getTime() + 3_600_000).toISOString() } }));
  await admin.post('/api/v1/google/sync', { purpose: 'calendar' });
  const g3 = (await q1(`select activity_id from google_event_links where event_id = 'g3'`))[0].activity_id;
  assert.equal((await admin.req('DELETE', `/api/v1/activities/${g3}`)).status, 204);
  await admin.post('/api/v1/google/sync', { purpose: 'calendar' });
  assert.equal(g.events.get('g3').status, 'cancelled');
  assert.equal((await q1(`select count(*)::int as n from google_event_links where event_id = 'g3'`))[0].n, 0);
});

test('Google Contatos: só administrador, liga os que já existem e envia os novos sem duplicar', async () => {
  assert.equal((await sales.post('/api/v1/google/connect', { purpose: 'contacts' })).status, 403);
  g.people.set('people/c9001', { resourceName: 'people/c9001', etag: 'x1', names: [{ givenName: 'Ana do Rhus' }], phoneNumbers: [{ value: '(48) 99999-0001', canonicalForm: '+5548999990001' }] });
  const ana = await admin.post('/api/v1/contacts', { firstName: 'Ana', lastName: 'Cliente', phones: [{ number: '+55 48 99999-0001' }] });
  assert.equal(ana.status, 201, JSON.stringify(ana.body));
  const beto = await admin.post('/api/v1/contacts', { firstName: 'Beto', lastName: 'Novo', phones: [{ number: '+55 48 98888-0002' }], emails: [{ email: 'beto@cliente.test' }] });
  assert.equal(beto.status, 201);
  assert.equal((await admin.post('/api/v1/contacts', { firstName: 'Sem telefone' })).status, 201);

  assert.match(await connect(admin, 'contacts', 'code-con'), /\/configuracoes\/integracoes\?google=ok/);
  const st = (await admin.get('/api/v1/google')).body;
  assert.equal(st.contacts.email, 'rhus@gmail.test');
  assert.equal(st.calendar.email, 'agenda@servocar.test', 'agenda e contatos em contas diferentes');
  await admin.post('/api/v1/google/sync', { purpose: 'contacts' });
  const people = [...g.people.values()];
  assert.equal(people.filter((x) => (x.phoneNumbers ?? []).some((p: any) => String(p.value).includes('99999-0001') || p.value === '+5548999990001')).length, 1, 'Ana não foi duplicada');
  const b = people.find((x) => x.names?.[0]?.givenName === 'Beto');
  assert.ok(b, 'Beto criado no Google');
  assert.equal(b.phoneNumbers[0].value, '+5548988880002');
  assert.equal(b.emailAddresses[0].value, 'beto@cliente.test');
  assert.ok(!people.some((x) => x.names?.[0]?.givenName === 'Sem telefone'));
  const links = await q1('select count(*)::int as n from google_contact_links');
  assert.equal(links[0].n, 2);

  // Mudou o nome no CRM: atualiza o mesmo contato no Google.
  assert.equal((await admin.patch(`/api/v1/contacts/${beto.body.id}`, { lastName: 'Cliente Novo' })).status, 200);
  await admin.post('/api/v1/google/sync', { purpose: 'contacts' });
  assert.equal(b.names[0].familyName, 'Cliente Novo');
  assert.equal([...g.people.values()].filter((x) => x.names?.[0]?.givenName === 'Beto').length, 1);
  const st2 = (await admin.get('/api/v1/google')).body;
  assert.equal(st2.contacts.contactsLinked, 2);
  assert.equal(st2.contacts.pending, 0);
});

test('trocar a conta Google da agenda tira do CRM os eventos da conta anterior', async () => {
  const gs = new Date(Date.now() + 3 * 86_400_000);
  g.events.set('g-troca', touch({ id: 'g-troca', status: 'confirmed', summary: 'Evento da conta anterior', start: { dateTime: gs.toISOString() }, end: { dateTime: new Date(gs.getTime() + 3_600_000).toISOString() } }));
  await admin.post('/api/v1/google/sync', { purpose: 'calendar' });
  const act = (await q1(`select activity_id from google_event_links where event_id = 'g-troca'`))[0].activity_id;
  // Reconectar com a mesma conta não mexe em nada.
  assert.match(await connect(admin, 'calendar', 'code-cal'), /google=ok/);
  assert.equal((await q1(`select count(*)::int as n from google_event_links where event_id = 'g-troca'`))[0].n, 1);
  // Outra conta: os eventos importados da anterior viram cancelados e a agenda volta para a principal da conta nova.
  assert.match(await connect(admin, 'calendar', 'code-cal2'), /google=ok/);
  assert.equal((await q1(`select count(*)::int as n from google_event_links l join google_connections c on c.id = l.connection_id where c.purpose = 'calendar'`))[0].n, 0);
  assert.equal((await q1('select status from activities where id = $1', [act]))[0].status, 'canceled');
  const st = (await admin.get('/api/v1/google')).body;
  assert.equal(st.calendar.email, 'pessoal@gmail.test');
  assert.equal(st.calendar.calendarId, 'primary');
  assert.equal(st.calendar.calendarName, 'pessoal@gmail.test');
  // A próxima sincronização já usa a conta nova (não o token guardado da anterior).
  g.calls.length = 0;
  await admin.post('/api/v1/google/sync', { purpose: 'calendar' });
  assert.ok(g.calls.some((c: string) => c.includes('refresh') || c.startsWith('POST /token')), JSON.stringify(g.calls));
  g.events.delete('g-troca');
  assert.match(await connect(admin, 'calendar', 'code-cal'), /google=ok/);
});

test('autorização recusada pelo Google fica registrada; desconectar tira os eventos do Google da agenda', async () => {
  g.badRefresh = true;
  // Token de acesso guardado na memória: força a renovação.
  (app as any).get((await import('../src/crm/google.service.js')).GoogleService).tokens.clear();
  await admin.post('/api/v1/google/sync', { purpose: 'calendar' });
  const st = (await admin.get('/api/v1/google')).body;
  assert.equal(st.calendar.status, 'error');
  assert.match(st.calendar.lastError, /Conecte de novo/);
  g.badRefresh = false;
  const off = await admin.req('DELETE', '/api/v1/google?purpose=calendar');
  assert.equal(off.status, 200, JSON.stringify(off.body));
  assert.equal(off.body.calendar, null);
  assert.equal((await q1(`select count(*)::int as n from google_connections where purpose = 'calendar'`))[0].n, 0);
  assert.ok(g.calls.includes('POST /revoke'));
});
