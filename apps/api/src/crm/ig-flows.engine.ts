import { Inject, Injectable, Logger } from '@nestjs/common';
import { CONFIG, type Config } from '../config.js';
import { enrichContact } from './contact-enrich.js';
import {
  checkAnswer, COMMENT_TRIGGERS, graphSchema, keywordScore, nextNode, normalize, parsePayload, payloadFor, pickOption, pickWeighted, postbackButtons, qrMessage, renderText,
  noticePhone, TEMPLATE_BUTTON_RE, triggerOf, waitSeconds, type FlowButton, type FlowScheduling, type FlowGraph, type FlowNode, type FlowOp, type FlowRule, type TriggerType,
} from '../domain/flows.js';
import { readInstagramActivity, readInstagramWebhook } from '../domain/meta.js';
import { phoneVariants, toEvolutionNumber } from '../domain/whatsapp.js';
import { Evolution } from '../infra/evolution.js';
import { cleanFirstName, cleanName, nameProblem } from '../domain/names.js';
import { prefillGreennLinks } from '../domain/greenn.js';
import { greeting, phoneLabel } from '../domain/automations.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import { Meta, MetaError, type MetaHost } from '../infra/meta.js';
import { FilesService } from './files.service.js';
import { chatOpening, chatTurn, judgeReply, type ChatTurn, type ChatVerdict, type ReplyVerdict } from './flow-ai.js';
import { CompanyAiService } from './company-ai.service.js';
import { ActivitiesService } from './activities.service.js';
import { actorForMembership } from './system-actor.js';
import { FormsCalendlyService } from '../forms/forms-calendly.service.js';
import { freeSlots } from './agenda-slots.js';
import { MessagesService, type FlowSendExtras, type SendInput } from './messages.service.js';

/** Conta do Instagram (ou do WhatsApp oficial) como o motor precisa (vinda do aviso). */
export type IgAccount = {
  id: string; external_id: string; secret: Buffer | null; config: { host?: string } & Record<string, unknown>;
  /** whatsapp_evolution: WhatsApp por QR code (opções numeradas em vez de botões, sem janela de 24 h). */
  kind?: string;
};

/** WhatsApp por QR code (Evolution)? */
const isQr = (acc: IgAccount) => acc.kind === 'whatsapp_evolution';

type RunRow = {
  id: string; flow_id: string; flow_version: number; channel_account_id: string; contact_id: string | null; ig_user_id: string;
  status: string; node_id: string | null; wait_kind: string | null; context: RunContext; vars: Record<string, string>; attempts: number;
  /** WhatsApp: ig_user_id guarda o número (só dígitos). */
  channel: 'instagram' | 'whatsapp'; campaign_id: string | null;
};
type RunContext = {
  trigger: TriggerType; commentId?: string | null; mediaId?: string | null; text?: string | null; username?: string | null;
  /** Última vez que a pessoa escreveu ou tocou num botão (abre a conversa por 24 h). */
  lastInboundAt?: string | null;
  /** WhatsApp: última mensagem mandada pelo fluxo (a transmissão guarda no destinatário da campanha). */
  lastMessageId?: string | null;
  /** Conversa com IA em andamento: as mensagens trocadas e quantas respostas a IA já mandou. */
  aiChat?: { nodeId: string; turns: ChatTurn[]; replies: number } | null;
  /** Chegou por anúncio de clique para o WhatsApp: título e ID do anúncio. */
  ad?: { sourceId: string | null; headline: string | null } | null;
};
type Step = { go: string } | { wait: 'click' | 'reply' | 'delay'; wakeAt: Date } | { stop: 'done' | 'failed'; error?: string };

/** Quantos blocos uma execução anda de uma vez (proteção contra setas em círculo). */
const MAX_STEPS = 40;
/** Quanto tempo uma execução espera clique ou resposta antes de encerrar. */
const DEFAULT_WAIT_H = 7 * 24;
const WINDOW_MS = 24 * 3600_000;

class StepError extends Error {}

/** Horário oferecido na Conversa com IA (Agenda do CRM: quem está livre; Calendly: link do horário). */
type OfferSlot = { start: Date; label: string; member?: string; url?: string };
type Offer = { slots: OfferSlot[]; tz: string; members: string[] };

/**
 * Motor dos fluxos do Instagram: recebe os avisos (comentário, direct, story,
 * reação, clique), escolhe o fluxo, cria a execução da pessoa e anda pelos
 * blocos até precisar esperar (clique, resposta ou tempo).
 */
