import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chatOpening, chatTurn, judgeReply } from '../src/crm/flow-ai.js';
import { extractJson } from '../src/infra/ai.js';
import { keywordClash } from '../src/domain/flows.js';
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
  assert.equal(renderText('Oi, {{nome}} {{desconhecida}}!', { nome: 'Ana' }), 'Oi, Ana!');
  // Nome vazio (cadastro que não parece nome): sem "Oi, !" e com a alternativa quando escrita.
  assert.equal(renderText('Oi, {{nome}}! Que bom ter você aqui!', { nome: '' }), 'Oi! Que bom ter você aqui!');
  assert.equal(renderText('Oi, {{nome|amigo}}!', { nome: '' }), 'Oi, amigo!');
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

test('Conversa com IA: bloco, saídas e avisos', () => {
  const g = graphSchema.parse({
    nodes: [
      { id: 'trigger', type: 'trigger', data: { type: 'wa_keyword', keywords: ['oi'] } },
      { id: 'ia', type: 'ai_chat', data: {} },
      { id: 'ok', type: 'text', data: { text: 'Combinado!' } },
    ],
    edges: [
      { id: 'e1', source: 'trigger', target: 'ia' },
      { id: 'e2', source: 'ia', sourceHandle: 'goal', target: 'ok' },
    ],
  });
  const ia = g.nodes.find((n) => n.id === 'ia')!;
  assert.equal(ia.type, 'ai_chat');
  if (ia.type === 'ai_chat') {
    assert.deepEqual({ ...ia.data, scheduling: undefined }, { firstMessage: '', instructions: '', goal: '', maxReplies: 8, timeoutHours: null, scheduling: undefined });
    assert.equal(ia.data.scheduling.provider, 'none', 'sem agenda por padrão');
    assert.deepEqual(ia.data.scheduling.weekdays, [1, 2, 3, 4, 5]);
  }
  // Com agenda: Calendly precisa do tipo de evento; a saída "Marcou horário" existe.
  const withCal = graphSchema.parse({ ...g, nodes: g.nodes.map((n) => n.id === 'ia' ? { ...n, data: { ...n.data, scheduling: { provider: 'calendly' } } } : n) });
  assert.ok(flowIssues(withCal).some((i) => i.nodeId === 'ia' && i.level === 'error' && /tipo de evento/.test(i.message)));
  assert.ok(flowIssues(withCal).some((i) => i.nodeId === 'ia' && /Marcou horário/.test(i.message)));
  assert.ok(graphSchema.safeParse({ ...g, edges: [...g.edges, { id: 'xs', source: 'ia', sourceHandle: 'scheduled', target: 'ok' }] }).success);
  assert.equal(nextNode(g, 'ia', 'goal')?.id, 'ok');
  const msgs = flowIssues(g, { qr: true }).filter((i) => i.nodeId === 'ia').map((i) => i.message);
  assert.ok(msgs.some((m) => /instruções/.test(m)));
  assert.ok(msgs.some((m) => /objetivo/i.test(m)));
  assert.ok(msgs.some((m) => /Pediu alguém da equipe/.test(m)));
  assert.ok(!msgs.some((m) => /Objetivo atingido/.test(m)), 'a saída do objetivo já está ligada');
  assert.equal(graphSchema.safeParse({ ...g, nodes: g.nodes.map((n) => n.id === 'ia' ? { ...n, data: { maxReplies: 31 } } : n) }).success, false, 'no máximo 30 respostas');
  for (const h of ['goal', 'human', 'limit']) assert.ok(graphSchema.safeParse({ ...g, edges: [...g.edges, { id: `x${h}`, source: 'ia', sourceHandle: h, target: 'ok' }] }).success);
  // Depois de uma conversa, a janela de 24 h está aberta (transmissão no WhatsApp oficial).
  const b = graphSchema.parse({
    nodes: [
      { id: 'trigger', type: 'trigger', data: { type: 'wa_broadcast' } },
      { id: 't', type: 'template', data: { templateId: '00000000-0000-4000-8000-000000000001', name: 'oi' } },
      { id: 'ia', type: 'ai_chat', data: { instructions: 'x', goal: 'y' } },
      { id: 'm', type: 'text', data: { text: 'ok' } },
    ],
    edges: [
      { id: 'e1', source: 'trigger', target: 't' }, { id: 'e2', source: 't', target: 'ia' },
      { id: 'e3', source: 'ia', sourceHandle: 'goal', target: 'm' },
    ],
  });
  const bi = flowIssues(b);
  assert.ok(bi.some((i) => i.nodeId === 'ia' && /24 h/.test(i.message)), 'a conversa não abre sem a pessoa responder o modelo');
  assert.ok(!bi.some((i) => i.nodeId === 'm' && /24 h/.test(i.message)), 'depois da conversa com IA, a pessoa já respondeu');
});

