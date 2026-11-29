import { Inject, Injectable, Logger } from '@nestjs/common';
import { parse as parseCsv } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { digits, normalizeEmail, normalizePhone, validBirthday } from '../domain/contact-data.js';
import { decideMatch, diffContact, nameKey, planRow, sameValue, type Flat, type ImportMode, type Match, type UpdatePolicy } from '../domain/contact-match.js';
import { phoneVariants } from '../domain/whatsapp.js';
import { cleanPhones, isPlaceholderEmail, moneyToCents, parseSheetDate } from '../domain/import-normalize.js';
import { applyCustomFields } from '../domain/custom-fields.js';
import { Problem, type FieldError } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import { ContactsService, contactOwnExtra } from './contacts.service.js';
import { DealsService, dealOwnExtra } from './deals.service.js';
import { fieldDefs } from './fields.js';
import { FilesService } from './files.service.js';
import { OrganizationsService, orgOwnExtra } from './organizations.service.js';
import { pipelineAccessSql } from './pipelines.service.js';
import { Params, reachOf, reachSql } from './sql.js';
import { actorForMembership } from './system-actor.js';
import { trashContacts } from './contact-trash.service.js';

export const MAX_IMPORT_ROWS = 50_000;
const BATCH = 500;

export const CONTACT_TARGETS = [
  'id', 'firstName', 'lastName', 'fullName', 'email', 'email2', 'email3', 'phone', 'phone2', 'phone3', 'phone4', 'jobTitle', 'organization', 'taxId', 'birthday',
  'tags', 'ownerEmail', 'source', 'medium', 'campaign', 'city', 'state',
] as const;
/** Negócios (ex.: exportação do Pipedrive). */
export const DEAL_TARGETS = [
  'title', 'value', 'pipeline', 'stage', 'status', 'contactName', 'contactEmail', 'contactPhone', 'organization',
  'expectedCloseDate', 'nextActivityDate', 'closedAt', 'ownerEmail', 'tags', 'lostReason', 'source',
] as const;
export type ImportEntity = 'contacts' | 'organizations' | 'deals';
const TARGETS: Record<ImportEntity, readonly string[]> = { contacts: CONTACT_TARGETS, organizations: [], deals: DEAL_TARGETS };
export const ORG_TARGETS = ['name', 'legalName', 'taxId', 'website', 'email', 'phone', 'industry', 'tags', 'ownerEmail', 'city', 'state'] as const;
TARGETS.organizations = ORG_TARGETS;

export type ImportOptions = {
  duplicate: 'skip' | 'update' | 'create'; ownerId?: string | null; tagIds?: string[]; consentSource?: string | null;
  /** Contatos: só novos, novos e atualizar (padrão) ou só atualizar. */
  mode?: ImportMode;
  /** Ao atualizar: trocar pelo valor da planilha (padrão) ou só completar o que está em branco. */
  updatePolicy?: UpdatePolicy;
  /** Também achar pelo nome completo (só contatos sem e-mail e sem telefone, e só se houver um com esse nome). */
  matchByName?: boolean;
  /** Etiqueta da importação (criada no início) e se vai também nos contatos atualizados. */
  importTagId?: string | null; tagUpdated?: boolean;
  /** Negócios: funil e etapa quando a planilha não diz (ou diz um nome que não existe). */
  pipelineId?: string | null; stageId?: string | null;
};

type RowResult = { status: 'created' | 'updated' | 'skipped' | 'unchanged' | 'review'; id?: string; errors?: FieldError[]; data?: Record<string, unknown> };

/** Modo da importação de contatos (as importações antigas usavam "duplicate"). */
export function importMode(o: Pick<ImportOptions, 'mode' | 'duplicate'>): ImportMode {
  if (o.mode) return o.mode;
  return o.duplicate === 'skip' ? 'create' : 'upsert';
}

/** Decodifica o CSV: UTF-8, ou Windows-1252 (o padrão do Excel no Brasil) se não for UTF-8 válido. */
export function decodeCsv(data: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(data);
  }
}

export function parseCsvText(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const semi = (firstLine.match(/;/g) ?? []).length;
  const comma = (firstLine.match(/,/g) ?? []).length;
  const tab = (firstLine.match(/\t/g) ?? []).length;
  const delimiter = tab > semi && tab > comma ? '\t' : semi > comma ? ';' : ',';
  return parseCsv(text, { delimiter, relax_column_count: true, skip_empty_lines: true, trim: true, relax_quotes: true }) as string[][];
}

const ALIASES: Record<string, string> = {
  id: 'id', 'id interno': 'id', 'id do contato': 'id', nome: 'fullName', 'nome completo': 'fullName', name: 'fullName', 'full name': 'fullName', 'primeiro nome': 'firstName',
  'first name': 'firstName', sobrenome: 'lastName', 'last name': 'lastName', email: 'email', 'e-mail': 'email', telefone: 'phone',
  celular: 'phone', whatsapp: 'phone', phone: 'phone', fone: 'phone', cargo: 'jobTitle', 'job title': 'jobTitle', empresa: 'organization',
  organização: 'organization', organizacao: 'organization', company: 'organization', cpf: 'taxId', cnpj: 'taxId', documento: 'taxId',
  aniversário: 'birthday', aniversario: 'birthday', nascimento: 'birthday', 'data de nascimento': 'birthday', tags: 'tags', etiquetas: 'tags',
  responsável: 'ownerEmail', responsavel: 'ownerEmail', origem: 'source', utm_source: 'source', utm_medium: 'medium', utm_campaign: 'campaign',
  cidade: 'city', estado: 'state', uf: 'state', 'razão social': 'legalName', 'razao social': 'legalName', site: 'website', website: 'website',
  segmento: 'industry', setor: 'industry',
};

function norm(s: string): string {
  return s.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
}

/** Prefixos de exportações de outros CRMs ("Pessoa - Nome", "Negócio - Valor", "Person - Phone"…). */
const PREFIX = /^(pessoa|person|people|contato|contact|negocio|deal|organizacao|organization|empresa|company) - /;

const DEAL_ALIASES: Record<string, string> = {
  titulo: 'title', title: 'title', nome: 'title', name: 'title', 'nome do negocio': 'title', negocio: 'title', deal: 'title',
  valor: 'value', value: 'value', 'valor do negocio': 'value', funil: 'pipeline', pipeline: 'pipeline', etapa: 'stage', stage: 'stage', fase: 'stage',
  status: 'status', situacao: 'status', 'pessoa de contato': 'contactName', 'contact person': 'contactName', pessoa: 'contactName', contato: 'contactName',
  cliente: 'contactName', person: 'contactName', 'e-mail': 'contactEmail', email: 'contactEmail', telefone: 'contactPhone', phone: 'contactPhone',
  celular: 'contactPhone', whatsapp: 'contactPhone', organizacao: 'organization', organization: 'organization', empresa: 'organization',
  'data de fechamento esperada': 'expectedCloseDate', 'expected close date': 'expectedCloseDate', 'previsao de fechamento': 'expectedCloseDate',
  'proxima atividade em': 'nextActivityDate', 'next activity date': 'nextActivityDate', 'data de ganho': 'closedAt', 'won time': 'closedAt',
  'data de perda': 'closedAt', 'lost time': 'closedAt', 'data de fechamento': 'closedAt', 'close date': 'closedAt',
  proprietario: 'ownerEmail', owner: 'ownerEmail', responsavel: 'ownerEmail', etiqueta: 'tags', etiquetas: 'tags', label: 'tags', tags: 'tags',
  'motivo da perda': 'lostReason', 'lost reason': 'lostReason', origem: 'source', 'canal de origem': 'source', source: 'source',
};

/** Sugere o destino de cada coluna pelo cabeçalho (inclui as exportações do Pipedrive). */
export function suggestMapping(headers: string[], entity: ImportEntity, customKeys: { key: string; label: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  const allowed = new Set<string>(TARGETS[entity]);
  const aliases = Object.fromEntries(Object.entries(entity === 'deals' ? DEAL_ALIASES : ALIASES).map(([k, v]) => [norm(k), v]));
  const take = (h: string, t: string) => { if (allowed.has(t) && !Object.values(out).includes(t)) { out[h] = t; return true; } return false; };
  for (const h of headers) {
    const full = norm(h);
    const bare = full.replace(PREFIX, '');
    let t = aliases[full] ?? aliases[bare];
    if (entity === 'organizations' && (t === 'fullName' || t === 'organization')) t = 'name';
    if (t && take(h, t)) continue;
    // "E-mail - Trabalho", "Telefone - Celular": vão para o primeiro e-mail ou telefone livre.
    if (entity === 'contacts' && /^(e-?mail)( -|$)/.test(bare) && ['email', 'email2', 'email3'].some((x) => take(h, x))) continue;
    if (entity === 'contacts' && /^(telefone|phone|celular|whatsapp|fone)( -|$)/.test(bare) && ['phone', 'phone2', 'phone3', 'phone4'].some((x) => take(h, x))) continue;
    if (entity === 'deals' && /^(e-?mail)( -|$)/.test(bare) && take(h, 'contactEmail')) continue;
    if (entity === 'deals' && /^(telefone|phone|celular)( -|$)/.test(bare) && take(h, 'contactPhone')) continue;
    if (entity !== 'deals' && /^(proprietario|owner)$/.test(bare) && take(h, 'ownerEmail')) continue;
    if (/^(etiqueta|label)$/.test(bare) && take(h, 'tags')) continue;
    const c = customKeys.find((k) => norm(k.label) === bare || norm(k.label) === full || k.key === full);
    if (c) out[h] = `custom.${c.key}`;
  }
  return out;
}

/** Que tipo de planilha parece ser (pelos cabeçalhos). */
export function detectEntity(headers: string[]): ImportEntity | null {
  const n = headers.map(norm);
  if (n.some((h) => /^(negocio|deal) - /.test(h))) return 'deals';
  if (n.some((h) => /^(pessoa|person) - /.test(h))) return 'contacts';
  if (n.some((h) => /^(organizacao|organization) - /.test(h))) return 'organizations';
  return null;
}

function parseBirthday(s: string): { day: number; month: number; year: number | null } | null {
  let m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?$/.exec(s);
  if (m) {
    const r = { day: Number(m[1]), month: Number(m[2]), year: m[3] ? Number(m[3]) : null };
    return validBirthday(r.day, r.month, r.year) ? r : null;
  }
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) {
    const r = { day: Number(m[3]), month: Number(m[2]), year: Number(m[1]) };
    return validBirthday(r.day, r.month, r.year) ? r : null;
  }
  return null;
}

