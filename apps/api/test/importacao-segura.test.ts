import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { base32Decode, totpAt } from '../src/domain/totp.js';
import { DispatcherService } from '../src/crm/dispatcher.service.js';
import { Browser, createDatabase, createUser, dropDatabase, startApi, type Fixture } from './helpers.js';

let f: Fixture;
let app: NestFastifyApplication;
let ip = 0;
let admin: Browser;
let sales: Browser;
let adminB: Browser;
const ids = {} as Record<'ana' | 'bia' | 'caio' | 'davi' | 'eva1' | 'eva2' | 'fabio' | 'gil' | 'novo', string>;
let imp1 = '';

async function login(email: string, mfa: boolean): Promise<Browser> {
  const b = new Browser(app, `10.67.0.${++ip}`);
  assert.equal((await b.login(email)).status, 200);
  if (mfa) {
    const s = await b.post('/api/v1/auth/mfa/setup');
    assert.equal((await b.post('/api/v1/auth/mfa/enable', { code: totpAt(base32Decode(s.body.secret), Date.now()) })).status, 200);
  }
  return b;
}

async function contact(body: Record<string, unknown>) {
  const r = await admin.post('/api/v1/contacts', body);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id as string;
}

type Job = Record<string, unknown> & { id: string; status: string; createdCount: number; updatedCount: number; unchangedCount: number; skippedCount: number; errorCount: number; reviewCount: number; pendingReview: number };

/** Envia, confere a prévia e importa até terminar. */
async function importCsv(name: string, lines: string[], options: Record<string, unknown>) {
  const up = await admin.upload('/api/v1/imports/upload?entity=contacts', name, lines.join('\n'), 'text/csv');
  assert.equal(up.status, 201, JSON.stringify(up.body));
  const body = { fileId: up.body.fileId, entity: 'contacts', mapping: up.body.suggestedMapping, options };
  const preview = await admin.post('/api/v1/imports/preview', body);
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  const start = await admin.post('/api/v1/imports', body);
  assert.equal(start.status, 201, JSON.stringify(start.body));
  for (let i = 0; i < 60; i++) {
    await app.get(DispatcherService).runOnce(60_000);
    if ((await admin.get(`/api/v1/imports/${start.body.id}`)).body.status === 'done') break;
  }
  const job = (await admin.get(`/api/v1/imports/${start.body.id}`)).body as Job;
  assert.equal(job.status, 'done', JSON.stringify(job));
  return { job, preview: preview.body as { counts: Record<string, number>; tagExists: boolean } };
}

const row = async (id: string) => (await f.admin.query<{ first_name: string; last_name: string | null; job_title: string | null; deleted_at: Date | null; address: Record<string, string> }>(
  'select first_name, last_name, job_title, deleted_at, address from contacts where id = $1', [id])).rows[0];
const phones = async (id: string) => (await f.admin.query<{ e164: string }>('select e164 from contact_phones where contact_id = $1 order by e164', [id])).rows.map((r) => r.e164);
const emails = async (id: string) => (await f.admin.query<{ email: string }>('select email from contact_emails where contact_id = $1 order by email', [id])).rows.map((r) => r.email);
const byName = async (first: string) => (await f.admin.query<{ id: string }>('select id from contacts where tenant_id = $1 and first_name = $2 and deleted_at is null order by created_at', [f.tenantA, first])).rows.map((r) => r.id);
const tagOf = async (name: string) => (await f.admin.query<{ id: string }>('select id from tags where tenant_id = $1 and name = $2', [f.tenantA, name])).rows[0]!.id;

before(async () => {
  f = await createDatabase();
  ({ app } = await startApi(f));
  await createUser(f, 'admin@a.test', [{ tenant: f.tenantA, role: 'admin' }]);
  await createUser(f, 'vendas@a.test', [{ tenant: f.tenantA, role: 'sales' }]);
  await createUser(f, 'admin@b.test', [{ tenant: f.tenantB, role: 'admin' }]);
  admin = await login('admin@a.test', true);
  sales = await login('vendas@a.test', false);
  adminB = await login('admin@b.test', true);
  ids.ana = await contact({ firstName: 'Ana', lastName: 'Antiga', jobTitle: 'Analista', emails: [{ email: 'ana@empresa.com.br', isPrimary: true }], phones: [{ number: '11 91111-0001' }] });
  ids.bia = await contact({ firstName: 'Bia', lastName: 'Fone', phones: [{ number: '11 92222-0002' }] });
  ids.caio = await contact({ firstName: 'Caio', lastName: 'Id', jobTitle: 'Estagiário' });
  ids.davi = await contact({ firstName: 'Davi', lastName: 'Nome' });
  ids.eva1 = await contact({ firstName: 'Eva', lastName: 'Igual' });
  ids.eva2 = await contact({ firstName: 'Eva', lastName: 'Igual' });
  ids.fabio = await contact({ firstName: 'Fabio', lastName: 'Email', emails: [{ email: 'fabio@empresa.com.br', isPrimary: true }] });
  ids.gil = await contact({ firstName: 'Gil', lastName: 'Fone', phones: [{ number: '11 93333-0003' }] });
});

