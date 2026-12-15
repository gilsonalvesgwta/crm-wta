// IA da empresa: a mesma chamada pela OpenAI ou pelo Claude (Anthropic), com a
// chave da própria empresa. Devolve o JSON que a IA escreveu (ou null se a IA
// não respondeu ou respondeu fora do formato): quem chama segue sem a IA.

export type AiProvider = 'openai' | 'anthropic';
export type AiConn = { provider?: AiProvider; baseUrl: string; key: string; model?: string };

const ANTHROPIC_VERSION = '2023-06-01';
export const DEFAULT_MODEL: Record<AiProvider, string> = { openai: 'gpt-4o-mini', anthropic: 'claude-haiku-5-5' };

/** Primeiro objeto JSON dentro do texto (o Claude às vezes escreve algo antes ou usa ```json). */
export function extractJson(text: string): unknown {
  const s = text.indexOf('{');
  const e = text.lastIndexOf('}');
  if (s < 0 || e <= s) return null;
  try {
    return JSON.parse(text.slice(s, e + 1));
  } catch {
    return null;
  }
}

/** Pede um JSON à IA da empresa. */
export async function aiJson(o: AiConn, system: string, user: string, opts: { temperature?: number; maxTokens?: number; timeoutMs?: number } = {}): Promise<unknown> {
  const base = o.baseUrl.replace(/\/$/, '');
  const provider = o.provider ?? 'openai';
  const model = o.model || DEFAULT_MODEL[provider];
  try {
    if (provider === 'anthropic') {
      const r = await fetch(`${base}/messages`, {
        method: 'POST',
        headers: { 'x-api-key': o.key, 'anthropic-version': ANTHROPIC_VERSION, 'content-type': 'application/json' },
        body: JSON.stringify({
          model, max_tokens: opts.maxTokens ?? 800, temperature: opts.temperature ?? 0.4, system,
          messages: [{ role: 'user', content: user }],
        }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
      });
      if (!r.ok) return null;
      const j = (await r.json()) as { content?: { type?: string; text?: string }[] };
      return extractJson((j.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join(''));
    }
    const r = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${o.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model, temperature: opts.temperature ?? 0.4, response_format: { type: 'json_object' },
        ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    return extractJson(j.choices?.[0]?.message?.content ?? '');
  } catch {
    return null;
  }
}

/** Confere a chave da Anthropic (lista os modelos). Lança Error com a mensagem para a tela. */
export async function checkAnthropicKey(baseUrl: string, key: string): Promise<void> {
  let r: Response;
  try {
    r = await fetch(`${baseUrl.replace(/\/$/, '')}/models`, {
      headers: { 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION }, signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error('Não foi possível falar com a Anthropic agora. Tente de novo em instantes.');
  }
  if (r.status === 401 || r.status === 403) throw new Error('A Anthropic recusou a chave. Confira se copiou a chave inteira.');
  if (!r.ok) throw new Error(`A Anthropic não respondeu (erro ${r.status}). Tente de novo.`);
}
