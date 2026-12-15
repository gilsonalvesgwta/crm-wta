import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { CONFIG, type Config } from '../config.js';
import { SecretBox } from '../domain/secrets.js';
import { Problem } from '../http/problem.js';
import { checkAnthropicKey, DEFAULT_MODEL, type AiConn, type AiProvider } from '../infra/ai.js';
import { Db } from '../infra/db.js';
import { TranscriptionService } from './transcription.service.js';
import { FormsCalendlyService } from '../forms/forms-calendly.service.js';

/** Modelos do Claude que a empresa pode escolher. */
export const ANTHROPIC_MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5'] as const;
export type AnthropicModel = (typeof ANTHROPIC_MODELS)[number];

type Row = { provider: AiProvider; anthropic_key: Buffer | null; anthropic_hint: string | null; anthropic_model: string };

/**
 * IA da empresa nos fluxos (entender respostas e "Conversa com IA"): a OpenAI,
 * com a chave já guardada em Integrações, ou o Claude (Anthropic), com a chave
 * da própria empresa. Sem linha: OpenAI.
 */
@Injectable()
export class CompanyAiService {
  private readonly box: SecretBox;

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(TranscriptionService) private readonly transcription: TranscriptionService,
    @Inject(FormsCalendlyService) private readonly calendly: FormsCalendlyService,
  ) {
    this.box = new SecretBox(cfg.masterKeys, cfg.currentKey);
  }

  private async row(tenantId: string): Promise<Row> {
    const r = await this.db.app({ tenantId, userId: null }, async (q) => (await q.query<Row>(
      'select provider, anthropic_key, anthropic_hint, anthropic_model from ai_settings')).rows[0]);
    return r ?? { provider: 'openai', anthropic_key: null, anthropic_hint: null, anthropic_model: DEFAULT_MODEL.anthropic };
  }

  /**
   * Como falar com a IA da empresa agora: a escolhida, ou a outra se só ela tiver
   * chave. Null se nenhuma estiver configurada.
   */
  async conn(tenantId: string): Promise<AiConn | null> {
    const r = await this.row(tenantId).catch(() => null);
    const claude = r?.anthropic_key
      ? { provider: 'anthropic' as const, baseUrl: this.cfg.ANTHROPIC_BASE_URL, key: this.box.open(r.anthropic_key, `anthropic:${tenantId}`).toString('utf8'), model: r.anthropic_model }
      : null;
    if (r?.provider === 'anthropic' && claude) return claude;
    const openai = await this.transcription.openaiKey(tenantId).catch(() => null);
    if (openai) return { provider: 'openai', baseUrl: this.transcription.openaiBase, key: openai };
    return claude;
  }

  /** Para a tela (a chave nunca volta, só os últimos caracteres). */
  async read(actor: Actor) {
    const r = await this.row(actor.tenantId!);
    const openai = await this.transcription.openaiKey(actor.tenantId!).catch(() => null);
    return {
      provider: r.provider,
      openai: { configured: !!openai },
      anthropic: { configured: !!r.anthropic_key, hint: r.anthropic_hint, model: r.anthropic_model },
      models: ANTHROPIC_MODELS,
      calendly: await this.calendlyInfo(actor.tenantId!),
    };
  }

  // ---- Calendly da empresa (horários da Conversa com IA) --------------------------------

  private async calendlyInfo(tenantId: string) {
    const r = await this.db.app({ tenantId, userId: null }, async (q) => (await q.query<{ token_hint: string | null }>(
      'select token_hint from calendly_settings')).rows[0]);
    return { configured: !!r, hint: r?.token_hint ?? null };
  }

  /** Token do Calendly da empresa, aberto. Null se não houver. */
  async calendlyToken(tenantId: string): Promise<string | null> {
    const r = await this.db.app({ tenantId, userId: null }, async (q) => (await q.query<{ token: Buffer }>(
      'select token from calendly_settings')).rows[0]).catch(() => undefined);
    if (!r) return null;
    try {
      return this.box.open(r.token, `calendly:${tenantId}`).toString('utf8');
    } catch {
      return null;
    }
  }

  /** Guarda (ou tira, com null) o token do Calendly, conferido no Calendly antes. */
  async saveCalendly(actor: Actor, token: string | null) {
    const tenantId = actor.tenantId!;
    if (token === null) {
      await this.db.app(tenantCtx(actor), (q) => q.query('delete from calendly_settings'));
      return this.read(actor);
    }
    const t = token.trim();
    try {
      await this.calendly.listEventTypes(t);
    } catch {
      throw Problem.badRequest('O Calendly recusou o token.', [{
        field: 'calendlyToken',
        message: 'Confira o token. Ao criar, marque as permissões de ler usuários, tipos de evento, disponibilidade e eventos agendados.',
      }]);
    }
    const sealed = this.box.seal(Buffer.from(t, 'utf8'), `calendly:${tenantId}`);
    await this.db.app(tenantCtx(actor), (q) => q.query(
      `insert into calendly_settings (tenant_id, token, token_hint, updated_by) values (app.tenant_id(), $1, $2, $3)
       on conflict (tenant_id) do update set token = excluded.token, token_hint = excluded.token_hint, updated_by = excluded.updated_by`,
      [sealed, t.slice(-4), actor.membershipId]));
    return this.read(actor);
  }

  /** Tipos de evento do Calendly da empresa (para escolher no bloco). */
  async calendlyEventTypes(actor: Actor) {
    const token = await this.calendlyToken(actor.tenantId!);
    if (!token) throw Problem.badRequest('Conecte o Calendly em Configurações › Integrações › IA dos fluxos.');
    try {
      return { items: await this.calendly.listEventTypes(token) };
    } catch {
      throw new Problem(502, 'O Calendly não respondeu. Confira o token em Configurações › Integrações.');
    }
  }

  /** Escolhe a IA; uma chave nova do Claude é conferida na Anthropic antes de salvar. */
  async update(actor: Actor, input: { provider: AiProvider; anthropicKey?: string | null; anthropicModel?: AnthropicModel }) {
    const tenantId = actor.tenantId!;
    const cur = await this.row(tenantId);
    let key = cur.anthropic_key;
    let hint = cur.anthropic_hint;
    if (input.anthropicKey === null) { key = null; hint = null; }
    if (input.anthropicKey) {
      const k = input.anthropicKey.trim();
      try {
        await checkAnthropicKey(this.cfg.ANTHROPIC_BASE_URL, k);
      } catch (err) {
        throw Problem.badRequest(err instanceof Error ? err.message : 'Não foi possível conferir a chave.',
          [{ field: 'anthropicKey', message: 'Confira a chave da Anthropic.' }]);
      }
      key = this.box.seal(Buffer.from(k, 'utf8'), `anthropic:${tenantId}`);
      hint = k.slice(-4);
    }
    if (input.provider === 'anthropic' && !key) {
      throw Problem.badRequest('Informe a chave da Anthropic.', [{ field: 'anthropicKey', message: 'Cole a chave da API da Anthropic (começa com sk-ant-).' }]);
    }
    await this.db.app(tenantCtx(actor), (q) => q.query(
      `insert into ai_settings (tenant_id, provider, anthropic_key, anthropic_hint, anthropic_model, updated_by)
       values (app.tenant_id(), $1, $2, $3, $4, $5)
       on conflict (tenant_id) do update set provider = excluded.provider, anthropic_key = excluded.anthropic_key,
         anthropic_hint = excluded.anthropic_hint, anthropic_model = excluded.anthropic_model, updated_by = excluded.updated_by`,
      [input.provider, key, hint, input.anthropicModel ?? cur.anthropic_model, actor.membershipId]));
    return this.read(actor);
  }
}