after(async () => {
  await app?.close();
  if (f) await dropDatabase(f);
});

const FILE = () => [
  'ID;Nome;E-mail;Telefone;Cargo;Cidade',
  `${ids.caio};Caio Novo Nome;;;Diretor;`,
  ';Ana Antiga; ANA@EMPRESA.COM.BR ;;Gerente;',
  ';Bia Fone;bia@empresa.com.br;(11) 9 2222-0002;;São Paulo',
  ';Novo Contato;novo@empresa.com.br;11 94444-0004;;',
  ';Davi Nome;;11 95555-0005;;',
  ';Eva Igual;;11 96666-0006;;',
  ';Fabio Email;fabio@empresa.com.br;11 93333-0003;;',
  ';Ana Antiga;ana@empresa.com.br;;;',
];

describe('Importação inteligente (atualiza sem duplicar)', () => {
  test('prévia e importação: ID, e-mail, telefone e nome completo; novo; campos vazios preservados; dúvidas vão para revisão', async () => {
    const { job, preview } = await importCsv('base.csv', FILE(), { mode: 'upsert', matchByName: true, tagName: 'IMPORTACAO_T1' });
    imp1 = job.id;
    assert.deepEqual([preview.counts.create, preview.counts.update, preview.counts.review, preview.counts.error], [1, 5, 2, 0], JSON.stringify(preview));
    assert.equal(preview.tagExists, false);
    assert.deepEqual([job.createdCount, job.updatedCount, job.unchangedCount, job.reviewCount, job.errorCount], [1, 4, 1, 2, 0], JSON.stringify(job));
    assert.equal(job.tagName, 'IMPORTACAO_T1');
    // 1. Pelo ID: atualiza, sem trocar o ID.
    assert.deepEqual([(await row(ids.caio))!.first_name, (await row(ids.caio))!.last_name, (await row(ids.caio))!.job_title], ['Caio', 'Novo Nome', 'Diretor']);
    // 2. Pelo e-mail (maiúsculas e espaços não atrapalham); 7. célula vazia não apaga o cargo.
    assert.equal((await row(ids.ana))!.job_title, 'Gerente');
    assert.deepEqual(await emails(ids.ana), ['ana@empresa.com.br']);
    // 3. Pelo telefone (com o 9 e parênteses); 6. e-mail novo complementa.
    assert.deepEqual(await emails(ids.bia), ['bia@empresa.com.br']);
    assert.deepEqual(await phones(ids.bia), ['+5511922220002']);
    assert.equal((await row(ids.bia))!.address.city, 'São Paulo');
    // 5. Pelo nome completo (contato sem telefone e sem e-mail): ganha o telefone.
    assert.deepEqual(await phones(ids.davi), ['+5511955550005']);
    // 4. Novo, com a etiqueta da importação; quem já existia não recebe a etiqueta.
    const novo = await byName('Novo');
    assert.equal(novo.length, 1);
    ids.novo = novo[0]!;
    const tag = await tagOf('IMPORTACAO_T1');
    const tagged = (await admin.get(`/api/v1/contacts?tagId=${tag}`)).body as { total: number; items: { id: string }[] };
    assert.deepEqual(tagged.items.map((c) => c.id), [ids.novo], '10. a etiqueta acha os contatos da importação');
    // Dúvidas: duas Evas sem telefone; o e-mail do Fabio e o telefone do Gil.
    assert.deepEqual(await phones(ids.eva1), []);
    assert.deepEqual(await phones(ids.fabio), []);
    assert.deepEqual(await phones(ids.gil), ['+5511933330003']);
  });

  test('8. importar o mesmo arquivo de novo não cria nada nem repete telefone, e-mail ou etiqueta', async () => {
    const before = (await f.admin.query<{ n: number }>('select count(*)::int as n from contacts where tenant_id = $1', [f.tenantA])).rows[0]!.n;
    const { job } = await importCsv('base-de-novo.csv', FILE(), { mode: 'upsert', matchByName: true, tagName: 'IMPORTACAO_T1', tagUpdated: true });
    assert.equal(job.createdCount, 0);
    assert.equal((await f.admin.query<{ n: number }>('select count(*)::int as n from contacts where tenant_id = $1', [f.tenantA])).rows[0]!.n, before);
    assert.deepEqual(await emails(ids.bia), ['bia@empresa.com.br']);
    assert.deepEqual(await phones(ids.davi), ['+5511955550005']);
    const dup = await f.admin.query('select contact_id, tag_id, count(*) from contact_tags group by 1, 2 having count(*) > 1');
    assert.equal(dup.rowCount, 0);
    // Esta segunda importação só pôs a etiqueta: reverte já para não atrapalhar os próximos testes.
    assert.equal((await admin.post(`/api/v1/imports/${job.id}/revert`, { confirm: true })).status, 200);
  });

  test('revisão: escolher o contato certo ou ignorar', async () => {
    const r = await admin.get(`/api/v1/imports/${imp1}/review`);
    assert.equal(r.status, 200);
    const rows = r.body as { row: number; reason: string; candidates: { id: string }[] }[];
    assert.equal(rows.length, 2);
    const eva = rows.find((x) => x.candidates.some((c) => c.id === ids.eva1))!;
    assert.match(eva.reason, /mais de um contato com este nome/);
    const fabio = rows.find((x) => x.candidates.some((c) => c.id === ids.fabio))!;
    assert.ok(fabio.candidates.some((c) => c.id === ids.gil), 'e-mail de um e telefone de outro');
    assert.equal((await admin.post(`/api/v1/imports/${imp1}/review/${eva.row}`, { action: 'update', contactId: ids.fabio })).status, 422, 'só um dos sugeridos');
    assert.equal((await admin.post(`/api/v1/imports/${imp1}/review/${eva.row}`, { action: 'update', contactId: ids.eva1 })).status, 200);
    assert.deepEqual(await phones(ids.eva1), ['+5511966660006']);
    assert.equal((await admin.post(`/api/v1/imports/${imp1}/review/${fabio.row}`, { action: 'skip' })).status, 200);
    assert.equal((await admin.post(`/api/v1/imports/${imp1}/review/${fabio.row}`, { action: 'skip' })).status, 409, 'linha já decidida');
    assert.equal(((await admin.get(`/api/v1/imports/${imp1}`)).body as Job).pendingReview, 0);
  });

  test('uma importação de contatos por vez', async () => {
    const a = await admin.upload('/api/v1/imports/upload?entity=contacts', 'a.csv', 'Nome\nUm', 'text/csv');
    const b = await admin.upload('/api/v1/imports/upload?entity=contacts', 'b.csv', 'Nome\nDois', 'text/csv');
    const s1 = await admin.post('/api/v1/imports', { fileId: a.body.fileId, entity: 'contacts', mapping: a.body.suggestedMapping });
    assert.equal(s1.status, 201);
    const s2 = await admin.post('/api/v1/imports', { fileId: b.body.fileId, entity: 'contacts', mapping: b.body.suggestedMapping });
    assert.equal(s2.status, 409);
    assert.equal((await admin.post(`/api/v1/imports/${s1.body.id}/cancel`)).status, 200);
  });
});

