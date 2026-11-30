// Versões da mensagem da campanha escritas de outro jeito (mesmo conteúdo),
// geradas pela IA configurada na empresa, para os envios não serem todos iguais.

/** Variáveis {{...}} do texto (sem repetir, em minúsculas). */
export function varsOf(text: string): string[] {
  return [...new Set([...text.matchAll(/\{\{\s*([a-zA-Z_]+)\s*(?:\|[^{}]*)?\}\}/g)].map((m) => m[1]!.toLowerCase()))].sort();
}

/** A versão manteve todas as variáveis e não inventou outras? */
export function sameVars(original: string, variant: string): boolean {
  return varsOf(original).join(',') === varsOf(variant).join(',');
}

const PROMPT = `Você reescreve mensagens de WhatsApp em português do Brasil para uma campanha de uma empresa.
Escreva 2 versões novas da mensagem do usuário, cada uma com o MESMO conteúdo, a mesma intenção, as mesmas informações (preços, datas, links, telefones) e o mesmo tom, mas com outras palavras e outra ordem de frases, para não parecerem iguais.
Regras:
- Mantenha exatamente as variáveis entre chaves duplas, como {{primeiro_nome|cliente}} ou {{saudacao}}, sem traduzir, mudar ou criar outras.
- Mantenha a formatação do WhatsApp (*negrito*, _itálico_, listas) quando houver e emojis parecidos.
- Tamanho parecido com o original. Não acrescente promessas, informações ou assinaturas que não estão no original.
- As duas versões devem ser diferentes entre si e do original.
Responda só com JSON: {"versoes": ["...", "..."]}`;

export type VariantResult = { variants: string[]; warnings: string[] };

/** Pede à OpenAI duas versões; confere as variáveis de cada uma. */
export async function generateVariants(body: string, o: { baseUrl: string; key: string; model?: string }): Promise<VariantResult> {
  const call = async () => {
    const r = await fetch(`${o.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${o.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: o.model ?? 'gpt-4o-mini', temperature: 0.9, response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: PROMPT }, { role: 'user', content: body }],
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (r.status === 401) throw new Error('A chave da OpenAI foi recusada. Confira em Configurações › Integrações.');
    if (r.status === 429) throw new Error('A OpenAI recusou por limite ou falta de crédito. Tente de novo em instantes ou confira o saldo da conta.');
    if (!r.ok) throw new Error(`A OpenAI não respondeu (erro ${r.status}). Tente de novo.`);
    const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    const parsed = JSON.parse(j.choices?.[0]?.message?.content ?? '{}') as { versoes?: unknown };
    return (Array.isArray(parsed.versoes) ? parsed.versoes : []).filter((v): v is string => typeof v === 'string' && !!v.trim()).map((v) => v.trim().slice(0, 20000));
  };
  let list = await call();
  // Uma nova tentativa se veio faltando ou com variável trocada.
  if (list.length < 2 || list.some((v) => !sameVars(body, v))) {
    const again = await call().catch(() => [] as string[]);
    const good = [...list, ...again].filter((v) => sameVars(body, v) && v !== body.trim());
    list = good.length >= 2 ? [...new Set(good)].slice(0, 2) : [...list, ...again].slice(0, 2);
  }
  const warnings = list.map((v, i) => (sameVars(body, v) ? null : `A versão ${i + 2} mudou as variáveis ({{...}}): confira antes de aprovar.`)).filter((w): w is string => !!w);
  return { variants: list.slice(0, 2), warnings };
}
