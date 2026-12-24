import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { CONFIG, type Config } from '../config.js';
import { channelOfTrigger, flowIssues, graphSchema, keywordClash, starterGraph, triggerOf, TRIGGER_NAME, UNIQUE_KEYWORD_TRIGGERS, type FlowChannel, type FlowGraph, type FlowIssue, type TriggerType } from '../domain/flows.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import { IG_FIELDS, Meta, MetaError, type MetaHost } from '../infra/meta.js';
import { FilesService } from './files.service.js';
import { MessagesService } from './messages.service.js';
import { metaWebhook } from './meta.service.js';
import { Params, reachOf, reachSql } from './sql.js';
import { templateSlots } from '../domain/meta.js';

/** Biblioteca de mídia: limite por empresa e por tipo de arquivo. */
export const MEDIA_QUOTA_BYTES = 3 * 1024 ** 3;
const MEDIA_LIMITS: { re: RegExp; label: string; maxMb: number }[] = [
  { re: /^image\/(jpeg|png)$/, label: 'imagem', maxMb: 8 },
  { re: /^video\/(mp4|quicktime)$/, label: 'vídeo', maxMb: 25 },
  { re: /^audio\/(mp4|x-m4a|aac|wav|mpeg)$/, label: 'áudio', maxMb: 25 },
  { re: /^application\/pdf$/, label: 'PDF', maxMb: 25 },
];

const FLOW_COLUMNS = `f.id, f.name, f.trigger_type as "triggerType", f.status, f.version, f.published_at as "publishedAt",
  f.updated_at as "updatedAt", f.created_at as "createdAt", f.channel_account_id as "accountId",
  (select a.name from channel_accounts a where a.id = f.channel_account_id) as "accountName",
  (f.published is not null and f.published is distinct from f.draft) as "unpublishedChanges",
  case (select a.kind from channel_accounts a where a.id = f.channel_account_id) when 'whatsapp_evolution' then 'qr' when 'whatsapp_cloud' then 'cloud' else 'instagram' end as mode`;

type FlowRow = {
  id: string; name: string; triggerType: TriggerType; status: string; version: number; publishedAt: string | null; accountId: string;
  accountName: string; unpublishedChanges: boolean;
};

/**
 * Fluxos do Instagram: cadastro, rascunho e publicação, resultados, biblioteca
 * de mídia, contatos do Instagram e diagnóstico dos avisos.
 * Ver: "campaigns:view". Criar, mudar, publicar e subir mídia: "campaigns:edit".
 */
