import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { occurrences, toZoned, validateRecurrence } from '../src/domain/recurrence.js';
import { domainOf, normalizeEmail, normalizePhone, validBirthday } from '../src/domain/contact-data.js';
import { applyCustomFields, type FieldDef } from '../src/domain/custom-fields.js';
import { buildVoiceReport } from '../src/domain/voice-report.js';
import { byResultText, resultKind, resultTagsFor, retryUntil, ttsSeconds } from '../src/crm/voice.service.js';
import { decodeCsv, parseCsvText, suggestMapping } from '../src/crm/import-export.service.js';

const far = new Date('2100-01-01T00:00:00Z');
const days = (r: { starts: Date[] }, tz: string) => r.starts.map((d) => { const z = toZoned(d, tz); return `${z.y}-${String(z.m).padStart(2, '0')}-${String(z.d).padStart(2, '0')} ${String(z.h).padStart(2, '0')}:${String(z.mi).padStart(2, '0')}`; });

describe('recorrência', () => {
  test('mantém o horário de parede na mudança de horário de verão', () => {
    const r = occurrences(new Date('2030-03-08T14:00:00Z'), 'America/New_York', { freq: 'daily', interval: 1, count: 4 }, far);
    assert.deepEqual(days(r, 'America/New_York'), ['2030-03-08 09:00', '2030-03-09 09:00', '2030-03-10 09:00', '2030-03-11 09:00']);
    assert.equal(r.starts[3]!.getTime() - r.starts[2]!.getTime(), 24 * 3600_000);
    assert.equal(r.starts[2]!.getTime() - r.starts[1]!.getTime(), 23 * 3600_000, 'o dia da mudança tem 23 horas');
    assert.equal(r.ended, true);
  });

  test('mensal no dia 31 cai no último dia dos meses curtos', () => {
    const r = occurrences(new Date('2030-01-31T12:00:00Z'), 'America/Sao_Paulo', { freq: 'monthly', interval: 1, count: 4 }, far);
    assert.deepEqual(days(r, 'America/Sao_Paulo').map((d) => d.slice(0, 10)), ['2030-01-31', '2030-02-28', '2030-03-31', '2030-04-30']);
  });

  test('anual em 29 de fevereiro cai em 28 nos anos comuns', () => {
    const r = occurrences(new Date('2028-02-29T12:00:00Z'), 'UTC', { freq: 'yearly', interval: 1, count: 5 }, far);
    assert.deepEqual(days(r, 'UTC').map((d) => d.slice(0, 10)), ['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
  });

  test('semanal em vários dias, a cada duas semanas, até uma data', () => {
    const r = occurrences(new Date('2030-01-07T12:00:00Z'), 'UTC', { freq: 'weekly', interval: 2, byWeekday: [1, 5], until: '2030-02-04' }, far);
    assert.deepEqual(days(r, 'UTC').map((d) => d.slice(0, 10)), ['2030-01-07', '2030-01-11', '2030-01-21', '2030-01-25', '2030-02-04']);
    assert.equal(r.ended, true);
  });

  test('sem fim para no horizonte e retoma de onde parou', () => {
    const start = new Date('2030-01-01T10:00:00Z');
    const a = occurrences(start, 'UTC', { freq: 'daily', interval: 1 }, new Date('2030-01-11T00:00:00Z'));
    assert.equal(a.starts.length, 10);
    assert.equal(a.ended, false);
    const b = occurrences(start, 'UTC', { freq: 'daily', interval: 1 }, new Date('2030-01-21T00:00:00Z'), { skip: 10 });
    assert.equal(days(b, 'UTC')[0], '2030-01-11 10:00');
    assert.equal(b.starts.length, 10);
  });

  test('regras inválidas são recusadas', () => {
    assert.ok(validateRecurrence({ freq: 'daily', interval: 0 }));
    assert.ok(validateRecurrence({ freq: 'daily', interval: 1, byWeekday: [1] }));
    assert.ok(validateRecurrence({ freq: 'weekly', interval: 1, count: 501 }));
    assert.equal(validateRecurrence({ freq: 'weekly', interval: 1, byWeekday: [0, 6] }), null);
  });
});

describe('dados de contato', () => {
  test('telefone em E.164, com DDD do Brasil por padrão', () => {
    assert.equal(normalizePhone('(11) 98765-4321'), '+5511987654321');
    assert.equal(normalizePhone('11 3456-7890'), '+551134567890');
    assert.equal(normalizePhone('005511987654321'), '+5511987654321');
    assert.equal(normalizePhone('+1 202 555 0143'), '+12025550143');
    assert.equal(normalizePhone('98765-4321'), null, 'sem DDD não dá para saber');
    assert.equal(normalizePhone('abc'), null);
    // Do jeito que checkouts e o WhatsApp mandam: 55 sem "+", zero no DDD, sem o nono dígito.
    assert.equal(normalizePhone('5547988929539'), '+5547988929539');
    assert.equal(normalizePhone('047988929539'), '+5547988929539');
    assert.equal(normalizePhone('+55 47 8892-9539'), '+5547988929539');
    assert.equal(normalizePhone('554788929539'), '+5547988929539');
  });

  test('e-mail, domínio e aniversário', () => {
    assert.equal(normalizeEmail('  Ana@Exemplo.COM '), 'ana@exemplo.com');
    assert.equal(normalizeEmail('ana@exemplo'), null);
    assert.equal(domainOf('https://www.Exemplo.com.br/contato?x=1'), 'exemplo.com.br');
    assert.equal(domainOf('joao@empresa.com'), 'empresa.com');
    assert.equal(validBirthday(29, 2), true);
    assert.equal(validBirthday(29, 2, 2023), false);
    assert.equal(validBirthday(31, 4), false);
  });
});

describe('campos personalizados', () => {
  const defs: FieldDef[] = [
    { key: 'plano', label: 'Plano', type: 'select', options: [{ value: 'ouro', label: 'Ouro' }], required: true, archived: false },
    { key: 'valor', label: 'Valor', type: 'currency', options: [], required: false, archived: false },
    { key: 'ativo', label: 'Ativo', type: 'boolean', options: [], required: false, archived: false },
    { key: 'inicio', label: 'Início', type: 'date', options: [], required: false, archived: false },
    { key: 'velho', label: 'Velho', type: 'text', options: [], required: false, archived: true },
  ];

  test('converte e valida cada tipo', () => {
    const r = applyCustomFields(defs, { plano: 'Ouro', valor: 1990, ativo: 'sim', inicio: '2030-02-28' }, {}, { partial: false });
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.value, { plano: 'ouro', valor: 1990, ativo: true, inicio: '2030-02-28' });
    const bad = applyCustomFields(defs, { plano: 'prata', inicio: '2030-02-30', velho: 'x', outro: 1 }, {}, { partial: true });
    assert.deepEqual(bad.errors.map((e) => e.field).sort(), ['custom.inicio', 'custom.outro', 'custom.plano', 'custom.velho']);
  });

  test('obrigatório na criação e ao limpar; vazio remove', () => {
    assert.equal(applyCustomFields(defs, {}, {}, { partial: false }).errors[0]!.field, 'custom.plano');
    assert.equal(applyCustomFields(defs, { plano: '' }, { plano: 'ouro' }, { partial: true }).errors.length, 1);
    const r = applyCustomFields(defs, { valor: null }, { plano: 'ouro', valor: 5 }, { partial: true });
    assert.deepEqual(r.value, { plano: 'ouro' });
  });
});

describe('CSV', () => {
  test('lê UTF-8 com BOM e Windows-1252, com ; ou ,', () => {
    const latin = Buffer.from([0x4e, 0x6f, 0x6d, 0x65, 0x3b, 0x43, 0x69, 0x64, 0x61, 0x64, 0x65, 0x0a, 0x4a, 0x6f, 0xe3, 0x6f, 0x3b, 0x53, 0xe3, 0x6f, 0x20, 0x50, 0x61, 0x75, 0x6c, 0x6f]);
    assert.deepEqual(parseCsvText(decodeCsv(latin)), [['Nome', 'Cidade'], ['João', 'São Paulo']]);
    const utf = Buffer.concat([Buffer.from('﻿'), Buffer.from('nome,email\n"Silva, Ana",ana@x.com\n')]);
    assert.deepEqual(parseCsvText(decodeCsv(utf)), [['nome', 'email'], ['Silva, Ana', 'ana@x.com']]);
  });

  test('sugere o destino pelo cabeçalho', () => {
    assert.deepEqual(suggestMapping(['Nome', 'E-mail', 'Celular', 'CPF', 'Plano'], 'contacts', [{ key: 'plano', label: 'Plano' }]),
      { Nome: 'fullName', 'E-mail': 'email', Celular: 'phone', CPF: 'taxId', Plano: 'custom.plano' });
    assert.deepEqual(suggestMapping(['Empresa', 'CNPJ'], 'organizations', []), { Empresa: 'name', CNPJ: 'taxId' });
  });
});

describe('relatório de voz', () => {
  const counts = { total: 10, called: 8, inProgress: 0, answered: 5, machine: 1, noAnswer: 2, busy: 0, failed: 0, notCalled: 2, pressed: 1, whatsappSent: 0, smsSent: 2, silent: 0, whatsappQueued: 0 };
  test('ouviram até o final, desligaram cedo, retenção e faixas', () => {
    const r = buildVoiceReport(counts, [2, 4, 15, 29, 30], [{ key: '1', count: 1 }], { messageSeconds: 30, messageEstimated: false, earlySeconds: 5 });
    assert.equal(r.listenedAll, 2, 'tolerância de 1 s');
    assert.equal(r.hungUpEarly, 2);
    assert.equal(r.withSeconds, 5);
    assert.equal(r.medianSeconds, 15);
    assert.equal(r.avgSeconds, 16);
    assert.deepEqual(r.retention[0], { second: 0, count: 5 });
    assert.deepEqual(r.retention.at(-1), { second: 30, count: 2 });
    assert.equal(r.buckets.find((b) => b.label === 'Até 5 s')!.count, 2);
    assert.equal(r.buckets.find((b) => b.label === '30 a 60 s')!.count, 1);
  });
  test('caixa postal fora das contas e "pessoa com certeza"', () => {
    // Atenderam: 2, 4, 15, 29, 30 s (o de 15 s apertou tecla; o de 30 s também). Caixa postal: 30 e 31 s (áudio inteiro) e 12 s.
    const r = buildVoiceReport({ ...counts, machine: 3 }, [2, 4, 15, 29, 30], [{ key: '1', count: 2 }],
      { messageSeconds: 30, messageEstimated: false, earlySeconds: 5, machineDurations: [30, 31, 12], pressedDurations: [15, 30], answeredPressed: 2 });
    assert.equal(r.reached, 8, 'pessoa + caixa postal');
    assert.equal(r.avgSeconds, 16, 'a caixa postal não entra no tempo de quem atendeu');
    assert.equal(r.confirmedPeople, 4, '2 com tecla + 2 desligaram antes do fim sem tecla (2 e 4 s)');
    assert.equal(r.listenedNoKey, 1, 'ouviu até o fim sem tecla (29 s): pode ser caixa postal não identificada');
    assert.equal(r.machineWithSeconds, 3);
    assert.equal(r.machineListenedAll, 2);
    assert.equal(r.machineAvgSeconds, 24.3);
    const n = buildVoiceReport(counts, [10], [], { messageSeconds: null, messageEstimated: false, earlySeconds: 5, answeredPressed: 1 });
    assert.equal(n.confirmedPeople, 1, 'sem duração da mensagem: só quem apertou tecla');
    assert.equal(n.listenedNoKey, null);
  });
  test('sem duração da mensagem: não calcula "até o final"', () => {
    const r = buildVoiceReport(counts, [], [], { messageSeconds: null, messageEstimated: false, earlySeconds: 5 });
    assert.equal(r.listenedAll, null);
    assert.deepEqual(r.retention, []);
    assert.equal(r.avgSeconds, null);
  });
  test('prazo das novas tentativas e duração do texto falado', () => {
    const sent = new Date('2026-11-30T12:00:00Z');
    assert.equal(retryUntil({ retries: { times: 2, everyMinutes: 30 } } as never, sent)!.toISOString(), '2026-11-30T13:10:00.000Z');
    assert.equal(retryUntil({ retries: null } as never, sent), null);
    assert.equal(ttsSeconds('a'.repeat(140)), 11);
  });
});

describe('Velip: ctid e resultado', () => {
  test('ctid de 15 caracteres e as chaves para achar a ligação', async () => {
    const { velipCtid, ctidKey, recipientCtidKeys, velipPick, parseEvent } = await import('../src/infra/voice.js');
    const id = 'dd5b3ea9-66cf-45dc-b752-ff44ef1688a4';
    assert.equal(velipCtid(id), 'dd5b3ea966cf45d');
    assert.equal(velipCtid(`t-${id}`), 'tdd5b3ea966cf45');
    assert.deepEqual(recipientCtidKeys(id), ['dd5b3ea966cf4']);
    // A consulta da Velip devolve o ctid com 30 caracteres; a tela, com 15: os dois começam igual.
    assert.equal(ctidKey('dd5b3ea9-66cf-45dc-b752-ff44ef')!.slice(0, 13), 'dd5b3ea966cf4');
    assert.equal(ctidKey('dd5b3ea9-66cf-4'), 'dd5b3ea966cf4');
    assert.equal(ctidKey('qualquer'), null);
    // Retorno no formato do manual.
    assert.deepEqual(parseEvent('velip', 'velip', { cd_called_status: 'OK', cd_time_sec: 96, cd_resp1: '2', ctid: 'x' }).status, 'answered');
    assert.equal(parseEvent('velip', 'velip', { cd_called_status: 'NA', cd_time_sec: 0 }).status, 'no_answer');
    assert.equal(parseEvent('velip', 'velip', { cd_called_status: 'EK' }).status, 'failed');
    assert.equal(parseEvent('velip', 'velip', { cd_called_status: 'OK', cd_time_sec: '40', cd_resp1: '1' }).digits, '1');
    // Várias tentativas: vale a atendida; sem atendida, a última.
    assert.equal(velipPick([{ cd_status: 'NOANSWER' }, { cd_status: 'OK', dur: '9' }, { cd_status: 'BUSY' }])!.seconds, 9);
    assert.equal(velipPick([{ cd_status: 'NOANSWER', date: '2026-11-30', time_dial: '10:00:00' }, { cd_status: 'BUSY', date: '2026-11-30', time_dial: '10:30:00' }])!.status, 'busy');
    assert.equal(velipPick([]), null);
    // Retorno real da conta (30/11): cd_amdasw "MACHINE" / "HUMAN".
    assert.equal(parseEvent('velip', 'velip', { cd_called_status: 'OK', cd_time_sec: 60, cd_amdasw: 'MACHINE', ctid: 'd75c9d02659d43e' }).status, 'machine');
    assert.equal(parseEvent('velip', 'velip', { cd_called_status: 'OK', cd_time_sec: 59, cd_amdasw: 'HUMAN' }).status, 'answered');
    // Como a consulta real devolve: NA (não atendeu), IK (número inexistente), OK com duração.
    assert.equal(parseEvent('velip', 'velip', { cd_status: 'NA', dur: '0' }).status, 'no_answer');
    assert.equal(parseEvent('velip', 'velip', { cd_status: 'IK', cd_amdasw: 'MA', dur: '0' }).status, 'failed');
    assert.equal(velipPick([{ cd_status: 'NA', dur: '0' }, { cd_status: 'OK', cd_amdasw: 'ND', dur: '56' }])!.seconds, 56);
  });
});

describe('WhatsApp pelo resultado da ligação', () => {
  test('escolhe a mensagem pelo resultado final', () => {
    assert.equal(resultKind('answered'), 'answered');
    assert.equal(resultKind('machine'), 'machine');
    assert.equal(resultKind('no_answer'), 'missed');
    assert.equal(resultKind('busy'), 'missed');
    assert.equal(resultKind('failed'), null, 'número inexistente: nenhuma');
    const w = { text: 'A', machineText: 'B', missedText: '' };
    assert.equal(byResultText(w, 'answered'), 'A');
    assert.equal(byResultText(w, 'machine'), 'B');
    assert.equal(byResultText(w, 'missed'), '', 'em branco: não manda');
  });
});

describe('etiquetas pelo resultado da ligação', () => {
  test('atendeu, caixa postal, não atendeu e falha', () => {
    const rec = { success_tags: ['ans'], voice: { resultTags: { any: ['all'], machine: ['mac'], missed: ['mis'] } } as never };
    assert.deepEqual(resultTagsFor(rec, 'answered'), ['ans', 'all']);
    assert.deepEqual(resultTagsFor(rec, 'machine'), ['all', 'mac']);
    assert.deepEqual(resultTagsFor(rec, 'no_answer'), ['all', 'mis']);
    assert.deepEqual(resultTagsFor(rec, 'failed'), []);
    assert.deepEqual(resultTagsFor({ success_tags: ['ans'], voice: null }, 'machine'), [], 'sem etiquetas de resultado');
  });
});
