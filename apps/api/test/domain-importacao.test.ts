import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPhone, cleanPhones, isPlaceholderEmail, moneyToCents, parseSheetDate } from '../src/domain/import-normalize.js';

test('telefones do Pipedrive e do Excel viram +DDI', () => {
  const cases: [string, string | null][] = [
    ['41997810298', '+5541997810298'], ['55 91 8965-1413', '+5591989651413'], ['55 11 93364-3764', '+5511933643764'],
    ["'+55 83 9983-7655", '+5583999837655'], ['(47) 3333-4444', '+554733334444'], ['047 99999-0000', '+5547999990000'],
    ['1 (774) 606-6570', '+17746066570'], ['1 407 808-4660', '+14078084660'], ['351 960 480 788', '+351960480788'],
    ['44 7519 339111', '+447519339111'], ['81 80-4542-1082', '+818045421082'], ['41 77 258 28 79', '+41772582879'],
    ['33 7 62 54 55 48', '+33762545548'], ['61 481 192 458', '+61481192458'], ['598 95 864 491', '+59895864491'],
    ['0055 11 98888-7777', '+5511988887777'], ['55 11 92454-190955 11 92454-1909', '+5511924541909'], ['123', null], ['abc', null],
  ];
  for (const [raw, want] of cases) assert.equal(cleanPhone(raw), want, raw);
  assert.deepEqual(cleanPhones('55 47 9778-7001, 55 34 9712-2243'), { phones: ['+5547997787001', '+5534997122243'], invalid: [] });
});

test('e-mails de preenchimento, valores e datas', () => {
  for (const e of ['naopossuo@gmail.com', 'nao.possuo@hotmail.com', 'sem@email.com', 'teste@teste.com', 'x@x.com', 'naotem@gmail.com']) assert.equal(isPlaceholderEmail(e), true, e);
  for (const e of ['edilsonmoreira@gmail.com', 'nattylotos@hotmail.com', 'lucas.franco@ambev.com.br']) assert.equal(isPlaceholderEmail(e), false, e);
  assert.equal(moneyToCents('547812.9'), 54_781_290);
  assert.equal(moneyToCents('861007.35'), 86_100_735);
  assert.equal(moneyToCents('1.200.000,50'), 120_000_050);
  assert.equal(moneyToCents('R$ 1.500'), 150_000);
  assert.equal(moneyToCents('1,500.00'), 150_000);
  assert.equal(moneyToCents('200000'), 20_000_000);
  assert.equal(moneyToCents('abc'), null);
  assert.equal(parseSheetDate('2026-10-12'), '2026-10-12');
  assert.equal(parseSheetDate('12/10/2026'), '2026-10-12');
  assert.equal(parseSheetDate('31/02/2026'), null);
});

describe('importação: achar o contato e o que muda', () => {
  test('ordem ID, e-mail, telefone, nome; dúvida vai para revisão', async () => {
    const { decideMatch, planRow } = await import('../src/domain/contact-match.js');
    assert.deepEqual(decideMatch({ byId: 'x', byEmail: ['a'], byPhone: ['b'], byName: null }), { kind: 'match', id: 'x', via: 'id' });
    assert.deepEqual(decideMatch({ byId: null, byEmail: ['a'], byPhone: ['a'], byName: null }), { kind: 'match', id: 'a', via: 'email' });
    assert.equal(decideMatch({ byId: null, byEmail: ['a'], byPhone: ['b'], byName: null }).kind, 'ambiguous');
    assert.equal(decideMatch({ byId: null, byEmail: [], byPhone: ['a', 'b'], byName: null }).kind, 'ambiguous');
    assert.deepEqual(decideMatch({ byId: null, byEmail: [], byPhone: [], byName: ['n'] }), { kind: 'match', id: 'n', via: 'name' });
    assert.deepEqual(decideMatch({ byId: null, byEmail: [], byPhone: [], byName: null }), { kind: 'none' });
    assert.deepEqual([planRow('create', { kind: 'match', id: 'a', via: 'email' }), planRow('update', { kind: 'none' }), planRow('upsert', { kind: 'ambiguous', candidates: [], reason: '' })], ['skip', 'skip', 'review']);
  });
  test('vazio não apaga, "só completar" não troca, nome estranho não troca um nome bom', async () => {
    const { diffContact, nameKey } = await import('../src/domain/contact-match.js');
    assert.deepEqual(diffContact({ first_name: 'Ana', job_title: 'A' }, { first_name: 'Ana', job_title: '' }, 'overwrite').fields, []);
    assert.deepEqual(diffContact({ first_name: 'Ana', job_title: 'A' }, { job_title: 'B' }, 'fill').fields, []);
    assert.deepEqual(diffContact({ first_name: 'Ana', job_title: 'A' }, { job_title: 'B' }, 'overwrite').after, { job_title: 'B' });
    assert.deepEqual(diffContact({ first_name: 'Ana', last_name: 'Lima' }, { first_name: 'sem nome' }, 'overwrite').fields, []);
    assert.deepEqual(diffContact({ first_name: 'Sem nome' }, { first_name: 'Bia', last_name: 'Reis' }, 'fill').after, { first_name: 'Bia', last_name: 'Reis' });
    assert.deepEqual(diffContact({ birth_day: 3, birth_month: 4, birth_year: 1980 }, { birth_day: 3, birth_month: 4, birth_year: null }, 'overwrite').fields, [], 'sem o ano não apaga o ano');
    assert.equal(nameKey('  José  da Silva'), 'jose da silva');
    assert.equal(nameKey('Maria'), null, 'só o primeiro nome não serve');
  });
});
