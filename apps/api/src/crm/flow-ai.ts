// IA da empresa nos fluxos do WhatsApp: entende a resposta livre da pessoa
// (qual opção ela quis dizer) e, quando não dá para saber, escreve uma
// pergunta de volta curta e natural, no tom da conversa.

import { aiJson, type AiConn } from '../infra/ai.js';

export type ReplyVerdict = { option: number | null; other: boolean; reply: string | null };

const PROMPT = `Você ajuda um atendimento por WhatsApp de uma empresa brasileira. A empresa mandou uma mensagem com opções numeradas e a pessoa respondeu com as próprias palavras.
Decida o que a pessoa quis dizer:
- "opcao": a resposta escolhe claramente uma das opções (mesmo com gíria, abreviação, erro de digitação ou emoji, como "ss", "pode sim", "manda aí", "agora não dá"). Informe o número da opção.
- "outra": a pessoa disse outra coisa (fez uma pergunta, pediu um humano, mudou de assunto).
- "nao_entendi": não dá para saber.
Quando for "outra" ou "nao_entendi", escreva em "resposta" uma mensagem curta (até 2 frases), simpática e natural, em português do Brasil, como uma pessoa atendendo: reconheça o que ela disse e convide a escolher, sem repetir a lista de opções (ela vai junto) e sem inventar informações sobre produtos, preços ou prazos.
Responda só com JSON: {"tipo": "opcao" | "outra" | "nao_entendi", "opcao": número ou null, "resposta": "texto" ou null}`;

/** Pergunta à IA da empresa qual opção a pessoa escolheu. Erro de rede ou da IA: null (o fluxo segue como antes). */
export async function judgeReply(
  input: { message: string; options: string[]; reply: string },
  o: AiConn,
): Promise<ReplyVerdict | null> {
  const user = `Mensagem da empresa:\n${input.message.slice(0, 1500)}\n\nOpções:\n${input.options.map((t, i) => `${i + 1}. ${t}`).join('\n')}\n\nResposta da pessoa:\n${input.reply.slice(0, 500)}`;
  const p = (await aiJson(o, PROMPT, user, { temperature: 0.2, timeoutMs: 15_000 })) as { tipo?: unknown; opcao?: unknown; resposta?: unknown } | null;
  if (!p || typeof p !== 'object') return null;
  const reply = typeof p.resposta === 'string' && p.resposta.trim() ? p.resposta.trim().slice(0, 600) : null;
  const n = typeof p.opcao === 'number' ? p.opcao : typeof p.opcao === 'string' ? Number(p.opcao) : NaN;
  if (p.tipo === 'opcao' && Number.isInteger(n) && n >= 1 && n <= input.options.length) return { option: n - 1, other: false, reply: null };
  if (p.tipo === 'outra') return { option: null, other: true, reply };
  return { option: null, other: false, reply };
}

// ---- Conversa com IA ------------------------------------------------------------------

export type ChatTurn = { from: 'empresa' | 'pessoa'; text: string };
export type ChatVerdict = { status: 'continue' | 'goal' | 'human'; reply: string | null; summary: string | null };
export type ChatSetup = { instructions: string; goal: string; name: string };

function chatSystem(c: ChatSetup): string {
  return `Você conversa pelo WhatsApp em nome de uma empresa brasileira, como uma pessoa da equipe: mensagens curtas (até 3 frases), simpáticas e naturais, em português do Brasil, sem parecer robô, sem listas longas e com no máximo um emoji por mensagem. Faça uma pergunta de cada vez.
Não invente informações (preços, prazos, condições, endereços, links) que não estejam nas instruções da empresa; se não souber, diga que vai confirmar com a equipe. Nunca diga que é uma IA, a não ser que a pessoa pergunte diretamente.

Instruções da empresa:
${c.instructions.trim() || '(sem instruções: converse de forma educada e ajude a pessoa)'}

Objetivo da conversa: ${c.goal.trim() || 'entender o que a pessoa precisa e encaminhar para a equipe'}`;
}

function transcript(turns: ChatTurn[]): string {
  return turns.slice(-30).map((t) => `${t.from === 'empresa' ? 'Empresa' : 'Pessoa'}: ${t.text.slice(0, 1000)}`).join('\n');
}

/** Primeira mensagem da conversa, escrita pela IA a partir das instruções. Null se a IA não respondeu. */
export async function chatOpening(c: ChatSetup, o: AiConn): Promise<string | null> {
  const user = `Nome da pessoa: ${c.name || '(não informado)'}
A conversa ainda não começou. Escreva a primeira mensagem para a pessoa, puxando o assunto conforme as instruções e rumo ao objetivo.
Responda só com JSON: {"resposta": "texto"}`;
  const p = (await aiJson(o, chatSystem(c), user, { temperature: 0.6 })) as { resposta?: unknown } | null;
  return p && typeof p.resposta === 'string' && p.resposta.trim() ? p.resposta.trim().slice(0, 1000) : null;
}

/** Próximo passo da conversa: continuar (com a próxima mensagem), objetivo atingido ou passar para a equipe. Null se a IA não respondeu. */
export async function chatTurn(c: ChatSetup, turns: ChatTurn[], o: AiConn): Promise<ChatVerdict | null> {
  const user = `Nome da pessoa: ${c.name || '(não informado)'}

Conversa até agora:
${transcript(turns)}

Decida o que fazer depois da última mensagem da pessoa:
- "continuar": siga a conversa rumo ao objetivo e escreva a próxima mensagem em "resposta".
- "objetivo": o objetivo foi atingido (a pessoa concordou ou deu o que era preciso); escreva em "resposta" uma mensagem curta de fechamento, ou null.
- "humano": a pessoa pediu para falar com uma pessoa ou atendente, está irritada, quer parar de receber mensagens ou pediu algo que você não pode resolver; escreva em "resposta" uma mensagem curta dizendo que alguém da equipe vai continuar o atendimento.
Escreva também em "resumo" até 2 frases com o que a pessoa disse até agora (para a equipe).
Responda só com JSON: {"status": "continuar" | "objetivo" | "humano", "resposta": "texto" ou null, "resumo": "texto"}`;
  const p = (await aiJson(o, chatSystem(c), user, { temperature: 0.5 })) as { status?: unknown; resposta?: unknown; resumo?: unknown } | null;
  if (!p || typeof p !== 'object') return null;
  const reply = typeof p.resposta === 'string' && p.resposta.trim() ? p.resposta.trim().slice(0, 1000) : null;
  const summary = typeof p.resumo === 'string' && p.resumo.trim() ? p.resumo.trim().slice(0, 500) : null;
  const status = p.status === 'objetivo' ? 'goal' : p.status === 'humano' ? 'human' : p.status === 'continuar' ? 'continue' : null;
  if (!status || (status === 'continue' && !reply)) return null;
  return { status, reply, summary };
}