@Injectable()
export class ImportExportService {
  private readonly log = new Logger('importacao');

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(OrganizationsService) private readonly orgs: OrganizationsService,
    @Inject(DealsService) private readonly deals: DealsService,
  ) {}

  // ---- Importação: envio e conferência ------------------------------------------

  async upload(actor: Actor, entity: ImportEntity, name: string, data: Buffer) {
    reachOf(actor, 'contacts:import_export');
    if (!/\.(csv|txt)$/i.test(name)) throw Problem.badRequest('Envie um arquivo CSV.', [{ field: 'file', message: 'Salve a planilha como CSV.' }]);
    const rows = parseCsvText(decodeCsv(data));
    if (rows.length < 2) throw Problem.badRequest('O arquivo não tem linhas.', [{ field: 'file', message: 'A primeira linha precisa ser o cabeçalho, seguida dos dados.' }]);
    if (rows.length - 1 > MAX_IMPORT_ROWS) {
      throw Problem.badRequest('Arquivo grande demais.', [{ field: 'file', message: `Até ${MAX_IMPORT_ROWS.toLocaleString('pt-BR')} linhas por importação.` }]);
    }
    const headers = rows[0]!.map((h, i) => h || `Coluna ${i + 1}`);
    if (new Set(headers).size !== headers.length) {
      throw Problem.badRequest('Cabeçalhos repetidos.', [{ field: 'file', message: 'Cada coluna precisa de um nome diferente.' }]);
    }
    return this.db.app(tenantCtx(actor), async (q) => {
      const fileId = await this.files.storeIn(q, actor, { name, data, purpose: 'import' });
      const defs = await fieldDefs(q, entity === 'contacts' ? 'contact' : entity === 'deals' ? 'deal' : 'organization');
      return {
        fileId, headers, totalRows: rows.length - 1, sample: rows.slice(1, 6), detectedEntity: detectEntity(headers),
        suggestedMapping: suggestMapping(headers, entity, defs.filter((d) => !d.archived)),
        targets: [...TARGETS[entity], ...defs.filter((d) => !d.archived).map((d) => `custom.${d.key}`)],
      };
    });
  }

  async start(actor: Actor, input: { fileId: string; entity: ImportEntity; mapping: Record<string, string>; options: ImportOptions & { tagName?: string | null } }) {
    reachOf(actor, 'contacts:import_export');
    if (input.entity !== 'contacts') {
      delete input.options.mode; delete input.options.updatePolicy; delete input.options.matchByName; delete input.options.tagName; delete input.options.tagUpdated;
    }
    const targets = Object.values(input.mapping).filter(Boolean);
    if (new Set(targets).size !== targets.length) throw Problem.badRequest('Destino repetido.', [{ field: 'mapping', message: 'Cada campo pode receber só uma coluna.' }]);
    const allowed = new Set<string>(TARGETS[input.entity]);
    // Contatos só atualizando: basta uma coluna que identifique (ID, e-mail ou telefone).
    const required = input.entity === 'contacts'
      ? (input.options.mode === 'update' ? ['firstName', 'fullName', 'id', 'email', 'phone'] : ['firstName', 'fullName'])
      : input.entity === 'deals' ? ['title', 'contactName'] : ['name'];
    if (!targets.some((t) => required.includes(t))) {
      throw Problem.badRequest('Falta o nome.', [{ field: 'mapping', message: input.entity === 'deals' ? 'Escolha a coluna do título do negócio.' : 'Escolha a coluna do nome.' }]);
    }
    if (input.entity === 'deals') reachOf(actor, 'deals:edit');
    return this.db.app(tenantCtx(actor), async (q) => {
      const defs = await fieldDefs(q, input.entity === 'contacts' ? 'contact' : input.entity === 'deals' ? 'deal' : 'organization');
      if (input.entity === 'deals') {
        const pipe = input.options.pipelineId
          ? (await q.query<{ id: string }>('select id from pipelines where id = $1 and archived_at is null', [input.options.pipelineId])).rows[0]
          : (await q.query<{ id: string }>('select id from pipelines where archived_at is null order by position, created_at limit 1')).rows[0];
        if (!pipe) throw Problem.badRequest('Funil não encontrado.', [{ field: 'pipelineId', message: 'Escolha o funil que recebe os negócios.' }]);
        if (input.options.stageId && !(await q.query("select 1 from pipeline_stages where id = $1 and pipeline_id = $2 and kind = 'open'", [input.options.stageId, pipe.id])).rowCount) {
          throw Problem.badRequest('Etapa inválida.', [{ field: 'stageId', message: 'Escolha uma etapa em andamento do funil.' }]);
        }
        input.options.pipelineId = pipe.id;
      }
      for (const t of targets) {
        if (allowed.has(t)) continue;
        if (t.startsWith('custom.') && defs.some((d) => d.key === t.slice(7) && !d.archived)) continue;
        throw Problem.badRequest('Destino desconhecido.', [{ field: 'mapping', message: `Campo desconhecido: ${t}.` }]);
      }
      const f = await q.query<{ uploaded_by: string | null }>("select uploaded_by from files where id = $1 and purpose = 'import' and deleted_at is null", [input.fileId]);
      if (!f.rows[0] || f.rows[0].uploaded_by !== actor.membershipId) throw Problem.notFound('Arquivo não encontrado.');
      const used = await q.query('select 1 from imports where file_id = $1', [input.fileId]);
      if (used.rowCount) throw Problem.conflict('Este arquivo já foi importado. Envie-o de novo para outra importação.');
      const rows = parseCsvText(decodeCsv(await this.files.readIn(q, input.fileId)));
      let tag: { id: string; name: string } | null = null;
      if (input.entity === 'contacts') {
        // Uma importação de contatos por vez: duas ao mesmo tempo poderiam criar o mesmo contato duas vezes.
        await q.query("select pg_advisory_xact_lock(hashtext('import-contacts:' || app.tenant_id()::text))");
        const busy = await q.query("select 1 from imports where entity = 'contacts' and status in ('pending', 'processing') limit 1");
        if (busy.rowCount) throw Problem.conflict('Já tem uma importação de contatos em andamento. Espere terminar para começar outra.');
        input.options.mode = importMode(input.options);
        const name = input.options.tagName?.trim();
        if (name) {
          tag = (await q.query<{ id: string; name: string }>(
            `insert into tags (tenant_id, name) values (app.tenant_id(), $1)
             on conflict (tenant_id, lower(name)) do update set name = tags.name returning id, name`, [name.slice(0, 60)])).rows[0]!;
          input.options.importTagId = tag.id;
        }
        delete input.options.tagName;
      }
      const r = await q.query<{ id: string }>(
        `insert into imports (tenant_id, entity, file_id, mapping, options, total_rows, created_by, tag_id, tag_name)
         values (app.tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [input.entity, input.fileId, JSON.stringify(input.mapping), JSON.stringify(input.options), rows.length - 1, actor.membershipId, tag?.id ?? null, tag?.name ?? null]);
      await audit(q, actor, 'import.started', 'import', r.rows[0]!.id, { entity: input.entity, rows: rows.length - 1 });
      return this.detailIn(q, r.rows[0]!.id);
    });
  }

  private async detailIn(q: Q, id: string) {
    return (await q.query(
      `select id, entity, status, total_rows as "totalRows", processed_rows as "processedRows", created_count as "createdCount",
              updated_count as "updatedCount", skipped_count as "skippedCount", error_count as "errorCount", error,
              unchanged_count as "unchangedCount", review_count as "reviewCount", tag_id as "tagId", tag_name as "tagName",
              reverted_at as "revertedAt", revert_report as "revertReport",
              (select u.name from memberships m join users u on u.id = m.user_id where m.id = i.reverted_by) as "revertedBy",
              (select count(*)::int from import_rows r where r.import_id = i.id and r.status = 'review') as "pendingReview",
              (select count(*)::int from import_changes c where c.import_id = i.id and c.revert_status = 'conflict') as "conflicts",
              created_at as "createdAt", started_at as "startedAt", finished_at as "finishedAt", options, mapping,
              (select original_name from files f where f.id = i.file_id) as "fileName",
              (select u.name from memberships m join users u on u.id = m.user_id where m.id = i.created_by) as "createdBy"
         from imports i where i.id = $1`, [id])).rows[0];
  }

  async list(actor: Actor) {
    reachOf(actor, 'contacts:import_export');
    return this.db.app(tenantCtx(actor), async (q) => {
      const ids = await q.query<{ id: string }>('select id from imports order by created_at desc limit 50');
      return Promise.all(ids.rows.map((r) => this.detailIn(q, r.id)));
    });
  }

  async get(actor: Actor, id: string) {
    reachOf(actor, 'contacts:import_export');
    return this.db.app(tenantCtx(actor), async (q) => {
      const d = await this.detailIn(q, id);
      if (!d) throw Problem.notFound('Importação não encontrada.');
      return d;
    });
  }

  async errors(actor: Actor, id: string) {
    reachOf(actor, 'contacts:import_export');
    return this.db.app(tenantCtx(actor), async (q) => {
      const d = await this.detailIn(q, id);
      if (!d) throw Problem.notFound('Importação não encontrada.');
      return (await q.query(
        `select row_number as "row", status, errors from import_rows where import_id = $1 and (status in ('error', 'skipped') or jsonb_array_length(errors) > 0)
          order by row_number limit 5000`, [id])).rows;
    });
  }

  async cancel(actor: Actor, id: string) {
    reachOf(actor, 'contacts:import_export');
    return this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query("update imports set status = 'canceled', finished_at = now() where id = $1 and status in ('pending', 'processing') returning id", [id]);
      if (!r.rowCount) throw Problem.conflict('A importação já terminou.');
      return this.detailIn(q, id);
    });
  }

  // ---- Importação: processamento em lotes ----------------------------------------------

  /**
   * Processa o próximo lote de uma importação já reservada pelo despachante.
   * Cada lote é uma transação; o progresso fica no banco, então um processo que
   * cai no meio é retomado do último lote gravado, sem repetir linhas.
   * Devolve true quando a importação terminou.
   */
  async processBatch(tenantId: string, importId: string): Promise<boolean> {
    const head = await this.db.app({ tenantId, userId: null }, async (q) =>
      (await q.query<{ status: string; created_by: string | null; file_id: string; processed_rows: number }>(
        'select status, created_by, file_id, processed_rows from imports where id = $1', [importId])).rows[0]);
    if (!head || head.status !== 'processing') return true;
    const userId = head.created_by
      ? await this.db.app({ tenantId, userId: null }, async (q) =>
        (await q.query<{ user_id: string }>('select user_id from memberships where id = $1', [head.created_by])).rows[0]?.user_id ?? null)
      : null;
    try {
      return await this.db.app({ tenantId, userId }, async (q) => {
        const imp = (await q.query<{ status: string; entity: ImportEntity; mapping: Record<string, string>; options: ImportOptions; processed_rows: number; total_rows: number; created_by: string | null; file_id: string }>(
          'select status, entity, mapping, options, processed_rows, total_rows, created_by, file_id from imports where id = $1 for update', [importId])).rows[0]!;
        if (imp.status !== 'processing') return true;
        const actor = imp.created_by ? await actorForMembership(q, tenantId, imp.created_by) : null;
        if (!actor || actor.permissions.get('contacts:import_export') !== 'tenant' || (imp.entity === 'deals' && !actor.permissions.get('deals:edit'))) {
          await q.query("update imports set status = 'failed', error = $2, finished_at = now(), locked_until = null where id = $1",
            [importId, 'Quem iniciou a importação não tem mais permissão para importar.']);
          return true;
        }
        const rows = parseCsvText(decodeCsv(await this.files.readIn(q, imp.file_id)));
        const headers = rows[0]!;
        const start = imp.processed_rows;
        const batch = rows.slice(1 + start, 1 + start + BATCH);
        const counts = { created: 0, updated: 0, skipped: 0, error: 0, unchanged: 0, review: 0 };
        for (const [i, cells] of batch.entries()) {
          const rowNumber = start + i + 2; // linha da planilha, contando o cabeçalho
          const record: Record<string, string> = {};
          headers.forEach((h, k) => {
            const target = imp.mapping[h];
            const v = (cells[k] ?? '').trim();
            if (target && v) record[target] = v;
          });
          await q.query('savepoint linha');
          try {
            const r = imp.entity === 'contacts'
              ? await this.importContact(q, actor, record, imp.options, importId, rowNumber)
              : imp.entity === 'deals'
                ? await this.importDeal(q, actor, record, imp.options, importId)
                : await this.importOrganization(q, actor, record, imp.options);
            await q.query('release savepoint linha');
            counts[r.status]++;
            await q.query(
              `insert into import_rows (tenant_id, import_id, row_number, status, record_id, errors, data)
               values (app.tenant_id(), $1, $2, $3, $4, $5, $6) on conflict do nothing`,
              [importId, rowNumber, r.status === 'unchanged' ? 'skipped' : r.status, r.id ?? null, JSON.stringify(r.errors ?? []), r.data ? JSON.stringify(r.data) : null]);
          } catch (err) {
            await q.query('rollback to savepoint linha');
            const errors: FieldError[] = err instanceof Problem
              ? (err.errors?.length ? err.errors : [{ field: '(linha)', message: err.title }])
              : [{ field: '(linha)', message: 'Erro inesperado nesta linha.' }];
            if (!(err instanceof Problem)) this.log.warn(`linha ${rowNumber} da importação ${importId}: ${String(err)}`);
            counts.error++;
            await q.query(
              `insert into import_rows (tenant_id, import_id, row_number, status, errors) values (app.tenant_id(), $1, $2, 'error', $3)
               on conflict do nothing`, [importId, rowNumber, JSON.stringify(errors)]);
          }
        }
        const processed = start + batch.length;
        const done = processed >= rows.length - 1;
        await q.query(
          `update imports set processed_rows = $2, created_count = created_count + $3, updated_count = updated_count + $4,
                  skipped_count = skipped_count + $5, error_count = error_count + $6,
                  unchanged_count = unchanged_count + $8, review_count = review_count + $9,
                  status = case when $7 then 'done' else status end,
                  finished_at = case when $7 then now() else finished_at end,
                  locked_until = case when $7 then null else now() + interval '2 minutes' end
            where id = $1`,
          [importId, processed, counts.created, counts.updated, counts.skipped, counts.error, done, counts.unchanged, counts.review]);
        if (done) {
          await q.query(
            `insert into notifications (tenant_id, membership_id, kind, title, body, link)
             values (app.tenant_id(), $1, 'import.done', 'Importação concluída', $2, $3)`,
            [imp.created_by, `${processed.toLocaleString('pt-BR')} linhas processadas`, imp.entity === 'deals' ? '/negocios?visao=lista' : '/contatos/importar']);
        }
        return done;
      });
    } catch (err) {
      this.log.error(`importação ${importId} falhou: ${err instanceof Error ? err.stack : String(err)}`);
      await this.db.app({ tenantId, userId: null }, (q) =>
        q.query("update imports set status = 'failed', error = 'Erro inesperado durante o processamento.', finished_at = now(), locked_until = null where id = $1", [importId]));
      return true;
    }
  }

  /** Responsável pelo e-mail ou pelo nome da pessoa da equipe; nome desconhecido (ex.: a conta da empresa no Pipedrive) fica com o padrão. */
  private async ownerFromEmail(q: Q, email: string | undefined, fallback: string | null | undefined): Promise<{ id: string | null; error?: FieldError }> {
    if (!email) return { id: fallback ?? null };
    const v = email.trim();
    const r = await q.query<{ id: string }>(
      `select m.id from memberships m join users u on u.id = m.user_id
        where m.status = 'active' and (u.email = lower($1) or lower(u.name) = lower($1)) order by (u.email = lower($1)) desc limit 1`, [v]);
    if (r.rows[0]) return { id: r.rows[0].id };
    if (!v.includes('@')) return { id: fallback ?? null };
    return { id: null, error: { field: 'ownerEmail', message: `Responsável "${email}" não encontrado.` } };
  }

  private async tagIds(q: Q, names: string | undefined, fixed: string[] | undefined): Promise<string[]> {
    const ids = [...(fixed ?? [])];
    for (const name of (names ?? '').split(/[;,|]/).map((s) => s.trim()).filter(Boolean)) {
      if (name.length > 60) continue;
      const r = await q.query<{ id: string }>(
        `insert into tags (tenant_id, name) values (app.tenant_id(), $1)
         on conflict (tenant_id, lower(name)) do update set name = tags.name returning id`, [name]);
      ids.push(r.rows[0]!.id);
    }
    return [...new Set(ids)];
  }

  private async orgByName(q: Q, actor: Actor, name: string | undefined, owner: string | null): Promise<string | null> {
    if (!name) return null;
    const found = await q.query<{ id: string }>('select id from organizations where lower(name) = lower($1) order by created_at limit 1', [name]);
    if (found.rows[0]) return found.rows[0].id;
    return this.orgs.createIn(q, actor, { ...reachOf(actor, 'contacts:edit'), scope: 'tenant' }, { name, ownerId: owner });
  }

  private customFrom(record: Record<string, string>): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(record)) if (k.startsWith('custom.')) out[k.slice(7)] = v;
    return out;
  }

  /**
   * E-mails e telefones de uma linha, limpos: vários por célula, e-mails de
   * preenchimento ("naopossuo@…") ignorados, telefones em qualquer formato
   * (Pipedrive, Excel com apóstrofo, celular antigo sem o 9).
   */
  private contactData(rec: Record<string, string>, emailKeys: string[], phoneKeys: string[], errors: FieldError[]) {
    const emails: string[] = [];
    for (const key of emailKeys) {
      for (const raw of (rec[key] ?? '').split(/[\s,;]+/).filter(Boolean)) {
        const e = normalizeEmail(raw);
        if (!e) errors.push({ field: key, message: `E-mail inválido: ${raw}` });
        else if (!isPlaceholderEmail(e) && !emails.includes(e)) emails.push(e);
      }
    }
    const phones: string[] = [];
    for (const key of phoneKeys) {
      if (!rec[key]) continue;
      const r = cleanPhones(rec[key]);
      for (const p of r.phones) if (!phones.includes(p)) phones.push(p);
      for (const bad of r.invalid) errors.push({ field: key, message: `Telefone inválido: ${bad}` });
    }
    return { emails: emails.slice(0, 10), phones: phones.slice(0, 10) };
  }

  /** Contato do negócio: pelo e-mail ou telefone; senão pelo nome (entre homônimos, o que ainda não tem negócio); senão, cria. */
  private async dealContact(q: Q, actor: Actor, rec: Record<string, string>, owner: string | null, errors: FieldError[]): Promise<string | null> {
    const { emails, phones } = this.contactData(rec, ['contactEmail'], ['contactPhone'], errors);
    if (emails.length || phones.length) {
      const found = (await q.query<{ id: string }>(
        `select c.id from contacts c where c.anonymized_at is null and (
           c.id in (select contact_id from contact_emails where email = any($1::text[]))
           or c.id in (select contact_id from contact_phones where e164 = any($2::text[])))
         order by c.created_at limit 1`, [emails, phones])).rows[0];
      if (found) return found.id;
    }
    const name = (rec.contactName ?? '').replace(/\s+/g, ' ').trim();
    if (!name && !emails.length && !phones.length) return null;
    if (name) {
      const found = (await q.query<{ id: string }>(
        `select c.id from contacts c
          where c.anonymized_at is null and lower(btrim(c.first_name || coalesce(' ' || c.last_name, ''))) = lower($1)
          order by (select count(*) from deals d where d.contact_id = c.id), c.created_at limit 1`, [name])).rows[0];
      if (found) return found.id;
    }
    const parts = (name || emails[0] || phones[0]!).split(' ');
    return this.contacts.createIn(q, actor, { ...reachOf(actor, 'contacts:edit'), scope: 'tenant' }, {
      firstName: parts.shift()!.slice(0, 100), lastName: parts.join(' ').slice(0, 100) || null, ownerId: owner,
      emails: emails.map((email, i) => ({ email, isPrimary: i === 0 })), phones: phones.map((number, i) => ({ number, isPrimary: i === 0 })),
    }, { allowDuplicate: true, touch: { source: 'importação', medium: null, campaign: null, via: 'import' } });
  }

  private async importDeal(q: Q, actor: Actor, rec: Record<string, string>, opts: ImportOptions, importId: string)
    : Promise<RowResult> {
    const errors: FieldError[] = [];
    const title = (rec.title || rec.contactName || '').trim().slice(0, 200);
    if (!title) throw Problem.badRequest('Sem título.', [{ field: 'title', message: 'O título do negócio está vazio.' }]);
    // Funil e etapa: pelo nome na planilha; senão os escolhidos na importação.
    let pipelineId = opts.pipelineId!;
    if (rec.pipeline) {
      const p = (await q.query<{ id: string }>('select id from pipelines where lower(name) = lower($1) and archived_at is null limit 1', [rec.pipeline.trim()])).rows[0];
      if (p) pipelineId = p.id; else errors.push({ field: 'pipeline', message: `Funil "${rec.pipeline}" não existe; foi para o funil escolhido.` });
    }
    let stageId: string | null = pipelineId === opts.pipelineId ? opts.stageId ?? null : null;
    if (rec.stage) {
      const st = (await q.query<{ id: string }>("select id from pipeline_stages where pipeline_id = $1 and lower(name) = lower($2) and kind = 'open' limit 1", [pipelineId, rec.stage.trim()])).rows[0];
      if (st) stageId = st.id; else errors.push({ field: 'stage', message: `Etapa "${rec.stage}" não existe nesse funil; foi para a primeira etapa.` });
    }
    const status = normStatus(rec.status);
    if (rec.status && !status) errors.push({ field: 'status', message: `Situação "${rec.status}" desconhecida; ficou em andamento.` });
    if (status === 'deleted') return { status: 'skipped', errors: [{ field: 'status', message: 'Negócio excluído no outro CRM.' }] };
    let valueCents = 0;
    if (rec.value) {
      const v = moneyToCents(rec.value);
      if (v === null || v < 0) errors.push({ field: 'value', message: `Valor inválido: ${rec.value}` }); else valueCents = v;
    }
    const expected = rec.expectedCloseDate ? parseSheetDate(rec.expectedCloseDate) : null;
    if (rec.expectedCloseDate && !expected) errors.push({ field: 'expectedCloseDate', message: `Data inválida: ${rec.expectedCloseDate}` });
    const owner = await this.ownerFromEmail(q, rec.ownerEmail, opts.ownerId ?? actor.membershipId);
    if (owner.error) errors.push(owner.error);
    // Repetido: mesmo título no funil e mesma pessoa (pelo nome, porque homônimos podem ter caído em contatos diferentes).
    const person = (rec.contactName ?? '').replace(/\s+/g, ' ').trim();
    const dup = (await q.query<{ id: string; value_cents: string }>(
      `select d.id, d.value_cents from deals d left join contacts c on c.id = d.contact_id
        where d.pipeline_id = $1 and lower(d.title) = lower($2)
          and ($3 = '' or lower(btrim(c.first_name || coalesce(' ' || c.last_name, ''))) = lower($3))
          -- linhas da mesma planilha são negócios diferentes (a mesma pessoa pode ter vários)
          and not exists (select 1 from import_rows r where r.import_id = $4 and r.record_id = d.id)
        order by d.created_at limit 1`, [pipelineId, title, person, importId])).rows[0];
    if (dup && opts.duplicate === 'skip') return { status: 'skipped', id: dup.id, errors: [...errors, { field: 'title', message: 'Negócio já cadastrado (mesmo título e pessoa no funil).' }] };
    const contactId = await this.dealContact(q, actor, rec, owner.id, errors);
    const orgId = await this.orgByName(q, actor, rec.organization, owner.id);
    if (dup && opts.duplicate === 'update') {
      await q.query(`update deals set value_cents = case when value_cents = 0 then $2 else value_cents end,
                            expected_close_date = coalesce(expected_close_date, $3), organization_id = coalesce(organization_id, $4) where id = $1`,
        [dup.id, valueCents, expected, orgId]);
      return { status: 'updated', id: dup.id, errors };
    }
    const tagIds = await this.tagIds(q, rec.tags, opts.tagIds);
    const id = await this.deals.createIn(q, actor, { ...reachOf(actor, 'deals:edit'), scope: 'tenant' }, {
      pipelineId, stageId: stageId ?? undefined, title, valueCents, contactId, organizationId: orgId, ownerId: owner.id, expectedCloseDate: expected, tagIds,
    });
    if (status === 'won' || status === 'lost') {
      const closed = (rec.closedAt && parseSheetDate(rec.closedAt)) || null;
      await q.query(
        `update deals set status = $2, stage_id = (select id from pipeline_stages where pipeline_id = deals.pipeline_id and kind = $2 order by position limit 1),
                closed_at = coalesce($3::date::timestamptz, now()), outcome_note = $4 where id = $1`,
        [id, status, closed, status === 'lost' && rec.lostReason ? rec.lostReason.slice(0, 1000) : null]);
    }
    // Próxima atividade marcada no outro CRM vira uma tarefa no dia.
    const next = rec.nextActivityDate ? parseSheetDate(rec.nextActivityDate) : null;
    if (next && status !== 'won' && status !== 'lost') {
      await q.query(
        `insert into activities (tenant_id, type, title, starts_at, all_day, owner_membership_id, contact_id, deal_id, created_by)
         values (app.tenant_id(), 'task', $1, $2::date::timestamptz, true, $3, $4, $5, $6)`,
        [`Próxima atividade: ${title}`.slice(0, 200), next, owner.id ?? actor.membershipId, contactId, id, actor.membershipId]);
    }
    return { status: 'created', id, errors };
  }

  /** Linha da planilha de contatos já limpa (barra a linha se não der para identificar a pessoa). */
  private async parseContact(q: Q, rec: Record<string, string>, defsIn?: Awaited<ReturnType<typeof fieldDefs>>) {
    const errors: FieldError[] = [];
    let first = rec.firstName?.trim();
    let last = rec.lastName?.trim();
    if (!first && rec.fullName) {
      const parts = rec.fullName.trim().split(/\s+/);
      first = parts.shift();
      last = last || (parts.join(' ') || undefined);
    }
    const { emails, phones } = this.contactData(rec, ['email', 'email2', 'email3'], ['phone', 'phone2', 'phone3', 'phone4'], errors);
    const id = rec.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rec.id.trim()) ? rec.id.trim().toLowerCase() : null;
    if (rec.id && !id) errors.push({ field: 'id', message: `ID inválido: ${rec.id}` });
    if (!first && !id && !emails.length && !phones.length) throw Problem.badRequest('Sem nome.', [{ field: 'firstName', message: 'O nome está vazio.' }]);
    let birthday: { day: number; month: number; year: number | null } | null = null;
    if (rec.birthday) {
      birthday = parseBirthday(rec.birthday);
      if (!birthday) errors.push({ field: 'birthday', message: `Data inválida: ${rec.birthday}` });
    }
    const defs = defsIn ?? await fieldDefs(q, 'contact');
    const custom = applyCustomFields(defs, this.customFrom(rec), {}, { partial: true });
    errors.push(...custom.errors);
    // Erro no e-mail ou telefone que identificaria a pessoa barra a linha; os demais ficam registrados.
    if (errors.length && !id && !emails.length && !phones.length && (rec.email || rec.phone)) throw Problem.badRequest('Linha inválida.', errors);
    const taxId = rec.taxId && /^[0-9A-Za-z./-]{1,30}$/.test(rec.taxId) ? rec.taxId : null;
    return { id, first: first?.slice(0, 100) ?? null, last: last?.slice(0, 100) ?? null, emails, phones, birthday, taxId, custom: custom.value as Record<string, unknown>, errors };
  }

  /** Acha o contato da linha: ID, e-mail, telefone (com e sem o nono dígito) e, se ligado, nome completo. */
  private async matchContact(q: Q, p: { id: string | null; first: string | null; last: string | null; emails: string[]; phones: string[] }, byName: boolean): Promise<Match> {
    const byId = p.id ? (await q.query<{ id: string }>('select id from contacts where id = $1 and anonymized_at is null', [p.id])).rows[0]?.id ?? null : null;
    const byEmail = p.emails.length ? (await q.query<{ id: string }>(
      `select distinct c.id from contact_emails e join contacts c on c.id = e.contact_id
        where lower(e.email) = any($1::text[]) and c.anonymized_at is null`, [p.emails.map((e) => e.toLowerCase())])).rows.map((x) => x.id) : [];
    const variants = [...new Set(p.phones.flatMap((x) => phoneVariants(x)))];
    const byPhone = variants.length ? (await q.query<{ id: string }>(
      `select distinct c.id from contact_phones ph join contacts c on c.id = ph.contact_id
        where ph.e164 = any($1::text[]) and c.anonymized_at is null`, [variants])).rows.map((x) => x.id) : [];
    let names: string[] | null = null;
    const key = byName ? nameKey([p.first, p.last].filter(Boolean).join(' ')) : null;
    if (byName) {
      names = [];
      if (key) {
        const rows = (await q.query<{ id: string; first_name: string; last_name: string | null }>(
          `select c.id, c.first_name, c.last_name from contacts c
            where c.anonymized_at is null and app.norm(split_part(btrim(c.first_name), ' ', 1)) = app.norm($1)
              and not exists (select 1 from contact_emails e where e.contact_id = c.id)
              and not exists (select 1 from contact_phones ph where ph.contact_id = c.id)
            limit 50`, [key.split(' ')[0]])).rows;
        names = rows.filter((r) => nameKey([r.first_name, r.last_name].filter(Boolean).join(' ')) === key).map((r) => r.id);
      }
    }
    return decideMatch({ byId, byEmail, byPhone, byName: names });
  }

  /** Valores atuais do contato nos campos que a importação mexe. */
  private async contactFlat(q: Q, id: string): Promise<Flat> {
    const c = (await q.query<Record<string, unknown> & { address: Record<string, unknown>; custom: Record<string, unknown> }>(
      `select first_name, last_name, job_title, tax_id, birth_day, birth_month, birth_year, organization_id, owner_membership_id, address, custom
         from contacts where id = $1`, [id])).rows[0];
    if (!c) throw Problem.notFound('Contato não encontrado.');
    const out: Flat = {};
    for (const k of ['first_name', 'last_name', 'job_title', 'tax_id', 'birth_day', 'birth_month', 'birth_year', 'organization_id', 'owner_membership_id']) out[k] = c[k] ?? null;
    out['address.city'] = c.address?.city ?? null;
    out['address.state'] = c.address?.state ?? null;
    for (const [k, v] of Object.entries(c.custom ?? {})) out[`custom.${k}`] = v;
    return out;
  }

  /** Grava campos do contato (mesmas chaves de contactFlat). */
  private async writeFlat(q: Q, id: string, values: Flat): Promise<void> {
    const p = new Params();
    const sets: string[] = [];
    const cols = ['first_name', 'last_name', 'job_title', 'tax_id', 'birth_day', 'birth_month', 'birth_year', 'organization_id', 'owner_membership_id'];
    const casts: Record<string, string> = { birth_day: '::smallint', birth_month: '::smallint', birth_year: '::smallint', organization_id: '::uuid', owner_membership_id: '::uuid' };
    for (const k of cols) if (k in values) sets.push(`${k} = ${p.add(values[k] ?? null)}${casts[k] ?? ''}`);
    const addr: string[] = [];
    for (const k of ['city', 'state']) {
      if (!(`address.${k}` in values)) continue;
      const v = values[`address.${k}`];
      addr.push(v === null || v === undefined || v === '' ? `- ${p.add(k)}::text` : `|| jsonb_build_object(${p.add(k)}::text, ${p.add(String(v))}::text)`);
    }
    if (addr.length) sets.push(`address = (address ${addr.join(' ')})`);
    const custom: string[] = [];
    for (const [k, v] of Object.entries(values)) {
      if (!k.startsWith('custom.')) continue;
      custom.push(v === null || v === undefined || v === '' ? `- ${p.add(k.slice(7))}::text` : `|| jsonb_build_object(${p.add(k.slice(7))}::text, ${p.add(JSON.stringify(v))}::jsonb)`);
    }
    if (custom.length) sets.push(`custom = (custom ${custom.join(' ')})`);
    if (sets.length) await q.query(`update contacts set ${sets.join(', ')} where id = ${p.add(id)}`, p.values);
  }

  private async importContact(q: Q, actor: Actor, rec: Record<string, string>, opts: ImportOptions, importId: string, rowNumber: number)
    : Promise<RowResult> {
    const p = await this.parseContact(q, rec);
    const errors = p.errors;
    const mode = importMode(opts);
    const match = await this.matchContact(q, p, !!opts.matchByName);
    const plan = planRow(mode, match);
    if (plan === 'skip') {
      const why = match.kind === 'none' ? 'Contato não encontrado (a importação só atualiza).' : 'Contato já cadastrado (a importação só adiciona novos).';
      return { status: 'skipped', id: match.kind === 'match' ? match.id : undefined, errors: [...errors, { field: '(linha)', message: why }] };
    }
    if (plan === 'review') {
      const m = match as Extract<Match, { kind: 'ambiguous' }>;
      return { status: 'review', errors: [...errors, { field: '(linha)', message: m.reason }], data: { record: rec, candidates: m.candidates.slice(0, 10), reason: m.reason } };
    }
    if (plan === 'update') return this.updateContact(q, actor, rec, p, opts, importId, rowNumber, (match as Extract<Match, { kind: 'match' }>).id, (match as Extract<Match, { kind: 'match' }>).via);
    return this.createContact(q, actor, rec, p, opts, importId, rowNumber);
  }

  /** Contato novo (com a etiqueta da importação). */
  private async createContact(q: Q, actor: Actor, rec: Record<string, string>, p: Awaited<ReturnType<ImportExportService['parseContact']>>,
    opts: ImportOptions, importId: string, rowNumber: number): Promise<RowResult> {
    const errors = [...p.errors];
    if (!p.first) throw Problem.badRequest('Sem nome.', [{ field: 'firstName', message: 'O nome está vazio (contato novo precisa de nome).' }]);
    const owner = await this.ownerFromEmail(q, rec.ownerEmail, opts.ownerId ?? actor.membershipId);
    if (owner.error) errors.push(owner.error);
    const tagIds = await this.tagIds(q, rec.tags, [...(opts.tagIds ?? []), ...(opts.importTagId ? [opts.importTagId] : [])]);
    const address = Object.fromEntries(Object.entries({ city: rec.city, state: rec.state }).filter(([, v]) => v)) as Record<string, string>;
    const touch = rec.source || rec.medium || rec.campaign
      ? { source: rec.source ?? null, medium: rec.medium ?? null, campaign: rec.campaign ?? null, via: 'import' as const } : undefined;
    const orgId = await this.orgByName(q, actor, rec.organization, owner.id);
    const id = await this.contacts.createIn(q, actor, { ...reachOf(actor, 'contacts:edit'), scope: 'tenant' }, {
      firstName: p.first, lastName: p.last ?? null, jobTitle: rec.jobTitle ?? null, organizationId: orgId, taxId: p.taxId,
      birthday: p.birthday, address, ownerId: owner.id, tagIds,
      emails: p.emails.map((email, i) => ({ email, isPrimary: i === 0 })), phones: p.phones.map((number, i) => ({ number, isPrimary: i === 0 })),
      custom: p.custom,
    }, { allowDuplicate: true, touch });
    if (opts.consentSource && p.emails.length) {
      await q.query(
        `insert into consents (tenant_id, contact_id, channel, purpose, status, source, recorded_by)
         values (app.tenant_id(), $1, 'email', 'marketing', 'granted', $2, $3)`, [id, opts.consentSource, actor.membershipId]);
    }
    await q.query(
      `insert into import_changes (tenant_id, import_id, contact_id, row_number, action) values (app.tenant_id(), $1, $2, $3, 'created')`,
      [importId, id, rowNumber]);
    return { status: 'created', id, errors };
  }

  /**
   * Atualiza o contato achado: só com valores válidos da planilha (vazio não
   * apaga), acrescenta e-mails, telefones e etiquetas sem repetir, e guarda o
   * antes e o depois para a reversão. Nada mudou: "sem alteração".
   */
  private async updateContact(q: Q, actor: Actor, rec: Record<string, string>, p: Awaited<ReturnType<ImportExportService['parseContact']>>,
    opts: ImportOptions, importId: string, rowNumber: number, id: string, via: string): Promise<RowResult> {
    const errors = [...p.errors];
    const cur = await this.contactFlat(q, id);
    const policy: UpdatePolicy = opts.updatePolicy ?? 'overwrite';
    const incoming: Flat = {
      first_name: p.first, last_name: p.last, job_title: rec.jobTitle?.slice(0, 120) ?? null, tax_id: p.taxId,
      birth_day: p.birthday?.day ?? null, birth_month: p.birthday?.month ?? null, birth_year: p.birthday?.year ?? null,
      'address.city': rec.city?.slice(0, 100) ?? null, 'address.state': rec.state?.slice(0, 100) ?? null,
      ...Object.fromEntries(Object.entries(p.custom).map(([k, v]) => [`custom.${k}`, v])),
    };
    // Responsável só pela coluna da planilha; organização só se for trocar (ou estiver em branco).
    if (rec.ownerEmail) {
      const owner = await this.ownerFromEmail(q, rec.ownerEmail, null);
      if (owner.error) errors.push(owner.error); else if (owner.id) incoming.owner_membership_id = owner.id;
    }
    if (rec.organization && (policy === 'overwrite' || !cur.organization_id)) {
      incoming.organization_id = await this.orgByName(q, actor, rec.organization, (cur.owner_membership_id as string | null) ?? null);
    }
    const d = diffContact(cur, incoming, policy);
    if (d.fields.length) await this.writeFlat(q, id, d.after);
    // E-mails e telefones novos (o telefone conta igual com ou sem o nono dígito).
    const added: { emails: string[]; phones: string[]; tags: string[] } = { emails: [], phones: [], tags: [] };
    const hadEmails = (await q.query<{ email: string }>('select lower(email) as email from contact_emails where contact_id = $1', [id])).rows.map((x) => x.email);
    for (const e of p.emails) {
      if (hadEmails.includes(e.toLowerCase()) || hadEmails.length + added.emails.length >= 10) continue;
      await q.query(`insert into contact_emails (tenant_id, contact_id, email, is_primary) values (app.tenant_id(), $1, $2, $3) on conflict do nothing`,
        [id, e, hadEmails.length + added.emails.length === 0]);
      added.emails.push(e);
    }
    const hadPhones = (await q.query<{ e164: string; is_primary: boolean }>('select e164, is_primary from contact_phones where contact_id = $1', [id])).rows;
    const known = new Set(hadPhones.flatMap((x) => phoneVariants(x.e164)));
    const noPrimary = !hadPhones.some((x) => x.is_primary);
    for (const ph of p.phones) {
      if (phoneVariants(ph).some((v) => known.has(v)) || hadPhones.length + added.phones.length >= 10) continue;
      await q.query(`insert into contact_phones (tenant_id, contact_id, e164, label, is_primary) values (app.tenant_id(), $1, $2, 'mobile', $3) on conflict do nothing`,
        [id, ph, noPrimary && added.phones.length === 0]);
      added.phones.push(ph);
      for (const v of phoneVariants(ph)) known.add(v);
    }
    const tagIds = await this.tagIds(q, rec.tags, [...(opts.tagIds ?? []), ...(opts.importTagId && opts.tagUpdated ? [opts.importTagId] : [])]);
    for (const t of tagIds) {
      const r = await q.query('insert into contact_tags (tenant_id, contact_id, tag_id) values (app.tenant_id(), $1, $2) on conflict do nothing', [id, t]);
      if (r.rowCount) added.tags.push(t);
    }
    if (!d.fields.length && !added.emails.length && !added.phones.length && !added.tags.length) {
      return { status: 'unchanged', id, errors: [...errors, { field: '(linha)', message: 'Já estava atualizado: nada mudou.' }] };
    }
    await q.query(
      `insert into import_changes (tenant_id, import_id, contact_id, row_number, action, before, after, fields, added)
       values (app.tenant_id(), $1, $2, $3, 'updated', $4, $5, $6, $7)`,
      [importId, id, rowNumber, JSON.stringify(d.before), JSON.stringify(d.after), d.fields, JSON.stringify(added)]);
    if (rec.source || rec.medium || rec.campaign) {
      await this.contacts.recordTouch(q, id, { source: rec.source ?? null, medium: rec.medium ?? null, campaign: rec.campaign ?? null, via: 'import' });
    }
    await q.query(
      `insert into timeline_entries (tenant_id, kind, actor_membership_id, contact_id, data)
       values (app.tenant_id(), 'contact.updated', $1, $2, $3)`,
      [actor.membershipId, id, JSON.stringify({ via: 'import', importId, found: via, fields: d.fields, added: { emails: added.emails.length, phones: added.phones.length, tags: added.tags.length } })]);
    return { status: 'updated', id, errors };
  }

  private async importOrganization(q: Q, actor: Actor, rec: Record<string, string>, opts: ImportOptions)
    : Promise<RowResult> {
    if (!rec.name) throw Problem.badRequest('Sem nome.', [{ field: 'name', message: 'O nome está vazio.' }]);
    const errors: FieldError[] = [];
    const defs = await fieldDefs(q, 'organization');
    const custom = applyCustomFields(defs, this.customFrom(rec), {}, { partial: true });
    errors.push(...custom.errors);
    const owner = await this.ownerFromEmail(q, rec.ownerEmail, opts.ownerId ?? actor.membershipId);
    if (owner.error) errors.push(owner.error);
    const dup = (await q.query<{ id: string }>(
      `select id from organizations where lower(name) = lower($1)
          or ($2::text is not null and regexp_replace(coalesce(tax_id, ''), '\\D', '', 'g') = $2)
        order by created_at limit 1`, [rec.name, rec.taxId && digits(rec.taxId).length >= 8 ? digits(rec.taxId) : null])).rows[0];
    if (dup && opts.duplicate === 'skip') return { status: 'skipped', id: dup.id, errors: [...errors, { field: 'name', message: 'Organização já cadastrada.' }] };
    const email = rec.email ? normalizeEmail(rec.email) : null;
    if (rec.email && !email) errors.push({ field: 'email', message: `E-mail inválido: ${rec.email}` });
    const phone = rec.phone ? normalizePhone(rec.phone) : null;
    if (rec.phone && !phone) errors.push({ field: 'phone', message: `Telefone inválido: ${rec.phone}` });
    const tagIds = await this.tagIds(q, rec.tags, opts.tagIds);
    const address = Object.fromEntries(Object.entries({ city: rec.city, state: rec.state }).filter(([, v]) => v)) as Record<string, string>;
    if (dup && opts.duplicate === 'update') {
      await q.query(
        `update organizations set legal_name = coalesce(legal_name, $2), tax_id = coalesce(tax_id, $3), email = coalesce(email, $4),
                phone = coalesce(phone, $5), industry = coalesce(industry, $6), custom = $7::jsonb || custom,
                address = case when address = '{}'::jsonb then $8::jsonb else address end
          where id = $1`,
        [dup.id, rec.legalName ?? null, rec.taxId ?? null, email, phone, rec.industry ?? null, JSON.stringify(custom.value), JSON.stringify(address)]);
      for (const t of tagIds) {
        await q.query('insert into organization_tags (tenant_id, organization_id, tag_id) values (app.tenant_id(), $1, $2) on conflict do nothing', [dup.id, t]);
      }
      return { status: 'updated', id: dup.id, errors };
    }
    const id = await this.orgs.createIn(q, actor, { ...reachOf(actor, 'contacts:edit'), scope: 'tenant' }, {
      name: rec.name, legalName: rec.legalName ?? null, taxId: rec.taxId && /^[0-9A-Za-z./-]{1,30}$/.test(rec.taxId) ? rec.taxId : null,
      website: rec.website ?? null, email, phone, industry: rec.industry ?? null, address, ownerId: owner.id, tagIds, custom: custom.value,
    });
    return { status: 'created', id, errors };
  }

  // ---- Importação de contatos: prévia, revisão e reversão -------------------------------------

  /**
   * Prévia antes de importar: quantos contatos novos, atualizados, ignorados,
   * em revisão (possível duplicidade) e com erro. Não grava nada.
   */
  async preview(actor: Actor, input: { fileId: string; mapping: Record<string, string>; options: ImportOptions & { tagName?: string | null } }) {
    reachOf(actor, 'contacts:import_export');
    const mode = importMode(input.options);
    return this.db.app(tenantCtx(actor), async (q) => {
      const f = await q.query<{ uploaded_by: string | null }>("select uploaded_by from files where id = $1 and purpose = 'import' and deleted_at is null", [input.fileId]);
      if (!f.rows[0] || f.rows[0].uploaded_by !== actor.membershipId) throw Problem.notFound('Arquivo não encontrado.');
      const rows = parseCsvText(decodeCsv(await this.files.readIn(q, input.fileId)));
      const headers = rows[0]!;
      const defs = await fieldDefs(q, 'contact');
      type P = Awaited<ReturnType<ImportExportService['parseContact']>>;
      const parsed: ({ row: number; p: P } | { row: number; error: string })[] = [];
      for (const [i, cells] of rows.slice(1).entries()) {
        const rec: Record<string, string> = {};
        headers.forEach((h, k) => { const t = input.mapping[h]; const v = (cells[k] ?? '').trim(); if (t && v) rec[t] = v; });
        try {
          parsed.push({ row: i + 2, p: await this.parseContact(q, rec, defs) });
        } catch (err) {
          parsed.push({ row: i + 2, error: err instanceof Problem ? [err.title, ...(err.errors ?? []).map((e) => e.message)].join(' ') : 'Linha inválida.' });
        }
      }
      // Busca em lote (rápida mesmo com milhares de linhas).
      const ok = parsed.filter((x): x is { row: number; p: P } => 'p' in x);
      const ids = [...new Set(ok.map((x) => x.p.id).filter((x): x is string => !!x))];
      const emails = [...new Set(ok.flatMap((x) => x.p.emails.map((e) => e.toLowerCase())))];
      const phones = [...new Set(ok.flatMap((x) => x.p.phones.flatMap((ph) => phoneVariants(ph))))];
      const idSet = new Set(ids.length ? (await q.query<{ id: string }>('select id from contacts where id = any($1::uuid[]) and anonymized_at is null', [ids])).rows.map((r) => r.id) : []);
      const byEmail = new Map<string, Set<string>>();
      if (emails.length) {
        for (const r of (await q.query<{ email: string; id: string }>(
          `select lower(e.email) as email, c.id from contact_emails e join contacts c on c.id = e.contact_id where lower(e.email) = any($1::text[]) and c.anonymized_at is null`, [emails])).rows) {
          (byEmail.get(r.email) ?? byEmail.set(r.email, new Set()).get(r.email)!).add(r.id);
        }
      }
      const byPhone = new Map<string, Set<string>>();
      if (phones.length) {
        for (const r of (await q.query<{ e164: string; id: string }>(
          `select p.e164, c.id from contact_phones p join contacts c on c.id = p.contact_id where p.e164 = any($1::text[]) and c.anonymized_at is null`, [phones])).rows) {
          (byPhone.get(r.e164) ?? byPhone.set(r.e164, new Set()).get(r.e164)!).add(r.id);
        }
      }
      const byName = new Map<string, Set<string>>();
      if (input.options.matchByName) {
        for (const r of (await q.query<{ id: string; first_name: string; last_name: string | null }>(
          `select c.id, c.first_name, c.last_name from contacts c where c.anonymized_at is null
             and not exists (select 1 from contact_emails e where e.contact_id = c.id)
             and not exists (select 1 from contact_phones p where p.contact_id = c.id)`)).rows) {
          const k = nameKey([r.first_name, r.last_name].filter(Boolean).join(' '));
          if (k) (byName.get(k) ?? byName.set(k, new Set()).get(k)!).add(r.id);
        }
      }
      // Linhas da própria planilha que viram o mesmo contato (repetidas) contam como atualização dele.
      const fresh = new Map<string, string>();
      const counts = { create: 0, update: 0, skip: 0, review: 0, error: 0, byName: 0, repeated: 0 };
      const samples: { row: number; kind: string; name: string; detail: string }[] = [];
      const sample = (row: number, kind: string, name: string, detail: string) => {
        if (samples.filter((x) => x.kind === kind).length < 8) samples.push({ row, kind, name, detail });
      };
      for (const x of parsed) {
        if ('error' in x) { counts.error++; sample(x.row, 'error', '', x.error); continue; }
        const p = x.p;
        const name = [p.first, p.last].filter(Boolean).join(' ');
        const keys = [...p.emails.map((e) => `e:${e.toLowerCase()}`), ...p.phones.flatMap((ph) => phoneVariants(ph).map((v) => `p:${v}`))];
        const nk = input.options.matchByName ? nameKey(name) : null;
        const seenId = keys.map((k) => fresh.get(k)).find(Boolean);
        const m = decideMatch({
          byId: p.id && idSet.has(p.id) ? p.id : null,
          byEmail: [...new Set(p.emails.flatMap((e) => [...(byEmail.get(e.toLowerCase()) ?? [])]))],
          byPhone: [...new Set(p.phones.flatMap((ph) => phoneVariants(ph).flatMap((v) => [...(byPhone.get(v) ?? [])])))],
          byName: input.options.matchByName ? (nk ? [...(byName.get(nk) ?? [])] : []) : null,
        });
        let plan = planRow(mode, m);
        if (plan === 'create' && seenId) { plan = 'update'; counts.repeated++; }
        if (plan === 'create' && !p.first) { counts.error++; sample(x.row, 'error', name, 'Contato novo sem nome.'); continue; }
        if (plan === 'create') {
          const tmp = `novo:${x.row}`;
          for (const k of keys) fresh.set(k, tmp);
        }
        if (m.kind === 'match' && m.via === 'name' && plan === 'update') counts.byName++;
        counts[plan]++;
        sample(x.row, plan, name, m.kind === 'ambiguous' ? m.reason : m.kind === 'match' ? `achado por ${{ id: 'ID', email: 'e-mail', phone: 'telefone', name: 'nome completo' }[m.via]}` : '');
      }
      const tagName = input.options.tagName?.trim() || null;
      const tagExists = tagName ? !!(await q.query('select 1 from tags where lower(name) = lower($1)', [tagName])).rowCount : false;
      return { total: parsed.length, mode, counts, samples, tagName, tagExists };
    });
  }

  /** Linhas em revisão, com os contatos candidatos. */
  async reviewRows(actor: Actor, id: string) {
    reachOf(actor, 'contacts:import_export');
    return this.db.app(tenantCtx(actor), async (q) => {
      if (!(await this.detailIn(q, id))) throw Problem.notFound('Importação não encontrada.');
      const rows = (await q.query<{ row: number; data: { record: Record<string, string>; candidates: string[]; reason: string } }>(
        `select row_number as "row", data from import_rows where import_id = $1 and status = 'review' order by row_number limit 500`, [id])).rows;
      const ids = [...new Set(rows.flatMap((r) => r.data?.candidates ?? []))];
      const info = new Map((await q.query<{ id: string }>(
        `select c.id, btrim(c.first_name || coalesce(' ' || c.last_name, '')) as name,
                coalesce((select array_agg(e.email order by e.is_primary desc) from contact_emails e where e.contact_id = c.id), '{}') as emails,
                coalesce((select array_agg(p.e164 order by p.is_primary desc) from contact_phones p where p.contact_id = c.id), '{}') as phones,
                (select count(*)::int from deals d where d.contact_id = c.id) as deals, c.created_at as "createdAt"
           from contacts c where c.id = any($1::uuid[])`, [ids])).rows.map((c) => [c.id, c]));
      return rows.map((r) => ({ row: r.row, reason: r.data?.reason ?? '', record: r.data?.record ?? {}, candidates: (r.data?.candidates ?? []).map((c) => info.get(c)).filter(Boolean) }));
    });
  }

  /** Decide uma linha em revisão: atualizar um dos candidatos, criar novo ou ignorar. */
  async resolveReview(actor: Actor, id: string, row: number, b: { action: 'update' | 'create' | 'skip'; contactId?: string | null }) {
    reachOf(actor, 'contacts:import_export');
    return this.db.app(tenantCtx(actor), async (q) => {
      const imp = (await q.query<{ options: ImportOptions; reverted_at: Date | null; status: string }>(
        "select options, reverted_at, status from imports where id = $1 and entity = 'contacts' for update", [id])).rows[0];
      if (!imp) throw Problem.notFound('Importação não encontrada.');
      if (imp.reverted_at) throw Problem.conflict('Esta importação foi revertida.');
      const r = (await q.query<{ data: { record: Record<string, string>; candidates: string[] } }>(
        "select data from import_rows where import_id = $1 and row_number = $2 and status = 'review' for update", [id, row])).rows[0];
      if (!r) throw Problem.conflict('Esta linha já foi decidida.');
      let result: RowResult = { status: 'skipped', errors: [{ field: '(linha)', message: 'Ignorada na revisão.' }] };
      if (b.action !== 'skip') {
        const p = await this.parseContact(q, r.data.record);
        if (b.action === 'update') {
          if (!b.contactId || !r.data.candidates.includes(b.contactId)) throw Problem.badRequest('Escolha um dos contatos sugeridos.', [{ field: 'contactId', message: 'Escolha um dos contatos sugeridos.' }]);
          result = await this.updateContact(q, actor, r.data.record, p, imp.options, id, row, b.contactId, 'revisão');
        } else {
          result = await this.createContact(q, actor, r.data.record, p, imp.options, id, row);
        }
      }
      await q.query(
        `update import_rows set status = 'resolved', record_id = $3, errors = $4 where import_id = $1 and row_number = $2`,
        [id, row, result.id ?? null, JSON.stringify(result.errors ?? [])]);
      const col = result.status === 'created' ? 'created_count' : result.status === 'updated' ? 'updated_count' : result.status === 'unchanged' ? 'unchanged_count' : 'skipped_count';
      await q.query(`update imports set ${col} = ${col} + 1 where id = $1`, [id]);
      return { status: result.status, contactId: result.id ?? null };
    });
  }

  /** Resumo do que a reversão vai fazer. */
  async revertSummary(actor: Actor, id: string) {
    reachOf(actor, 'contacts:import_export');
    return this.db.app(tenantCtx(actor), async (q) => {
      const imp = await this.detailIn(q, id);
      if (!imp) throw Problem.notFound('Importação não encontrada.');
      const c = (await q.query<{ created: number; updated: number }>(
        `select count(distinct contact_id) filter (where action = 'created' and exists (select 1 from contacts x where x.id = ic.contact_id))::int as created,
                count(distinct contact_id) filter (where action = 'updated' and not exists (select 1 from import_changes y where y.import_id = ic.import_id and y.contact_id = ic.contact_id and y.action = 'created'))::int as updated
           from import_changes ic where import_id = $1`, [id])).rows[0]!;
      return {
        import: imp, created: c.created, updated: c.updated,
        untouched: Number(imp.skippedCount) + Number(imp.unchangedCount), errors: Number(imp.errorCount),
        canRevert: imp.entity === 'contacts' && !imp.revertedAt && !['pending', 'processing'].includes(imp.status as string),
      };
    });
  }

  /**
   * Reverte a importação inteira numa transação: contatos criados vão para a
   * lixeira; os atualizados voltam aos valores anteriores e perdem só o que a
   * importação acrescentou. O que mudou depois da importação (à mão ou por
   * outra integração) não é sobrescrito: fica como conflito para revisar.
   */
  async revert(actor: Actor, id: string) {
    reachOf(actor, 'contacts:import_export');
    return this.db.app(tenantCtx(actor), async (q) => {
      await q.query("select pg_advisory_xact_lock(hashtext('import-contacts:' || app.tenant_id()::text))");
      const imp = (await q.query<{ entity: string; status: string; reverted_at: Date | null; tag_name: string | null }>(
        'select entity, status, reverted_at, tag_name from imports where id = $1 for update', [id])).rows[0];
      if (!imp) throw Problem.notFound('Importação não encontrada.');
      if (imp.entity !== 'contacts') throw Problem.badRequest('Só importações de contatos podem ser revertidas.');
      if (imp.reverted_at) throw Problem.conflict('Esta importação já foi revertida.');
      if (['pending', 'processing'].includes(imp.status)) throw Problem.conflict('A importação ainda está em andamento. Cancele ou espere terminar.');
      const running = await q.query("select 1 from imports where entity = 'contacts' and status in ('pending', 'processing') limit 1");
      if (running.rowCount) throw Problem.conflict('Há outra importação de contatos em andamento. Espere terminar para reverter.');
      const changes = (await q.query<{ id: string; contact_id: string; action: 'created' | 'updated'; before: Flat; after: Flat; fields: string[]; added: { emails?: string[]; phones?: string[]; tags?: string[] }; changed_at: Date }>(
        'select id, contact_id, action, before, after, fields, added, changed_at from import_changes where import_id = $1 order by changed_at desc, row_number desc nulls last', [id])).rows;
      const createdIds = new Set(changes.filter((c) => c.action === 'created').map((c) => c.contact_id));
      const lastChange = new Map<string, number>();
      for (const c of changes) lastChange.set(c.contact_id, Math.max(lastChange.get(c.contact_id) ?? 0, c.changed_at.getTime()));
      const report = { removed: 0, restored: 0, conflicts: 0, untouched: 0, errors: 0, deletionId: null as string | null };
      const del = (await q.query<{ id: string }>(
        `insert into contact_deletions (tenant_id, kind, tag_name, import_id, created_by) values (app.tenant_id(), 'revert', $1, $2, $3) returning id`,
        [imp.tag_name, id, actor.membershipId])).rows[0]!.id;
      report.deletionId = del;
      const toTrash: string[] = [];
      for (const ch of changes) {
        const cur = (await q.query<{ updated_at: Date; deals: number; convs: number }>(
          `select c.updated_at, (select count(*)::int from deals d where d.contact_id = c.id) as deals,
                  (select count(*)::int from conversations v where v.contact_id = c.id) as convs
             from contacts c where c.id = $1`, [ch.contact_id])).rows[0];
        if (!cur) {
          // Já foi excluído (ou está na lixeira): nada a fazer.
          await q.query("update import_changes set revert_status = 'skipped' where id = $1", [ch.id]);
          report.untouched++;
          continue;
        }
        const touchedAfter = cur.updated_at.getTime() > (lastChange.get(ch.contact_id) ?? 0) + 1000;
        if (ch.action === 'created') {
          if (touchedAfter || cur.deals > 0 || cur.convs > 0) {
            const why = [touchedAfter ? 'o cadastro mudou depois da importação' : null, cur.deals ? `tem ${cur.deals} negócio(s)` : null, cur.convs ? 'tem conversa' : null].filter(Boolean).join(', ');
            await q.query("update import_changes set revert_status = 'conflict', conflict = $2 where id = $1",
              [ch.id, JSON.stringify({ kind: 'created', reason: `Contato criado pela importação, mas ${why}.` })]);
            report.conflicts++;
          } else {
            toTrash.push(ch.contact_id);
            await q.query("update import_changes set revert_status = 'reverted' where id = $1", [ch.id]);
          }
          continue;
        }
        if (createdIds.has(ch.contact_id)) {
          // Linha repetida de um contato criado nesta mesma importação: resolvido junto com a criação.
          await q.query("update import_changes set revert_status = 'skipped' where id = $1", [ch.id]);
          continue;
        }
        const now = await this.contactFlat(q, ch.contact_id);
        const restore: Flat = {};
        const conflicts: { field: string; before: unknown; after: unknown; current: unknown }[] = [];
        for (const f of ch.fields) {
          if (sameValue(now[f], ch.after[f])) restore[f] = ch.before[f] ?? null;
          else conflicts.push({ field: f, before: ch.before[f] ?? null, after: ch.after[f] ?? null, current: now[f] ?? null });
        }
        // Aniversário volta inteiro ou fica inteiro (dia, mês e ano andam juntos).
        if (conflicts.some((c) => c.field.startsWith('birth_'))) {
          for (const k of ['birth_day', 'birth_month', 'birth_year']) {
            if (k in restore) { conflicts.push({ field: k, before: ch.before[k] ?? null, after: ch.after[k] ?? null, current: now[k] ?? null }); delete restore[k]; }
          }
        }
        await this.writeFlat(q, ch.contact_id, restore);
        const a = ch.added ?? {};
        if (a.emails?.length) await q.query('delete from contact_emails where contact_id = $1 and email = any($2::text[])', [ch.contact_id, a.emails]);
        if (a.phones?.length) await q.query('delete from contact_phones where contact_id = $1 and e164 = any($2::text[])', [ch.contact_id, a.phones]);
        if (a.tags?.length) await q.query('delete from contact_tags where contact_id = $1 and tag_id = any($2::uuid[])', [ch.contact_id, a.tags]);
        if (conflicts.length) {
          await q.query("update import_changes set revert_status = 'conflict', conflict = $2 where id = $1",
            [ch.id, JSON.stringify({ kind: 'updated', reason: 'O contato mudou depois da importação.', fields: conflicts })]);
          report.conflicts++;
        } else {
          await q.query("update import_changes set revert_status = 'reverted' where id = $1", [ch.id]);
          report.restored++;
        }
        await q.query(
          `insert into timeline_entries (tenant_id, kind, actor_membership_id, contact_id, data) values (app.tenant_id(), 'contact.updated', $1, $2, $3)`,
          [actor.membershipId, ch.contact_id, JSON.stringify({ via: 'import_revert', importId: id, fields: Object.keys(restore) })]);
      }
      report.removed = await trashContacts(q, [...new Set(toTrash)], del);
      await q.query('update contact_deletions set contact_count = $2 where id = $1', [del, report.removed]);
      const counts = (await q.query<{ untouched: number; errors: number }>(
        `select (skipped_count + unchanged_count)::int as untouched, error_count::int as errors from imports where id = $1`, [id])).rows[0]!;
      report.untouched += counts.untouched;
      report.errors = counts.errors;
      // Linhas que ainda esperavam revisão deixam de valer.
      await q.query("update import_rows set status = 'skipped', errors = errors || '[{\"field\":\"(linha)\",\"message\":\"Importação revertida.\"}]'::jsonb where import_id = $1 and status = 'review'", [id]);
      await q.query('update imports set reverted_at = now(), reverted_by = $2, revert_report = $3 where id = $1', [id, actor.membershipId, JSON.stringify(report)]);
      await audit(q, actor, 'import.reverted', 'import', id, report);
      return { ...report, import: await this.detailIn(q, id) };
    });
  }

  /** Conflitos da reversão: valores de agora e de antes, para decidir um por um. */
  async revertConflicts(actor: Actor, id: string) {
    reachOf(actor, 'contacts:import_export');
    return this.db.app(tenantCtx(actor), async (q) => (await q.query(
      `select ic.id, ic.contact_id as "contactId", ic.action, ic.conflict, ic.row_number as "row",
              btrim(c.first_name || coalesce(' ' || c.last_name, '')) as name
         from import_changes ic join contacts c on c.id = ic.contact_id
        where ic.import_id = $1 and ic.revert_status = 'conflict' order by ic.row_number nulls last limit 1000`, [id])).rows);
  }

  /** Decide um conflito: aplicar a reversão mesmo assim ("restore") ou manter como está ("keep"). */
  async resolveConflict(actor: Actor, id: string, changeId: string, action: 'restore' | 'keep') {
    reachOf(actor, 'contacts:import_export');
    return this.db.app(tenantCtx(actor), async (q) => {
      const imp = (await q.query<{ revert_report: { deletionId?: string } | null }>('select revert_report from imports where id = $1 for update', [id])).rows[0];
      if (!imp) throw Problem.notFound('Importação não encontrada.');
      const ch = (await q.query<{ contact_id: string; action: string; conflict: { fields?: { field: string; before: unknown }[] } }>(
        "select contact_id, action, conflict from import_changes where id = $1 and import_id = $2 and revert_status = 'conflict' for update", [changeId, id])).rows[0];
      if (!ch) throw Problem.conflict('Este conflito já foi decidido.');
      if (action === 'restore') {
        if (ch.action === 'created') {
          let del = imp.revert_report?.deletionId;
          if (!del) {
            del = (await q.query<{ id: string }>(`insert into contact_deletions (tenant_id, kind, import_id, created_by) values (app.tenant_id(), 'revert', $1, $2) returning id`, [id, actor.membershipId])).rows[0]!.id;
          }
          const n = await trashContacts(q, [ch.contact_id], del);
          await q.query('update contact_deletions set contact_count = contact_count + $2 where id = $1', [del, n]);
        } else {
          const values: Flat = {};
          for (const f of ch.conflict.fields ?? []) values[f.field] = f.before ?? null;
          await this.writeFlat(q, ch.contact_id, values);
          await q.query(
            `insert into timeline_entries (tenant_id, kind, actor_membership_id, contact_id, data) values (app.tenant_id(), 'contact.updated', $1, $2, $3)`,
            [actor.membershipId, ch.contact_id, JSON.stringify({ via: 'import_revert', importId: id, fields: Object.keys(values) })]);
        }
      }
      await q.query('update import_changes set revert_status = $2 where id = $1', [changeId, action === 'restore' ? 'reverted' : 'kept']);
      await audit(q, actor, 'import.conflict_resolved', 'import', id, { changeId, action });
      return { ok: true };
    });
  }

  // ---- Exportação ------------------------------------------------------------------------

  private csv(header: string[], rows: unknown[][]): Buffer {
    // Ponto e vírgula e BOM: o Excel em português abre direto, com acentos.
    const body = stringify([header, ...rows], { delimiter: ';', record_delimiter: '\r\n' });
    return Buffer.concat([Buffer.from('﻿'), Buffer.from(body)]);
  }

  async exportContacts(actor: Actor, filters: { ownerId?: string; tagId?: string; organizationId?: string }): Promise<{ data: Buffer; rows: number }> {
    reachOf(actor, 'contacts:import_export');
    const r = reachOf(actor, 'contacts:view');
    return this.db.app(tenantCtx(actor), async (q) => {
      const p = new Params();
      const where = [reachSql(p, 'c', r, contactOwnExtra), 'c.anonymized_at is null'];
      if (filters.ownerId) where.push(`c.owner_membership_id = ${p.add(filters.ownerId)}`);
      if (filters.tagId) where.push(`exists (select 1 from contact_tags ct where ct.contact_id = c.id and ct.tag_id = ${p.add(filters.tagId)})`);
      if (filters.organizationId) where.push(`c.organization_id = ${p.add(filters.organizationId)}`);
      const defs = (await fieldDefs(q, 'contact')).filter((d) => !d.archived);
      const rows = await q.query<Record<string, unknown>>(
        `select c.id, c.first_name, c.last_name, c.job_title, c.tax_id,
                case when c.birth_day is null then null
                     else lpad(c.birth_day::text, 2, '0') || '/' || lpad(c.birth_month::text, 2, '0') || coalesce('/' || c.birth_year, '') end as birthday,
                (select o.name from organizations o where o.id = c.organization_id) as organization,
                (select string_agg(e.email, ', ' order by e.is_primary desc) from contact_emails e where e.contact_id = c.id) as emails,
                (select string_agg(p.e164, ', ' order by p.is_primary desc) from contact_phones p where p.contact_id = c.id) as phones,
                (select string_agg(t.name, ', ' order by lower(t.name)) from contact_tags ct join tags t on t.id = ct.tag_id where ct.contact_id = c.id) as tags,
                (select u.email from memberships m join users u on u.id = m.user_id where m.id = c.owner_membership_id) as owner,
                c.address->>'city' as city, c.address->>'state' as state, c.custom, c.created_at
           from contacts c where ${where.join(' and ')} order by c.created_at, c.id`, p.values);
      const header = ['ID', 'Nome', 'Sobrenome', 'Cargo', 'Documento', 'Aniversário', 'Organização', 'E-mails', 'Telefones', 'Etiquetas',
        'Responsável', 'Cidade', 'Estado', 'Criado em', ...defs.map((d) => d.label)];
      const data = this.csv(header, rows.rows.map((x) => [
        x.id, x.first_name, x.last_name, x.job_title, x.tax_id, x.birthday, x.organization, x.emails, x.phones, x.tags, x.owner, x.city,
        x.state, (x.created_at as Date).toISOString(),
        ...defs.map((d) => { const v = (x.custom as Record<string, unknown>)[d.key]; return Array.isArray(v) ? v.join(', ') : v ?? ''; }),
      ]));
      await q.query(`insert into exports (tenant_id, entity, filters, row_count, created_by) values (app.tenant_id(), 'contacts', $1, $2, $3)`,
        [JSON.stringify(filters), rows.rowCount, actor.membershipId]);
      await audit(q, actor, 'export.contacts', null, null, { rows: rows.rowCount, filters });
      return { data, rows: rows.rowCount ?? 0 };
    });
  }

  async exportOrganizations(actor: Actor): Promise<{ data: Buffer; rows: number }> {
    reachOf(actor, 'contacts:import_export');
    const r = reachOf(actor, 'contacts:view');
    return this.db.app(tenantCtx(actor), async (q) => {
      const p = new Params();
      const defs = (await fieldDefs(q, 'organization')).filter((d) => !d.archived);
      const rows = await q.query<Record<string, unknown>>(
        `select o.id, o.name, o.legal_name, o.tax_id, o.website, o.email, o.phone, o.industry, o.address->>'city' as city,
                o.address->>'state' as state, o.custom, o.created_at,
                (select string_agg(t.name, ', ' order by lower(t.name)) from organization_tags ot join tags t on t.id = ot.tag_id where ot.organization_id = o.id) as tags,
                (select u.email from memberships m join users u on u.id = m.user_id where m.id = o.owner_membership_id) as owner
           from organizations o where ${reachSql(p, 'o', r, orgOwnExtra)} order by o.created_at, o.id`, p.values);
      const header = ['ID', 'Nome', 'Razão social', 'CNPJ', 'Site', 'E-mail', 'Telefone', 'Segmento', 'Cidade', 'Estado', 'Etiquetas', 'Responsável',
        'Criado em', ...defs.map((d) => d.label)];
      const data = this.csv(header, rows.rows.map((x) => [
        x.id, x.name, x.legal_name, x.tax_id, x.website, x.email, x.phone, x.industry, x.city, x.state, x.tags, x.owner,
        (x.created_at as Date).toISOString(),
        ...defs.map((d) => { const v = (x.custom as Record<string, unknown>)[d.key]; return Array.isArray(v) ? v.join(', ') : v ?? ''; }),
      ]));
      await q.query(`insert into exports (tenant_id, entity, row_count, created_by) values (app.tenant_id(), 'organizations', $1, $2)`, [rows.rowCount, actor.membershipId]);
      await audit(q, actor, 'export.organizations', null, null, { rows: rows.rowCount });
      return { data, rows: rows.rowCount ?? 0 };
    });
  }

  /** Exporta negócios. Funil fora do acesso não entra, nem pedido pelo filtro. */
  async exportDeals(actor: Actor, filters: { pipelineId?: string; status?: string }): Promise<{ data: Buffer; rows: number }> {
    reachOf(actor, 'deals:export');
    const r = reachOf(actor, 'deals:view');
    return this.db.app(tenantCtx(actor), async (q) => {
      const p = new Params();
      const where = [reachSql(p, 'd', r, dealOwnExtra),
        `exists (select 1 from pipelines pl where pl.id = d.pipeline_id and ${pipelineAccessSql(p, actor, 'pl')})`];
      if (filters.pipelineId) where.push(`d.pipeline_id = ${p.add(filters.pipelineId)}`);
      if (filters.status && filters.status !== 'all') where.push(`d.status = ${p.add(filters.status)}`);
      const defs = (await fieldDefs(q, 'deal')).filter((d) => !d.archived);
      const rows = await q.query<Record<string, unknown>>(
        `select d.id, d.title, (d.value_cents / 100.0)::numeric(14,2)::text as value, d.currency, d.status,
                pl.name as pipeline, s.name as stage, d.expected_close_date::text as close_date, d.closed_at,
                (select r.name from outcome_reasons r where r.id = d.outcome_reason_id) as reason,
                (select c.name from contacts c where c.id = d.contact_id) as contact,
                (select o.name from organizations o where o.id = d.organization_id) as organization,
                (select u.email from memberships m join users u on u.id = m.user_id where m.id = d.owner_membership_id) as owner,
                d.custom, d.created_at
           from deals d join pipelines pl on pl.id = d.pipeline_id join pipeline_stages s on s.id = d.stage_id
          where ${where.join(' and ')} order by d.created_at, d.id`, p.values);
      const header = ['ID', 'Título', 'Valor', 'Moeda', 'Situação', 'Funil', 'Etapa', 'Previsão', 'Fechado em', 'Motivo', 'Contato', 'Organização',
        'Responsável', 'Criado em', ...defs.map((d) => d.label)];
      const status: Record<string, string> = { open: 'Em andamento', won: 'Ganho', lost: 'Perdido' };
      const data = this.csv(header, rows.rows.map((x) => [
        x.id, x.title, String(x.value).replace('.', ','), x.currency, status[String(x.status)], x.pipeline, x.stage, x.close_date,
        x.closed_at ? (x.closed_at as Date).toISOString() : '', x.reason, x.contact, x.organization, x.owner, (x.created_at as Date).toISOString(),
        ...defs.map((d) => { const v = (x.custom as Record<string, unknown>)[d.key]; return Array.isArray(v) ? v.join(', ') : v ?? ''; }),
      ]));
      await q.query(`insert into exports (tenant_id, entity, filters, row_count, created_by) values (app.tenant_id(), 'deals', $1, $2, $3)`,
        [JSON.stringify(filters), rows.rowCount, actor.membershipId]);
      await audit(q, actor, 'export.deals', null, null, { rows: rows.rowCount, filters });
      return { data, rows: rows.rowCount ?? 0 };
    });
  }
}

/** Situação do negócio em português ou inglês (Pipedrive: open, won, lost, deleted). */
function normStatus(raw: string | undefined): 'open' | 'won' | 'lost' | 'deleted' | null {
  const v = norm(raw ?? '');
  if (!v) return 'open';
  if (/^(open|aberto|em aberto|andamento|em andamento|ativo)$/.test(v)) return 'open';
  if (/^(won|ganho|ganha|vendido|fechado ganho|convertido)$/.test(v)) return 'won';
  if (/^(lost|perdido|perdida|fechado perdido)$/.test(v)) return 'lost';
  if (/^(deleted|excluido|apagado)$/.test(v)) return 'deleted';
  return null;
}