@Injectable()
export class IgFlowEngine {
  private readonly log = new Logger('fluxos-instagram');
  /** Conversa com IA: mensagens da mesma pessoa são respondidas uma de cada vez, na ordem. */
  private readonly talks = new Map<string, Promise<unknown>>();

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(Meta) private readonly meta: Meta,
    @Inject(MessagesService) private readonly messages: MessagesService,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(Evolution) private readonly evo: Evolution,
    @Inject(CompanyAiService) private readonly companyAi: CompanyAiService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
    @Inject(FormsCalendlyService) private readonly calendly: FormsCalendlyService,
    @Inject(CONFIG) private readonly cfg: Config,
  ) {}

  // ---- Avisos -------------------------------------------------------------------------

  /** Trata um aviso do Instagram já validado (assinatura). Devolve quantos eventos rodaram um fluxo. */
  async onWebhook(tenantId: string, acc: IgAccount, body: unknown): Promise<number> {
    let n = 0;
    const ctx = { tenantId, userId: null };
    for (const ev of readInstagramWebhook(body)) {
      if (ev.igUserId !== acc.external_id || ev.fromMe) continue;
      const kind = ev.quickReply ? 'quick_reply' : ev.replyToStory ? 'story_reply' : ev.storyMention !== null && ev.storyMention !== undefined ? 'story_mention' : 'message';
      const summary = ev.text ?? (kind === 'story_mention' ? 'menção no story' : ev.kind);
      if (!(await this.logEvent(ctx, acc.id, `msg:${ev.id}`, kind, summary))) continue;
      if (kind === 'message' || kind === 'quick_reply' || kind === 'story_reply') await this.firstReply(tenantId, acc.id, [ev.sender], ev.text ?? '[mídia]');
      try {
        let outcome: string;
        let talk: string | null = null;
        if (ev.quickReply && parsePayload(ev.quickReply)) outcome = await this.click(tenantId, acc, ev.sender, ev.quickReply);
        else if ((talk = await this.converse(tenantId, acc, [ev.sender], ev.text ?? null)) !== null) outcome = talk as string;
        else if (await this.answer(tenantId, acc, ev.sender, ev.text ?? '')) outcome = 'resposta da pergunta';
        else if (kind === 'story_reply') outcome = await this.trigger(tenantId, acc, 'story_reply', { igsid: ev.sender, text: ev.text, dm: true });
        else if (kind === 'story_mention') outcome = await this.trigger(tenantId, acc, 'story_mention', { igsid: ev.sender, text: null, dm: true });
        else outcome = await this.trigger(tenantId, acc, 'dm_keyword', { igsid: ev.sender, text: ev.text, dm: true });
        await this.logOutcome(ctx, acc.id, `msg:${ev.id}`, outcome);
        if (!outcome.startsWith('nenhum')) n++;
      } catch (err) {
        this.log.error(`aviso do Instagram (direct) não processado: ${String(err)}`);
        await this.logOutcome(ctx, acc.id, `msg:${ev.id}`, 'erro ao processar');
      }
    }
    for (const ev of readInstagramActivity(body)) {
      if (ev.igUserId !== acc.external_id) continue;
      try {
        if (ev.type === 'comment') {
          // Comentários da própria conta (inclusive as respostas do fluxo) não disparam nada.
          if (ev.from.id === acc.external_id) continue;
          const key = `comment:${ev.id}`;
          if (!(await this.logEvent(ctx, acc.id, key, ev.live ? 'live_comment' : 'comment', `@${ev.from.username ?? ev.from.id}: ${ev.text}`.slice(0, 300)))) continue;
          const outcome = await this.trigger(tenantId, acc, ev.live ? 'live_comment' : 'comment', {
            igsid: ev.from.id, username: ev.from.username, text: ev.text, commentId: ev.id, mediaId: ev.mediaId, dm: false,
          });
          await this.logOutcome(ctx, acc.id, key, outcome);
          if (!outcome.startsWith('nenhum')) n++;
        } else if (ev.type === 'postback') {
          const key = `postback:${ev.mid ?? `${ev.sender}:${ev.payload}:${ev.at.getTime()}`}`;
          if (!(await this.logEvent(ctx, acc.id, key, 'postback', ev.title ?? 'botão'))) continue;
          const outcome = await this.click(tenantId, acc, ev.sender, ev.payload);
          await this.logOutcome(ctx, acc.id, key, outcome);
          if (!outcome.startsWith('nenhum')) n++;
        } else if (ev.type === 'reaction' && ev.action === 'react') {
          const key = `reaction:${ev.mid}:${ev.sender}`;
          if (!(await this.logEvent(ctx, acc.id, key, 'reaction', ev.emoji ?? 'reação'))) continue;
          const outcome = await this.trigger(tenantId, acc, 'reaction', { igsid: ev.sender, text: ev.emoji, dm: true });
          await this.logOutcome(ctx, acc.id, key, outcome);
          if (!outcome.startsWith('nenhum')) n++;
        }
      } catch (err) {
        this.log.error(`aviso do Instagram não processado: ${String(err)}`);
      }
    }
    return n;
  }

  // ---- WhatsApp oficial --------------------------------------------------------------

  /**
   * Mensagem recebida no WhatsApp oficial (já guardada no histórico): clique num
   * botão, resposta de uma pergunta ou palavra-chave de um fluxo.
   */
  async onWhatsapp(tenantId: string, acc: IgAccount, ev: { id: string; from: string; text: string | null; payload?: string | null; referral?: { sourceId: string | null; headline: string | null } | null }): Promise<string> {
    const ctx = { tenantId, userId: null };
    const wa = ev.from.replace(/\D/g, '');
    if (!/^[0-9]{8,15}$/.test(wa)) return 'nenhum fluxo: número inválido';
    const key = `wa:${ev.id}`;
    if (!(await this.logEvent(ctx, acc.id, key, ev.payload ? 'button' : 'message', ev.text ?? (ev.payload ? 'botão' : 'mensagem')))) return 'nenhum fluxo: aviso repetido';
    // A pessoa pode aparecer com ou sem o nono dígito.
    const ids = phoneVariants(`+${wa}`).map((v) => v.replace(/\D/g, ''));
    await this.firstReply(tenantId, acc.id, ids, ev.text ?? (ev.payload ? 'botão' : '[mídia]'));
    try {
      let outcome: string;
      let qrOutcome: string | null = null;
      let adOutcome: string | null = null;
      if (ev.payload && parsePayload(ev.payload)) outcome = await this.click(tenantId, acc, wa, ev.payload);
      // Chegou por um anúncio (clique para o WhatsApp): o fluxo "Quando a pessoa chega por um anúncio" começa (recomeça).
      else if (ev.referral && (adOutcome = await this.triggerWa(tenantId, acc, wa, ev.text ?? '', ev.referral)) !== null) outcome = adOutcome;
      // Palavra-chave exata de um fluxo ativo recomeça o fluxo, mesmo com outro esperando resposta.
      else if (ev.text && await this.exactKeyword(tenantId, acc, ev.text)) outcome = await this.triggerWa(tenantId, acc, wa, ev.text);
      else if (isQr(acc) && (qrOutcome = await this.choose(tenantId, acc, ids, ev.text ?? '')) !== null) outcome = qrOutcome as string;
      else if (ev.text && await this.clickByText(tenantId, acc, ids, ev.text)) outcome = 'clique no botão (texto)';
      else if ((qrOutcome = await this.converse(tenantId, acc, ids, ev.text)) !== null) outcome = qrOutcome as string;
      else if (await this.answer(tenantId, acc, wa, ev.text ?? '', ids)) outcome = 'resposta da pergunta';
      else if (ev.text) outcome = await this.triggerWa(tenantId, acc, wa, ev.text);
      else outcome = 'nenhum fluxo para este gatilho';
      await this.logOutcome(ctx, acc.id, key, outcome);
      return outcome;
    } catch (err) {
      this.log.error(`aviso do WhatsApp (fluxo) não processado: ${String(err)}`);
      await this.logOutcome(ctx, acc.id, key, 'erro ao processar');
      return 'erro ao processar';
    }
  }

  /**
   * WhatsApp por QR code: a resposta a uma mensagem com opções numeradas. O
   * número, o nome ou uma palavra da opção seguem por ela; outra coisa segue
   * pela seta "Outra resposta" ou pede de novo (até 2 vezes). Nulo se não havia
   * mensagem com opções esperando.
   */
  async choose(tenantId: string, acc: IgAccount, ids: string[], text: string): Promise<string | null> {
    const ctx = { tenantId, userId: null };
    // Resposta que não bate com as opções: a IA da empresa diz o que a pessoa quis dizer (fora da transação: a IA demora).
    let verdict: (ReplyVerdict & { runId: string; nodeId: string }) | null = null;
    const pre = await this.db.app(ctx, async (q) => (await q.query<RunRow & { published: unknown }>(
      `select r.*, f.published, f.channel from ig_flow_runs r join ig_flows f on f.id = r.flow_id
        where r.channel_account_id = $1 and r.ig_user_id = any($2::text[]) and r.status = 'waiting' and r.wait_kind = 'click'
        order by r.updated_at desc limit 1`, [acc.id, ids])).rows[0] ?? null);
    if (pre && text.trim()) {
      const pg = graphSchema.safeParse(pre.published);
      const pn = pg.success ? pg.data.nodes.find((n) => n.id === pre.node_id) : null;
      if (pn && pn.type === 'text' && pn.data.ai && !pickOption(pn.data.buttons, text)) {
        const conn = await this.companyAi.conn(tenantId).catch(() => null);
        if (conn) {
          const v = await judgeReply({
            message: await this.render(tenantId, pre, pn.data.text),
            options: postbackButtons(pn.data.buttons).slice(0, 10).map((b) => b.title),
            reply: text,
          }, conn);
          if (v) verdict = { ...v, runId: pre.id, nodeId: pn.id };
        }
      }
    }
    const r = await this.db.app(ctx, async (q) => {
      const run = (await q.query<RunRow & { published: unknown }>(
        `select r.*, f.published, f.channel from ig_flow_runs r join ig_flows f on f.id = r.flow_id
          where r.channel_account_id = $1 and r.ig_user_id = any($2::text[]) and r.status = 'waiting' and r.wait_kind = 'click'
          order by r.updated_at desc limit 1 for update of r`, [acc.id, ids])).rows[0];
      if (!run) return null;
      const g = graphSchema.safeParse(run.published);
      const node = g.success ? g.data.nodes.find((n) => n.id === run.node_id) : null;
      if (!node || node.type !== 'text') return null;
      const context = { ...run.context, lastInboundAt: new Date().toISOString(), text: text.slice(0, 1000) };
      const vars = { ...run.vars, resposta: text.slice(0, 500) };
      const mine = verdict && verdict.runId === run.id && verdict.nodeId === node.id ? verdict : null;
      const aiBtn = mine && mine.option != null ? postbackButtons(node.data.buttons).slice(0, 10)[mine.option] ?? null : null;
      const btn = pickOption(node.data.buttons, text) ?? aiBtn;
      const other = !btn && g.success && g.data.edges.some((e) => e.source === node.id && e.sourceHandle === 'other');
      if (!btn && !other && run.attempts < 2) {
        await q.query('update ig_flow_runs set attempts = attempts + 1, context = $2 where id = $1', [run.id, JSON.stringify(context)]);
        return { run: { ...run, context, vars }, node, retry: true as const, aiReply: mine?.reply ?? null };
      }
      if (!btn && !other) {
        // Errou de novo: segue esperando, sem insistir (a equipe vê a conversa).
        await q.query('update ig_flow_runs set context = $2 where id = $1', [run.id, JSON.stringify(context)]);
        await this.event(q, run.flow_id, run.id, node.id, 'skipped', { reason: 'resposta fora das opções', text: text.slice(0, 200) });
        return { run, node, ignore: true as const };
      }
      await q.query(
        `update ig_flow_runs set status = 'running', wait_kind = null, wake_at = null, attempts = 0, vars = $2, context = $3 where id = $1`,
        [run.id, JSON.stringify(vars), JSON.stringify(context)]);
      await this.event(q, run.flow_id, run.id, node.id, btn ? 'clicked' : 'answered',
        btn ? { button: btn.title, ...(btn === aiBtn ? { ai: true, text: text.slice(0, 200) } : {}) } : { value: text.slice(0, 200) });
      return { run, node, handle: btn ? `btn:${btn.id}` : 'other', label: btn ? `opção "${btn.title}"` : 'outra resposta' };
    });
    if (!r) return null;
    if ('ignore' in r) return 'resposta fora das opções (já pedimos de novo 2 vezes)';
    if ('retry' in r) {
      // Com a IA: a pergunta de volta é escrita por ela, no tom da conversa (a lista de opções vai junto).
      const intro = r.aiReply ?? await this.render(tenantId, r.run, r.node.data.retryText || 'Não entendi 😅 Responda com o número de uma das opções:');
      await this.waSend(tenantId, r.run, { text: qrMessage(intro, postbackButtons(r.node.data.buttons)) }, { typing: true })
        .catch((err) => this.log.warn(`opções: não reenviadas (${String(err)})`));
      return 'resposta fora das opções: pedimos de novo';
    }
    await this.advance(tenantId, acc, r.run.id, r.handle);
    return r.label;
  }

  /**
   * WhatsApp por QR code: alguém da equipe respondeu pelo celular. Os fluxos
   * esperando essa pessoa param, para não atropelar o atendimento. (O eco das
   * mensagens do próprio CRM não chega aqui: é reconhecido pelo identificador.)
   */
  /**
   * Variável nativa {{primeira_resposta}}: a primeira mensagem que a pessoa
   * manda depois que o fluxo começou (mesmo durante um "Esperar"). Fica vazia
   * enquanto ela não responde, para a condição "está vazia" seguir o lembrete.
   */
  private async firstReply(tenantId: string, accountId: string, ids: string[], text: string): Promise<void> {
    await this.db.app({ tenantId, userId: null }, (q) => q.query(
      `update ig_flow_runs set vars = vars || jsonb_build_object('primeira_resposta', $3::text)
        where channel_account_id = $1 and ig_user_id = any($2::text[]) and status = 'waiting'
          and coalesce(vars->>'primeira_resposta', '') = ''`,
      [accountId, ids, (text || '[mídia]').slice(0, 500)])).catch((err) => this.log.warn(`primeira_resposta: ${String(err)}`));
  }

  async humanReplied(tenantId: string, acc: IgAccount, e164: string): Promise<number> {
    const ids = phoneVariants(e164).map((v) => v.replace(/\D/g, ''));
    return this.db.app({ tenantId, userId: null }, async (q) => (await q.query(
      `update ig_flow_runs set status = 'canceled', finished_at = now(), wait_kind = null, wake_at = null, last_error = 'A equipe assumiu a conversa'
        where channel_account_id = $1 and ig_user_id = any($2::text[]) and status = 'waiting'`, [acc.id, ids])).rowCount ?? 0);
  }

  /** A pessoa escreveu exatamente o nome de um botão que está esperando o clique: vale como clique. */
  private async clickByText(tenantId: string, acc: IgAccount, ids: string[], text: string): Promise<boolean> {
    const want = normalize(text);
    if (!want) return false;
    const hit = await this.db.app({ tenantId, userId: null }, async (q) => {
      const runs = (await q.query<RunRow & { published: unknown }>(
        `select r.*, f.published, f.channel from ig_flow_runs r join ig_flows f on f.id = r.flow_id
          where r.channel_account_id = $1 and r.ig_user_id = any($2::text[]) and r.status = 'waiting' and r.wait_kind = 'click'
          order by r.updated_at desc limit 5`, [acc.id, ids])).rows;
      for (const run of runs) {
        const g = graphSchema.safeParse(run.published);
        const node = g.success ? g.data.nodes.find((n) => n.id === run.node_id) : null;
        const btn = node && (node.type === 'text' || node.type === 'template') ? postbackButtons(node.data.buttons).find((b) => normalize(b.title) === want) : null;
        if (btn) return payloadFor(run.id, btn.id);
      }
      return null;
    });
    if (!hit) return false;
    return !(await this.click(tenantId, acc, ids[0]!, hit)).startsWith('nenhum');
  }

  /** Palavra-chave numa mensagem do WhatsApp: começa o fluxo para a pessoa. */
  /** O texto é exatamente a palavra-chave de algum fluxo ativo desta conta? */
  private async exactKeyword(tenantId: string, acc: IgAccount, text: string): Promise<boolean> {
    const flows = await this.db.app({ tenantId, userId: null }, async (q) => (await q.query<{ published: unknown }>(
      `select published from ig_flows where channel_account_id = $1 and trigger_type = 'wa_keyword' and status = 'active'`, [acc.id])).rows);
    return flows.some((f) => {
      const g = graphSchema.safeParse(f.published);
      if (!g.success) return false;
      const t = triggerOf(g.data);
      return t.match !== 'any' && keywordScore({ ...t, match: 'exact' }, text) === 3;
    });
  }

  /** Sem `ad`: palavra-chave (sempre devolve o resultado). Com `ad`: fluxos de anúncio; null se nenhum serve (segue o caminho normal). */
  private async triggerWa(tenantId: string, acc: IgAccount, wa: string, text: string): Promise<string>;
  private async triggerWa(tenantId: string, acc: IgAccount, wa: string, text: string, ad: { sourceId: string | null; headline: string | null }): Promise<string | null>;
  private async triggerWa(tenantId: string, acc: IgAccount, wa: string, text: string, ad?: { sourceId: string | null; headline: string | null }): Promise<string | null> {
    const ctx = { tenantId, userId: null };
    const picked = await this.db.app(ctx, async (q) => {
      const flows = (await q.query<{ id: string; name: string; published: unknown; version: number }>(
        `select id, name, published, version from ig_flows where channel_account_id = $1 and trigger_type = $2 and status = 'active'
          order by published_at desc`, [acc.id, ad ? 'wa_ad' : 'wa_keyword'])).rows;
      let best: { id: string; name: string; graph: FlowGraph; version: number; score: number } | null = null;
      for (const f of flows) {
        const parsed = graphSchema.safeParse(f.published);
        if (!parsed.success) continue;
        const t = triggerOf(parsed.data);
        // Anúncio escolhido vale mais que "qualquer anúncio".
        const score = ad ? (t.posts === 'chosen' ? (ad.sourceId && t.postIds.includes(ad.sourceId) ? 2 : 0) : 1) : keywordScore(t, text);
        if (score > 0 && (!best || score > best.score)) best = { id: f.id, name: f.name, graph: parsed.data, version: f.version, score };
      }
      if (!best) return null;
      if (triggerOf(best.graph).frequency !== 'every') {
        const r = await q.query(
          `insert into ig_trigger_log (tenant_id, flow_id, ig_user_id, scope) values (app.tenant_id(), $1, $2, '') on conflict do nothing`, [best.id, wa]);
        if (!r.rowCount) return { ...best, repeated: true as const };
      }
      const contactId = (await q.query<{ contact_id: string }>(
        `select p.contact_id from contact_phones p join contacts c on c.id = p.contact_id
          where p.e164 = any($1::text[]) and c.anonymized_at is null order by p.is_primary desc, c.created_at limit 1`, [phoneVariants(`+${wa}`)])).rows[0]?.contact_id ?? null;
      if (!contactId) return null;
      // Recomeça: o que estava esperando resposta desta pessoa nesta conta para (de qualquer fluxo).
      await q.query(
        `update ig_flow_runs set status = 'canceled', finished_at = now(), last_error = 'Recomeçou pelo gatilho'
          where (flow_id = $1 or channel_account_id = $3) and ig_user_id = any($2::text[]) and status in ('waiting', 'running')`,
        [best.id, phoneVariants(`+${wa}`).map((v) => v.replace(/\D/g, '')), acc.id]);
      const context: RunContext = { trigger: ad ? 'wa_ad' : 'wa_keyword', text: text.slice(0, 1000), lastInboundAt: new Date().toISOString(), ad: ad ?? null };
      const run = (await q.query<{ id: string }>(
        `insert into ig_flow_runs (tenant_id, flow_id, flow_version, channel_account_id, contact_id, ig_user_id, status, node_id, context)
         values (app.tenant_id(), $1, $2, $3, $4, $5, 'running', $6, $7) returning id`,
        [best.id, best.version, acc.id, contactId, wa, best.graph.nodes.find((n) => n.type === 'trigger')!.id, JSON.stringify(context)])).rows[0]!;
      await this.event(q, best.id, run.id, null, 'triggered', { text: text.slice(0, 200) });
      return { ...best, runId: run.id, repeated: false as const };
    });
    if (!picked) return ad ? null : 'nenhum fluxo para este gatilho';
    if (picked.repeated) return ad ? null : `fluxo "${picked.name}": a pessoa já passou por ele`;
    await this.advance(tenantId, acc, picked.runId!, 'next');
    return `fluxo "${picked.name}"`;
  }

  /**
   * Transmissão: a campanha começa o fluxo para um destinatário. O primeiro
   * passo manda o modelo aprovado; o clique num botão continua a conversa.
   * Devolve a mensagem mandada (para os números da campanha) e se falhou.
   */
  async startBroadcast(tenantId: string, b: { campaignId: string; flowId: string; contactId: string; to: string }): Promise<{ id: string | null; status: 'sent' | 'failed'; error: string | null }> {
    const ctx = { tenantId, userId: null };
    const wa = b.to.replace(/\D/g, '');
    const start = await this.db.app(ctx, async (q) => {
      const f = (await q.query<{ published: unknown; version: number; status: string; channel: string; channel_account_id: string }>(
        'select published, version, status, channel, channel_account_id from ig_flows where id = $1', [b.flowId])).rows[0];
      if (!f || f.channel !== 'whatsapp' || f.status !== 'active') throw new Problem(409, 'O fluxo da campanha não está ativo.', 'flow-inactive');
      const acc = (await q.query<IgAccount & { status: string; name: string }>(
        'select id, external_id, secret, config, kind, status, name from channel_accounts where id = $1', [f.channel_account_id])).rows[0];
      if (!acc || acc.status !== 'connected') throw Problem.conflict(`O WhatsApp "${acc?.name ?? ''}" não está conectado.`);
      const graph = graphSchema.safeParse(f.published);
      if (!graph.success) throw new Problem(409, 'O fluxo da transmissão está inválido.', 'flow-invalid');
      await q.query(
        `update ig_flow_runs set status = 'canceled', finished_at = now(), last_error = 'Nova transmissão'
          where flow_id = $1 and ig_user_id = $2 and status in ('waiting', 'running')`, [b.flowId, wa]);
      const context: RunContext = { trigger: 'wa_broadcast', lastInboundAt: null };
      const run = (await q.query<{ id: string }>(
        `insert into ig_flow_runs (tenant_id, flow_id, flow_version, channel_account_id, contact_id, ig_user_id, status, node_id, context, campaign_id)
         values (app.tenant_id(), $1, $2, $3, $4, $5, 'running', $6, $7, $8) returning id`,
        [b.flowId, f.version, acc.id, b.contactId, wa, graph.data.nodes.find((n) => n.type === 'trigger')!.id, JSON.stringify(context), b.campaignId])).rows[0]!;
      await this.event(q, b.flowId, run.id, null, 'triggered', { campaignId: b.campaignId });
      return { acc, runId: run.id };
    });
    await this.advance(tenantId, start.acc, start.runId, 'next');
    const r = await this.db.app(ctx, async (q) => (await q.query<{ status: string; last_error: string | null; message_id: string | null }>(
      `select status, last_error, context->>'lastMessageId' as message_id from ig_flow_runs where id = $1`, [start.runId])).rows[0]!);
    return r.status === 'failed' ? { id: r.message_id, status: 'failed', error: r.last_error ?? 'Falha no fluxo.' } : { id: r.message_id, status: 'sent', error: null };
  }

  /** Registra o aviso; falso se já foi tratado (a Meta pode mandar o mesmo aviso de novo). */
  private async logEvent(ctx: { tenantId: string; userId: null }, accountId: string, key: string, kind: string, summary: string | null): Promise<boolean> {
    return this.db.app(ctx, async (q) => {
      const r = await q.query(
        `insert into ig_webhook_log (tenant_id, channel_account_id, event_key, kind, summary) values (app.tenant_id(), $1, $2, $3, $4)
         on conflict (channel_account_id, event_key) do nothing`, [accountId, key.slice(0, 200), kind, summary?.slice(0, 300) ?? null]);
      // Guarda os últimos 300 avisos de cada conta.
      if (r.rowCount && Math.random() < 0.05) {
        await q.query(
          `delete from ig_webhook_log where channel_account_id = $1 and id < (select id from ig_webhook_log where channel_account_id = $1 order by id desc offset 300 limit 1)`,
          [accountId]);
      }
      return (r.rowCount ?? 0) > 0;
    });
  }

  private async logOutcome(ctx: { tenantId: string; userId: null }, accountId: string, key: string, outcome: string, flowId?: string | null) {
    await this.db.app(ctx, (q) => q.query(
      'update ig_webhook_log set outcome = $3, flow_id = coalesce($4, flow_id) where channel_account_id = $1 and event_key = $2',
      [accountId, key.slice(0, 200), outcome.slice(0, 300), flowId ?? null]));
  }

  // ---- Gatilhos -----------------------------------------------------------------------

  /** Escolhe o fluxo do gatilho e começa a execução da pessoa. Devolve o que aconteceu (para o diagnóstico). */
  private async trigger(tenantId: string, acc: IgAccount, type: TriggerType, ev: {
    igsid: string; username?: string | null; text: string | null; commentId?: string | null; mediaId?: string | null; dm: boolean;
  }): Promise<string> {
    if (!/^[0-9]{3,40}$/.test(ev.igsid)) return 'nenhum fluxo: pessoa sem identificação';
    const ctx = { tenantId, userId: null };
    // Nome do perfil (quando a Meta deixa ver) para completar o contato.
    let profile: { name?: string; username?: string } | null = null;
    try {
      const c = this.creds(acc);
      profile = await this.meta.igProfile(ev.igsid, c.token, c.host).catch(() => null);
    } catch { /* conta sem token: segue sem o nome */ }
    const picked = await this.db.app(ctx, async (q) => {
      const flows = (await q.query<{ id: string; name: string; published: unknown; version: number }>(
        `select id, name, published, version from ig_flows where channel_account_id = $1 and trigger_type = $2 and status = 'active'
          order by published_at desc`, [acc.id, type])).rows;
      let best: { id: string; name: string; graph: FlowGraph; version: number; score: number } | null = null;
      for (const f of flows) {
        const parsed = graphSchema.safeParse(f.published);
        if (!parsed.success) continue;
        const t = triggerOf(parsed.data);
        if (type === 'comment' && t.posts === 'chosen' && (!ev.mediaId || !t.postIds.includes(ev.mediaId))) continue;
        const score = type === 'story_mention' || type === 'reaction' ? 1 : keywordScore(t, ev.text);
        if (score > 0 && (!best || score > best.score)) best = { id: f.id, name: f.name, graph: parsed.data, version: f.version, score };
      }
      if (!best) return null;
      // Frequência: uma vez por pessoa, por publicação ou sempre.
      const t = triggerOf(best.graph);
      if (t.frequency !== 'every') {
        const scope = t.frequency === 'once_per_post' ? (ev.mediaId ?? '') : '';
        const r = await q.query(
          `insert into ig_trigger_log (tenant_id, flow_id, ig_user_id, scope) values (app.tenant_id(), $1, $2, $3) on conflict do nothing`,
          [best.id, ev.igsid, scope]);
        if (!r.rowCount) return { ...best, repeated: true as const };
      }
      // Uma execução por vez para a mesma pessoa no mesmo fluxo.
      await q.query(
        `update ig_flow_runs set status = 'canceled', finished_at = now(), last_error = 'Recomeçou pelo gatilho'
          where flow_id = $1 and ig_user_id = $2 and status in ('waiting', 'running')`, [best.id, ev.igsid]);
      const contactId = await this.ensureContact(q, ev.igsid, ev.username ?? null);
      await enrichContact(q, contactId, { name: profile?.name ?? null, text: ev.dm ? ev.text : null });
      const context: RunContext = {
        trigger: type, commentId: ev.commentId ?? null, mediaId: ev.mediaId ?? null, text: ev.text ?? null, username: ev.username ?? null,
        lastInboundAt: ev.dm ? new Date().toISOString() : null,
      };
      const run = (await q.query<{ id: string }>(
        `insert into ig_flow_runs (tenant_id, flow_id, flow_version, channel_account_id, contact_id, ig_user_id, status, node_id, context)
         values (app.tenant_id(), $1, $2, $3, $4, $5, 'running', $6, $7) returning id`,
        [best.id, best.version, acc.id, contactId, ev.igsid, best.graph.nodes.find((n) => n.type === 'trigger')!.id, JSON.stringify(context)])).rows[0]!;
      await this.event(q, best.id, run.id, null, 'triggered', { text: ev.text?.slice(0, 200) ?? null, mediaId: ev.mediaId ?? null });
      return { ...best, runId: run.id, repeated: false as const };
    });
    if (!picked) return 'nenhum fluxo para este gatilho';
    if (picked.repeated) return `fluxo "${picked.name}": a pessoa já passou por ele`;
    await this.advance(tenantId, acc, picked.runId!, 'next');
    return `fluxo "${picked.name}"`;
  }

  /** Contato da pessoa no Instagram (cria se for a primeira vez). */
  private async ensureContact(q: Q, igsid: string, username: string | null): Promise<string> {
    const found = (await q.query<{ contact_id: string }>(
      `select h.contact_id from contact_handles h join contacts c on c.id = h.contact_id
        where h.kind = 'instagram' and h.value = $1 and c.anonymized_at is null`, [igsid])).rows[0];
    const user = username && /^[A-Za-z0-9._]{1,60}$/.test(username) ? username : null;
    if (found) {
      if (user) await q.query(`update contact_handles set username = $2 where kind = 'instagram' and value = $1 and username is distinct from $2`, [igsid, user]);
      return found.contact_id;
    }
    const name = (user ? `@${user}` : `Instagram ${igsid.slice(-6)}`).slice(0, 120);
    const id = (await q.query<{ id: string }>('insert into contacts (tenant_id, first_name) values (app.tenant_id(), $1) returning id', [name])).rows[0]!.id;
    await q.query(
      `insert into contact_handles (tenant_id, contact_id, kind, value, username) values (app.tenant_id(), $1, 'instagram', $2, $3)
       on conflict (tenant_id, kind, value) do nothing`, [id, igsid, user]);
    await q.query(`insert into attribution_touches (tenant_id, contact_id, recorded_via, source, medium) values (app.tenant_id(), $1, 'channel', 'instagram', 'social')`, [id]);
    await q.query(`insert into timeline_entries (tenant_id, kind, contact_id, data) values (app.tenant_id(), 'contact.created', $1, $2)`,
      [id, JSON.stringify({ via: 'instagram-fluxo' })]);
    return id;
  }

  // ---- Clique e resposta -------------------------------------------------------------

  /** Toque num botão (postback ou resposta rápida): continua a execução pela seta do botão. */
  private async click(tenantId: string, acc: IgAccount, igsid: string, payload: string): Promise<string> {
    const p = parsePayload(payload);
    if (!p) return 'nenhum fluxo: botão sem fluxo';
    const ctx = { tenantId, userId: null };
    const ok = await this.db.app(ctx, async (q) => {
      const run = (await q.query<RunRow & { published: unknown }>(
        `select r.*, f.published, f.channel from ig_flow_runs r join ig_flows f on f.id = r.flow_id
          where r.id = $1 and r.channel_account_id = $2 for update of r`, [p.runId, acc.id])).rows[0];
      if (!run || run.status !== 'waiting' || run.wait_kind !== 'click') return null;
      const graph = graphSchema.safeParse(run.published);
      const node = graph.success ? graph.data.nodes.find((n) => n.id === run.node_id) : null;
      const btn = node && (node.type === 'text' || node.type === 'private_reply' || node.type === 'template') ? node.data.buttons.find((b) => b.id === p.buttonId) : null;
      if (!btn) return null;
      // A pessoa tocou: a conversa está aberta (e o id dela é o que tocou; no WhatsApp, o número continua o do contato).
      const context = { ...run.context, lastInboundAt: new Date().toISOString() };
      await q.query(
        `update ig_flow_runs set status = 'running', wait_kind = null, wake_at = null, ig_user_id = $2, context = $3 where id = $1`,
        [run.id, run.channel === 'instagram' && /^[0-9]{3,40}$/.test(igsid) ? igsid : run.ig_user_id, JSON.stringify(context)]);
      await this.event(q, run.flow_id, run.id, run.node_id, 'clicked', { button: btn.title });
      return { runId: run.id, handle: `btn:${btn.id}` };
    });
    if (!ok) return 'nenhum fluxo: clique repetido ou execução encerrada';
    await this.advance(tenantId, acc, ok.runId, ok.handle);
    return 'clique no botão';
  }

  /**
   * Conversa com IA: mensagem da pessoa numa conversa em andamento. A IA da
   * empresa responde, termina pelo objetivo atingido, passa para a equipe ou
   * para no limite de respostas. Nulo se não havia conversa com IA esperando.
   */
  private async converse(tenantId: string, acc: IgAccount, ids: string[], text: string | null): Promise<string | null> {
    const key = `${acc.id}:${[...ids].sort().join(',')}`;
    const prev = this.talks.get(key) ?? Promise.resolve();
    const p = prev.catch(() => undefined).then(() => this.converseNow(tenantId, acc, ids, text));
    this.talks.set(key, p);
    try {
      return await p;
    } finally {
      if (this.talks.get(key) === p) this.talks.delete(key);
    }
  }

  private async converseNow(tenantId: string, acc: IgAccount, ids: string[], raw: string | null): Promise<string | null> {
    const ctx = { tenantId, userId: null };
    const select = `select r.*, f.published, f.channel, f.name as flow_name from ig_flow_runs r join ig_flows f on f.id = r.flow_id
        where r.channel_account_id = $1 and r.ig_user_id = any($2::text[]) and r.status = 'waiting' and r.wait_kind = 'reply'
        order by r.updated_at desc limit 1`;
    const pre = await this.db.app(ctx, async (q) => (await q.query<RunRow & { published: unknown; flow_name: string }>(select, [acc.id, ids])).rows[0] ?? null);
    if (!pre) return null;
    const pg = graphSchema.safeParse(pre.published);
    const node = pg.success ? pg.data.nodes.find((n) => n.id === pre.node_id) : null;
    if (!node || node.type !== 'ai_chat') return null;
    const text = (raw ?? '').trim() || '(a pessoa mandou um áudio, foto ou arquivo)';
    const saved = pre.context.aiChat;
    const chat: { nodeId: string; turns: ChatTurn[]; replies: number } = saved && saved.nodeId === node.id ? saved : { nodeId: node.id, turns: [], replies: 0 };
    const turns: ChatTurn[] = [...chat.turns, { from: 'pessoa' as const, text: text.slice(0, 1000) }].slice(-40);
    const sched = node.data.scheduling;
    // A IA demora: a resposta é pensada fora da transação.
    let verdict: ChatVerdict | null = null;
    let why: string | null = null;
    let offer: Offer = { slots: [], tz: 'America/Sao_Paulo', members: [] };
    if (chat.replies >= node.data.maxReplies) why = 'limite de respostas';
    else {
      const conn = await this.companyAi.conn(tenantId).catch(() => null);
      if (!conn) why = 'IA da empresa não configurada';
      else {
        if (sched.provider !== 'none') {
          offer = await this.offer(tenantId, pre, sched).catch((err) => {
            this.log.warn(`conversa com IA: horários não carregados (${String(err)})`);
            return { slots: [], tz: 'America/Sao_Paulo', members: [] } as Offer;
          });
        }
        verdict = await chatTurn({
          instructions: node.data.instructions, goal: node.data.goal, name: await this.render(tenantId, pre, '{{nome}}'),
          slots: offer.slots.map((x) => x.label), noSlots: sched.provider !== 'none' && !offer.slots.length,
        }, turns, conn);
        if (!verdict) why = 'a IA não respondeu';
      }
    }
    const picked = verdict?.status === 'schedule' && verdict.slot !== undefined ? offer.slots[verdict.slot] ?? null : null;
    let handle: string | null = verdict ? (verdict.status === 'continue' ? null : verdict.status === 'schedule' ? 'scheduled' : verdict.status) : 'limit';
    let reply = verdict?.reply ?? null;
    if (verdict?.status === 'schedule' && !picked) { handle = null; reply = 'Esse horário não está livre 😕 Pode escolher outro?'; }
    // Calendly: a pessoa confirma o horário escolhido pelo link do próprio horário (com nome e e-mail preenchidos).
    let link: string | null = null;
    if (picked && sched.provider === 'calendly' && picked.url) {
      link = await this.calendlyLink(tenantId, pre, picked.url);
      reply = `${reply ?? `Perfeito! Separei ${picked.label} para você.`}\n\nPara confirmar, é só tocar no link e concluir: ${link}`;
    }
    const title = picked && sched.provider === 'crm' ? (await this.render(tenantId, pre, sched.title || 'Reunião – {{nome}}')).slice(0, 200) || 'Reunião' : '';
    const r = await this.db.app(ctx, async (q) => {
      const run = (await q.query<RunRow>(`select * from ig_flow_runs where id = $1 for update`, [pre.id])).rows[0];
      // Enquanto a IA pensava, a conversa acabou (a equipe assumiu, venceu o prazo…).
      if (!run || run.status !== 'waiting' || run.wait_kind !== 'reply' || run.node_id !== node.id) return null;
      const extra: Record<string, string> = {};
      if (picked) {
        const when = this.when(picked.start, offer.tz);
        Object.assign(extra, { compromisso_data: when.date, compromisso_hora: when.time, compromisso_titulo: title || sched.eventName || 'Reunião' });
        if (link) extra.compromisso_link = link;
        if (sched.provider === 'crm') {
          const ok = await this.book(q, tenantId, run, sched, offer, picked, title, pre.flow_name);
          if (!ok) { handle = null; reply = 'Poxa, esse horário acabou de ser preenchido 😕 Quer que eu te passe outros horários?'; }
        }
      }
      const all = reply ? [...turns, { from: 'empresa' as const, text: reply.slice(0, 1000) }] : turns;
      const context: RunContext = {
        ...run.context, lastInboundAt: new Date().toISOString(), text: text.slice(0, 1000),
        aiChat: { nodeId: node.id, turns: all.slice(-40), replies: chat.replies + (reply ? 1 : 0) },
      };
      const vars = { ...run.vars, resposta: text.slice(0, 500), ...(verdict?.summary ? { ia_resumo: verdict.summary } : {}), ...(handle === 'scheduled' ? extra : {}) };
      if (!handle) {
        await q.query('update ig_flow_runs set context = $2, vars = $3, wake_at = $4 where id = $1',
          [run.id, JSON.stringify(context), JSON.stringify(vars), hoursFromNow(node.data.timeoutHours ?? DEFAULT_WAIT_H)]);
      } else {
        await q.query(
          `update ig_flow_runs set status = 'running', wait_kind = null, wake_at = null, attempts = 0, vars = $2, context = $3 where id = $1`,
          [run.id, JSON.stringify(vars), JSON.stringify(context)]);
        await this.event(q, run.flow_id, run.id, node.id, 'answered', {
          ai: handle, value: text.slice(0, 200), ...(why ? { reason: why } : {}), ...(verdict?.summary ? { summary: verdict.summary.slice(0, 300) } : {}),
          ...(handle === 'scheduled' && picked ? { start: picked.start.toISOString(), provider: sched.provider } : {}),
        });
      }
      // O canal vem do fluxo (a linha da execução não tem): o envio precisa dele.
      return { run: { ...run, channel: pre.channel, campaign_id: run.campaign_id ?? null, context, vars } };
    });
    if (!r) return 'conversa com IA: já encerrada';
    if (reply) {
      await this.sendDm(tenantId, acc, r.run, node.id, reply, [])
        .catch((err) => this.log.warn(`conversa com IA: resposta não enviada (${String(err)})`));
    }
    if (!handle) return 'conversa com IA: respondeu';
    await this.advance(tenantId, acc, r.run.id, handle);
    return handle === 'goal' ? 'conversa com IA: objetivo atingido' : handle === 'human' ? 'conversa com IA: pediu a equipe'
      : handle === 'scheduled' ? 'conversa com IA: marcou horário' : `conversa com IA: ${why ?? 'limite'}`;
  }

  /** Data e hora no fuso da empresa (para as variáveis e a lista de horários). */
  private when(d: Date, tz: string) {
    return {
      date: new Intl.DateTimeFormat('pt-BR', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric' }).format(d),
      time: new Intl.DateTimeFormat('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(d),
      label: `${new Intl.DateTimeFormat('pt-BR', { timeZone: tz, weekday: 'long', day: '2-digit', month: '2-digit' }).format(d)} às ${new Intl.DateTimeFormat('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(d)}`,
      day: new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d),
    };
  }

  /** Quem atende na Agenda do CRM: os escolhidos no bloco (ativos) ou o responsável pelo contato. */
  private async agendaMembers(q: Q, run: RunRow, sched: FlowScheduling): Promise<string[]> {
    let ids = sched.memberIds;
    if (!ids.length && run.contact_id) {
      const owner = (await q.query<{ owner: string | null }>('select owner_membership_id as owner from contacts where id = $1', [run.contact_id])).rows[0]?.owner;
      ids = owner ? [owner] : [];
    }
    if (!ids.length) return [];
    const ok = new Set((await q.query<{ id: string }>(`select id from memberships where id = any($1::uuid[]) and status = 'active'`, [ids])).rows.map((x) => x.id));
    return ids.filter((x) => ok.has(x));
  }

  /** Horários livres para a IA oferecer: até 3 por dia, espalhados, em até 5 dias (no máximo 15). */
  private async offer(tenantId: string, run: RunRow, sched: FlowScheduling): Promise<Offer> {
    const ctx = { tenantId, userId: null };
    const tz = (await this.db.app(ctx, (q) => q.query<{ tz: string }>('select timezone as tz from tenants where id = app.tenant_id()'))).rows[0]?.tz ?? 'America/Sao_Paulo';
    let raw: { start: Date; member?: string; url?: string }[] = [];
    let members: string[] = [];
    if (sched.provider === 'crm') {
      const cfg = { ...sched, buffer: 15, step: 30, to: sched.to <= sched.from ? '23:59' : sched.to };
      raw = await this.db.app(ctx, async (q) => {
        members = await this.agendaMembers(q, run, sched);
        return freeSlots(q, tz, cfg, members);
      });
    } else if (sched.provider === 'calendly' && sched.eventType) {
      const token = await this.companyAi.calendlyToken(tenantId);
      if (token) {
        const from = new Date(Date.now() + sched.notice * 60_000);
        raw = await this.calendly.availableTimes(token, sched.eventType, from, new Date(from.getTime() + Math.min(sched.days, 7) * 86_400_000));
      }
    }
    const byDay = new Map<string, typeof raw>();
    for (const x of raw) {
      const k = this.when(x.start, tz).day;
      byDay.set(k, [...(byDay.get(k) ?? []), x]);
    }
    const slots: OfferSlot[] = [];
    for (const list of [...byDay.values()].slice(0, 5)) {
      const pick = list.length <= 3 ? list : [list[0]!, list[Math.floor(list.length / 2)]!, list[list.length - 1]!];
      for (const x of pick) slots.push({ start: x.start, label: this.when(x.start, tz).label, member: x.member, url: x.url });
    }
    return { slots: slots.slice(0, 15), tz, members };
  }

  /** Marca na Agenda do CRM (de novo conferindo que está livre, uma reserva por vez por pessoa). */
  private async book(q: Q, tenantId: string, run: RunRow, sched: FlowScheduling, offer: Offer, slot: OfferSlot, title: string, flowName: string): Promise<boolean> {
    const members = slot.member ? [slot.member] : offer.members;
    if (!members.length) return false;
    for (const m of [...members].sort()) await q.query(`select pg_advisory_xact_lock(hashtextextended('agenda:' || $1, 0))`, [m]);
    const cfg = { ...sched, buffer: 15, step: 30, notice: 0, to: sched.to <= sched.from ? '23:59' : sched.to };
    const free = (await freeSlots(q, offer.tz, cfg, members)).find((x) => x.start.getTime() === slot.start.getTime());
    if (!free) return false;
    const actor = await actorForMembership(q, tenantId, free.member);
    if (!actor) return false;
    const end = new Date(slot.start.getTime() + sched.duration * 60_000);
    const dealId = run.contact_id ? (await q.query<{ id: string }>(
      `select id from deals where contact_id = $1 and status = 'open' order by updated_at desc limit 1`, [run.contact_id])).rows[0]?.id ?? null : null;
    await this.activities.createIn(q, actor, {
      type: 'meeting', title, startsAt: slot.start.toISOString(), endsAt: end.toISOString(), ownerId: free.member, contactId: run.contact_id, dealId,
      description: [sched.location && `Local: ${sched.location}`, `Marcada pela Conversa com IA do fluxo ${flowName}.`].filter(Boolean).join('\n'),
    } as Parameters<ActivitiesService['createIn']>[2]);
    return true;
  }

  /** Link do horário no Calendly com o nome e o e-mail da pessoa já preenchidos. */
  private async calendlyLink(tenantId: string, run: RunRow, url: string): Promise<string> {
    const c = run.contact_id ? await this.db.app({ tenantId, userId: null }, async (q) => (await q.query<{ name: string; email: string | null }>(
      `select c.name, (select e.email from contact_emails e where e.contact_id = c.id order by e.is_primary desc limit 1) as email from contacts c where c.id = $1`,
      [run.contact_id])).rows[0]).catch(() => undefined) : undefined;
    const u = new URL(url);
    if (c?.name && !c.name.startsWith('+')) u.searchParams.set('name', c.name);
    if (c?.email) u.searchParams.set('email', c.email);
    return u.toString();
  }

  /** Mensagem da pessoa que responde a uma pergunta em aberto. Falso se não havia pergunta esperando. */
  private async answer(tenantId: string, acc: IgAccount, igsid: string, text: string, ids: string[] = [igsid]): Promise<boolean> {
    const ctx = { tenantId, userId: null };
    const r = await this.db.app(ctx, async (q) => {
      const run = (await q.query<RunRow & { published: unknown }>(
        `select r.*, f.published, f.channel from ig_flow_runs r join ig_flows f on f.id = r.flow_id
          where r.channel_account_id = $1 and r.ig_user_id = any($2::text[]) and r.status = 'waiting' and r.wait_kind = 'reply'
          order by r.updated_at desc limit 1 for update of r`, [acc.id, ids])).rows[0];
      if (!run) return null;
      const graph = graphSchema.safeParse(run.published);
      const node = graph.success ? graph.data.nodes.find((n) => n.id === run.node_id) : null;
      if (!node || node.type !== 'question') return null;
      const context = { ...run.context, lastInboundAt: new Date().toISOString() };
      const value = checkAnswer(node.data.validate, text);
      if (value === null && run.attempts < 2) {
        await q.query('update ig_flow_runs set attempts = attempts + 1, context = $2 where id = $1', [run.id, JSON.stringify(context)]);
        return { run, node, retry: true as const };
      }
      const vars = { ...run.vars };
      if (value !== null) {
        // A resposta sempre fica disponível como {{chave}} (ou {{email}}/{{telefone}}) nas mensagens seguintes.
        vars[node.data.key || (node.data.saveTo === 'phone' ? 'telefone' : node.data.saveTo === 'name' ? 'nome_informado' : node.data.saveTo)] =
          node.data.saveTo === 'name' ? (cleanName(value) || value) : value;
        if (run.contact_id) await this.saveAnswer(q, run.contact_id, node.data.saveTo, node.data.key, value);
        await this.event(q, run.flow_id, run.id, node.id, 'answered', { value: value.slice(0, 200) });
      } else {
        await this.event(q, run.flow_id, run.id, node.id, 'skipped', { reason: 'resposta inválida' });
      }
      await q.query(
        `update ig_flow_runs set status = 'running', wait_kind = null, wake_at = null, attempts = 0, vars = $2, context = $3 where id = $1`,
        [run.id, JSON.stringify(vars), JSON.stringify(context)]);
      return { run, node, retry: false as const };
    });
    if (!r) return false;
    if (r.retry) {
      const runCtx = { ...r.run, context: { ...r.run.context, lastInboundAt: new Date().toISOString() } };
      await this.sendDm(tenantId, acc, runCtx, r.node.id, r.node.data.retryText ? await this.render(tenantId, runCtx, r.node.data.retryText) : 'Pode mandar de novo?', [])
        .catch((err) => this.log.warn(`pergunta: não reenviada (${String(err)})`));
      return true;
    }
    await this.advance(tenantId, acc, r.run.id, 'next');
    return true;
  }

  private async saveAnswer(q: Q, contactId: string, to: 'var' | 'field' | 'name' | 'email' | 'phone', key: string, value: string) {
    if (to === 'name') {
      await this.setName(q, contactId, value);
    } else if (to === 'field' && /^[a-z0-9_]{1,40}$/.test(key)) {
      await q.query(`update contacts set custom = custom || jsonb_build_object($2::text, $3::text) where id = $1`, [contactId, key, value]);
    } else if (to === 'email') {
      await q.query(
        `insert into contact_emails (tenant_id, contact_id, email, is_primary)
         select app.tenant_id(), $1, $2, not exists (select 1 from contact_emails where contact_id = $1)
          where not exists (select 1 from contact_emails where contact_id = $1 and email = $2)`, [contactId, value]);
    } else if (to === 'phone') {
      const e164 = value.length <= 11 ? `+55${value}` : `+${value}`;
      if (/^\+[1-9][0-9]{6,14}$/.test(e164)) {
        await q.query(
          `insert into contact_phones (tenant_id, contact_id, e164, label, is_primary)
           select app.tenant_id(), $1, $2, 'mobile', not exists (select 1 from contact_phones where contact_id = $1)
            where not exists (select 1 from contact_phones where contact_id = $1 and e164 = $2)`, [contactId, e164]);
      }
    }
  }

  // ---- Despachante --------------------------------------------------------------------

  /** Execuções com tempo vencido: passo "Esperar" e esperas de clique ou resposta que expiraram. */
  async dispatch(): Promise<number> {
    const due = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; run_id: string }>('select tenant_id, run_id from app.ig_runs_due(50)')).rows);
    for (const d of due) {
      try {
        await this.wake(d.tenant_id, d.run_id);
      } catch (err) {
        this.log.error(`execução ${d.run_id}: ${String(err)}`);
      }
    }
    return due.length;
  }

  private async wake(tenantId: string, runId: string) {
    const ctx = { tenantId, userId: null };
    const r = await this.db.app(ctx, async (q) => {
      const run = (await q.query<RunRow>('select * from ig_flow_runs where id = $1 for update', [runId])).rows[0];
      if (!run || run.status !== 'waiting') return null;
      const acc = (await q.query<IgAccount>('select id, external_id, secret, config, kind from channel_accounts where id = $1', [run.channel_account_id])).rows[0];
      await q.query(`update ig_flow_runs set status = 'running', wait_kind = null, wake_at = null, locked_until = null where id = $1`, [runId]);
      return acc ? { acc, handle: run.wait_kind === 'delay' ? 'next' : 'timeout' } : null;
    });
    if (r) await this.advance(tenantId, r.acc, runId, r.handle, true);
  }

  // ---- Andar pelos blocos --------------------------------------------------------------

  /** Segue pela seta "handle" do bloco atual e roda os blocos até precisar esperar ou acabar. */
  async advance(tenantId: string, acc: IgAccount, runId: string, handle: string, fromTimeout = false): Promise<void> {
    const ctx = { tenantId, userId: null };
    let h = handle;
    for (let i = 0; i < MAX_STEPS; i++) {
      const loaded = await this.db.app(ctx, async (q) => {
        const run = (await q.query<RunRow & { published: unknown; flow_status: string }>(
          `select r.*, f.published, f.status as flow_status, f.channel from ig_flow_runs r join ig_flows f on f.id = r.flow_id where r.id = $1`, [runId])).rows[0];
        return run;
      });
      if (!loaded || loaded.status !== 'running') return;
      const graph = graphSchema.safeParse(loaded.published);
      if (!graph.success) return this.finish(tenantId, loaded, 'failed', 'O fluxo publicado está inválido.');
      // Começo no WhatsApp: espera os segundos do gatilho antes da primeira mensagem (com "digitando…" no QR code).
      const trig = graph.data.nodes.find((n) => n.type === 'trigger');
      if (i === 0 && !fromTimeout && h === 'next' && trig && loaded.node_id === trig.id && loaded.channel === 'whatsapp' && !loaded.campaign_id
        && trig.type === 'trigger' && trig.data.startDelaySeconds > 0) {
        const step = this.shortWait(tenantId, acc, loaded, trig.data.startDelaySeconds) as { wait: 'delay'; wakeAt: Date };
        await this.db.app(ctx, (q) => q.query(
          `update ig_flow_runs set status = 'waiting', wait_kind = 'delay', wake_at = $2, attempts = 0 where id = $1`, [runId, step.wakeAt]));
        return;
      }
      const node = loaded.node_id ? nextNode(graph.data, loaded.node_id, h) : null;
      if (!node) {
        // Espera expirada sem seta "se não responder": encerra sem erro.
        return this.finish(tenantId, loaded, 'done', fromTimeout && h === 'timeout' ? 'Tempo de espera encerrado' : null);
      }
      let step: Step;
      try {
        step = await this.run(tenantId, acc, loaded, graph.data, node);
      } catch (err) {
        const msg = err instanceof MetaError || err instanceof StepError ? err.message : err instanceof Problem ? err.title : 'Falha inesperada neste passo.';
        if (!(err instanceof MetaError || err instanceof StepError || err instanceof Problem)) this.log.error(`passo ${node.type}: ${String(err)}`);
        await this.db.app(ctx, (q) => this.event(q, loaded.flow_id, loaded.id, node.id, 'failed', { error: msg.slice(0, 300) }));
        // Responder no comentário que falhou não impede o resto (a resposta privada ainda pode ir).
        if (node.type === 'comment_reply') step = { go: 'next' };
        else return this.finish(tenantId, { ...loaded, node_id: node.id }, 'failed', msg);
      }
      if ('stop' in step) return this.finish(tenantId, { ...loaded, node_id: node.id }, step.stop, step.error ?? null);
      if ('wait' in step) {
        await this.db.app(ctx, (q) => q.query(
          `update ig_flow_runs set status = 'waiting', node_id = $2, wait_kind = $3, wake_at = $4, attempts = 0 where id = $1`,
          [runId, node.id, step.wait, step.wakeAt]));
        return;
      }
      await this.db.app(ctx, (q) => q.query('update ig_flow_runs set node_id = $2 where id = $1', [runId, node.id]));
      h = step.go;
      fromTimeout = false;
    }
    await this.db.app(ctx, (q) => q.query(
      `update ig_flow_runs set status = 'failed', finished_at = now(), last_error = 'O fluxo passou de ${MAX_STEPS} passos seguidos (setas em círculo?)' where id = $1`, [runId]));
  }

  private async finish(tenantId: string, run: RunRow, status: 'done' | 'failed', error: string | null) {
    await this.db.app({ tenantId, userId: null }, async (q) => {
      await q.query(
        `update ig_flow_runs set status = $2, finished_at = now(), wait_kind = null, wake_at = null, last_error = $3, node_id = coalesce($4, node_id) where id = $1`,
        [run.id, status, error?.slice(0, 1000) ?? null, run.node_id]);
      await this.event(q, run.flow_id, run.id, null, status === 'done' ? 'completed' : 'failed', error ? { error: error.slice(0, 300) } : {});
    });
  }

  /** Roda um bloco. */
  private async run(tenantId: string, acc: IgAccount, run: RunRow, g: FlowGraph, node: FlowNode): Promise<Step> {
    const ctx = { tenantId, userId: null };
    const sent = (data: Record<string, unknown> = {}) => this.db.app(ctx, (q) => this.event(q, run.flow_id, run.id, node.id, 'sent', data));
    switch (node.type) {
      case 'trigger':
        return { go: 'next' };
      case 'template': {
        if (run.channel !== 'whatsapp' || isQr(acc)) throw new StepError('Modelo aprovado só existe no WhatsApp oficial.');
        if (!node.data.templateId) throw new StepError('Escolha o modelo aprovado.');
        const params: string[] = [];
        for (const v of node.data.params) params.push((await this.render(tenantId, run, v)) || '-');
        const buttonPayloads = node.data.buttons
          .map((b) => ({ m: TEMPLATE_BUTTON_RE.exec(b.id), b }))
          .filter((x) => x.m)
          .map((x) => ({ index: Number(x.m![1]), payload: payloadFor(run.id, x.b.id) }));
        await this.waSend(tenantId, run, { templateId: node.data.templateId, templateParams: params }, { buttonPayloads });
        await sent({ template: node.data.name });
        return node.data.buttons.length ? { wait: 'click', wakeAt: hoursFromNow(DEFAULT_WAIT_H) } : { go: 'next' };
      }
      case 'comment_reply': {
        if (run.channel === 'whatsapp') throw new StepError('Responder no comentário só existe no Instagram.');
        if (!run.context.commentId) throw new StepError('Sem comentário para responder.');
        const options = node.data.variants.map((v) => v.trim()).filter(Boolean);
        if (!options.length) return { go: 'next' };
        const text = await this.render(tenantId, run, options[Math.floor(Math.random() * options.length)]!);
        const { token, host } = this.creds(acc);
        await this.meta.igReplyComment(run.context.commentId, token, host, text);
        await sent({ text: text.slice(0, 200) });
        return { go: 'next' };
      }
      case 'private_reply': {
        if (run.channel === 'whatsapp') throw new StepError('Responder no privado só existe no Instagram.');
        if (!run.context.commentId) throw new StepError('Sem comentário para responder no privado.');
        const text = await this.render(tenantId, run, node.data.text);
        const { recipientId } = await this.deliver(tenantId, acc, run, node.id, { comment_id: run.context.commentId }, text, node.data.buttons);
        if (recipientId && recipientId !== run.ig_user_id && /^[0-9]{3,40}$/.test(recipientId)) {
          // A Meta devolve o id da pessoa no direct: é por ele que os próximos passos seguem.
          await this.db.app(ctx, async (q) => {
            await q.query('update ig_flow_runs set ig_user_id = $2 where id = $1', [run.id, recipientId]);
            if (run.contact_id) {
              await q.query(
                `insert into contact_handles (tenant_id, contact_id, kind, value, username) values (app.tenant_id(), $1, 'instagram', $2, $3)
                 on conflict (tenant_id, kind, value) do nothing`, [run.contact_id, recipientId, run.context.username ?? null]);
            }
          });
          run.ig_user_id = recipientId;
        }
        await sent({ text: text.slice(0, 200) });
        return postbackButtons(node.data.buttons).length ? { wait: 'click', wakeAt: hoursFromNow(DEFAULT_WAIT_H) } : { go: 'next' };
      }
      case 'text': {
        this.requireWindow(run);
        const text = await this.render(tenantId, run, node.data.text);
        await this.sendDm(tenantId, acc, run, node.id, text, node.data.buttons);
        await sent({ text: text.slice(0, 200) });
        return postbackButtons(node.data.buttons).length ? { wait: 'click', wakeAt: hoursFromNow(node.data.timeoutHours ?? DEFAULT_WAIT_H) } : { go: 'next' };
      }
      case 'media': {
        if (run.channel === 'whatsapp') {
          if (!node.data.fileId) throw new StepError('Escolha o arquivo do bloco de mídia.');
          await this.waSend(tenantId, run, {}, { mediaFileId: node.data.fileId, typing: isQr(acc) });
          await sent({ file: node.data.name });
          return { go: 'next' };
        }
        this.requireWindow(run);
        if (!node.data.fileId) throw new StepError('Escolha o arquivo do bloco de mídia.');
        const file = await this.db.app(ctx, async (q) => (await q.query<{ content_type: string; original_name: string }>(
          `select content_type, original_name from files where id = $1 and purpose = 'media' and deleted_at is null`, [node.data.fileId])).rows[0]);
        if (!file) throw new StepError('O arquivo saiu da biblioteca de mídia.');
        const type = file.content_type.startsWith('image/') ? 'image' : file.content_type.startsWith('video/') ? 'video' : file.content_type.startsWith('audio/') ? 'audio' : 'file';
        const url = this.files.publicUrl(tenantId, node.data.fileId, 3600);
        const { token, host } = this.creds(acc);
        const r = await this.meta.igSendMessage(acc.external_id, token, host, { id: run.ig_user_id }, { attachment: { type, payload: { url } } });
        await this.record(tenantId, acc, run, r.messageId, `[${file.original_name}]`, type === 'file' ? 'document' : type);
        await sent({ file: file.original_name });
        return { go: 'next' };
      }
      case 'wait':
        return this.shortWait(tenantId, acc, run, waitSeconds(node.data));
      case 'question': {
        this.requireWindow(run);
        const text = await this.render(tenantId, run, node.data.text);
        await this.sendDm(tenantId, acc, run, node.id, text, []);
        await sent({ text: text.slice(0, 200) });
        return { wait: 'reply', wakeAt: hoursFromNow(node.data.timeoutHours ?? DEFAULT_WAIT_H) };
      }
      case 'ai_chat': {
        this.requireWindow(run);
        let opening = node.data.firstMessage.trim() ? await this.render(tenantId, run, node.data.firstMessage) : '';
        if (!opening) {
          const conn = await this.companyAi.conn(tenantId).catch(() => null);
          if (!conn) throw new StepError('Configure a IA da empresa em Configurações › Integrações (OpenAI ou Claude), ou escreva a primeira mensagem da conversa.');
          opening = (await chatOpening({ instructions: node.data.instructions, goal: node.data.goal, name: await this.render(tenantId, run, '{{nome}}') }, conn)) ?? '';
          if (!opening) {
            await sent({ error: 'A IA não respondeu' });
            return { go: 'limit' };
          }
        }
        await this.sendDm(tenantId, acc, run, node.id, opening, []);
        run.context = { ...run.context, aiChat: { nodeId: node.id, turns: [{ from: 'empresa', text: opening.slice(0, 1000) }], replies: 0 } };
        await this.db.app(ctx, (q) => q.query('update ig_flow_runs set context = $2 where id = $1', [run.id, JSON.stringify(run.context)]));
        await sent({ text: opening.slice(0, 200), ai: !node.data.firstMessage.trim() });
        return { wait: 'reply', wakeAt: hoursFromNow(node.data.timeoutHours ?? DEFAULT_WAIT_H) };
      }
      case 'condition':
        return { go: (await this.check(tenantId, acc, run, node.data.match, node.data.rules)) ? 'yes' : 'no' };
      case 'random': {
        const i = pickWeighted(node.data.weights, Math.random());
        await sent({ path: i + 1 });
        return { go: `r:${i}` };
      }
      case 'action': {
        const done: string[] = [];
        for (const op of node.data.ops) done.push(await this.perform(tenantId, run, op, g));
        await sent({ done });
        return { go: 'next' };
      }
    }
  }

  /** No comentário, o direct só abre quando a pessoa toca no botão ou escreve: sem isso, a Meta recusa. */
  private requireWindow(run: RunRow) {
    // WhatsApp: quem confere as 24 h é o envio (pela última mensagem recebida no histórico).
    if (run.channel === 'whatsapp') return;
    const at = run.context.lastInboundAt ? Date.parse(run.context.lastInboundAt) : 0;
    if (Date.now() - at > WINDOW_MS) {
      throw new StepError(COMMENT_TRIGGERS.includes(run.context.trigger) && !run.context.lastInboundAt
        ? 'A conversa ainda não estava aberta: no comentário, o direct só abre pela resposta no privado com o clique no botão.'
        : 'A conversa fechou: o Instagram só deixa mandar mensagem até 24 h depois da última mensagem da pessoa.');
    }
  }

  private creds(acc: IgAccount): { token: string; host: MetaHost } {
    return { token: this.messages.metaCreds(acc.id, acc.secret).token, host: (acc.config.host as MetaHost) ?? 'instagram' };
  }

  /**
   * Espera de segundos ou mais. Fica gravada (o despachante acorda se o servidor reiniciar);
   * esperas de até 5 minutos também acordam na hora certa por aqui. No QR code, mostra "digitando…"
   * nos últimos segundos da espera.
   */
  private shortWait(tenantId: string, acc: IgAccount, run: RunRow, secs: number): Step {
    const ms = secs * 1000;
    if (ms <= 300_000) {
      const t = setTimeout(() => { void this.wake(tenantId, run.id).catch((err) => this.log.error(`espera ${run.id}: ${String(err)}`)); }, ms + 50);
      t.unref();
      if (run.channel === 'whatsapp' && isQr(acc) && run.ig_user_id && acc.external_id) {
        const typing = Math.min(ms, 25_000);
        const start = setTimeout(() => {
          void this.evo.typing(acc.external_id, toEvolutionNumber(`+${run.ig_user_id}`), typing).catch(() => undefined);
        }, Math.max(0, ms - typing));
        start.unref();
      }
    }
    return { wait: 'delay', wakeAt: new Date(Date.now() + ms) };
  }

  /** Manda no direct (para a pessoa). No WhatsApp, mensagem com botões de resposta. */
  private async sendDm(tenantId: string, acc: IgAccount, run: RunRow, nodeId: string, textIn: string, buttonsIn: FlowButton[]) {
    // Link de checkout da Greenn abre com nome, e-mail e celular da pessoa já preenchidos.
    const { text, buttons } = await this.withCheckout(tenantId, run, textIn, buttonsIn);
    if (run.channel === 'whatsapp' && isQr(acc)) {
      // QR code: o WhatsApp não mostra botões fora da API oficial; vão como opções numeradas.
      await this.waSend(tenantId, run, { text: qrMessage(text, buttons) }, { typing: true });
      return { messageId: run.context.lastMessageId ?? '', recipientId: null };
    }
    if (run.channel === 'whatsapp') {
      const pb = postbackButtons(buttons);
      const links = buttons.filter((b) => b.url && b.title.trim());
      const body = links.length ? `${text}\n\n${links.map((l) => `${l.title}: ${l.url}`).join('\n')}` : text;
      await this.waSend(tenantId, run, { text: body }, { replyButtons: pb.map((b) => ({ id: payloadFor(run.id, b.id), title: b.title })) });
      return { messageId: run.context.lastMessageId ?? '', recipientId: null };
    }
    return this.deliver(tenantId, acc, run, nodeId, { id: run.ig_user_id }, text, buttons);
  }

  /**
   * Envio pelo WhatsApp oficial (fica no histórico, com a campanha e o fluxo).
   * A mensagem livre só sai até 24 h depois da última mensagem da pessoa: fora disso, o envio recusa.
   */
  private async waSend(tenantId: string, run: RunRow, input: Omit<SendInput, 'accountId'>, extras: FlowSendExtras = {}) {
    if (!run.contact_id) throw new StepError('Sem contato para mandar a mensagem.');
    const ctx = { tenantId, userId: null };
    // O número do contato que corresponde à pessoa (com ou sem o nono dígito).
    const to = await this.db.app(ctx, async (q) => (await q.query<{ e164: string }>(
      'select e164 from contact_phones where contact_id = $1 and e164 = any($2::text[]) order by is_primary desc limit 1',
      [run.contact_id, phoneVariants(`+${run.ig_user_id}`)])).rows[0]?.e164 ?? null);
    let m: { id: string; status: string; error: string | null };
    try {
      m = await this.messages.sendByFlow(tenantId, run.flow_id, run.campaign_id, run.contact_id, { ...input, accountId: run.channel_account_id, to }, extras) as typeof m;
    } catch (err) {
      if (err instanceof Problem) throw new StepError(err.title);
      throw err;
    }
    run.context = { ...run.context, lastMessageId: m.id };
    await this.db.app(ctx, (q) => q.query(
      `update ig_flow_runs set context = context || jsonb_build_object('lastMessageId', $2::text) where id = $1`, [run.id, m.id]));
    if (m.status === 'failed') throw new StepError(m.error ?? 'O WhatsApp não aceitou a mensagem.');
  }

  private async withCheckout(tenantId: string, run: RunRow, text: string, buttons: FlowButton[]): Promise<{ text: string; buttons: FlowButton[] }> {
    if (!/greenn\.com\.br/i.test(text) && !buttons.some((b) => b.url && /greenn\.com\.br/i.test(b.url))) return { text, buttons };
    const c = run.contact_id ? await this.db.app({ tenantId, userId: null }, async (q) => (await q.query<{ name: string; email: string | null; phone: string | null }>(
      `select c.name, (select e.email from contact_emails e where e.contact_id = c.id order by e.is_primary desc, e.created_at limit 1) as email,
              (select ph.e164 from contact_phones ph where ph.contact_id = c.id order by ph.is_primary desc, ph.created_at limit 1) as phone
         from contacts c where c.id = $1`, [run.contact_id])).rows[0]) : undefined;
    const who = {
      name: cleanName(c?.name) || null,
      email: c?.email ?? null,
      phone: run.channel === 'whatsapp' ? `+${run.ig_user_id}` : c?.phone ?? null,
    };
    return { text: prefillGreennLinks(text, who), buttons: buttons.map((b) => (b.url ? { ...b, url: prefillGreennLinks(b.url, who) } : b)) };
  }

  /**
   * Manda texto com botões: modelo de botões (postback e link); se a Meta não
   * aceitar, respostas rápidas; por fim, só o texto (com os links no fim).
   */
  private async deliver(tenantId: string, acc: IgAccount, run: RunRow, _nodeId: string, recipient: { id: string } | { comment_id: string }, text: string, buttons: FlowButton[]) {
    const { token, host } = this.creds(acc);
    const pb = postbackButtons(buttons);
    const links = buttons.filter((b) => b.url && b.title.trim());
    const withLinks = links.length ? `${text}\n\n${links.map((l) => `${l.title}: ${l.url}`).join('\n')}` : text;
    const attempts: Record<string, unknown>[] = [];
    if (pb.length || links.length) {
      attempts.push({
        attachment: {
          type: 'template',
          payload: {
            template_type: 'button', text: text.slice(0, 640),
            buttons: [...pb.map((b) => ({ type: 'postback', title: b.title.slice(0, 20), payload: payloadFor(run.id, b.id) })),
              ...links.map((b) => ({ type: 'web_url', title: b.title.slice(0, 20), url: b.url }))].slice(0, 3),
          },
        },
      });
    }
    if (pb.length) attempts.push({ text: withLinks.slice(0, 1000), quick_replies: pb.map((b) => ({ content_type: 'text', title: b.title.slice(0, 20), payload: payloadFor(run.id, b.id) })) });
    attempts.push({ text: withLinks.slice(0, 1000) });
    let last: unknown = null;
    for (const message of attempts) {
      try {
        const r = await this.meta.igSendMessage(acc.external_id, token, host, recipient, message);
        await this.record(tenantId, acc, { ...run, ig_user_id: r.recipientId ?? run.ig_user_id }, r.messageId,
          pb.length ? `${text}\n${pb.map((b) => `[${b.title}]`).join(' ')}` : withLinks, 'text');
        return r;
      } catch (err) {
        last = err;
        // Só tenta o formato seguinte se a Meta recusou o formato (parâmetro inválido).
        if (!(err instanceof MetaError) || (err.code !== 100 && err.httpStatus !== 400)) throw err;
      }
    }
    throw last;
  }

  /** Guarda a mensagem enviada pelo fluxo no histórico (aparece em Conversas). */
  private async record(tenantId: string, acc: IgAccount, run: RunRow, messageId: string, body: string, kind: string) {
    if (!run.contact_id) return;
    await this.db.app({ tenantId, userId: null }, async (q) => {
      await q.query(
        `insert into messages (tenant_id, channel_account_id, channel, direction, status, contact_id, external_id, remote, body, kind, ig_flow_id, sent_at)
         values (app.tenant_id(), $1, 'instagram', 'out', 'sent', $2, $3, $4, $5, $6, $7, now())
         on conflict (channel_account_id, external_id) where external_id is not null and channel_account_id is not null do nothing`,
        [acc.id, run.contact_id, messageId, run.ig_user_id, body.slice(0, 20000), kind, run.flow_id]);
    });
  }

  /** Variáveis do texto: dados do contato, do comentário e respostas guardadas. */
  private async render(tenantId: string, run: RunRow, tpl: string): Promise<string> {
    const c = run.contact_id ? await this.db.app({ tenantId, userId: null }, async (q) => (await q.query<{ first_name: string; name: string; custom: Record<string, unknown>; username: string | null; email: string | null; phone: string | null }>(
      `select c.first_name, c.name, c.custom, (select e.email from contact_emails e where e.contact_id = c.id order by e.is_primary desc, e.created_at limit 1) as email, (select ph.e164 from contact_phones ph where ph.contact_id = c.id order by ph.is_primary desc, ph.created_at limit 1) as phone, (select h.username from contact_handles h where h.contact_id = c.id and h.kind = 'instagram' and h.username is not null limit 1) as username
         from contacts c where c.id = $1`, [run.contact_id])).rows[0]) : undefined;
    // Nome que não parece nome ("Preciso de Milagres!!!", "@fulano", número) fica vazio: use {{nome|amigo}} no texto.
    const raw = c?.first_name?.startsWith('@') || c?.first_name?.startsWith('Instagram ') || c?.first_name?.startsWith('+') ? '' : c?.first_name ?? '';
    const first = cleanFirstName(raw, c?.name ?? null);
    const custom = Object.fromEntries(Object.entries(c?.custom ?? {}).map(([k, v]) => [k, v === null || v === undefined ? '' : String(v)]));
    const username = c?.username ?? run.context.username ?? null;
    // {{saudacao}}: "Bom dia", "Boa tarde" ou "Boa noite" na hora do envio (fuso da empresa).
    const hi = /\{\{\s*(saudacao|cumprimento)/i.test(tpl)
      ? greeting((await this.db.app({ tenantId, userId: null }, (q) => q.query<{ timezone: string }>('select timezone from tenants where id = app.tenant_id()'))).rows[0]?.timezone ?? 'America/Sao_Paulo')
      : '';
    return renderText(tpl, {
      ...custom, ...run.vars, saudacao: hi, cumprimento: hi,
      nome: first, primeiro_nome: first, nome_completo: c?.name ?? '', email: c?.email ?? '', telefone: phoneLabel(c?.phone ?? null), usuario: username ? `@${username}` : '', comentario: run.context.text ?? '',
      ...(run.channel === 'whatsapp' ? { telefone: `+${run.ig_user_id}`, mensagem: run.context.text ?? '', anuncio: run.context.ad?.headline ?? '' } : {}),
    }).trim();
  }

  /** Regras da condição. */
  private async check(tenantId: string, acc: IgAccount, run: RunRow, match: 'all' | 'any', rules: FlowRule[]): Promise<boolean> {
    if (!rules.length) return true;
    const results: boolean[] = [];
    for (const r of rules) {
      let ok = false;
      if (r.kind === 'has_tag' || r.kind === 'not_tag') {
        const has = run.contact_id ? await this.db.app({ tenantId, userId: null }, async (q) =>
          ((await q.query('select 1 from contact_tags where contact_id = $1 and tag_id::text = $2', [run.contact_id, r.tagId])).rowCount ?? 0) > 0) : false;
        ok = r.kind === 'has_tag' ? has : !has;
      } else if ((r.kind === 'follows' || r.kind === 'not_follows') && run.channel === 'whatsapp') {
        ok = false;
      } else if (r.kind === 'follows' || r.kind === 'not_follows') {
        const { token, host } = this.creds(acc);
        const follows = await this.meta.igFollows(run.ig_user_id, token, host).catch(() => null);
        ok = r.kind === 'follows' ? follows === true : follows === false;
      } else if (r.kind === 'var_set') {
        ok = !!(run.vars[r.key] ?? '').trim();
      } else if (r.kind === 'var_empty') {
        ok = !(run.vars[r.key] ?? '').trim();
      } else if (r.kind === 'var_equals') {
        ok = normalize(run.vars[r.key] ?? '') === normalize(r.value);
      }
      results.push(ok);
    }
    return match === 'all' ? results.every(Boolean) : results.some(Boolean);
  }

  /** Ações no CRM. */
  private async perform(tenantId: string, run: RunRow, op: FlowOp, _g: FlowGraph): Promise<string> {
    if (!run.contact_id) throw new StepError('Sem contato para a ação.');
    const notices: { phone: string; who: string; text: string }[] = [];
    const done = await this.performIn(tenantId, run, op, notices);
    // O WhatsApp sai depois de gravar no banco (sem prender a transação na rede).
    for (const n of notices) {
      const account = await this.noticeAccount(tenantId, run);
      if (!account) return `${done} — WhatsApp não saiu: a empresa não tem número de WhatsApp conectado`;
      try {
        await this.messages.sendNotice(tenantId, account, n.phone, { text: n.text, files: [] });
      } catch (err) {
        this.log.warn(`aviso do fluxo por WhatsApp: ${String(err)}`);
        return `${done} — WhatsApp para ${n.who} não saiu: ${String((err as Error).message ?? err).slice(0, 160)}`;
      }
    }
    return done;
  }

  /** Número que manda os avisos: o do próprio fluxo de WhatsApp; no Instagram, o primeiro WhatsApp conectado (QR code antes). */
  private async noticeAccount(tenantId: string, run: RunRow): Promise<string | null> {
    if (run.channel === 'whatsapp') return run.channel_account_id;
    return (await this.db.app({ tenantId, userId: null }, (q) => q.query<{ id: string }>(
      `select id from channel_accounts where kind in ('whatsapp_evolution', 'whatsapp_cloud') and status = 'active'
        order by (kind = 'whatsapp_evolution') desc, created_at limit 1`))).rows[0]?.id ?? null;
  }

  private async performIn(tenantId: string, run: RunRow, op: FlowOp, notices: { phone: string; who: string; text: string }[]): Promise<string> {
    const contactId = run.contact_id!;
    return this.db.app({ tenantId, userId: null }, async (q) => {
      const flow = (await q.query<{ name: string; created_by: string | null }>('select name, created_by from ig_flows where id = $1', [run.flow_id])).rows[0]!;
      const wa = run.channel === 'whatsapp';
      const label = wa ? 'WhatsApp' : 'Instagram';
      const via = wa ? 'whatsapp-fluxo' : 'instagram-fluxo';
      switch (op.kind) {
        case 'add_tag': {
          const tag = (await q.query<{ name: string }>('select name from tags where id::text = $1', [op.tagId])).rows[0];
          if (!tag) throw new StepError('A etiqueta não existe mais.');
          await q.query('insert into contact_tags (tenant_id, contact_id, tag_id) values (app.tenant_id(), $1, $2) on conflict do nothing', [contactId, op.tagId]);
          return `etiqueta "${tag.name}"`;
        }
        case 'remove_tag':
          await q.query('delete from contact_tags where contact_id = $1 and tag_id::text = $2', [contactId, op.tagId]);
          return 'etiqueta removida';
        case 'set_field': {
          if (!/^[a-z0-9_]{1,40}$/.test(op.key)) throw new StepError('Campo inválido.');
          const value = await this.render(tenantId, run, op.value);
          await q.query(`update contacts set custom = custom || jsonb_build_object($2::text, $3::text) where id = $1`, [contactId, op.key, value]);
          return `campo ${op.key}`;
        }
        case 'set_name': {
          const value = await this.render(tenantId, run, op.value);
          const name = await this.setName(q, contactId, value);
          if (!name) throw new StepError(`"${value.slice(0, 60)}" não parece um nome: o cadastro ficou como estava.`);
          return `nome "${name}"`;
        }
        case 'create_lead': {
          const title = (await this.render(tenantId, run, op.title || `Lead do ${label} (${flow.name})`)).slice(0, 200) || `Lead do ${label}`;
          const id = (await q.query<{ id: string }>(
            `insert into leads (tenant_id, contact_id, title, source, owner_membership_id) values (app.tenant_id(), $1, $2, $3, $4) returning id`,
            [contactId, title, label, flow.created_by])).rows[0]!.id;
          await q.query(`insert into timeline_entries (tenant_id, kind, contact_id, lead_id, data) values (app.tenant_id(), 'lead.created', $1, $2, $3)`,
            [contactId, id, JSON.stringify({ title, via, flow: flow.name })]);
          return `lead "${title}"`;
        }
        case 'create_deal': {
          const stage = (await q.query<{ id: string }>(
            `select s.id from pipeline_stages s join pipelines p on p.id = s.pipeline_id where p.id::text = $1 and s.kind = 'open' order by s.position limit 1`,
            [op.pipelineId])).rows[0];
          if (!stage) throw new StepError('O funil de negócios não existe mais.');
          const title = (await this.render(tenantId, run, op.title || `${label}: {{nome_completo}}`)).slice(0, 200) || `Negócio do ${label}`;
          const id = (await q.query<{ id: string }>(
            `insert into deals (tenant_id, pipeline_id, stage_id, title, contact_id, owner_membership_id) values (app.tenant_id(), $1, $2, $3, $4, $5) returning id`,
            [op.pipelineId, stage.id, title, contactId, flow.created_by])).rows[0]!.id;
          await q.query(`insert into timeline_entries (tenant_id, kind, contact_id, deal_id, data) values (app.tenant_id(), 'deal.created', $1, $2, $3)`,
            [contactId, id, JSON.stringify({ title, via, flow: flow.name })]);
          return `negócio "${title}"`;
        }
        case 'notify': {
          const text = await this.render(tenantId, run, op.text || (wa ? '{{nome_completo}} passou pelo fluxo' : 'Uma pessoa passou pelo fluxo {{usuario}}'));
          const link = `${this.cfg.APP_URL}/contatos/${contactId}`;
          const message = `🔔 ${text}\n\nFluxo: ${flow.name}${wa ? `\nWhatsApp: +${run.ig_user_id}` : ''}\nAbrir no CRM: ${link}`.slice(0, 1500);
          if (op.phone !== null) {
            // Número de fora da equipe: só pelo WhatsApp.
            const phone = noticePhone(op.phone);
            if (!phone) throw new StepError('O número do aviso não parece um telefone.');
            notices.push({ phone, who: phone, text: message });
            return `aviso por WhatsApp para ${phone}`;
          }
          // "Responsável pelo contato": o dono do contato; sem dono, quem criou o fluxo.
          const owner = op.membershipId ? null : (await q.query<{ id: string }>(
            `select m.id from contacts c join memberships m on m.id = c.owner_membership_id and m.status = 'active' where c.id = $1`, [contactId])).rows[0]?.id;
          const to = op.membershipId || owner || flow.created_by;
          if (!to) throw new StepError('Ninguém para avisar.');
          const m = (await q.query<{ phone: string | null; name: string | null }>(
            'select m.notify_phone as phone, u.name from memberships m left join users u on u.id = m.user_id where m.id = $1', [to])).rows[0];
          await q.query(
            `insert into notifications (tenant_id, membership_id, kind, title, body, link) values (app.tenant_id(), $1, ${wa ? `'whatsapp.flow'` : `'instagram.flow'`}, $2, $3, $4)`,
            [to, `Fluxo "${flow.name}"`.slice(0, 200), text.slice(0, 1000), `/contatos/${contactId}`]);
          if (op.whatsapp && m?.phone) {
            notices.push({ phone: m.phone, who: m.name ?? m.phone, text: message });
            return `aviso para ${m.name ?? 'a equipe'} (CRM e WhatsApp)`;
          }
          return `aviso para ${m?.name ?? 'a equipe'} no CRM${op.whatsapp ? ' (sem WhatsApp para avisos em Configurações › Usuários)' : ''}`;
        }
        case 'move_deal': {
          const stage = (await q.query<{ id: string; name: string; kind: string }>(
            `select s.id, s.name, s.kind from pipeline_stages s where s.id::text = $1 and s.pipeline_id::text = $2`, [op.stageId, op.pipelineId])).rows[0];
          if (!stage) throw new StepError('A etapa do funil não existe mais.');
          const deal = (await q.query<{ id: string; stage_id: string; name: string | null }>(
            `select d.id, d.stage_id, (select name from pipeline_stages where id = d.stage_id) as name from deals d
              where d.contact_id = $1 and d.pipeline_id::text = $2 and d.status = 'open' order by d.updated_at desc limit 1`,
            [contactId, op.pipelineId])).rows[0];
          if (!deal) {
            const title = (await this.render(tenantId, run, op.title || `${label}: {{nome_completo}}`)).slice(0, 200) || `Negócio do ${label}`;
            const id = (await q.query<{ id: string }>(
              `insert into deals (tenant_id, pipeline_id, stage_id, title, contact_id, owner_membership_id) values (app.tenant_id(), $1, $2, $3, $4, $5) returning id`,
              [op.pipelineId, stage.id, title, contactId, flow.created_by])).rows[0]!.id;
            await q.query(`insert into timeline_entries (tenant_id, kind, contact_id, deal_id, data) values (app.tenant_id(), 'deal.created', $1, $2, $3)`,
              [contactId, id, JSON.stringify({ title, via, flow: flow.name })]);
            return `negócio "${title}" em ${stage.name}`;
          }
          if (deal.stage_id === stage.id) return `negócio já em ${stage.name}`;
          await q.query('update deals set stage_id = $2 where id = $1', [deal.id, stage.id]);
          const kind = stage.kind === 'won' ? 'deal.won' : stage.kind === 'lost' ? 'deal.lost' : 'deal.stage_changed';
          await q.query(`insert into timeline_entries (tenant_id, kind, contact_id, deal_id, data) values (app.tenant_id(), $1, $2, $3, $4)`,
            [kind, contactId, deal.id, JSON.stringify({ fromStage: deal.name, toStage: stage.name, toStageId: stage.id, via, flow: flow.name })]);
          return `negócio para ${stage.name}`;
        }
        case 'opt_out': {
          const r = await q.query(
            `insert into suppression_list (tenant_id, channel, value, reason)
             select app.tenant_id(), 'whatsapp', p.e164, 'opt_out' from contact_phones p where p.contact_id = $1
             on conflict (tenant_id, channel, value) do nothing`, [contactId]);
          return `fora das campanhas (${r.rowCount ?? 0} número(s))`;
        }
        case 'assign': {
          await q.query(
            `insert into conversations (tenant_id, contact_id, channel, assignee_membership_id) values (app.tenant_id(), $1, $3, $2)
             on conflict (tenant_id, contact_id, channel) do update set assignee_membership_id = excluded.assignee_membership_id`,
            [contactId, op.membershipId, wa ? 'whatsapp' : 'instagram']);
          return 'conversa atribuída';
        }
      }
    });
  }

  /** Troca o nome do contato pelo texto (nome e sobrenome); texto que não parece nome não troca. Devolve o nome gravado. */
  private async setName(q: Q, contactId: string, raw: string): Promise<string | null> {
    if (nameProblem(raw)) return null;
    const full = cleanName(raw).slice(0, 200);
    const [first, ...rest] = full.split(' ');
    if (!first) return null;
    await q.query('update contacts set first_name = $2, last_name = $3 where id = $1', [contactId, first.slice(0, 100), rest.join(' ').slice(0, 100) || null]);
    await q.query(`insert into timeline_entries (tenant_id, kind, contact_id, data) values (app.tenant_id(), 'contact.updated', $1, $2)`,
      [contactId, JSON.stringify({ fields: ['firstName', 'lastName'], via: 'fluxo' })]);
    return full;
  }

  private async event(q: Q, flowId: string, runId: string | null, nodeId: string | null, kind: string, data: Record<string, unknown>) {
    await q.query(
      `insert into ig_flow_events (tenant_id, flow_id, run_id, node_id, kind, data) values (app.tenant_id(), $1, $2, $3, $4, $5)`,
      [flowId, runId, nodeId, kind, JSON.stringify(data)]);
  }
}

function hoursFromNow(h: number): Date {
  return new Date(Date.now() + h * 3600_000);
}