describe('Reverter importação', () => {
  test('13–16. criados vão para a lixeira, atualizados voltam, o que mudou depois vira conflito', async () => {
    // Depois da importação, alguém muda o cargo da Ana à mão.
    assert.equal((await admin.patch(`/api/v1/contacts/${ids.ana}`, { jobTitle: 'Coordenadora' })).status, 200);
    const sum = await admin.get(`/api/v1/imports/${imp1}/revert`);
    assert.equal(sum.status, 200);
    assert.deepEqual([sum.body.created, sum.body.updated, sum.body.canRevert], [1, 5, true], JSON.stringify(sum.body));
    assert.equal((await admin.post(`/api/v1/imports/${imp1}/revert`, {})).status, 422, 'precisa confirmar');
    const r = await admin.post(`/api/v1/imports/${imp1}/revert`, { confirm: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([r.body.removed, r.body.restored, r.body.conflicts], [1, 4, 1], JSON.stringify(r.body));
    // 14. O contato criado sumiu (lixeira).
    assert.equal((await admin.get(`/api/v1/contacts/${ids.novo}`)).status, 404);
    assert.ok((await row(ids.novo))!.deleted_at);
    // 15. Os atualizados voltaram.
    assert.deepEqual([(await row(ids.caio))!.first_name, (await row(ids.caio))!.last_name, (await row(ids.caio))!.job_title], ['Caio', 'Id', 'Estagiário']);
    assert.deepEqual(await emails(ids.bia), []);
    assert.deepEqual(await phones(ids.bia), ['+5511922220002'], 'o telefone que já existia fica');
    assert.equal((await row(ids.bia))!.address.city, undefined);
    assert.deepEqual(await phones(ids.davi), []);
    assert.deepEqual(await phones(ids.eva1), [], 'a linha decidida na revisão também volta');
    // 16. A mudança feita depois não foi sobrescrita.
    assert.equal((await row(ids.ana))!.job_title, 'Coordenadora');
    assert.equal((await admin.post(`/api/v1/imports/${imp1}/revert`, { confirm: true })).status, 409, 'não reverte duas vezes');
    const c = await admin.get(`/api/v1/imports/${imp1}/conflicts`);
    assert.equal(c.body.length, 1);
    assert.deepEqual(c.body[0].conflict.fields[0], { field: 'job_title', before: 'Analista', after: 'Gerente', current: 'Coordenadora' });
    assert.equal((await admin.post(`/api/v1/imports/${imp1}/conflicts/${c.body[0].id}`, { action: 'restore' })).status, 200);
    assert.equal((await row(ids.ana))!.job_title, 'Analista');
    assert.equal((await admin.get(`/api/v1/imports/${imp1}/conflicts`)).body.length, 0);
  });
});

describe('Exclusão em lote por etiqueta e lixeira', () => {
  test('11–12, 17. só os criados pela importação; os antigos com a etiqueta ficam; restaurar volta com telefone e etiqueta', async () => {
    const { job } = await importCsv('lote.csv', ['Nome;Telefone', 'Lote Um;11 97777-0001', 'Lote Dois;11 97777-0002', 'Bia Fone;11 92222-0002'],
      { mode: 'upsert', tagName: 'LOTE_T3', tagUpdated: true });
    assert.deepEqual([job.createdCount, job.updatedCount], [2, 1]);
    const tag = await tagOf('LOTE_T3');
    assert.equal((await sales.post('/api/v1/contact-batch/preview', { tagId: tag })).status, 403);
    assert.equal((await adminB.post('/api/v1/contact-batch/preview', { tagId: tag })).status, 404, 'outra empresa não acha a etiqueta');
    const all = await admin.post('/api/v1/contact-batch/preview', { tagId: tag });
    assert.equal(all.body.count, 3);
    const p = await admin.post('/api/v1/contact-batch/preview', { tagId: tag, importId: job.id });
    assert.deepEqual([p.body.count, p.body.kept, p.body.imports[0].id], [2, 1, job.id]);
    assert.equal((await admin.post('/api/v1/contact-batch/delete', { tagId: tag, importId: job.id, confirm: 'errado', expected: 2 })).status, 422);
    assert.equal((await admin.post('/api/v1/contact-batch/delete', { tagId: tag, importId: job.id, confirm: 'lote_t3', expected: 5 })).status, 409, 'a quantidade mudou');
    const d = await admin.post('/api/v1/contact-batch/delete', { tagId: tag, importId: job.id, confirm: 'lote_t3', expected: 2 });
    assert.equal(d.status, 200, JSON.stringify(d.body));
    assert.equal(d.body.deleted, 2);
    assert.deepEqual(await byName('Lote'), []);
    assert.equal((await row(ids.bia))!.deleted_at, null, '12. a Bia, que já existia, ficou');
    // Excluído não é achado pelo número (nem cria duplicidade com ele).
    assert.equal((await admin.get('/api/v1/contacts?q=97777-0001')).body.total, 0);
    const trash = await admin.get('/api/v1/contact-trash');
    const del = trash.body.deletions.find((x: { id: string }) => x.id === d.body.deletionId);
    assert.deepEqual([del.kind, del.contactCount, del.inTrash, trash.body.days], ['import', 2, 2, 30]);
    const back = await admin.post(`/api/v1/contact-trash/${d.body.deletionId}/restore`, {});
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(back.body.restored, 2);
    const um = (await f.admin.query<{ id: string }>("select id from contacts where tenant_id = $1 and first_name = 'Lote' and last_name = 'Um'", [f.tenantA])).rows[0]!.id;
    assert.deepEqual(await phones(um), ['+5511977770001']);
    assert.equal((await admin.post('/api/v1/contact-batch/preview', { tagId: tag })).body.count, 3, 'a etiqueta voltou junto');
    // Excluir de novo e apagar de vez (com confirmação).
    const d2 = await admin.post('/api/v1/contact-batch/delete', { tagId: tag, importId: job.id, confirm: 'LOTE_T3', expected: 2 });
    assert.equal((await admin.post(`/api/v1/contact-trash/${d2.body.deletionId}/purge`, { confirm: 'sim' })).status, 422);
    const pg = await admin.post(`/api/v1/contact-trash/${d2.body.deletionId}/purge`, { confirm: 'excluir definitivamente' });
    assert.deepEqual(pg.body, { purged: 2 });
    assert.equal((await f.admin.query("select 1 from contacts where first_name = 'Lote' and tenant_id = $1", [f.tenantA])).rowCount, 0);
    assert.equal((await admin.put('/api/v1/contact-trash/settings', { days: 45 })).body.days, 45);
  });
});

describe('Milhares de linhas', () => {
  test('18. 3 mil contatos: importar, importar de novo sem duplicar e reverter tudo', async () => {
    const lines = ['Nome;E-mail;Telefone'];
    for (let i = 0; i < 3000; i++) lines.push(`Massa ${i};massa${i}@lote.com;21 9${String(30000000 + i).slice(-8)}`);
    const t0 = Date.now();
    const first = await importCsv('massa.csv', lines, { mode: 'upsert', tagName: 'MASSA' });
    assert.equal(first.job.createdCount, 3000);
    const again = await importCsv('massa-2.csv', lines, { mode: 'upsert' });
    assert.deepEqual([again.job.createdCount, again.job.unchangedCount], [0, 3000]);
    const r = await admin.post(`/api/v1/imports/${first.job.id}/revert`, { confirm: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([r.body.removed, r.body.conflicts], [3000, 0]);
    assert.deepEqual(await byName('Massa'), []);
    assert.ok(Date.now() - t0 < 240_000);
  });
});

describe('Campos obrigatórios ao marcar ganho', () => {
  test('administradora, grupo e cota, objetivo, aniversário, data e valor: a janela de ganho grava tudo junto', async () => {
    const pl = await admin.post('/api/v1/pipelines', { name: 'Consórcio Ganho' });
    assert.equal(pl.status, 201);
    const won = (pl.body.stages as { id: string; kind: string }[]).find((s) => s.kind === 'won')!;
    const adm = await admin.post('/api/v1/custom-fields', { entity: 'deal', key: 'administradora', label: 'Administradora', type: 'select', options: [{ value: 'porto', label: 'Porto' }, { value: 'embracon', label: 'Embracon' }] });
    assert.equal(adm.status, 201, JSON.stringify(adm.body));
    assert.equal((await admin.post('/api/v1/custom-fields', { entity: 'deal', key: 'grupo_cota', label: 'Grupo e cota', type: 'text' })).status, 201);
    const req = ['value', 'closed_at', 'contact_birthday', 'custom.administradora', 'custom.grupo_cota'];
    assert.equal((await sales.put('/api/v1/pipelines/won-requirements', { requiredFields: req })).status, 403);
    assert.equal((await admin.put('/api/v1/pipelines/won-requirements', { requiredFields: ['custom.nao_existe'] })).status, 422);
    const w = await admin.put('/api/v1/pipelines/won-requirements', { requiredFields: req });
    assert.equal(w.status, 200, JSON.stringify(w.body));
    assert.ok(w.body.stages >= 1);
    const cliente = await contact({ firstName: 'Cliente', lastName: 'Ganho' });
    const d = await admin.post('/api/v1/deals', { pipelineId: pl.body.id, title: 'Carta 300 mil', contactId: cliente });
    assert.equal(d.status, 201, JSON.stringify(d.body));
    const miss = await admin.post(`/api/v1/deals/${d.body.id}/move`, { stageId: won.id });
    assert.equal(miss.status, 422);
    assert.equal(miss.body.type, 'stage-requirements');
    assert.deepEqual(miss.body.errors.map((e: { field: string }) => e.field).sort(), ['closedAt', 'contactBirthday', 'custom.administradora', 'custom.grupo_cota', 'valueCents']);
    const ok = await admin.post(`/api/v1/deals/${d.body.id}/move`, {
      stageId: won.id, closedAt: '2026-10-20',
      fields: { valueCents: 30_000_000, custom: { administradora: 'porto', grupo_cota: '1234 / 056' }, contactBirthday: { day: 15, month: 3, year: 1980 } },
    });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.deepEqual([ok.body.status, ok.body.valueCents, ok.body.custom.administradora, ok.body.custom.grupo_cota, ok.body.closedAt.slice(0, 10)],
      ['won', 30_000_000, 'porto', '1234 / 056', '2026-10-20']);
    assert.deepEqual((await admin.get(`/api/v1/contacts/${cliente}`)).body.birthday, { day: 15, month: 3, year: 1980 });
    // Em lote: sem os campos fica de fora; o administrador pode fechar negócios antigos assim mesmo.
    const old = await admin.post('/api/v1/deals', { pipelineId: pl.body.id, title: 'Negócio antigo' });
    const b1 = await admin.post('/api/v1/deals/bulk-close', { ids: [old.body.id], outcome: 'won', closedAt: '2025-05-10' });
    assert.deepEqual([b1.body.closed, b1.body.skipped.length], [0, 1]);
    assert.equal((await sales.post('/api/v1/deals/bulk-close', { ids: [old.body.id], outcome: 'won', closedAt: '2025-05-10', ignoreRequirements: true })).status, 403);
    const b2 = await admin.post('/api/v1/deals/bulk-close', { ids: [old.body.id], outcome: 'won', closedAt: '2025-05-10', ignoreRequirements: true });
    assert.equal(b2.body.closed, 1, JSON.stringify(b2.body));
    assert.equal((await admin.put('/api/v1/pipelines/won-requirements', { requiredFields: [] })).status, 200);
  });

  test('"não sei agora" fecha sem o aniversário e cria a tarefa; opção repetida (acento/maiúscula) não entra', async () => {
    const pl = await admin.post('/api/v1/pipelines', { name: 'Aniversário depois' });
    const won = (pl.body.stages as { id: string; kind: string }[]).find((s) => s.kind === 'won')!;
    assert.equal((await admin.put('/api/v1/pipelines/won-requirements', { requiredFields: ['contact_birthday'] })).status, 200);
    const cli = await contact({ firstName: 'Sem', lastName: 'Data' });
    const d = await admin.post('/api/v1/deals', { pipelineId: pl.body.id, title: 'Sem data', contactId: cli });
    assert.equal((await admin.post(`/api/v1/deals/${d.body.id}/move`, { stageId: won.id })).status, 422);
    const ok = await admin.post(`/api/v1/deals/${d.body.id}/move`, { stageId: won.id, fields: { birthdayLater: true } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const t = await f.admin.query<{ title: string }>("select title from activities where deal_id = $1 and type = 'task'", [d.body.id]);
    assert.deepEqual(t.rows.map((r) => r.title), ['Atualizar o aniversário de Sem Data']);
    assert.equal((await admin.put('/api/v1/pipelines/won-requirements', { requiredFields: [] })).status, 200);
    const fld = await admin.post('/api/v1/custom-fields', { entity: 'deal', key: 'adm_teste', label: 'Adm teste', type: 'select', options: [{ value: 'porto', label: 'Porto Seguro' }] });
    const dup = await admin.patch(`/api/v1/custom-fields/${fld.body.id}`, { options: [{ value: 'porto', label: 'Porto Seguro' }, { value: 'porto_2', label: 'porto  SEGURO' }] });
    assert.equal(dup.status, 422);
    assert.match(dup.body.errors[0].message, /já existe como "Porto Seguro"/);
  });

  test('campo de texto vira lista de opções (os textos já gravados viram opções)', async () => {
    const fld = await admin.post('/api/v1/custom-fields', { entity: 'deal', key: 'objetivo', label: 'Objetivo da compra', type: 'text' });
    assert.equal(fld.status, 201);
    const pl = (await admin.get('/api/v1/pipelines')).body[0];
    const d = await admin.post('/api/v1/deals', { pipelineId: pl.id, title: 'Com objetivo', custom: { objetivo: 'Casa própria' } });
    assert.equal(d.status, 201, JSON.stringify(d.body));
    const conv = await admin.patch(`/api/v1/custom-fields/${fld.body.id}`, { type: 'select' });
    assert.equal(conv.status, 200, JSON.stringify(conv.body));
    assert.equal(conv.body.type, 'select');
    assert.deepEqual(conv.body.options, [{ value: 'Casa própria', label: 'Casa própria' }]);
    const more = await admin.patch(`/api/v1/custom-fields/${fld.body.id}`, { options: [...conv.body.options, { value: 'investimento', label: 'Investimento' }] });
    assert.equal(more.body.options.length, 2);
    assert.equal((await admin.patch(`/api/v1/custom-fields/${fld.body.id}`, { type: 'select' })).status, 200, 'já é lista: nada muda');
    // Sem nenhum texto gravado: vira lista vazia, para cadastrar as opções depois.
    const empty = await admin.post('/api/v1/custom-fields', { entity: 'deal', key: 'adm_vazia', label: 'Administradora', type: 'text' });
    const ev = await admin.patch(`/api/v1/custom-fields/${empty.body.id}`, { type: 'select' });
    assert.equal(ev.status, 200, JSON.stringify(ev.body));
    assert.deepEqual([ev.body.type, ev.body.options], ['select', []]);
    const add = await admin.patch(`/api/v1/custom-fields/${empty.body.id}`, { options: [{ value: 'yamaha', label: 'Yamaha' }] });
    assert.equal(add.status, 200, JSON.stringify(add.body));
    const num = await admin.post('/api/v1/custom-fields', { entity: 'deal', key: 'parcelas', label: 'Parcelas', type: 'number' });
    assert.equal((await admin.patch(`/api/v1/custom-fields/${num.body.id}`, { type: 'select' })).status, 422);
  });
});

describe('mover todos os negócios de uma etapa', () => {
  test('conta, move os em andamento e não marca o evento para automações quando pedido', async () => {
    const pl = await admin.post('/api/v1/pipelines', { name: 'Funil em massa' });
    const open = (pl.body.stages as { id: string; kind: string }[]).filter((s) => s.kind === 'open');
    const won = (pl.body.stages as { id: string; kind: string }[]).find((s) => s.kind === 'won')!;
    const [a, b] = [open[0]!, open[1]!];
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await admin.post('/api/v1/deals', { pipelineId: pl.body.id, stageId: a.id, title: `Lista ${i}` })).body.id);
    const dry = await admin.post('/api/v1/deals/bulk-move', { fromStageId: a.id, toStageId: b.id, dryRun: true });
    assert.equal(dry.status, 200, JSON.stringify(dry.body));
    assert.equal(dry.body.count, 3);
    assert.equal((await admin.post('/api/v1/deals/bulk-move', { fromStageId: a.id, toStageId: won.id })).status, 400, 'ganho/perdido: usar fechar em massa');
    assert.equal((await admin.post('/api/v1/deals/bulk-move', { fromStageId: a.id, toStageId: a.id })).status, 400);
    const moved = await admin.post('/api/v1/deals/bulk-move', { fromStageId: a.id, toStageId: b.id });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    assert.equal(moved.body.moved, 3);
    const st = (await f.admin.query<{ stage_id: string }>('select stage_id from deals where id = any($1::uuid[])', [ids])).rows;
    assert.ok(st.every((x) => x.stage_id === b.id));
    const ev = (await f.admin.query<{ data: { silent?: boolean } }>(`select data from timeline_entries where deal_id = any($1::uuid[]) and kind = 'deal.stage_changed'`, [ids])).rows;
    assert.equal(ev.length, 3);
    assert.ok(ev.every((e) => e.data.silent === true), 'sem automações por padrão');
    // Com automações: o evento não é marcado.
    const again = await admin.post('/api/v1/deals/bulk-move', { fromStageId: b.id, toStageId: a.id, runAutomations: true });
    assert.equal(again.body.moved, 3);
    const ev2 = (await f.admin.query<{ data: { silent?: boolean } }>(`select data from timeline_entries where deal_id = any($1::uuid[]) and kind = 'deal.stage_changed' and data->>'toStage' is not null order by occurred_at desc limit 3`, [ids])).rows;
    assert.ok(ev2.every((e) => !e.data.silent));
  });
});
