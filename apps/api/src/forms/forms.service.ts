import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { CONFIG, type Config } from '../config.js';
import { assertWithin } from '../crm/limits.js';
import { FilesService } from '../crm/files.service.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import * as Templates from './engine/templates.js';
import { crmConfig, readCrm, type CrmConfig } from './crm-config.js';
import { FormsCalendlyService } from './forms-calendly.service.js';
import { FormsPublicService, type FormRow } from './forms-public.service.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

const T: any = Templates;

const MAX_CONFIG_BYTES = 512 * 1024;

export function slugify(s: string): string {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'formulario';
}

/**
 * Configuração vinda do WTA Forms (exportação `{source, form, config}` ou a configuração
 * pura). Mesmo formato, sem conversão; webhooks, tokens e senhas não vêm junto.
 */
export function readImport(body: any): { name: string | null; slug: string | null; config: any } {
  const b = body && typeof body === 'object' ? body : null;
  const config = b?.config && typeof b.config === 'object' && !Array.isArray(b.config) ? b.config : b;
  if (!config || typeof config !== 'object' || Array.isArray(config) || !Array.isArray(config.questions)) {
    throw Problem.badRequest('Arquivo inválido.', [{ field: 'config', message: 'Use a configuração exportada do WTA Forms (arquivo .json com as perguntas).' }]);
  }
  const c = JSON.parse(JSON.stringify(config));
  if (c.tracking && typeof c.tracking === 'object') { c.tracking.metaCapiToken = ''; c.tracking.metaTestCode = ''; }
  c.integrations = { ...(c.integrations && typeof c.integrations === 'object' ? c.integrations : {}), webhooks: [], calendlyToken: '' };
  if (!Number.isFinite(c.integrations.abandonMinutes)) c.integrations.abandonMinutes = 20;
  const name = typeof b?.form?.name === 'string' ? b.form.name.trim().slice(0, 200) : null;
  const slug = typeof b?.form?.slug === 'string' ? b.form.slug : null;
  return { name: name || null, slug, config: c };
}

function checkConfig(config: any) {
  if (!config || typeof config !== 'object' || Array.isArray(config) || !Array.isArray(config.questions)) {
    throw Problem.badRequest('Configuração inválida.', [{ field: 'config', message: 'O formulário precisa ter a lista de perguntas.' }]);
  }
  if (Buffer.byteLength(JSON.stringify(config)) > MAX_CONFIG_BYTES) {
    throw Problem.badRequest('Formulário grande demais.', [{ field: 'config', message: 'A configuração passou de 512 KB.' }]);
  }
}

