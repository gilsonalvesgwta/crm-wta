import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkoutPhone, findUtm, greennAction, parsePeriodEnd, prefillGreennLinks, readGreennEvent, secretMatches } from '../src/domain/greenn.js';
import { allows, within } from '../src/domain/plans.js';
import { PALETTES, buildTheme } from '../src/domain/theme.js';

const sale = {
  type: 'sale', currentStatus: 'paid', product: { id: 5001, type: 'TRANSACTION' }, sale: { id: 777 },
  client: { name: ' Ana ', email: ' Ana@Ex.COM ', cellphone: '+55 11 90000-0000' },
};

test('Greenn: lê venda e contrato, decide a ação e recusa corpo inválido', () => {
  const r = readGreennEvent(sale);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.event.customer?.email, 'ana@ex.com');
  assert.equal(r.event.productId, '5001');
  assert.equal(greennAction(r.event), 'grant');
  const sub = readGreennEvent({ ...sale, product: { id: 5001, type: 'SUBSCRIPTION' } });
  assert.ok(sub.ok && greennAction(sub.event) === 'none', 'venda de assinatura: quem decide é o contrato');
  for (const [status, action] of [['refunded', 'revoke'], ['chargedback', 'revoke'], ['waiting_payment', 'none']] as const) {
    const e = readGreennEvent({ ...sale, currentStatus: status });
    assert.ok(e.ok && greennAction(e.event) === action, status);
  }
  const c = (status: string) => readGreennEvent({ type: 'contract', currentStatus: status, product: { id: 1 }, contract: { id: 2 }, client: { email: 'a@b.co' } });
  for (const [status, action] of [['paid', 'grant'], ['trialing', 'grant'], ['canceled', 'until_period_end'], ['unpaid', 'until_period_end']] as const) {
    const e = c(status);
    assert.ok(e.ok && greennAction(e.event) === action, status);
  }
  assert.deepEqual(readGreennEvent([]), { ok: false, reason: 'corpo_invalido' });
  assert.deepEqual(readGreennEvent({ ...sale, client: { email: 'x' } }), { ok: false, reason: 'email_invalido' });
  assert.deepEqual(readGreennEvent({ ...sale, sale: {} }), { ok: false, reason: 'venda_ausente' });
});

test('Greenn: fim do período no horário de Brasília e segredo comparado por inteiro', () => {
  assert.equal(parsePeriodEnd('2026-11-08 12:00:00')?.toISOString(), '2026-11-08T15:00:00.000Z');
  assert.equal(parsePeriodEnd('2026-11-08')?.toISOString(), '2026-11-09T02:59:59.000Z');
  assert.equal(parsePeriodEnd('ontem'), null);
  assert.equal(secretMatches('abc-segredo', 'abc-segredo'), true);
  assert.equal(secretMatches('abc-segred', 'abc-segredo'), false);
  assert.equal(secretMatches('', ''), false);
});

test('plano: sem plano não há limite; recurso ausente é negado; número nulo é ilimitado', () => {
  assert.equal(allows(null, 'custom_domain'), true);
  assert.equal(allows({}, 'custom_domain'), false);
  assert.equal(within({ max_users: 3 }, 'max_users', 3), true);
  assert.equal(within({ max_users: 3 }, 'max_users', 4), false);
  assert.equal(within({ max_users: null }, 'max_users', 999), true);
});

test('as paletas prontas passam nas regras de contraste', () => {
  for (const p of PALETTES) {
    const r = buildTheme({ primary: p.primary, sidebar: p.sidebar, mode: p.mode });
    assert.ok('theme' in r, `${p.name}: ${JSON.stringify(r)}`);
  }
});

test('Greenn: link do checkout abre preenchido (nome, e-mail, celular com o nono dígito)', () => {
  const who = { name: 'Ana Reis', email: 'ana@cliente.test', phone: '+554788929539' };
  const out = prefillGreennLinks('Garanta aqui: https://payfast.greenn.com.br/uy95jck/offer/6gMUgV?ch_id=146624&b_id_1=r9ehs5v&b_offer_1=Y8E7Wz.', who);
  const url = new URL(out.slice('Garanta aqui: '.length, -1));
  assert.ok(out.endsWith('.'), 'o ponto final continua fora do link');
  assert.equal(url.searchParams.get('ch_id'), '146624', 'parâmetros da oferta ficam');
  assert.equal(url.searchParams.get('b_offer_1'), 'Y8E7Wz');
  assert.deepEqual([url.searchParams.get('fn'), url.searchParams.get('em'), url.searchParams.get('ph')], ['Ana Reis', 'ana@cliente.test', '47988929539']);
  // O que já está no link não é trocado; dado vazio não entra; outros sites ficam como estão.
  const kept = new URL(prefillGreennLinks('https://payfast.greenn.com.br/redirect/856952?em=outro@x.com', { name: '', email: 'ana@cliente.test', phone: null }));
  assert.deepEqual([kept.searchParams.get('em'), kept.searchParams.has('fn'), kept.searchParams.has('ph')], ['outro@x.com', false, false]);
  assert.equal(prefillGreennLinks('Veja https://exemplo.com/x', who), 'Veja https://exemplo.com/x');
  assert.equal(checkoutPhone('+5547988929539'), '47988929539');
  assert.equal(checkoutPhone('+12025550143'), '12025550143');
  assert.deepEqual(findUtm({ sale: { metas: [{ key: 'utm_source', value: 'facebook' }] }, utm_campaign: 'bf' }),
    { source: 'facebook', medium: null, campaign: 'bf', content: null });
});

