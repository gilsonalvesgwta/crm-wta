import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { judgeReply } from '../src/crm/flow-ai.js';
import {
  channelOfTrigger, checkAnswer, flowIssues, graphSchema, keywordScore, nextNode, normalize, parsePayload, payloadFor, optionIntent, pickOption, pickWeighted, qrMessage, renderText, replyIntent, starterGraph, waitMinutes,
  type FlowGraph,
} from '../src/domain/flows.js';

test('palavra-chave: qualquer, contém (palavra inteira, sem acento) e exata', () => {
  assert.equal(keywordScore({ match: 'any', keywords: [] }, ''), 1);
  assert.equal(keywordScore({ match: 'contains', keywords: ['Eu quero'] }, 'EU QUERO muito!'), 2);
  assert.equal(keywordScore({ match: 'contains', keywords: ['preço'] }, 'qual o preco?'), 2, 'sem acento');
  assert.equal(keywordScore({ match: 'contains', keywords: ['quero'] }, 'queroquero'), 0, 'palavra inteira');
  assert.equal(keywordScore({ match: 'contains', keywords: ['quero'] }, ''), 0);
  assert.equal(keywordScore({ match: 'exact', keywords: ['quero'] }, ' Quero! '), 3);
  assert.equal(keywordScore({ match: 'exact', keywords: ['quero'] }, 'quero sim'), 0);
  assert.equal(normalize('  Ação   Já '), 'acao ja');
});

test('variáveis no texto e respostas', () => {
  assert.equal(renderText('Oi, {{nome}}! Seu e-mail: {{ email }}', { nome: 'Ana', email: 'a@b.com' }), 'Oi, Ana! Seu e-mail: a@b.com');
  assert.equal(renderText('Oi, {{nome}} {{desconhecida}}!', { nome: 'Ana' }), 'Oi, Ana !');
  assert.equal(checkAnswer('email', ' Ana@Empresa.com '), 'ana@empresa.com');
  assert.equal(checkAnswer('email', 'ana@'), null);
  assert.equal(checkAnswer('phone', '(11) 98765-4321'), '11987654321');
  assert.equal(checkAnswer('phone', '123'), null);
  assert.equal(checkAnswer('number', '1.500,50'), '1500.5');
  assert.equal(checkAnswer('text', '   '), null);
  assert.equal(waitMinutes({ amount: 2, unit: 'hours' }), 120);
});

test('clique no botão leva a execução e o botão', () => {
  const run = '0b1c2d3e-0000-4000-8000-000000000001';
  assert.deepEqual(parsePayload(payloadFor(run, 'b1')), { runId: run, buttonId: 'b1' });
  assert.equal(parsePayload('outra coisa'), null);
});

test('fluxo inicial do comentário: resposta pública, privado com botão "Quero", sem erros', () => {
  const g = graphSchema.parse(starterGraph('comment'));
  assert.deepEqual(g.nodes.map((n) => n.type), ['trigger', 'comment_reply', 'private_reply']);
  assert.equal(nextNode(g, 'trigger')?.id, 'n1');
  assert.equal(nextNode(g, 'n1')?.id, 'n2');
  const issues = flowIssues(g);
  assert.equal(issues.filter((i) => i.level === 'error').length, 0);
  assert.ok(issues.some((i) => i.nodeId === 'trigger' && /palavra-chave/.test(i.message)), 'pede a palavra-chave');
  assert.ok(issues.some((i) => i.nodeId === 'n2' && /sem o clique/.test(i.message)), 'botão sem próximo passo');
});

test('avisos: janela fechada no comentário, bloco solto, gatilho errado, publicação não escolhida', () => {
  const g: FlowGraph = graphSchema.parse({
    nodes: [
      { id: 'trigger', type: 'trigger', data: { type: 'comment', posts: 'chosen', match: 'contains', keywords: ['quero'] } },
      { id: 'a', type: 'text', data: { text: 'Direto no direct' } },
      { id: 'b', type: 'private_reply', data: { text: 'Oi', buttons: [{ id: 'b1', title: 'Quero' }] } },
      { id: 'c', type: 'text', data: { text: 'Depois do clique' } },
      { id: 'solto', type: 'wait', data: { amount: 2, unit: 'days' } },
    ],
    edges: [
      { id: '1', source: 'trigger', target: 'a' },
      { id: '2', source: 'a', target: 'b' },
      { id: '3', source: 'b', sourceHandle: 'btn:b1', target: 'c' },
    ],
  });
  const issues = flowIssues(g);
  const of = (id: string) => issues.filter((i) => i.nodeId === id).map((i) => i.message).join(' | ');
  assert.match(of('trigger'), /Escolha ao menos uma publicação/);
  assert.match(of('a'), /conversa ainda não está aberta/);
  assert.equal(of('c'), '', 'depois do clique a conversa está aberta');
  assert.match(of('solto'), /não está ligado/);
  assert.match(of('solto'), /24 h/);

  const dm = graphSchema.parse({
    nodes: [{ id: 'trigger', type: 'trigger', data: { type: 'dm_keyword', match: 'any' } }, { id: 'p', type: 'private_reply', data: { text: 'x' } }],
    edges: [{ id: '1', source: 'trigger', target: 'p' }],
  });
  assert.ok(flowIssues(dm).some((i) => i.level === 'error' && /só funciona com gatilho de comentário/.test(i.message)));
});