/** Formulários de qualificação do CRM: cadastro, importação, publicação e respostas. */
@Injectable()
export class FormsService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(FormsPublicService) private readonly pub: FormsPublicService,
    @Inject(FormsCalendlyService) private readonly calendly: FormsCalendlyService,
    @Inject(FilesService) private readonly files: FilesService,
  ) {}

  private async tenantSlug(q: Q): Promise<string> {
    return (await q.query<{ slug: string }>('select slug from tenants where id = app.tenant_id()')).rows[0]!.slug;
  }

  private links(tenantSlug: string, f: { slug: string; short_slug: string | null }) {
    return {
      url: `${this.cfg.FORMS_URL}/${tenantSlug}/${f.slug}`,
      shortUrl: f.short_slug ? `${this.cfg.FORMS_URL}/${f.short_slug}` : null,
    };
  }

  private async uniqueSlug(q: Q, base: string, exceptId: string | null): Promise<string> {
    let s = slugify(base);
    if (!FormsPublicService.validSlug(s)) s = `form-${s}`.slice(0, 60);
    if (s.length < 2) s = 'formulario';
    let n = 1;
    let cand = s;
    while ((await q.query('select 1 from qual_forms where slug = $1 and id is distinct from $2', [cand, exceptId])).rowCount) cand = `${s}-${++n}`;
    return cand;
  }

  async list(actor: Actor) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const ts = await this.tenantSlug(q);
      const r = await q.query<any>(
        `select f.id, f.name, f.slug, f.short_slug, f.status, f.published_at, f.updated_at, f.created_at,
                (f.published -> 'settings' ->> 'closed')::boolean as closed,
                count(r.id)::int as responses, count(r.id) filter (where r.is_lead)::int as leads,
                count(r.id) filter (where r.is_lead and r.is_qualified)::int as qualified,
                max(r.created_at) as last_response_at
           from qual_forms f left join qual_form_responses r on r.form_id = f.id
          where f.status <> 'archived'
          group by f.id order by f.created_at`);
      return r.rows.map((f) => ({
        id: f.id, name: f.name, slug: f.slug, shortSlug: f.short_slug, status: f.status, closed: !!f.closed,
        publishedAt: f.published_at, updatedAt: f.updated_at, responses: f.responses, leads: f.leads, qualified: f.qualified,
        lastResponseAt: f.last_response_at, ...this.links(ts, f),
      }));
    });
  }

  async get(actor: Actor, id: string) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const f = (await q.query<any>('select * from qual_forms where id = $1 and status <> $2', [id, 'archived'])).rows[0];
      if (!f) throw Problem.notFound('Formulário não encontrado.');
      return {
        id: f.id, name: f.name, slug: f.slug, shortSlug: f.short_slug, status: f.status, config: f.config, published: f.published,
        publishedAt: f.published_at, hasDraftChanges: !!f.published && JSON.stringify(f.published) !== JSON.stringify(f.config),
        crm: readCrm(f.crm), calendlyConfigured: !!this.calendly.open(f.id, f.secrets).calendlyToken,
        ...this.links(await this.tenantSlug(q), f),
      };
    });
  }

  private async insert(q: Q, actor: Actor, name: string, slugBase: string, config: any, importedFrom: string | null) {
    checkConfig(config);
    await assertWithin(q, 'max_forms', (await q.query<{ n: number }>(`select count(*)::int as n from qual_forms where status <> 'archived'`)).rows[0]!.n + 1);
    const slug = await this.uniqueSlug(q, slugBase, null);
    const id = (await q.query<{ id: string }>(
      `insert into qual_forms (tenant_id, name, slug, config, imported_from, created_by) values (app.tenant_id(), $1, $2, $3, $4, $5) returning id`,
      [name, slug, JSON.stringify(config), importedFrom, actor.membershipId])).rows[0]!.id;
    await audit(q, actor, 'qual_form.created', 'qual_form', id, { name, importedFrom });
    return id;
  }

  /** Novo formulário a partir de um modelo (Consultoria de Consórcio ou em branco). */
  async create(actor: Actor, input: { name: string; template: 'consorcio' | 'blank' }) {
    const id = await this.db.app(tenantCtx(actor), (q) =>
      this.insert(q, actor, input.name, input.name, input.template === 'consorcio' ? T.consorcio() : T.blank(), null));
    return this.get(actor, id);
  }

  /** "Importar do WTA Forms": o mesmo formulário, como rascunho, para conferir e publicar. */
  async importWta(actor: Actor, body: unknown) {
    const x = readImport(body);
    const name = x.name ?? 'Formulário importado';
    const id = await this.db.app(tenantCtx(actor), (q) => this.insert(q, actor, name, x.slug || name, x.config, 'wta-forms'));
    return this.get(actor, id);
  }

  async update(actor: Actor, id: string, input: { name?: string; slug?: string; shortSlug?: string | null; config?: unknown }) {
    await this.db.app(tenantCtx(actor), async (q) => {
      const cur = (await q.query<FormRow>('select * from qual_forms where id = $1 and status <> $2 for update', [id, 'archived'])).rows[0];
      if (!cur) throw Problem.notFound('Formulário não encontrado.');
      if (input.slug !== undefined && input.slug !== cur.slug) {
        if (!FormsPublicService.validSlug(input.slug)) throw Problem.badRequest('Final do link inválido.', [{ field: 'slug', message: 'Use de 2 a 61 letras minúsculas, números e hífen.' }]);
        if ((await q.query('select 1 from qual_forms where slug = $1 and id <> $2', [input.slug, id])).rowCount) {
          throw Problem.badRequest('Final do link em uso.', [{ field: 'slug', message: 'Outro formulário da empresa já usa este final.' }]);
        }
      }
      if (input.shortSlug && input.shortSlug !== cur.short_slug) {
        if (!FormsPublicService.validSlug(input.shortSlug)) throw Problem.badRequest('Link curto inválido.', [{ field: 'shortSlug', message: 'Use de 2 a 61 letras minúsculas, números e hífen.' }]);
        const taken = await this.db.auth(async (a) => (await a.query('select 1 from app.qual_form_public(null, $1)', [input.shortSlug])).rowCount);
        if (taken) throw Problem.badRequest('Link curto em uso.', [{ field: 'shortSlug', message: 'Este link curto já é usado na plataforma. Escolha outro.' }]);
      }
      if (input.config !== undefined) checkConfig(input.config);
      try {
        await q.query(
          `update qual_forms set name = coalesce($2, name), slug = coalesce($3, slug),
                  short_slug = case when $4::boolean then $5 else short_slug end, config = coalesce($6, config) where id = $1`,
          [id, input.name ?? null, input.slug ?? null, input.shortSlug !== undefined, input.shortSlug || null,
            input.config !== undefined ? JSON.stringify(input.config) : null]);
      } catch (err) {
        if ((err as { code?: string }).code === '23505') throw Problem.badRequest('Link curto em uso.', [{ field: 'shortSlug', message: 'Este link curto já é usado na plataforma. Escolha outro.' }]);
        throw err;
      }
      await audit(q, actor, 'qual_form.updated', 'qual_form', id, { fields: Object.keys(input) });
    });
    return this.get(actor, id);
  }

  /**
   * Destino no CRM (contato, negócio, etapas, responsável, etiquetas, campos, nota) e o
   * token do Calendly (guardado cifrado; vazio apaga; ausente mantém).
   */
  async updateCrm(actor: Actor, id: string, body: { crm: unknown; calendlyToken?: string | null }) {
    const parsed = crmConfig.safeParse(body.crm ?? {});
    if (!parsed.success) {
      throw Problem.badRequest('Confira o destino no CRM.', parsed.error.issues.map((i) => ({ field: `crm.${i.path.join('.')}`, message: i.message })));
    }
    const crm = parsed.data;
    // O token do Calendly é opcional: token recusado não impede salvar o resto (só não é guardado).
    let calendly: { ok: boolean; name: string | null } | null = null;
    let token = body.calendlyToken;
    if (token) {
      calendly = await this.calendly.check(token.trim());
      if (!calendly.ok) token = undefined;
    }
    await this.db.app(tenantCtx(actor), async (q) => {
      const cur = (await q.query<{ id: string; secrets: Buffer | null }>('select id, secrets from qual_forms where id = $1 and status <> $2 for update', [id, 'archived'])).rows[0];
      if (!cur) throw Problem.notFound('Formulário não encontrado.');
      await this.checkCrm(q, crm);
      await q.query('update qual_forms set crm = $2 where id = $1', [id, JSON.stringify(crm)]);
      if (token !== undefined) {
        // Os outros segredos do formulário (API de Conversões, cabeçalhos dos webhooks) continuam.
        const secrets = { ...this.calendly.open(id, cur.secrets), calendlyToken: token || undefined };
        await q.query('update qual_forms set secrets = $2 where id = $1', [id, this.calendly.seal(id, secrets)]);
      }
      await audit(q, actor, 'qual_form.crm_updated', 'qual_form', id, { calendly: token === undefined ? 'mantido' : token ? 'definido' : 'removido' });
    });
    return {
      ...(await this.get(actor, id)), calendlyAccount: calendly?.ok ? calendly.name : null,
      calendlyError: calendly && !calendly.ok ? 'O Calendly não aceitou este token, então ele não foi guardado. O resto do destino foi salvo.' : null,
    };
  }

  /** Funil, etapas (em andamento, do mesmo funil), pessoas ativas, etiquetas e campos existentes. */
  private async checkCrm(q: Q, crm: CrmConfig) {
    const bad = (field: string, message: string) => Problem.badRequest('Confira o destino no CRM.', [{ field: `crm.${field}`, message }]);
    if (crm.pipelineId) {
      if (!(await q.query('select 1 from pipelines where id = $1 and archived_at is null', [crm.pipelineId])).rowCount) throw bad('pipelineId', 'Escolha um funil ativo.');
      const stages = [['stageId', crm.stageId], ['stages.qualified', crm.stages.qualified], ['stages.notQualified', crm.stages.notQualified], ['stages.scheduled', crm.stages.scheduled]] as const;
      for (const [f, sid] of stages) {
        if (sid && !(await q.query(`select 1 from pipeline_stages where id = $1 and pipeline_id = $2 and kind = 'open'`, [sid, crm.pipelineId])).rowCount) {
          throw bad(f, 'Escolha uma etapa em andamento deste funil.');
        }
      }
    } else if (crm.stageId || crm.stages.qualified || crm.stages.notQualified || crm.stages.scheduled) {
      throw bad('pipelineId', 'Escolha o funil das etapas.');
    }
    for (const m of crm.owner.membershipIds) {
      if (!(await q.query(`select 1 from memberships where id = $1 and status = 'active'`, [m])).rowCount) throw bad('owner', 'Escolha pessoas ativas da empresa.');
    }
    const tagIds = [...crm.tags.lead, ...crm.tags.qualified, ...crm.tags.notQualified, ...crm.tags.scheduled, ...crm.tags.abandoned, ...Object.values(crm.tags.classes).flat()];
    if (tagIds.length) {
      const n = (await q.query<{ n: number }>('select count(*)::int as n from tags where id = any($1::uuid[])', [[...new Set(tagIds)]])).rows[0]!.n;
      if (n !== new Set(tagIds).size) throw bad('tags', 'Escolha etiquetas da lista.');
    }
    for (const m of crm.fields) {
      const [entity, kind, key] = m.target.split('.');
      if (kind !== 'custom') continue;
      if (!(await q.query('select 1 from custom_field_definitions where entity = $1 and key = $2 and archived_at is null', [entity, key])).rowCount) {
        throw bad('fields', 'Escolha campos que existem no CRM.');
      }
    }
  }

  /** Descarta as alterações do rascunho: volta a ficar igual à versão publicada. */
  async discard(actor: Actor, id: string) {
    await this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query(`update qual_forms set config = published where id = $1 and published is not null and status <> 'archived'`, [id]);
      if (!r.rowCount) throw Problem.badRequest('Nada para descartar.', [{ field: 'config', message: 'O formulário ainda não foi publicado.' }]);
      await audit(q, actor, 'qual_form.discarded', 'qual_form', id);
    });
    return this.get(actor, id);
  }

  /** Cópia do formulário (rascunho), com o destino no CRM; sem respostas, sem link curto e sem token. */
  async duplicate(actor: Actor, id: string) {
    const newId = await this.db.app(tenantCtx(actor), async (q) => {
      const f = (await q.query<any>('select name, slug, config, crm from qual_forms where id = $1 and status <> $2', [id, 'archived'])).rows[0];
      if (!f) throw Problem.notFound('Formulário não encontrado.');
      const nid = await this.insert(q, actor, `${f.name} (cópia)`.slice(0, 200), `${f.slug}-copia`, f.config, null);
      await q.query('update qual_forms set crm = $2 where id = $1', [nid, JSON.stringify(f.crm ?? {})]);
      return nid;
    });
    return this.get(actor, newId);
  }

  /** Imagem ou vídeo das telas do formulário: endereço público permanente (sem SVG nem HTML). */
  async upload(actor: Actor, id: string, file: { name: string; data: Buffer }) {
    return this.db.app(tenantCtx(actor), async (q) => {
      if (!(await q.query(`select 1 from qual_forms where id = $1 and status <> 'archived'`, [id])).rowCount) throw Problem.notFound('Formulário não encontrado.');
      const type = await this.files.detectType(file.name, file.data);
      const image = /^image\/(png|jpeg|webp|gif)$/.test(type);
      const video = /^video\/(mp4|webm)$/.test(type);
      if (!image && !video) throw Problem.badRequest('Tipo de arquivo não aceito.', [{ field: 'file', message: 'Envie uma imagem (JPG, PNG, WebP, GIF) ou um vídeo MP4.' }]);
      const fid = await this.files.storeIn(q, actor, { name: file.name, data: file.data, purpose: 'branding', maxBytes: (image ? 8 : 25) * 1024 * 1024 });
      return { url: this.files.publicUrl(actor.tenantId!, fid, 10 * 365 * 86_400), contentType: type };
    });
  }

  /** Publica o rascunho: é o que o público passa a ver. */
  async publish(actor: Actor, id: string) {
    await this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query(`update qual_forms set published = config, published_at = now(), status = 'published' where id = $1 and status <> 'archived'`, [id]);
      if (!r.rowCount) throw Problem.notFound('Formulário não encontrado.');
      await audit(q, actor, 'qual_form.published', 'qual_form', id);
    });
    return this.get(actor, id);
  }

  /** Tira do ar (o link para de abrir); o rascunho e as respostas continuam. */
  async unpublish(actor: Actor, id: string) {
    await this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query(`update qual_forms set status = 'draft' where id = $1 and status <> 'archived'`, [id]);
      if (!r.rowCount) throw Problem.notFound('Formulário não encontrado.');
      await audit(q, actor, 'qual_form.unpublished', 'qual_form', id);
    });
    return this.get(actor, id);
  }

  /** Pausa ou volta a receber respostas (o link mostra a mensagem de formulário fechado). */
  async setClosed(actor: Actor, id: string, closed: boolean) {
    await this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query(
        `update qual_forms set config = jsonb_set(config, '{settings,closed}', to_jsonb($2::boolean), true),
                published = case when published is null then null else jsonb_set(published, '{settings,closed}', to_jsonb($2::boolean), true) end
          where id = $1 and status <> 'archived'`, [id, closed]);
      if (!r.rowCount) throw Problem.notFound('Formulário não encontrado.');
      await audit(q, actor, closed ? 'qual_form.paused' : 'qual_form.resumed', 'qual_form', id);
    });
    return this.get(actor, id);
  }

  /** Arquiva: some da lista e o link para de abrir. As respostas ficam guardadas. */
  async archive(actor: Actor, id: string) {
    await this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query(`update qual_forms set status = 'archived', short_slug = null where id = $1 and status <> 'archived'`, [id]);
      if (!r.rowCount) throw Problem.notFound('Formulário não encontrado.');
      await audit(q, actor, 'qual_form.archived', 'qual_form', id);
    });
  }

  /** Pré-visualização do rascunho (sem gravar respostas e sem eventos). */
  async preview(actor: Actor, id: string): Promise<string> {
    const f = await this.db.app(tenantCtx(actor), async (q) =>
      (await q.query<FormRow>('select * from qual_forms where id = $1 and status <> $2', [id, 'archived'])).rows[0]);
    if (!f) throw Problem.notFound('Formulário não encontrado.');
    return this.pub.previewHtml(f, f.config);
  }

  /** Respostas (parciais e concluídas), da mais nova para a mais antiga. */
  async responses(actor: Actor, id: string, opts: { filter?: string; limit: number; offset: number }) {
    const where: Record<string, string> = {
      all: 'true', leads: 'r.is_lead', qualified: 'r.is_lead and r.is_qualified', not_qualified: `r.is_lead and not r.is_qualified and r.status = 'completed'`,
      scheduled: 'r.scheduled_at is not null', partial_lead: `r.is_lead and r.status <> 'completed'`, completed: `r.status = 'completed'`, no_contact: 'not r.is_lead',
    };
    const cond = where[opts.filter ?? 'all'] ?? 'true';
    return this.db.app(tenantCtx(actor), async (q) => {
      const f = (await q.query<{ config: any; published: any }>('select config, published from qual_forms where id = $1', [id])).rows[0];
      if (!f) throw Problem.notFound('Formulário não encontrado.');
      const cfg = f.published ?? f.config;
      const qs = new Map<string, string>(((cfg.questions ?? []) as any[]).map((x) => [x.id, x.title]));
      const total = (await q.query<{ n: number }>(`select count(*)::int as n from qual_form_responses r where r.form_id = $1 and ${cond}`, [id])).rows[0]!.n;
      const rows = (await q.query<any>(
        `select r.id, r.status, r.name, r.email, r.phone, r.phone_e164, r.state, r.score, r.classification, r.is_lead, r.is_qualified,
                r.last_question_id, r.scheduled_at, r.created_at, r.updated_at, r.completed_at, r.contact_id, r.deal_id,
                r.tracking ->> 'utm_content' as utm_content, r.tracking ->> 'utm_campaign' as utm_campaign
           from qual_form_responses r where r.form_id = $1 and ${cond}
          order by r.created_at desc limit $2 offset $3`, [id, opts.limit, opts.offset])).rows;
      return {
        total,
        items: rows.map((r) => ({
          id: r.id, status: r.status, name: r.name, email: r.email, phone: r.phone, phoneE164: r.phone_e164, state: r.state, score: r.score,
          classification: r.classification, isLead: r.is_lead, isQualified: r.is_qualified, lastQuestion: r.last_question_id ? qs.get(r.last_question_id) ?? null : null,
          scheduledAt: r.scheduled_at, createdAt: r.created_at, updatedAt: r.updated_at, completedAt: r.completed_at,
          contactId: r.contact_id, dealId: r.deal_id, utmContent: r.utm_content, utmCampaign: r.utm_campaign,
        })),
      };
    });
  }
}