test('Funil: venda ligada ao anúncio pela UTM (id da Meta ou nomes)', async () => {
  const { resolveUtm } = await import('../src/crm/funnel.service.js');
  const cat = [
    { adId: '130000000001', adName: 'Vídeo 1', adsetId: '130000000010', adsetName: 'Conjunto 8', campaignId: '130000000100', campaignName: 'Campanha 5', objective: null },
    { adId: '130000000003', adName: 'Vídeo 1', adsetId: '130000000030', adsetName: 'Conjunto 9', campaignId: '130000000300', campaignName: 'Campanha 6', objective: null },
  ];
  const u = (x: Partial<{ source: string; medium: string; campaign: string; content: string }>) => ({ source: null, medium: null, campaign: null, content: null, ...x });
  assert.equal(resolveUtm(u({ content: 'Vídeo 1|130000000003' }), cat)?.adId, '130000000003', 'pelo id do anúncio');
  assert.deepEqual(resolveUtm(u({ campaign: 'x|130000000100' }), cat), { adId: null, adsetId: null, campaignId: '130000000100', via: 'utm' });
  assert.equal(resolveUtm(u({ campaign: 'Campanha 6', content: 'vídeo 1' }), cat)?.adId, '130000000003', 'nome repetido: desempata pela campanha');
  assert.equal(resolveUtm(u({ medium: 'Conjunto 8', content: 'Vídeo 1' }), cat)?.adId, '130000000001', 'ou pelo conjunto');
  assert.equal(resolveUtm(u({ source: 'google' }), cat), null);
});

test('Planilha de vendas da Greenn: colunas pelo nome, reembolso vira pago + reembolso, valores e datas', async () => {
  const { readGreennCsv, moneyCents, parseCsv } = await import('../src/domain/greenn-csv.js');
  const csv = [
    '"Código da venda",Data,"Nome do cliente","Email do cliente","Método de pagamento","Valor Bruto","Valor Líquido",Telefone,"Nome do produto","Código do Produto","Status da venda","Data de pagamento","Data de reembolso"',
    '900001,"19/12/2026 19:37:33","Ana Teste",ANA@exemplo.test,PIX,47,43.65,+5511900000001,"Produto X",210565,paid,"19/12/2026 19:38:08",',
    '900002,"07/12/2026 13:50:09","Bia, Teste",bia@exemplo.test,PIX,19,0,+5511900000002,"Bump ""Y""",210817,refunded,"07/12/2026 13:50:39","07/12/2026 17:06:02"',
    '900003,"20/12/2026 00:18:15","Caio",caio@exemplo.test,BOLETO,"1.234,56",,,"Produto X",210565,waiting_payment,,',
    'x y,"aa/12/2026",,,,,,,,,paid,,',
  ].join('\r\n');
  const r = readGreennCsv(csv);
  assert.equal(r.sales, 3);
  assert.deepEqual(r.events.map((e) => [e.saleId, e.status, e.kind, e.at]), [
    ['900001', 'paid', 'greenn.paid', '2026-12-19 19:38:08'],
    ['900002', 'paid', 'greenn.paid', '2026-12-07 13:50:39'],
    ['900002', 'refunded', 'greenn.refunded', '2026-12-07 17:06:02'],
    ['900003', 'waiting_payment', 'greenn.waiting_payment', '2026-12-20 00:18:15'],
  ]);
  assert.equal(r.events[0]!.email, 'ana@exemplo.test');
  assert.equal(r.events[1]!.name, 'Bia, Teste');
  assert.equal(r.events[1]!.productName, 'Bump "Y"');
  assert.equal(r.events[3]!.amountCents, 123456);
  assert.equal(r.errors.length, 1);
  assert.equal(new Set(r.events.map((e) => e.fingerprint)).size, 4);
  assert.deepEqual([moneyCents('47'), moneyCents('17.05'), moneyCents('R$ 47,50'), moneyCents('')], [4700, 1705, 4750, null]);
  assert.deepEqual(parseCsv('a;b\n1;"2;3"'), [['a', 'b'], ['1', '2;3']]);
  assert.equal(readGreennCsv('nome,email\nx,y').errors[0]!.line, 1, 'outra planilha: recusa');
});
