import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLinkEnd, templateBody, templateExtraSlots, templateRequest, templateSlots } from '../src/domain/meta.js';

const base = { accountId: '00000000-0000-4000-8000-000000000001', name: 'upgrade_02', category: 'MARKETING', body: 'Oferta para você', examples: [] };

test('título com {{1}} precisa de exemplo e vai para a Meta com ele', () => {
  const bad = templateBody.safeParse({ ...base, headerFormat: 'TEXT', header: 'Olá, {{1}}!' });
  assert.equal(bad.success, false);
  assert.ok(bad.error!.issues.some((i) => i.path.join('.') === 'headerExample'));
  assert.equal(templateBody.safeParse({ ...base, headerFormat: 'TEXT', header: 'Olá, {{2}}!', headerExample: 'Ana' }).success, false, 'só {{1}}');
  const ok = templateBody.parse({ ...base, headerFormat: 'TEXT', header: 'Olá, {{1}}!', headerExample: 'Maria' });
  const head = templateRequest(ok).components[0] as { example?: { header_text: string[] } };
  assert.deepEqual(head.example, { header_text: ['Maria'] });
});

test('botão de link: variável só no fim, com exemplo; o link todo como variável não vale', () => {
  const all = templateBody.safeParse({ ...base, buttons: [{ type: 'URL', text: 'Aproveitar', url: '{{2}}' }] });
  assert.equal(all.success, false);
  assert.match(all.error!.issues[0]!.message, /endereço do site/);
  assert.equal(templateBody.safeParse({ ...base, buttons: [{ type: 'URL', text: 'Aproveitar', url: 'https://site.com/{{1}}/x' }] }).success, false);
  assert.equal(templateBody.safeParse({ ...base, buttons: [{ type: 'URL', text: 'Aproveitar', url: 'https://site.com/{{1}}' }] }).success, false, 'sem exemplo');
  const ok = templateBody.parse({ ...base, buttons: [{ type: 'URL', text: 'Aproveitar', url: 'https://site.com/{{1}}', example: 'https://site.com/abc' }] });
  const btns = templateRequest(ok).components.at(-1) as { buttons: { url: string; example?: string[] }[] };
  assert.deepEqual(btns.buttons[0], { type: 'URL', text: 'Aproveitar', url: 'https://site.com/{{1}}', example: ['https://site.com/abc'] });
});

test('ordem dos valores: texto, título, links variáveis', () => {
  const t = { body: 'Oi {{1}}, veja {{2}}', header: 'Olá, {{1}}!', buttons: [{ type: 'QUICK_REPLY' }, { type: 'URL', url: 'https://a.com/{{1}}' }, { type: 'URL', url: 'https://b.com' }] };
  assert.equal(templateSlots(t), 4);
  assert.deepEqual(templateExtraSlots(t), { header: 2, buttons: [{ index: 1, slot: 3 }] });
});

test('final do link: com ou sem barra, ou o link inteiro colado, vira o mesmo', () => {
  const url = 'https://payfast.greenn.com.br/{{1}}';
  for (const v of ['215904/offer/rSt42U', '/215904/offer/rSt42U', ' https://payfast.greenn.com.br/215904/offer/rSt42U ']) {
    assert.equal(cleanLinkEnd(url, v), '215904/offer/rSt42U', v);
  }
  assert.equal(cleanLinkEnd('https://site.com/oferta?c={{1}}', 'abc'), 'abc');
});

test('modelo com o link inteiro antes do {{1}}: repetir o final não duplica o link', () => {
  const url = 'https://payfast.greenn.com.br/215904/offer/rSt42U{{1}}';
  assert.equal(cleanLinkEnd(url, '215904/offer/rSt42U'), '?utm_source=whatsapp');
  assert.equal(cleanLinkEnd(url, 'https://payfast.greenn.com.br/215904/offer/rSt42U'), '?utm_source=whatsapp');
  assert.equal(cleanLinkEnd(url, '?utm_source=whatsapp&utm_campaign=combo'), '?utm_source=whatsapp&utm_campaign=combo');
});