@Injectable()
export class IgFlowsService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(Meta) private readonly meta: Meta,
    @Inject(MessagesService) private readonly messages: MessagesService,
    @Inject(FilesService) private readonly files: FilesService,
  ) {}

  // ---- Contas -------------------------------------------------------------------------

  async accounts(actor: Actor, channel: FlowChannel = 'instagram') {
    if (channel === 'whatsapp') {
      return this.db.app(tenantCtx(actor), async (q) => (await q.query(
        `select a.id, a.name, a.status, a.address, case when a.kind = 'whatsapp_cloud' then a.external_id end as "phoneNumberId",
                case when a.kind = 'whatsapp_evolution' then 'qr' else 'cloud' end as mode
           from channel_accounts a where a.kind in ('whatsapp_cloud', 'whatsapp_evolution') order by a.kind, a.created_at`)).rows);
    }
    return this.db.app(tenantCtx(actor), async (q) => (await q.query(
      `select a.id, a.name, a.status, a.external_id as "igUserId", a.config->>'username' as username
         from channel_accounts a where a.kind = 'instagram' order by a.created_at`)).rows);
  }

  private async account(q: Q, id: string, channel: FlowChannel = 'instagram') {
    const a = (await q.query<{ id: string; name: string; external_id: string; secret: Buffer | null; config: Record<string, unknown>; kind: string }>(
      'select id, name, external_id, secret, config, kind from channel_accounts where id = $1', [id])).rows[0];
    if (channel === 'whatsapp') {
      if (!a || (a.kind !== 'whatsapp_cloud' && a.kind !== 'whatsapp_evolution')) {
        throw Problem.badRequest('WhatsApp não encontrado.', [{ field: 'accountId', message: 'Escolha um número de WhatsApp (Configurações › Canais).' }]);
      }
      return a;
    }
    if (!a || a.kind !== 'instagram') throw Problem.badRequest('Conta do Instagram não encontrada.', [{ field: 'accountId', message: 'Escolha uma conta do Instagram (Configurações › Canais).' }]);
    return a;
  }

  private creds(a: { id: string; secret: Buffer | null; config: Record<string, unknown> }) {
    return { token: this.messages.metaCreds(a.id, a.secret).token, host: (a.config.host as MetaHost) ?? 'instagram' };
  }

  // ---- Fluxos -------------------------------------------------------------------------

  async list(actor: Actor, channel: FlowChannel = 'instagram') {
    return this.db.app(tenantCtx(actor), async (q) => (await q.query(
      `select ${FLOW_COLUMNS},
              (select count(*)::int from ig_flow_events e where e.flow_id = f.id and e.kind = 'triggered' and e.created_at > now() - interval '7 days') as "triggered7d",
              (select count(*)::int from ig_flow_events e where e.flow_id = f.id and e.kind = 'triggered') as "triggeredTotal",
              (select count(*)::int from ig_flow_runs r where r.flow_id = f.id and r.status = 'waiting') as waiting
         from ig_flows f where f.channel = $1 order by f.updated_at desc`, [channel])).rows);
  }

  async get(actor: Actor, id: string, channel: FlowChannel = 'instagram') {
    return this.db.app(tenantCtx(actor), (q) => this.one(q, id, channel));
  }

  /** Confere que o fluxo existe e é do canal (o fluxo do WhatsApp não abre pelo Instagram e vice-versa). */
  private async mine(q: Q, id: string, channel: FlowChannel, lock = false) {
    const r = await q.query<{ id: string }>(`select id from ig_flows where id = $1 and channel = $2 ${lock ? 'for update' : ''}`, [id, channel]);
    if (!r.rowCount) throw Problem.notFound('Fluxo não encontrado.');
  }

  private async one(q: Q, id: string, channel: FlowChannel = 'instagram') {
    const f = (await q.query<FlowRow & { draft: unknown; published: unknown; mode: 'instagram' | 'cloud' | 'qr' }>(
      `select ${FLOW_COLUMNS}, f.draft, f.published from ig_flows f where f.id = $1 and f.channel = $2`, [id, channel])).rows[0];
    if (!f) throw Problem.notFound('Fluxo não encontrado.');
    const parsed = graphSchema.safeParse(f.draft);
    if (!parsed.success) return { ...f, issues: [{ nodeId: null, level: 'error', message: 'O desenho está inválido.' }] };
    return { ...f, issues: [...flowIssues(parsed.data, { qr: f.mode === 'qr' }), ...await this.clashes(q, id, parsed.data)] };
  }

  /**
   * A mesma palavra-chave não pode estar em dois fluxos do mesmo número (ou conta do Instagram):
   * com fluxo ativo ou pausado é erro (não publica); com rascunho, aviso.
   */
  private async clashes(q: Q, id: string, g: FlowGraph): Promise<FlowIssue[]> {
    const t = triggerOf(g);
    if (!UNIQUE_KEYWORD_TRIGGERS.includes(t.type)) return [];
    const trig = g.nodes.find((n) => n.type === 'trigger')!;
    const others = (await q.query<{ name: string; status: string; graph: unknown }>(
      `select o.name, o.status, coalesce(case when o.status = 'draft' then o.draft end, o.published, o.draft) as graph
         from ig_flows o join ig_flows f on f.id = $1
        where o.id <> f.id and o.channel_account_id = f.channel_account_id and o.trigger_type = $2 order by o.name`, [id, t.type])).rows;
    const out: FlowIssue[] = [];
    for (const o of others) {
      const og = graphSchema.safeParse(o.graph);
      if (!og.success) continue;
      const words = keywordClash(t, triggerOf(og.data));
      if (!words.length) continue;
      const list = words.map((w) => `"${w}"`).join(', ');
      out.push(o.status === 'draft'
        ? { nodeId: trig.id, level: 'warning', message: `${words.length > 1 ? 'As palavras' : 'A palavra'} ${list} também ${words.length > 1 ? 'estão' : 'está'} no rascunho "${o.name}". Uma palavra-chave só pode estar em um fluxo.` }
        : { nodeId: trig.id, level: 'error', message: `${words.length > 1 ? 'As palavras' : 'A palavra'} ${list} já ${words.length > 1 ? 'estão' : 'está'} no fluxo "${o.name}" (${o.status === 'active' ? 'ativo' : 'pausado'}) deste número. Use outra palavra-chave.` });
    }
    return out;
  }

  async create(actor: Actor, b: { accountId: string; name: string; triggerType: TriggerType }, channel: FlowChannel = 'instagram') {
    if (channelOfTrigger(b.triggerType) !== channel) throw Problem.badRequest('Gatilho de outro canal.', [{ field: 'triggerType', message: 'Escolha o que dispara o fluxo.' }]);
    return this.db.app(tenantCtx(actor), async (q) => {
      const acc = await this.account(q, b.accountId, channel);
      const qr = acc.kind === 'whatsapp_evolution';
      if (qr && b.triggerType === 'wa_ad') throw Problem.badRequest('Só no WhatsApp oficial.', [{ field: 'triggerType', message: 'O número por QR code não recebe o aviso de que a pessoa veio do anúncio: escolha um número oficial.' }]);
      const id = (await q.query<{ id: string }>(
        `insert into ig_flows (tenant_id, channel_account_id, name, trigger_type, draft, created_by, updated_by, channel)
         values (app.tenant_id(), $1, $2, $3, $4, $5, $5, $6) returning id`,
        [b.accountId, b.name.trim() || TRIGGER_NAME[b.triggerType], b.triggerType, JSON.stringify(starterGraph(b.triggerType, { qr })), actor.membershipId, channel])).rows[0]!.id;
      await audit(q, actor, channel === 'whatsapp' ? 'wa_flow.create' : 'ig_flow.create', 'ig_flow', id, { name: b.name, trigger: b.triggerType });
      return this.one(q, id, channel);
    });
  }

  /** Salva o rascunho (o que está na tela) e/ou o nome. Não mexe no que está publicado. */
  async save(actor: Actor, id: string, b: { name?: string; draft?: unknown; accountId?: string }, channel: FlowChannel = 'instagram') {
    let graph: FlowGraph | null = null;
    if (b.draft !== undefined) {
      const p = graphSchema.safeParse(b.draft);
      if (!p.success) throw Problem.badRequest('Desenho inválido.', [{ field: 'draft', message: p.error.issues[0]?.message ?? 'Confira os blocos.' }]);
      if (channelOfTrigger(triggerOf(p.data).type) !== channel) throw Problem.badRequest('Desenho inválido.', [{ field: 'draft', message: 'O gatilho é de outro canal.' }]);
      graph = p.data;
    }
    return this.db.app(tenantCtx(actor), async (q) => {
      await this.mine(q, id, channel, true);
      if (b.accountId) await this.account(q, b.accountId, channel);
      await q.query(
        `update ig_flows set name = coalesce($2, name), draft = coalesce($3, draft), trigger_type = coalesce($4, trigger_type),
                channel_account_id = coalesce($5, channel_account_id), updated_by = $6 where id = $1`,
        [id, b.name?.trim() || null, graph ? JSON.stringify(graph) : null, graph ? triggerOf(graph).type : null, b.accountId ?? null, actor.membershipId]);
      return this.one(q, id, channel);
    });
  }

  /** Publica o rascunho: passa a rodar. Erros (não avisos) impedem. */
  async publish(actor: Actor, id: string, channel: FlowChannel = 'instagram') {
    return this.db.app(tenantCtx(actor), async (q) => {
      const f = (await q.query<{ draft: unknown; name: string; kind: string | null }>(
        `select f.draft, f.name, (select kind from channel_accounts where id = f.channel_account_id) as kind
           from ig_flows f where f.id = $1 and f.channel = $2 for update of f`, [id, channel])).rows[0];
      if (!f) throw Problem.notFound('Fluxo não encontrado.');
      const p = graphSchema.safeParse(f.draft);
      if (!p.success) throw Problem.badRequest('Desenho inválido.', [{ field: 'draft', message: 'Confira os blocos.' }]);
      const errors = [...flowIssues(p.data, { qr: f.kind === 'whatsapp_evolution' }), ...await this.clashes(q, id, p.data)].filter((i) => i.level === 'error');
      if (errors.length) {
        throw new Problem(422, 'Corrija os erros antes de publicar.', 'flow-errors', undefined, errors.map((e) => ({ field: e.nodeId ?? 'flow', message: e.message })));
      }
      if (channel === 'whatsapp') await this.checkTemplates(q, id, p.data);
      await q.query(
        `update ig_flows set published = draft, version = version + 1, status = 'active', published_at = now(), updated_by = $2,
                trigger_type = $3 where id = $1`, [id, actor.membershipId, triggerOf(p.data).type]);
      await audit(q, actor, channel === 'whatsapp' ? 'wa_flow.publish' : 'ig_flow.publish', 'ig_flow', id, { name: f.name });
      return this.one(q, id, channel);
    });
  }

  /** WhatsApp: cada bloco "Modelo" usa um modelo aprovado deste número, com as variáveis e os botões que ele tem. */
  private async checkTemplates(q: Q, id: string, g: FlowGraph) {
    const acc = (await q.query<{ channel_account_id: string }>('select channel_account_id from ig_flows where id = $1', [id])).rows[0]!.channel_account_id;
    const errors: { field: string; message: string }[] = [];
    for (const n of g.nodes) {
      if (n.type !== 'template' || !n.data.templateId) continue;
      const t = (await q.query<{ status: string; channel_account_id: string; body: string; header: string | null; buttons: { type: string; text: string }[] }>(
        'select status, channel_account_id, body, header, buttons from whatsapp_templates where id = $1', [n.data.templateId])).rows[0];
      if (!t || t.channel_account_id !== acc) { errors.push({ field: n.id, message: 'O modelo não é deste número de WhatsApp.' }); continue; }
      if (t.status !== 'APPROVED') { errors.push({ field: n.id, message: 'O modelo ainda não foi aprovado pela Meta.' }); continue; }
      if (n.data.params.filter((v) => v.trim()).length < templateSlots(t)) errors.push({ field: n.id, message: 'Preencha todas as variáveis do modelo.' });
      for (const b of n.data.buttons) {
        const i = Number(/^q([0-9])$/.exec(b.id)?.[1] ?? -1);
        if (t.buttons[i]?.type !== 'QUICK_REPLY') errors.push({ field: n.id, message: 'Os botões mudaram no modelo: escolha o modelo de novo.' });
      }
    }
    if (errors.length) throw new Problem(422, 'Corrija os erros antes de publicar.', 'flow-errors', undefined, errors);
  }

  async setStatus(actor: Actor, id: string, status: 'active' | 'paused', channel: FlowChannel = 'instagram') {
    return this.db.app(tenantCtx(actor), async (q) => {
      const f = (await q.query<{ published: unknown }>('select published from ig_flows where id = $1 and channel = $2 for update', [id, channel])).rows[0];
      if (!f) throw Problem.notFound('Fluxo não encontrado.');
      if (!f.published) throw Problem.badRequest('Publique o fluxo primeiro.', [{ field: 'status', message: 'Publique o fluxo primeiro.' }]);
      if (status === 'active') {
        const pg = graphSchema.safeParse(f.published);
        const clash = pg.success ? (await this.clashes(q, id, pg.data)).filter((i) => i.level === 'error') : [];
        if (clash.length) throw new Problem(422, 'Palavra-chave repetida.', 'flow-errors', undefined, clash.map((e) => ({ field: 'trigger', message: e.message })));
      }
      await q.query('update ig_flows set status = $2, updated_by = $3 where id = $1', [id, status, actor.membershipId]);
      // Pausar encerra quem estava esperando no fluxo.
      if (status === 'paused') {
        await q.query(`update ig_flow_runs set status = 'canceled', finished_at = now(), last_error = 'Fluxo pausado' where flow_id = $1 and status in ('waiting', 'running')`, [id]);
      }
      await audit(q, actor, status === 'paused' ? 'ig_flow.pause' : 'ig_flow.resume', 'ig_flow', id, {});
      return this.one(q, id, channel);
    });
  }

  async duplicate(actor: Actor, id: string, channel: FlowChannel = 'instagram') {
    return this.db.app(tenantCtx(actor), async (q) => {
      const f = (await q.query<{ name: string; draft: unknown; trigger_type: string; channel_account_id: string }>(
        'select name, draft, trigger_type, channel_account_id from ig_flows where id = $1 and channel = $2', [id, channel])).rows[0];
      if (!f) throw Problem.notFound('Fluxo não encontrado.');
      const nid = (await q.query<{ id: string }>(
        `insert into ig_flows (tenant_id, channel_account_id, name, trigger_type, draft, created_by, updated_by, channel)
         values (app.tenant_id(), $1, $2, $3, $4, $5, $5, $6) returning id`,
        [f.channel_account_id, `${f.name} (cópia)`.slice(0, 80), f.trigger_type, JSON.stringify(f.draft), actor.membershipId, channel])).rows[0]!.id;
      await audit(q, actor, 'ig_flow.duplicate', 'ig_flow', nid, { from: id });
      return this.one(q, nid, channel);
    });
  }

  async remove(actor: Actor, id: string, channel: FlowChannel = 'instagram'): Promise<void> {
    await this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query<{ name: string }>('delete from ig_flows where id = $1 and channel = $2 returning name', [id, channel]);
      if (!r.rowCount) throw Problem.notFound('Fluxo não encontrado.');
      await audit(q, actor, 'ig_flow.delete', 'ig_flow', id, { name: r.rows[0]!.name });
    });
  }

  // ---- Resultados ---------------------------------------------------------------------

  async results(actor: Actor, id: string, f: { from: string; to: string }, channel: FlowChannel = 'instagram') {
    return this.db.app(tenantCtx(actor), async (q) => {
      const flow = await this.one(q, id, channel);
      const range = [id, f.from, f.to];
      const totals = (await q.query<{ triggered: number; people: number; completed: number; failed: number }>(
        `select count(*) filter (where e.kind = 'triggered')::int as triggered,
                count(distinct r.ig_user_id) filter (where e.kind = 'triggered')::int as people,
                count(*) filter (where e.kind = 'completed')::int as completed,
                count(*) filter (where e.kind = 'failed' and e.node_id is null)::int as failed
           from ig_flow_events e left join ig_flow_runs r on r.id = e.run_id
          where e.flow_id = $1 and e.created_at >= $2::timestamptz and e.created_at < $3::timestamptz`, range)).rows[0]!;
      const waiting = (await q.query<{ n: number }>(`select count(*)::int as n from ig_flow_runs where flow_id = $1 and status = 'waiting'`, [id])).rows[0]!.n;
      const nodes = (await q.query<{ nodeId: string; sent: number; failed: number; answered: number; clicked: number; skipped: number }>(
        `select e.node_id as "nodeId",
                count(*) filter (where e.kind = 'sent')::int as sent, count(*) filter (where e.kind = 'failed')::int as failed,
                count(*) filter (where e.kind = 'answered')::int as answered, count(*) filter (where e.kind = 'clicked')::int as clicked,
                count(*) filter (where e.kind = 'skipped')::int as skipped
           from ig_flow_events e where e.flow_id = $1 and e.node_id is not null and e.created_at >= $2::timestamptz and e.created_at < $3::timestamptz
          group by e.node_id`, range)).rows;
      const buttons = (await q.query<{ nodeId: string; button: string; clicks: number }>(
        `select e.node_id as "nodeId", e.data->>'button' as button, count(*)::int as clicks
           from ig_flow_events e where e.flow_id = $1 and e.kind = 'clicked' and e.created_at >= $2::timestamptz and e.created_at < $3::timestamptz
          group by 1, 2 order by 3 desc`, range)).rows;
      const errors = (await q.query<{ nodeId: string | null; error: string; n: number }>(
        `select e.node_id as "nodeId", e.data->>'error' as error, count(*)::int as n
           from ig_flow_events e where e.flow_id = $1 and e.kind = 'failed' and e.node_id is not null and e.created_at >= $2::timestamptz and e.created_at < $3::timestamptz
          group by 1, 2 order by 3 desc limit 10`, range)).rows;
      const daily = (await q.query<{ day: string; triggered: number }>(
        `select to_char((e.created_at at time zone t.timezone)::date, 'YYYY-MM-DD') as day, count(*)::int as triggered
           from ig_flow_events e cross join (select timezone from tenants where id = app.tenant_id()) t
          where e.flow_id = $1 and e.kind = 'triggered' and e.created_at >= $2::timestamptz and e.created_at < $3::timestamptz
          group by 1 order by 1`, range)).rows;
      const runs = (await q.query(
        `select r.id, r.status, r.node_id as "nodeId", r.wait_kind as "waitKind", r.started_at as "startedAt", r.finished_at as "finishedAt",
                r.last_error as "lastError", r.context->>'text' as text,
                (select json_build_object('id', c.id, 'name', c.name) from contacts c where c.id = r.contact_id) as contact
           from ig_flow_runs r where r.flow_id = $1 order by r.started_at desc limit 30`, [id])).rows;
      return { flow: { id: flow.id, name: flow.name, triggerType: flow.triggerType, status: flow.status }, totals: { ...totals, waiting }, nodes, buttons, errors, daily, runs };
    });
  }

  // ---- Publicações --------------------------------------------------------------------

  async posts(actor: Actor, accountId: string) {
    const a = await this.db.app(tenantCtx(actor), (q) => this.account(q, accountId));
    const { token, host } = this.creds(a);
    try {
      return (await this.meta.igMedia(token, host)).map((m) => ({
        id: m.id, caption: m.caption ?? '', type: m.media_product_type === 'REELS' ? 'reels' : m.media_product_type === 'STORY' ? 'story' : 'post',
        thumbnail: m.thumbnail_url ?? m.media_url ?? null, permalink: m.permalink ?? null, at: m.timestamp ?? null,
      }));
    } catch (err) {
      throw new Problem(502, err instanceof MetaError ? `O Instagram não devolveu as publicações: ${err.message}` : 'Não foi possível buscar as publicações.', 'meta-error');
    }
  }

  // ---- Biblioteca de mídia --------------------------------------------------------------

  async media(actor: Actor) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const items = (await q.query(
        `select f.id, f.original_name as name, f.content_type as "contentType", f.size_bytes::int as size, f.created_at as "createdAt",
                (select u.name from memberships m join users u on u.id = m.user_id where m.id = f.uploaded_by) as "uploadedBy"
           from files f where f.purpose = 'media' and f.deleted_at is null order by f.created_at desc limit 500`)).rows;
      const used = (await q.query<{ n: string }>(`select coalesce(sum(size_bytes), 0)::text as n from files where purpose = 'media' and deleted_at is null`)).rows[0]!.n;
      return { items, usedBytes: Number(used), quotaBytes: MEDIA_QUOTA_BYTES };
    });
  }

  async uploadMedia(actor: Actor, name: string, data: Buffer) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const used = Number((await q.query<{ n: string }>(`select coalesce(sum(size_bytes), 0)::text as n from files where purpose = 'media' and deleted_at is null`)).rows[0]!.n);
      if (used + data.length > MEDIA_QUOTA_BYTES) throw new Problem(413, 'A biblioteca de mídia está cheia (3 GB). Apague arquivos que não usa mais.');
      const id = await this.files.storeIn(q, actor, { name, data, purpose: 'media' });
      const f = (await q.query<{ content_type: string }>('select content_type from files where id = $1', [id])).rows[0]!;
      const rule = MEDIA_LIMITS.find((l) => l.re.test(f.content_type));
      if (!rule) throw Problem.badRequest('Tipo de arquivo não aceito.', [{ field: 'file', message: 'Use JPG ou PNG, MP4 ou MOV, M4A, AAC ou WAV, ou PDF.' }]);
      if (data.length > rule.maxMb * 1024 * 1024) throw new Problem(413, `A ${rule.label} passa de ${rule.maxMb} MB.`);
      await audit(q, actor, 'media.upload', 'file', id, { name });
      return (await q.query(
        `select f.id, f.original_name as name, f.content_type as "contentType", f.size_bytes::int as size, f.created_at as "createdAt" from files f where f.id = $1`, [id])).rows[0];
    });
  }

  async removeMedia(actor: Actor, id: string): Promise<void> {
    await this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query(`update files set deleted_at = now() where id = $1 and purpose = 'media' and deleted_at is null`, [id]);
      if (!r.rowCount) throw Problem.notFound('Arquivo não encontrado.');
      await audit(q, actor, 'media.delete', 'file', id, {});
    });
  }

  /** Endereço para ver o arquivo na tela (curto). */
  async mediaUrl(actor: Actor, id: string) {
    await this.db.app(tenantCtx(actor), async (q) => {
      if (!(await q.query(`select 1 from files where id = $1 and purpose = 'media' and deleted_at is null`, [id])).rowCount) throw Problem.notFound('Arquivo não encontrado.');
    });
    return { url: this.files.publicUrl(actor.tenantId!, id, 600).replace(/^https?:\/\/[^/]+/, '') };
  }

  // ---- Contatos do Instagram ----------------------------------------------------------

  async contacts(actor: Actor, f: { q?: string; tagId?: string; page: number }) {
    const r = reachOf(actor, 'contacts:view');
    return this.db.app(tenantCtx(actor), async (q) => {
      const p = new Params();
      const conds = [reachSql(p, 'c', r), 'c.anonymized_at is null'];
      if (f.q) {
        const like = p.add(`%${f.q.trim().replace(/^@/, '').replace(/[%_\\]/g, '\\$&')}%`);
        conds.push(`(c.name ilike ${like} or h.username ilike ${like})`);
      }
      if (f.tagId) conds.push(`exists (select 1 from contact_tags ct where ct.contact_id = c.id and ct.tag_id = ${p.add(f.tagId)}::uuid)`);
      const where = conds.join(' and ');
      const total = (await q.query<{ n: number }>(
        `select count(distinct c.id)::int as n from contacts c join contact_handles h on h.contact_id = c.id and h.kind = 'instagram' where ${where}`, p.values)).rows[0]!.n;
      const lim = p.add(30);
      const off = p.add((f.page - 1) * 30);
      const items = (await q.query(
        `select c.id, c.name, h.username, h.value as "igUserId", m.last_in as "lastInboundAt",
                (m.last_in > now() - interval '24 hours') as "windowOpen",
                (select coalesce(json_agg(json_build_object('id', t.id, 'name', t.name, 'color', t.color) order by t.name), '[]'::json)
                   from contact_tags ct join tags t on t.id = ct.tag_id where ct.contact_id = c.id) as tags
           from contacts c
           join lateral (select hh.username, hh.value from contact_handles hh where hh.contact_id = c.id and hh.kind = 'instagram' order by hh.username nulls last limit 1) h on true
           left join lateral (select max(x.created_at) as last_in from messages x where x.contact_id = c.id and x.channel = 'instagram' and x.direction = 'in') m on true
          where ${where}
          order by m.last_in desc nulls last, c.created_at desc limit ${lim} offset ${off}`, p.values)).rows;
      return { items, total, page: f.page, pageSize: 30 };
    });
  }

  // ---- Diagnóstico --------------------------------------------------------------------

  /**
   * Últimas mensagens que chegaram na conta e o que os fluxos fizeram com cada
   * uma ("fluxo X", "nenhum fluxo para este gatilho", "resposta da pergunta"…).
   * Vale para o WhatsApp (QR code e oficial) e o Instagram.
   */
  async events(actor: Actor, accountId: string) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const a = (await q.query<{ id: string; name: string; kind: string; address: string | null }>('select id, name, kind, address from channel_accounts where id = $1', [accountId])).rows[0];
      if (!a) throw Problem.notFound('Conta não encontrada.');
      const items = (await q.query(
        `select l.id, l.kind, l.summary, l.outcome, l.created_at as "createdAt",
                (select json_build_object('id', f.id, 'name', f.name) from ig_flows f where f.id = l.flow_id) as flow
           from ig_webhook_log l where l.channel_account_id = $1 order by l.id desc limit 30`, [accountId])).rows;
      return { account: { id: a.id, name: a.name, kind: a.kind, address: a.address }, items };
    });
  }

  async diagnostics(actor: Actor, accountId: string) {
    const a = await this.db.app(tenantCtx(actor), (q) => this.account(q, accountId));
    let subscribed: string[] | null = null;
    let error: string | null = null;
    try {
      const { token, host } = this.creds(a);
      subscribed = await this.meta.igSubscriptions(token, host);
    } catch (err) {
      error = err instanceof MetaError ? err.message : 'Não foi possível consultar a Meta.';
    }
    return this.db.app(tenantCtx(actor), async (q) => {
      const events = (await q.query(
        `select l.id, l.kind, l.summary, l.outcome, l.created_at as "createdAt",
                (select json_build_object('id', f.id, 'name', f.name) from ig_flows f where f.id = l.flow_id) as flow
           from ig_webhook_log l where l.channel_account_id = $1 order by l.id desc limit 50`, [accountId])).rows;
      const flows = (await q.query<{ trigger: string; n: number }>(
        `select trigger_type as trigger, count(*)::int as n from ig_flows where channel_account_id = $1 and status = 'active' group by 1`, [accountId])).rows;
      return {
        account: { id: a.id, name: a.name, igUserId: a.external_id },
        webhook: metaWebhook(this.cfg, a.id),
        subscribed, missing: subscribed ? IG_FIELDS.filter((x) => !subscribed!.includes(x)) : [...IG_FIELDS], error,
        events, activeFlows: flows,
      };
    });
  }

  /** Ativa os avisos que os fluxos usam (comentários, live, menções, reações, cliques e mensagens). */
  async subscribe(actor: Actor, accountId: string) {
    const a = await this.db.app(tenantCtx(actor), (q) => this.account(q, accountId));
    const { token, host } = this.creds(a);
    try {
      await this.meta.igSubscribe(token, host);
    } catch (err) {
      throw new Problem(502, err instanceof MetaError ? `A Meta não ativou os avisos: ${err.message}` : 'Não foi possível falar com a Meta.', 'meta-error');
    }
    await this.db.app(tenantCtx(actor), (q) => audit(q, actor, 'ig.subscribe', 'channel_account', accountId, {}));
    return this.diagnostics(actor, accountId);
  }
}
