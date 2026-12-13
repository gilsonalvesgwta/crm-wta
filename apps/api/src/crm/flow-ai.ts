// IA da empresa nos fluxos do WhatsApp: entende a resposta livre da pessoa
// (qual opção ela quis dizer) e, quando não dá para saber, escreve uma
// pergunta de volta curta e natural, no tom da conversa.

export type ReplyVerdict = { option: number | null; other: boolean; reply: string | null };

const PROMPT = `Você ajuda um atendimento por WhatsApp de uma empresa brasileira. A empresa mandou uma mensagem com opções numeradas e a pessoa respondeu com as próprias palavras.
Decida o que a pessoa quis dizer:
- "opcao": a resposta escolhe claramente uma das opções (mesmo com gíria, abreviação, erro de digitação ou emoji, como "ss", "pode sim", "manda aí", "agora não dá"). Informe o número da opção.
- "outra": a pessoa disse outra coisa (fez uma pergunta, pediu um humano, mudou de assunto).
- "nao_entendi": não dá para saber.
Quando for "outra" ou "nao_entendi", escreva em "resposta" uma mensagem curta (até 2 frases), simpática e natural, em português do Brasil, como uma pessoa atendendo: reconheça o que ela disse e convide a escolher, sem repetir a lista de opções (ela vai junto) e sem inventar informações sobre produtos, preços ou prazos.
Responda só com JSON: {"tipo": "opcao" | "outra" | "nao_entendi", "opcao": número ou null, "resposta": "texto" ou null}`;

/** Pergunta à OpenAI qual opção a pessoa escolheu. Erro de rede ou da IA: null (o fluxo segue como antes). */
export async function judgeReply(
  input: { message: string; options: string[]; reply: string },
  o: { baseUrl: string; key: string; model?: string },
): Promise<ReplyVerdict | null> {
  try {
    const user = `Mensagem da empresa:\n${input.message.slice(0, 1500)}\n\nOpções:\n${input.options.map((t, i) => `${i + 1}. ${t}`).join('\n')}\n\nResposta da pessoa:\n${input.reply.slice(0, 500)}`;
    const r = await fetch(`${o.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${o.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: o.model ?? 'gpt-4o-mini', temperature: 0.2, response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: PROMPT }, { role: 'user', content: user }],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    const p = JSON.parse(j.choices?.[0]?.message?.content ?? '{}') as { tipo?: unknown; opcao?: unknown; resposta?: unknown };
    const reply = typeof p.resposta === 'string' && p.resposta.trim() ? p.resposta.trim().slice(0, 600) : null;
    const n = typeof p.opcao === 'number' ? p.opcao : typeof p.opcao === 'string' ? Number(p.opcao) : NaN;
    if (p.tipo === 'opcao' && Number.isInteger(n) && n >= 1 && n <= input.options.length) return { option: n - 1, other: false, reply: null };
    if (p.tipo === 'outra') return { option: null, other: true, reply };
    return { option: null, other: false, reply };
  } catch {
    return null;
  }
}
