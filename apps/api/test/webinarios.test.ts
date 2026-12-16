import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { base32Decode, totpAt } from '../src/domain/totp.js';
import { WebinarsPublicService } from '../src/webinars/webinars-public.service.js';
import { Db } from '../src/infra/db.js';
import { actorForMembership } from '../src/crm/system-actor.js';
import { Browser, createDatabase, createUser, dropDatabase, startApi, type Fixture } from './helpers.js';

const CLAUDE_KEY = 'sk-ant-chave-de-teste-webinario-0000';

/** IA de mentira (Anthropic): responde o suporte com o que estiver na fila. */
class FakeClaude {
  server: Server | null = null;
  url = '';
  replies: unknown[] = [];
  calls: { system: string; user: string }[] = [];
  async start() {
    this.server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        if (req.url === '/v1/models') return void res.writeHead(200, { 'content-type': 'application/json' }).end('{"data":[]}');
        const b = JSON.parse(raw || '{}') as { system: string; messages: { content: string }[] };
        this.calls.push({ system: b.system, user: b.messages?.[0]?.content ?? '' });
        const next = this.replies.shift();
        if (next === undefined) return void res.writeHead(529).end();
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(next) }] }));
      });
    });
    await new Promise<void>((r) => this.server!.listen(0, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/v1`;
  }
  async stop() { await new Promise<void>((r) => (this.server ? this.server.close(() => r()) : r())); }
}

let f: Fixture;
let app: NestFastifyApplication;
let admin: Browser;
let adminB: Browser;
let claude: FakeClaude;
let tagReg: string;
let tagIn: string;
let tagMissed: string;
let ip = 0;
const visitor = (method: string, url: string, body?: unknown) => new Browser(app, `10.91.1.${(ip++ % 200) + 1}`).req(method, url, body);

async function login(email: string): Promise<Browser> {
  const b = new Browser(app, `10.91.0.${++ip}`);
  assert.equal((await b.login(email)).status, 200);
  const s = await b.post('/api/v1/auth/mfa/setup');
  assert.equal((await b.post('/api/v1/auth/mfa/enable', { code: totpAt(base32Decode(s.body.secret), Date.now()) })).status, 200);
  return b;
}

/** Espera o CRM da inscrição (feito sem travar a sala). */
async function settle(regId: string, key: string) {
  for (let i = 0; i < 50; i++) {
    const r = await f.admin.query<{ crm_sync: Record<string, string> }>('select crm_sync from webinar_registrations where id = $1', [regId]);
    if (r.rows[0]?.crm_sync?.[key]) return;
    await new Promise((x) => setTimeout(x, 40));
  }
  assert.fail(`CRM não recebeu "${key}"`);
}

before(async () => {
  f = await createDatabase();
  claude = new FakeClaude();
  await claude.start();
  ({ app } = await startApi(f, { ANTHROPIC_BASE_URL: claude.url, FORMS_URL: 'https://forms.exemplo.test' }));
  await createUser(f, 'admin@a.test', [{ tenant: f.tenantA, role: 'admin' }]);
  await createUser(f, 'admin@b.test', [{ tenant: f.tenantB, role: 'admin' }]);
  admin = await login('admin@a.test');
  adminB = await login('admin@b.test');
  tagReg = (await admin.post('/api/v1/tags', { name: 'Webinário inscrito' })).body.id;
  tagIn = (await admin.post('/api/v1/tags', { name: 'Webinário assistiu' })).body.id;
  tagMissed = (await admin.post('/api/v1/tags', { name: 'Webinário faltou' })).body.id;
  assert.equal((await admin.put('/api/v1/integrations/ai', { provider: 'anthropic', anthropicKey: CLAUDE_KEY })).status, 200);
});

after(async () => {
  await app?.close();
  await claude?.stop();
  if (f) await dropDatabase(f);
});

describe('Webinários', () => {
  let id: string;
  let slug: string;

  test('cria, configura, valida e publica com link exclusivo', async () => {
    const c = await admin.post('/api/v1/webinars', { name: 'Aula Consórcio Inteligente' });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    id = c.body.id;
    slug = c.body.slug;
    assert.equal(slug, 'aula-consorcio-inteligente');
    assert.equal(c.body.url, 'https://forms.exemplo.test/w/aula-consorcio-inteligente');
    assert.ok(c.body.issues.some((i: { message: string }) => /YouTube/.test(i.message)), 'sem vídeo, não publica');
    assert.equal((await admin.post(`/api/v1/webinars/${id}/status`, { status: 'published' })).status, 422);
    // Mesmo nome: link diferente.
    assert.equal((await admin.post('/api/v1/webinars', { name: 'Aula Consórcio Inteligente' })).body.slug, 'aula-consorcio-inteligente-2');
    // Outra empresa não usa o mesmo link nem vê o webinário.
    assert.equal((await adminB.get(`/api/v1/webinars/${id}`)).status, 404);
    const bad = await admin.put(`/api/v1/webinars/${id}`, { config: { video: { provider: 'youtube', youtube: 'x', durationSeconds: 10 } } });
    assert.equal(bad.status, 422);
    assert.ok(bad.body.errors.some((e: { field: string }) => e.field === 'config.video.durationSeconds'));
    const save = await admin.put(`/api/v1/webinars/${id}`, {
      slug: 'Aula Ao Vivo!',
      config: {
        video: { provider: 'youtube', youtube: 'https://youtu.be/dQw4w9WgXcQ', durationSeconds: 3600 },
        schedule: { mode: 'on_click' },
        room: { title: 'Aula: imóvel sem juros', badgeText: 'Transmissão agora', presenter: 'Rhus', viewerMode: 'live', liveAudience: [{ at: 0, viewers: 120 }, { at: 600, viewers: 980 }] },
        chat: { messages: [{ id: 'm1', at: 0, author: 'Rhus', text: 'Sejam bem-vindos!', pinned: true }], liveComments: [{ at: 0, author: 'Fernanda', text: 'pensei nisso hoje cedo' }, { at: 900, author: 'Bruno', text: 'depois' }] },
        offer: { enabled: true, showAt: 0, title: 'Mentoria', price: 'R$ 997', url: 'https://payfast.greenn.com.br/abc?a=1', variants: [{ key: 'A' }, { key: 'B', price: 'R$ 797' }] },
        support: { enabled: true, ai: true, instructions: 'Acesso por 1 ano. Garantia de 7 dias.' },
        crm: { tags: { registered: [tagReg], attended: [tagIn], missed: [tagMissed] } },
      },
    });
    assert.equal(save.status, 200, JSON.stringify(save.body));
    slug = save.body.slug;
    assert.equal(slug, 'aula-ao-vivo');
    assert.deepEqual(save.body.issues.filter((i: { level: string }) => i.level === 'error'), []);
    assert.equal((await admin.post(`/api/v1/webinars/${id}/status`, { status: 'published' })).body.status, 'published');
    const list = await admin.get('/api/v1/webinars');
    assert.ok(list.body.items.some((w: { id: string }) => w.id === id));
  });

  test('página pública: inscrição e sala no link, sem segredos do CRM', async () => {
    const page = await visitor('GET', `/w/${slug}?utm_source=meta`);
    assert.equal(page.status, 200);
    const html = String(page.body);
    assert.match(html, /Aula: imóvel sem juros/);
    assert.match(html, /\/api\/w\/assets\/room\.js/);
    assert.ok(!html.includes('Garantia de 7 dias'), 'as informações da IA não vão para o navegador');
    assert.ok(!html.includes(tagReg), 'nem as etiquetas do CRM');
    assert.ok(!html.includes('payfast.greenn.com.br'), 'nem o link do checkout');
    assert.equal((await visitor('GET', `/w/${slug}/sala`)).status, 200);
    assert.equal((await visitor('GET', '/w/nao-existe')).status, 404);
    assert.equal((await visitor('GET', '/api/w/assets/room.js')).status, 200);
    // A tela de espera e os botões começam escondidos de verdade (o CSS não pode mostrar o que tem hidden).
    assert.match(String((await visitor('GET', '/api/w/assets/room.css')).body), /\[hidden\]\{display:none!important\}/);
  });

  let reg: { id: string; token: string };
  test('inscrição vira contato com etiqueta e gatilho; sala no ponto da sessão', async () => {
    const bad = await visitor('POST', `/api/w/${slug}/register`, { name: 'A', email: 'x', phone: '' });
    assert.equal(bad.status, 422);
    const r = await visitor('POST', `/api/w/${slug}/register`, { name: 'Carla Souza', email: 'carla@cliente.test', phone: '(21) 97777-1111', tracking: { utm_source: 'meta', utm_campaign: 'dez' } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    reg = { id: r.body.id, token: r.body.token };
    assert.equal(r.body.room, `/w/${slug}/sala`);
    await settle(reg.id, 'registered');
    const c = await f.admin.query<{ contact_id: string }>('select contact_id from webinar_registrations where id = $1', [reg.id]);
    const contactId = c.rows[0]!.contact_id;
    assert.ok(contactId, 'virou contato');
    assert.equal((await f.admin.query('select 1 from contact_tags where contact_id = $1 and tag_id = $2', [contactId, tagReg])).rowCount, 1);
    const tl = await f.admin.query<{ kind: string; data: { webinarId: string } }>(`select kind, data from timeline_entries where contact_id = $1 and kind like 'webinar.%'`, [contactId]);
    assert.deepEqual(tl.rows.map((x) => [x.kind, x.data.webinarId]), [['webinar.registered', id]]);

    // Token errado não entra.
    assert.equal((await visitor('POST', `/api/w/r/${reg.id}/state`, { token: 'x'.repeat(30) })).status, 404);
    const s = await visitor('POST', `/api/w/r/${reg.id}/state`, { token: reg.token });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.equal(s.body.phase, 'live', 'na hora do clique: começa na entrada');
    assert.ok(s.body.position >= 0 && s.body.position < 5);
    assert.equal(s.body.viewers, 1, 'pessoas de verdade na sessão');
    assert.ok(s.body.liveViewers >= 120 && s.body.liveViewers < 130, `público do ao vivo original no início (${s.body.liveViewers})`);
    assert.deepEqual(s.body.live.map((m: { author: string; text: string }) => [m.author, m.text]), [['Fernanda', 'pensei nisso hoje cedo']], 'comentários do ao vivo até o ponto da sessão');
    assert.ok(!String((await visitor('GET', `/w/${slug}/sala`)).body).includes('pensei nisso'), 'os comentários vêm pela sala, não no HTML');
    assert.equal(s.body.offer.price, s.body.variant === 'B' ? 'R$ 797' : 'R$ 997', 'a oferta da variante');
    assert.equal(s.body.offer.url, undefined, 'o link do checkout só no clique');
    await settle(reg.id, 'attended');
    assert.equal((await f.admin.query('select 1 from contact_tags where contact_id = $1 and tag_id = $2', [contactId, tagIn])).rowCount, 1);
  });

  test('chat da sessão, comentário aprovado volta em outra sessão e equipe fala no chat', async () => {
    assert.equal((await visitor('POST', `/api/w/r/${reg.id}/chat`, { token: reg.token, text: 'Boa noite, pessoal!' })).status, 200);
    const s1 = await visitor('POST', `/api/w/r/${reg.id}/state`, { token: reg.token });
    const mine = s1.body.chat.find((m: { text: string }) => m.text === 'Boa noite, pessoal!');
    assert.ok(mine?.mine);
    // Aprova o comentário para repetir.
    const list = await admin.get(`/api/v1/webinars/${id}/comments`);
    const cm = list.body.items.find((m: { text: string }) => m.text === 'Boa noite, pessoal!');
    assert.equal((await admin.patch(`/api/v1/webinars/${id}/comments/${cm.id}`, { replayApproved: true })).status, 200);
    await f.admin.query(`update webinar_messages set video_second = 0 where id = $1`, [cm.id]);
    // Outra pessoa, outra sessão (um segundo depois): vê o comentário real reaparecer no mesmo ponto.
    await new Promise((x) => setTimeout(x, 1100));
    const r2 = await visitor('POST', `/api/w/${slug}/register`, { name: 'Davi Prado', email: 'davi@cliente.test', phone: '21977772222' });
    const s2 = await visitor('POST', `/api/w/r/${r2.body.id}/state`, { token: r2.body.token, replayFrom: -1 });
    assert.deepEqual(s2.body.replayed.map((m: { author: string; text: string }) => [m.author, m.text]), [['Carla', 'Boa noite, pessoal!']], 'só o primeiro nome de quem escreveu');
    assert.ok(!s2.body.chat.some((m: { text: string }) => m.text === 'Boa noite, pessoal!'), 'não está no chat da sessão dele');
    // Equipe fala agora: vai para as sessões passando.
    const team = await admin.post(`/api/v1/webinars/${id}/team-message`, { text: 'Bônus liberado!', author: 'Rhus' });
    assert.ok(team.body.sessions >= 1);
    const s3 = await visitor('POST', `/api/w/r/${reg.id}/state`, { token: reg.token });
    assert.ok(s3.body.chat.some((m: { kind: string; author: string; text: string }) => m.kind === 'team' && m.author === 'Rhus' && m.text === 'Bônus liberado!'));
  });

  test('suporte com a IA da empresa e resposta da equipe', async () => {
    claude.replies.push({ resposta: 'O acesso é por 1 ano 😊', equipe: false });
    const r = await visitor('POST', `/api/w/r/${reg.id}/support`, { token: reg.token, text: 'Quanto tempo de acesso?' });
    assert.equal(r.body.answered, true);
    assert.match(claude.calls.at(-1)!.system, /Acesso por 1 ano/);
    // IA fora do ar: fica para a equipe.
    const r2 = await visitor('POST', `/api/w/r/${reg.id}/support`, { token: reg.token, text: 'Tem desconto no Pix?' });
    assert.equal(r2.body.answered, false);
    const inbox = await admin.get(`/api/v1/webinars/${id}/support`);
    const t = inbox.body.items.find((x: { registrationId: string }) => x.registrationId === reg.id);
    assert.equal(t.waiting, true);
    assert.equal((await admin.post(`/api/v1/webinars/${id}/support/${reg.id}`, { text: 'No Pix sai por R$ 897.' })).status, 200);
    const s = await visitor('POST', `/api/w/r/${reg.id}/state`, { token: reg.token });
    assert.deepEqual(s.body.support.filter((m: { from: string }) => m.from === 'team').map((m: { text: string }) => m.text), ['O acesso é por 1 ano 😊', 'No Pix sai por R$ 897.']);
  });

  test('clique na oferta leva os dados ao checkout; compra na Greenn aparece na sala e nas métricas', async () => {
    const o = await visitor('POST', `/api/w/r/${reg.id}/offer`, { token: reg.token });
    assert.equal(o.status, 200);
    const u = new URL(o.body.url);
    assert.equal(u.host, 'payfast.greenn.com.br');
    assert.equal(u.searchParams.get('a'), '1');
    assert.equal(u.searchParams.get('email'), 'carla@cliente.test');
    assert.equal(u.searchParams.get('utm_campaign'), 'dez');
    // Compra aprovada (como faria o aviso da Greenn).
    const contactId = (await f.admin.query<{ contact_id: string }>('select contact_id from webinar_registrations where id = $1', [reg.id])).rows[0]!.contact_id;
    const svc = app.get(WebinarsPublicService);
    const n = await app.get(Db).app({ tenantId: f.tenantA, userId: null }, async (q) => {
      const m = (await q.query<{ id: string }>(`select m.id from memberships m join users u on u.id = m.user_id where u.email = 'admin@a.test'`)).rows[0]!.id;
      const actor = await actorForMembership(q, f.tenantA, m);
      return svc.onPurchase(q, actor!, contactId, 99700);
    });
    assert.equal(n, 1);
    await settle(reg.id, 'purchased');
    // Quem está na sala vê o aviso da compra real.
    const tok = (await visitor('POST', `/api/w/${slug}/register`, { name: 'Gui Prado', email: 'gui@cliente.test', phone: '21977775555' })).body;
    const s = await visitor('POST', `/api/w/r/${tok.id}/state`, { token: tok.token });
    assert.deepEqual(s.body.purchases.map((p: { name: string }) => p.name), ['Carla']);
    const m = await admin.get(`/api/v1/webinars/${id}/metrics`);
    assert.equal(m.status, 200, JSON.stringify(m.body));
    assert.equal(m.body.totals.purchased, 1);
    assert.equal(m.body.totals.revenueCents, 99700);
    assert.equal(m.body.totals.clicked, 1);
    assert.ok(m.body.retention.some((r: { minute: number; viewers: number }) => r.minute === 0 && r.viewers >= 2));
    const people = await admin.get(`/api/v1/webinars/${id}/registrations?search=carla`);
    assert.equal(people.body.items.length, 1);
  });

  test('quem não compareceu ganha a etiqueta quando a sessão acaba', async () => {
    const r = await visitor('POST', `/api/w/${slug}/register`, { name: 'Eva Faltou', email: 'eva@cliente.test', phone: '21977773333' });
    await settle(r.body.id, 'registered');
    await f.admin.query(`update webinar_registrations set session_at = now() - interval '3 hours' where id = $1`, [r.body.id]);
    await app.get(WebinarsPublicService).classifyEnded();
    await settle(r.body.id, 'missed');
    const c = (await f.admin.query<{ contact_id: string }>('select contact_id from webinar_registrations where id = $1', [r.body.id])).rows[0]!.contact_id;
    assert.equal((await f.admin.query('select 1 from contact_tags where contact_id = $1 and tag_id = $2', [c, tagMissed])).rowCount, 1);
    const tl = await f.admin.query<{ kind: string }>(`select kind from timeline_entries where contact_id = $1 and kind like 'webinar.%' order by occurred_at`, [c]);
    assert.deepEqual(tl.rows.map((x) => x.kind), ['webinar.registered', 'webinar.missed']);
    // A sala avisa que acabou (replay de 24 h ainda vale: 1 h de vídeo + 2 h).
    const s = await visitor('POST', `/api/w/r/${r.body.id}/state`, { token: r.body.token });
    assert.equal(s.body.phase, 'replay');
  });

  test('automação com gatilho de webinário', async () => {
    const r = await admin.post('/api/v1/automations', {
      name: 'Faltou: mandar o replay', active: true, trigger: { type: 'webinar.missed', webinarId: id }, filters: {},
      actions: [{ type: 'add_tag', tagId: tagIn }],
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  });

  test('pausado: a página avisa e não aceita inscrição', async () => {
    assert.equal((await admin.post(`/api/v1/webinars/${id}/status`, { status: 'paused' })).status, 200);
    assert.match(String((await visitor('GET', `/w/${slug}`)).body), /pausadas/);
    assert.equal((await visitor('POST', `/api/w/${slug}/register`, { name: 'Fabi', email: 'fabi@cliente.test', phone: '21977774444' })).status, 404);
  });
});