test('desenho inválido é recusado: dois gatilhos, seta para bloco inexistente', () => {
  assert.equal(graphSchema.safeParse({ nodes: [{ id: 'a', type: 'trigger', data: { type: 'comment' } }, { id: 'b', type: 'trigger', data: { type: 'comment' } }] }).success, false);
  assert.equal(graphSchema.safeParse({ nodes: [{ id: 'a', type: 'trigger', data: { type: 'comment' } }], edges: [{ id: 'x', source: 'a', target: 'z' }] }).success, false);
  for (const t of ['live_comment', 'dm_keyword', 'story_reply', 'story_mention', 'reaction'] as const) {
    assert.equal(graphSchema.safeParse(starterGraph(t)).success, true, t);
  }
});

test('WhatsApp: transmissão começa pelo modelo; blocos só do Instagram dão erro; janela fechada antes do clique', () => {
  const start = starterGraph('wa_broadcast');
  assert.deepEqual(start.nodes.map((n) => n.type), ['trigger', 'template']);
  assert.ok(flowIssues(start).some((i) => i.nodeId === 'n1' && i.level === 'error' && /Escolha o modelo/.test(i.message)));
  const tpl = '018f0000-0000-7000-8000-000000000001';
  const g = graphSchema.parse({
    nodes: [
      { id: 'trigger', type: 'trigger', data: { type: 'wa_broadcast', match: 'any' } },
      { id: 't', type: 'template', data: { templateId: tpl, name: 'raio_x', params: ['{{nome}}'], buttons: [{ id: 'q0', title: 'Quero' }] } },
      { id: 'a', type: 'text', data: { text: 'Depois do clique', buttons: [{ id: 'l', title: 'Site', url: 'https://exemplo.com' }] } },
      { id: 'b', type: 'text', data: { text: 'Sem clique' } },
      { id: 'c', type: 'comment_reply', data: { variants: ['oi'] } },
      { id: 'd', type: 'condition', data: { rules: [{ kind: 'follows' }] } },
    ],
    edges: [
      { id: '1', source: 'trigger', target: 't' }, { id: '2', source: 't', sourceHandle: 'btn:q0', target: 'a' },
      { id: '3', source: 'a', target: 'd' }, { id: '4', source: 'd', sourceHandle: 'yes', target: 'c' },
    ],
  });
  const issues = flowIssues(g);
  const of = (id: string) => issues.filter((i) => i.nodeId === id);
  assert.equal(of('t').filter((i) => i.level === 'error').length, 0, 'modelo escolhido e botão ligado');
  assert.ok(of('a').some((i) => /link no fim do texto/.test(i.message)));
  assert.ok(of('c').some((i) => i.level === 'error' && /só existe no Instagram/.test(i.message)));
  assert.ok(of('d').some((i) => i.level === 'error' && /Segue a conta/.test(i.message)));
  // Texto ligado direto ao modelo sem botão: a pessoa ainda não respondeu.
  const closed = graphSchema.parse({ ...g, edges: [...g.edges, { id: '5', source: 't', sourceHandle: 'next', target: 'b' }] });
  assert.ok(flowIssues(closed).some((i) => i.nodeId === 'b' && /fora das 24 h/.test(i.message)));
  // O primeiro passo da transmissão precisa ser modelo.
  const first = graphSchema.parse({ ...g, edges: [{ id: '1', source: 'trigger', target: 'b' }] });
  assert.ok(flowIssues(first).some((i) => i.nodeId === 'b' && i.level === 'error'));
  // Modelo num fluxo do Instagram não.
  const ig = graphSchema.parse({ ...g, nodes: g.nodes.map((n) => (n.type === 'trigger' ? { ...n, data: { ...n.data, type: 'dm_keyword' } } : n)) });
  assert.ok(flowIssues(ig).some((i) => i.nodeId === 't' && i.level === 'error'));
  assert.equal(channelOfTrigger('wa_keyword'), 'whatsapp');
  assert.equal(channelOfTrigger('comment'), 'instagram');
});

test('QR code: opções numeradas, links no fim e escolha pelo número, nome ou palavra', () => {
  const buttons = [
    { id: 'a', title: 'Quero saber', url: null, keywords: ['sim', 'quero'] },
    { id: 'b', title: 'Agora não', url: null, keywords: ['nao'] },
    { id: 'l', title: 'Site', url: 'https://exemplo.com', keywords: [] },
  ];
  assert.equal(qrMessage('Oi!', buttons), 'Oi!\n\n1️⃣ Quero saber\n2️⃣ Agora não\n\n🔗 Site: https://exemplo.com');
  assert.equal(qrMessage('Só texto', []), 'Só texto');
  assert.equal(pickOption(buttons, '1')?.id, 'a');
  assert.equal(pickOption(buttons, ' 2. ')?.id, 'b');
  assert.equal(pickOption(buttons, 'opção 2')?.id, 'b');
  assert.equal(pickOption(buttons, '2️⃣')?.id, 'b');
  assert.equal(pickOption(buttons, 'quero saber')?.id, 'a');
  assert.equal(pickOption(buttons, 'Sim, quero!')?.id, 'a');
  assert.equal(pickOption(buttons, 'NÃO')?.id, 'b', 'sem acento');
  assert.equal(pickOption(buttons, '3'), null, 'link não é opção');
  assert.equal(pickOption(buttons, 'quanto custa?'), null);
  assert.equal(pickOption(buttons, ''), null);
});