test('IA da empresa: o mesmo pedido pela OpenAI ou pelo Claude', async () => {
  assert.deepEqual(extractJson('Claro! ```json\n{"a": 1}\n```'), { a: 1 });
  assert.equal(extractJson('sem json'), null);
  let reply: unknown = { status: 'continuar', resposta: 'Legal! E qual valor você pensa?', resumo: 'Quer um imóvel.' };
  const seen: { path: string; headers: Record<string, unknown>; body: Record<string, unknown> }[] = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const body = JSON.parse(raw) as Record<string, unknown>;
      seen.push({ path: req.url ?? '', headers: req.headers, body });
      res.writeHead(200, { 'content-type': 'application/json' });
      const content = typeof reply === 'string' ? reply : JSON.stringify(reply);
      if (req.url === '/v1/messages') res.end(JSON.stringify({ content: [{ type: 'text', text: `Aqui está:\n${content}` }] }));
      else res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  const setup = { instructions: 'Você é a Ana, da Servocar.', goal: 'aceitar uma ligação', name: 'Maria' };
  const turns = [{ from: 'empresa' as const, text: 'Oi, Maria! Posso te ajudar?' }, { from: 'pessoa' as const, text: 'quero um apê' }];

  const claude = { provider: 'anthropic' as const, baseUrl: base, key: 'sk-ant-x', model: 'claude-haiku-5-5' };
  assert.deepEqual(await chatTurn(setup, turns, claude), { status: 'continue', reply: 'Legal! E qual valor você pensa?', summary: 'Quer um imóvel.' });
  const c = seen.at(-1)!;
  assert.equal(c.path, '/v1/messages');
  assert.equal(c.headers['x-api-key'], 'sk-ant-x');
  assert.equal(c.headers['anthropic-version'], '2023-06-01');
  assert.equal(c.body.model, 'claude-haiku-5-5');
  assert.match(String(c.body.system), /Você é a Ana, da Servocar\./);
  assert.match(String(c.body.system), /Objetivo da conversa: aceitar uma ligação/);
  assert.match(String((c.body.messages as { content: string }[])[0]!.content), /Empresa: Oi, Maria! Posso te ajudar\?\nPessoa: quero um apê/);

  reply = { status: 'objetivo', resposta: 'Perfeito, já te ligo!', resumo: 'Aceitou a ligação.' };
  const openai = { baseUrl: base, key: 'sk-x' };
  assert.deepEqual(await chatTurn(setup, turns, openai), { status: 'goal', reply: 'Perfeito, já te ligo!', summary: 'Aceitou a ligação.' });
  assert.equal(seen.at(-1)!.path, '/v1/chat/completions');
  assert.equal(seen.at(-1)!.headers.authorization, 'Bearer sk-x');
  reply = { status: 'humano', resposta: null, resumo: null };
  assert.deepEqual(await chatTurn(setup, turns, claude), { status: 'human', reply: null, summary: null });
  reply = { status: 'continuar', resposta: null };
  assert.equal(await chatTurn(setup, turns, claude), null, 'continuar sem mensagem não serve');
  reply = 'não sei';
  assert.equal(await chatTurn(setup, turns, claude), null, 'fora do formato');
  reply = { resposta: 'Oi, Maria! Tudo bem? Vi seu interesse no consórcio 😊' };
  assert.equal(await chatOpening(setup, claude), 'Oi, Maria! Tudo bem? Vi seu interesse no consórcio 😊');
  // A escolha da opção também funciona pelo Claude.
  reply = { tipo: 'opcao', opcao: 1, resposta: null };
  assert.deepEqual(await judgeReply({ message: 'Quer?', options: ['Sim', 'Não'], reply: 'ss' }, claude), { option: 0, other: false, reply: null });
  server.close();
  assert.equal(await chatTurn(setup, turns, { ...claude, baseUrl: 'http://127.0.0.1:1' }), null, 'IA fora do ar');
});

test('palavra-chave repetida entre fluxos', () => {
  const t = (match: 'any' | 'contains' | 'exact', keywords: string[], type: 'wa_keyword' | 'dm_keyword' | 'comment' = 'wa_keyword') => ({ type, match, keywords });
  assert.deepEqual(keywordClash(t('contains', ['#001', 'Preço']), t('exact', ['preco', 'oi'])), ['Preço'], 'sem acento e maiúscula');
  assert.deepEqual(keywordClash(t('contains', ['#001']), t('contains', ['#002'])), []);
  assert.deepEqual(keywordClash(t('any', []), t('any', [])), ['qualquer texto']);
  assert.deepEqual(keywordClash(t('any', []), t('contains', ['oi'])), [], 'a palavra ganha do "qualquer texto"');
  assert.deepEqual(keywordClash(t('contains', ['oi']), t('contains', ['oi'], 'dm_keyword')), [], 'outro tipo de gatilho');
  assert.deepEqual(keywordClash(t('contains', ['eu quero'], 'comment'), t('contains', ['eu quero'], 'comment')), [], 'comentários podem repetir (publicações diferentes)');
});

test('Conversa com IA: oferece só os horários livres e marca o escolhido', async () => {
  let reply: unknown = { status: 'agendar', horario: 2, resposta: 'Fechado: quarta às 15h!', resumo: 'Marcou.' };
  const seen: string[] = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      seen.push(raw);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const o = { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, key: 'sk-x' };
  const setup = { instructions: 'x', goal: 'marcar reunião', name: 'Ana', slots: ['terça-feira, 16/12 às 10:00', 'quarta-feira, 17/12 às 15:00'] };
  const turns = [{ from: 'pessoa' as const, text: 'quarta à tarde' }];
  assert.deepEqual(await chatTurn(setup, turns, o), { status: 'schedule', reply: 'Fechado: quarta às 15h!', summary: 'Marcou.', slot: 1 });
  assert.match(seen.at(-1)!, /\[1\] terça-feira, 16\/12 às 10:00/);
  assert.match(seen.at(-1)!, /agendar/);
  reply = { status: 'agendar', horario: 7, resposta: 'Marcado sábado!' };
  const bad = await chatTurn(setup, turns, o);
  assert.equal(bad?.status, 'continue', 'horário fora da lista não marca');
  assert.ok(!/sábado/.test(bad?.reply ?? ''), 'e não confirma o horário inventado');
  reply = { status: 'continuar', resposta: 'Oi!' };
  await chatTurn({ ...setup, slots: [], noSlots: true }, turns, o);
  assert.match(seen.at(-1)!, /sem horários livres/);
  assert.ok(!/agendar/.test(seen.at(-1)!), 'sem horários, a IA não marca');
  server.close();
});