test('sorteio: escolhe o caminho pelo peso', () => {
  assert.equal(pickWeighted([50, 50], 0.1), 0);
  assert.equal(pickWeighted([50, 50], 0.9), 1);
  assert.equal(pickWeighted([0, 100], 0.0), 1);
  assert.equal(pickWeighted([0, 0], 0.5), 0);
});

test('QR code: campanha começa por mensagem (sem modelo), até 10 opções e exemplo pronto', () => {
  const g = starterGraph('wa_broadcast', { qr: true });
  assert.equal(graphSchema.parse(g).nodes.length, g.nodes.length);
  assert.deepEqual(flowIssues(g, { qr: true }).filter((i) => i.level === 'error'), []);
  assert.ok(flowIssues(g).some((i) => i.level === 'error'), 'no oficial, a transmissão precisa de modelo');
  const many = graphSchema.parse({
    nodes: [
      { id: 't', type: 'trigger', data: { type: 'wa_keyword', keywords: ['oi'] } },
      { id: 'm', type: 'text', data: { text: 'Escolha', buttons: Array.from({ length: 5 }, (_, i) => ({ id: `b${i}`, title: `Opção ${i + 1}` })) } },
    ],
    edges: [{ id: 'e', source: 't', target: 'm' }],
  });
  assert.ok(!flowIssues(many, { qr: true }).some((i) => i.level === 'error'));
  assert.ok(flowIssues(many).some((i) => i.nodeId === 'm' && i.level === 'error'), 'fora do QR code, até 3 botões');
  const withTemplate = graphSchema.parse({ ...many, nodes: [...many.nodes, { id: 'tp', type: 'template', data: {} }] });
  assert.ok(flowIssues(withTemplate, { qr: true }).some((i) => i.nodeId === 'tp' && i.level === 'error'));
});

test('opções: sim e não do jeito que as pessoas escrevem; a IA decide o resto', async () => {
  const opts = [
    { id: 'y', title: 'SIM, pode.', url: null, keywords: [] },
    { id: 'n', title: 'Não, mais tarde', url: null, keywords: [] },
  ];
  for (const r of ['Ss', 'ss', 's', 'pode', 'Claro!', 'bora', '👍', 'sim, manda', 'Quero sim', 'blz']) assert.equal(pickOption(opts, r)?.id, 'y', r);
  for (const r of ['nn', 'n', 'Agora não', 'depois', 'não, valeu', '👎']) assert.equal(pickOption(opts, r)?.id, 'n', r);
  for (const r of ['quanto custa?', 'talvez', 'quem é?']) assert.equal(pickOption(opts, r), null, r);
  assert.equal(optionIntent('1.1 - SIM, pode falar'), 'yes');
  assert.equal(optionIntent('2 - Tenho uma dúvida'), null);
  assert.equal(replyIntent('sim mas não agora'), null, 'sim com não junto fica para a IA');
  // Duas opções de sim: não adivinha.
  assert.equal(pickOption([{ id: 'a', title: 'Sim, pelo WhatsApp', url: null, keywords: [] }, { id: 'b', title: 'Sim, por e-mail', url: null, keywords: [] }], 'ss'), null);

  // A IA: resposta da OpenAI (fake) no formato pedido.
  let answer: unknown = { tipo: 'opcao', opcao: 2, resposta: null };
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const body = JSON.parse(raw) as { messages: { content: string }[] };
      assert.match(body.messages[1]!.content, /Resposta da pessoa:\ntô sem tempo hoje/);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const input = { message: 'Posso te apresentar?', options: ['SIM, pode.', 'Não, mais tarde'], reply: 'tô sem tempo hoje' };
  assert.deepEqual(await judgeReply(input, { baseUrl: base, key: 'sk-x' }), { option: 1, other: false, reply: null });
  answer = { tipo: 'outra', opcao: null, resposta: 'Claro! Me conta sua dúvida 😊' };
  assert.deepEqual(await judgeReply(input, { baseUrl: base, key: 'sk-x' }), { option: null, other: true, reply: 'Claro! Me conta sua dúvida 😊' });
  answer = { tipo: 'opcao', opcao: 9 };
  assert.deepEqual(await judgeReply(input, { baseUrl: base, key: 'sk-x' }), { option: null, other: false, reply: null }, 'opção que não existe');
  server.close();
  assert.equal(await judgeReply(input, { baseUrl: 'http://127.0.0.1:1', key: 'sk-x' }), null, 'IA fora do ar: segue sem ela');
});
