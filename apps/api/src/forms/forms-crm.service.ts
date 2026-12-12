import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { ActivitiesService } from '../crm/activities.service.js';
import { ContactsService, type Touch } from '../crm/contacts.service.js';
import { DealsService } from '../crm/deals.service.js';
import { customFor } from '../crm/fields.js';
import { timeline } from '../crm/sql.js';
import { actorForMembership } from '../crm/system-actor.js';
import { normalizeEmail, normalizePhone } from '../domain/contact-data.js';
import { phoneVariants } from '../domain/whatsapp.js';
import { Db, type Q } from '../infra/db.js';
import { readCrm, responseNote, type CrmConfig } from './crm-config.js';
import * as EngineModule from './engine/engine.js';
import { STATES } from './engine/br.js';
import { FormsCalendlyService, type CalendlyBooking } from './forms-calendly.service.js';
import { FormsPublicService, type FormEvents } from './forms-public.service.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

const Engine: any = EngineModule;

/** Evento da resposta → gatilho de automação (linha do tempo do contato e do negócio). */
const TIMELINE: Record<string, string> = {
  'lead.created': 'form.lead_created', 'lead.updated': 'form.answered', 'lead.qualified': 'form.qualified',
  'meeting.scheduled': 'form.scheduled', 'lead.abandoned': 'form.abandoned',
};

type Sync = {
  ownerId?: string; tags?: string[]; classTag?: string | null; leadTimeline?: boolean;
  movedQualified?: boolean; movedNotQualified?: boolean; movedScheduled?: boolean; meetingEvent?: string;
};

type Ctx = {
  form: { id: string; name: string; crm: any; cfg: any; created_by: string | null; rr_cursor: number };
  row: any; crm: CrmConfig; ev: any;
};

/**
 * Destino no CRM dos formulários: cada resposta é um contato e um negócio, criados quando
 * a pessoa vira lead e atualizados a cada pergunta (nota, campos, etiquetas, etapa).
 * As respostas de uma mesma pessoa passam uma de cada vez, então nada se duplica.
 */
@Injectable()
export class FormsCrmService implements OnModuleInit {
  private readonly log = new Logger('formularios-crm');
  private readonly queue = new Map<string, Promise<unknown>>();
  private readonly lastPoll = new Map<string, number>();

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(FormsPublicService) private readonly pub: FormsPublicService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(DealsService) private readonly deals: DealsService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
    @Inject(FormsCalendlyService) private readonly calendly: FormsCalendlyService,
  ) {}

  onModuleInit() {
    this.pub.onEvents((e) => this.sync(e));
  }

  private async serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queue.get(key) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(fn);
    this.queue.set(key, run);
    try {
      return await run;
    } finally {
      if (this.queue.get(key) === run) this.queue.delete(key);
    }
  }

  /** Quem age no CRM pelo formulário: quem o criou; se saiu da empresa, o primeiro responsável escolhido. */
  private async actor(q: Q, tenantId: string, form: { created_by: string | null }, crm: CrmConfig): Promise<Actor | null> {
    for (const m of [form.created_by, ...crm.owner.membershipIds]) {
      if (!m) continue;
      const a = await actorForMembership(q, tenantId, m);
      if (a) return a;
    }
    return null;
  }

  /** Atualiza o CRM com a resposta (e os eventos que acabaram de acontecer). */
  async sync(e: FormEvents) {
    await this.serial(e.responseId, () => this.run(e));
  }

  private async run(e: FormEvents) {
    const ctx = { tenantId: e.tenantId, userId: null };
    const base = await this.db.app(ctx, async (q) => {
      const form = (await q.query<any>(
        'select id, name, crm, coalesce(published, config) as cfg, created_by, rr_cursor from qual_forms where id = $1', [e.formId])).rows[0];
      if (!form) return null;
      const crm = readCrm(form.crm);
      const actor = await this.actor(q, e.tenantId, form, crm);
      return { form, crm, actor };
    });
    if (!base) return;
    if (!base.actor) {
      this.log.warn(`formulário ${e.formId}: ninguém ativo para cadastrar no CRM (quem criou saiu e não há responsável)`);
      return;
    }
    const actor = base.actor;
    const out = await this.db.app({ tenantId: e.tenantId, userId: actor.userId }, (q) => this.apply(q, actor, base.form, base.crm, e));
    if (!out) return;
    await this.moveStage(actor, e, out).catch((err) => this.log.warn(`formulário ${e.formId}: etapa do negócio: ${err instanceof Error ? err.message : String(err)}`));
    if (e.events.includes('meeting.scheduled')) {
      await this.meetingFromForm(actor, e, out).catch((err) => this.log.warn(`formulário ${e.formId}: reunião do Calendly: ${err instanceof Error ? err.message : String(err)}`));
    }
  }

  /** Contato, negócio, etiquetas, campos, nota e linha do tempo, numa transação. */
  private async apply(q: Q, actor: Actor, form: any, crm: CrmConfig, e: FormEvents) {
    const row = (await q.query<any>('select * from qual_form_responses where id = $1 for update', [e.responseId])).rows[0];
    if (!row || !row.is_lead || !crm.createContact) return null;
    const cfg = form.cfg;
    const ev = Engine.evaluate(cfg, row.answers ?? {});
    const sync: Sync = { ...(row.crm_sync ?? {}) };
    const c = ev.contact;
    const email = c.email ? normalizeEmail(c.email) : null;
    const phone = c.phone_e164 ? normalizePhone(c.phone_e164) : null;
    const tenantReach = { scope: 'tenant' as const, me: actor.membershipId!, teams: actor.teamIds };

    // Responsável: escolhido uma vez por resposta (fixo ou rodízio).
    if (!sync.ownerId || !(await this.activeMember(q, sync.ownerId))) sync.ownerId = await this.pickOwner(q, form, crm, actor);
    const ownerId = sync.ownerId;

    // Contato: o desta resposta; senão, o mesmo WhatsApp (E.164) ou e-mail; senão, um novo.
    let contactId: string | null = row.contact_id && (await q.query('select 1 from contacts where id = $1', [row.contact_id])).rowCount ? row.contact_id : null;
    let created = false;
    const touch: Touch & { via: 'form' } = { ...this.touchOf(row.tracking ?? {}), via: 'form' };
    if (!contactId) {
      const dup = await this.contacts.findDuplicates(q, tenantReach, email ? [email] : [], phone ? [phone] : []);
      const best = dup.find((d) => d.matchedBy.includes('phone')) ?? dup[0];
      if (best) {
        contactId = best.id;
        await this.contacts.recordTouch(q, contactId, touch);
      } else {
        const [first, ...rest] = String(c.name || '').trim().split(/\s+/);
        contactId = await this.contacts.createIn(q, actor, tenantReach, {
          firstName: first || email?.split('@')[0] || phone || 'Lead', lastName: rest.join(' ') || null,
          emails: email ? [{ email, isPrimary: true }] : [], phones: phone ? [{ number: phone, isPrimary: true }] : [], ownerId,
        }, { allowDuplicate: true, touch });
        created = true;
      }
    }
    if (!created) {
      if (email) await this.addEmail(q, contactId, email);
      if (phone) {
          // Mesmo número com ou sem o nono dígito: não repete.
          await q.query(`insert into contact_phones (tenant_id, contact_id, e164) select app.tenant_id(), $1, $2
                          where not exists (select 1 from contact_phones where contact_id = $1 and e164 = any($3::text[])) on conflict do nothing`,
            [contactId, phone, phoneVariants(phone)]);
        }
      // Nome informado no formulário entra só se o cadastro estiver sem nome de verdade (o nome do WhatsApp não passa por cima dele).
      if (c.name) {
        const cur = (await q.query<{ first_name: string }>('select first_name from contacts where id = $1', [contactId])).rows[0];
        if (cur && (!cur.first_name || /^[+\d\s()-]+$/.test(cur.first_name) || cur.first_name === email?.split('@')[0] || cur.first_name === 'Lead')) {
          const [first, ...rest] = String(c.name).trim().split(/\s+/);
          await q.query('update contacts set first_name = $2, last_name = $3 where id = $1', [contactId, first, rest.join(' ') || null]);
        }
      }
    }

    // Negócio: o desta resposta; senão, o em andamento do contato no funil; senão, um novo.
    let dealId: string | null = null;
    if (crm.pipelineId) {
      dealId = row.deal_id && (await q.query('select 1 from deals where id = $1', [row.deal_id])).rowCount ? row.deal_id : null;
      if (!dealId && crm.reuseOpenDeal) {
        dealId = (await q.query<{ id: string }>(
          `select d.id from deals d join pipeline_stages s on s.id = d.stage_id
            where d.contact_id = $1 and d.pipeline_id = $2 and s.kind = 'open' order by d.updated_at desc limit 1`, [contactId, crm.pipelineId])).rows[0]?.id ?? null;
      }
      if (!dealId) {
        const name = c.name || email || phone || 'Lead';
        const title = (crm.dealTitle?.replace(/\{\{\s*nome\s*\}\}/gi, name).trim() || `${form.name} – ${name}`).slice(0, 200);
        const stage = crm.stageId && (await q.query(`select 1 from pipeline_stages where id = $1 and pipeline_id = $2 and kind = 'open'`, [crm.stageId, crm.pipelineId])).rowCount ? crm.stageId ?? undefined : undefined;
        dealId = await this.deals.createIn(q, actor, tenantReach, { pipelineId: crm.pipelineId, stageId: stage, title, contactId, ownerId });
        await this.contacts.recordTouch(q, contactId!, touch, { dealId });
      }
    }

    // Etiquetas por regra, no contato e no negócio (cada uma posta uma vez: tirar à mão não volta).
    const want = new Set<string>(crm.tags.lead);
    const finalQualified = row.is_qualified && (row.status === 'completed' || !!row.qualified_at);
    if (finalQualified) crm.tags.qualified.forEach((t) => want.add(t));
    if (row.status === 'completed' && !row.is_qualified) crm.tags.notQualified.forEach((t) => want.add(t));
    if (row.scheduled_at) crm.tags.scheduled.forEach((t) => want.add(t));
    if (row.abandoned_at && row.status !== 'completed') crm.tags.abandoned.forEach((t) => want.add(t));
    // Faixa: troca a etiqueta quando a faixa muda (só a que o formulário pôs).
    const classTags = row.classification ? crm.tags.classes[row.classification] ?? [] : [];
    const prevClass = sync.classTag ? sync.classTag.split(',') : [];
    const nextClass = classTags.join(',');
    const done = new Set(sync.tags ?? []);
    if (sync.classTag !== undefined && sync.classTag !== nextClass) {
      for (const t of prevClass.filter((x) => x && !classTags.includes(x))) {
        await q.query('delete from contact_tags where contact_id = $1 and tag_id = $2', [contactId, t]);
        if (dealId) await q.query('delete from deal_tags where deal_id = $1 and tag_id = $2', [dealId, t]);
        done.delete(t);
      }
    }
    sync.classTag = nextClass;
    if (crm.tags.utmContent && row.tracking?.utm_content) {
      const name = String(row.tracking.utm_content).trim().slice(0, 60);
      if (name) {
        const id = (await q.query<{ id: string }>('select id from tags where lower(name) = lower($1) limit 1', [name])).rows[0]?.id
          ?? (await q.query<{ id: string }>(`insert into tags (tenant_id, name) values (app.tenant_id(), $1) on conflict do nothing returning id`, [name])).rows[0]?.id
          ?? (await q.query<{ id: string }>('select id from tags where lower(name) = lower($1) limit 1', [name])).rows[0]?.id;
        if (id) want.add(id);
      }
    }
    for (const t of [...want, ...classTags]) {
      if (done.has(t)) continue;
      const ok = (await q.query('select 1 from tags where id = $1', [t])).rowCount;
      if (!ok) continue;
      await q.query('insert into contact_tags (tenant_id, contact_id, tag_id) values (app.tenant_id(), $1, $2) on conflict do nothing', [contactId, t]);
      if (dealId) await q.query('insert into deal_tags (tenant_id, deal_id, tag_id) values (app.tenant_id(), $1, $2) on conflict do nothing', [dealId, t]);
      done.add(t);
    }
    sync.tags = [...done];

    // Perguntas mapeadas para campos do contato e do negócio.
    await this.applyFields(q, cfg, crm, ev.answers, contactId!, dealId);

    // Nota com todas as respostas, atualizada a cada resposta.
    let noteId: string | null = row.note_id;
    if (crm.note) {
      const items = this.items(cfg, ev.answers);
      const lq = (cfg.questions ?? []).find((x: any) => x.id === row.last_question_id);
      const body = responseNote(form.name, items, {
        score: row.score, classification: row.classification, isQualified: row.is_qualified, status: row.status, scheduledAt: row.scheduled_at,
        abandonedAt: row.abandoned_at, lastQuestion: lq?.title ?? null, tracking: row.tracking ?? {}, meeting: row.meeting,
      });
      const upd = noteId ? await q.query('update notes set body = $2 where id = $1', [noteId, body]) : null;
      if (!upd?.rowCount) {
        noteId = (await q.query<{ id: string }>(
          `insert into notes (tenant_id, body, author_membership_id, ${dealId ? 'deal_id' : 'contact_id'}) values (app.tenant_id(), $1, $2, $3) returning id`,
          [body, actor.membershipId, dealId ?? contactId])).rows[0]!.id;
      }
    }

    // Linha do tempo (e gatilhos das automações): um registro por evento.
    const kinds: string[] = [];
    for (const name of e.events) {
      if (TIMELINE[name]) kinds.push(TIMELINE[name]!);
      if (name === 'response.completed') kinds.push('form.completed', ...(row.is_qualified ? [] : ['form.not_qualified']));
    }
    // A resposta virou lead antes (o CRM estava fora do ar?): o gatilho de lead criado sai agora.
    if (!sync.leadTimeline && !kinds.includes('form.lead_created')) kinds.unshift('form.lead_created');
    sync.leadTimeline = true;
    const data = { formId: form.id, formName: form.name, responseId: row.id, score: row.score, classification: row.classification };
    for (const k of kinds) await timeline(q, actor, k, { contactId, dealId }, data);

    await q.query('update qual_form_responses set contact_id = $2, deal_id = $3, note_id = $4, crm_sync = $5 where id = $1',
      [row.id, contactId, dealId, noteId, JSON.stringify(sync)]);
    return { contactId: contactId!, dealId, ownerId, crm, row, sync };
  }

  private async activeMember(q: Q, id: string) {
    return !!(await q.query(`select 1 from memberships where id = $1 and status = 'active'`, [id])).rowCount;
  }

  private async pickOwner(q: Q, form: any, crm: CrmConfig, actor: Actor): Promise<string> {
    const active: string[] = [];
    for (const m of crm.owner.membershipIds) if (await this.activeMember(q, m)) active.push(m);
    if (!active.length) return actor.membershipId!;
    if (crm.owner.mode === 'fixed' || active.length === 1) return active[0]!;
    const cur = (await q.query<{ rr_cursor: number }>('update qual_forms set rr_cursor = rr_cursor + 1 where id = $1 returning rr_cursor', [form.id])).rows[0]!.rr_cursor;
    return active[(cur - 1) % active.length]!;
  }

  private touchOf(t: Record<string, string>): Touch {
    const clickIds: Record<string, string> = {};
    for (const k of ['fbclid', 'gclid', 'gbraid', 'wbraid', 'ttclid', 'msclkid', 'ad_id']) if (t[k]) clickIds[k] = String(t[k]).slice(0, 300);
    const s = (v: unknown, n = 200) => (v ? String(v).slice(0, n) : null);
    return {
      source: s(t.utm_source) ?? 'formulario', medium: s(t.utm_medium), campaign: s(t.utm_campaign), term: s(t.utm_term), content: s(t.utm_content),
      clickIds, referrer: s(t.referrer, 2000), landingPage: s(t.page_url ?? t.landing_page, 2000),
    };
  }

  /** Perguntas e respostas legíveis (o mesmo answers_list do WTA Forms). */
  private items(cfg: any, answers: any) {
    const out: { question: string; answer: string; extra?: string }[] = [];
    for (const q of cfg.questions ?? []) {
      if (q.type === 'statement' || q.type === 'contact') continue;
      const v = answers[q.id];
      if (!Engine.isAnswered(v)) continue;
      const ex = answers[`${q.id}:extra`];
      out.push({ question: q.title, answer: Engine.formatAnswer(q, v), ...(Engine.isAnswered(ex) ? { extra: String(ex) } : {}) });
    }
    return out;
  }

  private async applyFields(q: Q, cfg: any, crm: CrmConfig, answers: any, contactId: string, dealId: string | null) {
    // Endereço: as perguntas de estado e de CEP preenchem o endereço do contato sozinhas; as mapeadas valem por cima.
    const addr: Record<string, string> = {};
    for (const qq of cfg.questions ?? []) {
      const raw = answers[qq.id];
      if (!Engine.isAnswered(raw)) continue;
      if (qq.type === 'state') { const uf = toUf(raw); if (uf) addr.state = uf; }
      else if (qq.type === 'cep' && raw && typeof raw === 'object') Object.assign(addr, cepAddress(raw));
      else if (qq.type === 'contact' && raw && typeof raw === 'object') {
        for (const f of qq.fields ?? []) if ((f.type || f.key) === 'state') { const uf = toUf(raw[f.key]); if (uf) addr.state = uf; }
      }
    }
    for (const m of crm.fields) {
      if (!m.target.startsWith('contact.address.')) continue;
      const qq = (cfg.questions ?? []).find((x: any) => x.id === m.questionId);
      if (!qq) continue;
      let raw = answers[qq.id];
      if (m.subField && raw && typeof raw === 'object' && !Array.isArray(raw)) raw = raw[m.subField];
      if (!Engine.isAnswered(raw)) continue;
      const key = m.target.slice('contact.address.'.length);
      if (qq.type === 'cep' && raw && typeof raw === 'object') { const a = cepAddress(raw); if (a[key]) addr[key] = a[key]!; continue; }
      const text = (m.subField ? String(raw) : Engine.formatAnswer(qq, raw)).trim().slice(0, 200);
      if (key === 'state') { const uf = toUf(qq.type === 'state' ? raw : text); if (uf) addr.state = uf; }
      else if (text) addr[key] = text;
    }
    if (Object.keys(addr).length) await q.query('update contacts set address = address || $2::jsonb where id = $1', [contactId, JSON.stringify(addr)]);

    for (const m of crm.fields) {
      if (m.target.startsWith('contact.address.')) continue;
      const qq = (cfg.questions ?? []).find((x: any) => x.id === m.questionId);
      if (!qq) continue;
      let raw = answers[qq.id];
      if (m.subField && raw && typeof raw === 'object' && !Array.isArray(raw)) raw = raw[m.subField];
      if (!Engine.isAnswered(raw)) continue;
      const text = m.subField ? String(raw) : Engine.formatAnswer(qq, raw);
      try {
        await q.query('savepoint campo');
        if (m.target === 'contact.email') {
          const em = normalizeEmail(text);
          if (em) await q.query('insert into contact_emails (tenant_id, contact_id, email) values (app.tenant_id(), $1, $2) on conflict do nothing', [contactId, em]);
        } else {
          const [entity, , key] = m.target.split('.') as ['contact' | 'deal', string, string];
          const id = entity === 'contact' ? contactId : dealId;
          if (id) {
            const table = entity === 'contact' ? 'contacts' : 'deals';
            const cur = (await q.query<{ custom: Record<string, unknown> }>(`select custom from ${table} where id = $1`, [id])).rows[0]?.custom ?? {};
            const def = (await q.query<{ type: string; options: { value: string; label: string }[] }>(
              'select type, options from custom_field_definitions where entity = $1 and key = $2', [entity, key])).rows[0];
            let value: unknown = text;
            if (def?.type === 'number') value = Number(String(raw).replace(',', '.'));
            if (def && /select/.test(def.type)) {
              const labels = Array.isArray(raw) && Engine.hasOptions(qq) ? raw.map((x: string) => Engine.formatAnswer(qq, x)) : text.split(', ');
              const vals = labels.map((l: string) => def.options.find((o) => o.label.toLowerCase() === l.toLowerCase() || o.value === l)?.value).filter(Boolean);
              value = def.type === 'multi_select' ? vals : vals[0];
              if (value === undefined || (Array.isArray(value) && !value.length)) { await q.query('release savepoint campo'); continue; }
            }
            const custom = await customFor(q, entity, { [key]: value }, cur, true);
            await q.query(`update ${table} set custom = $2 where id = $1`, [id, JSON.stringify(custom)]);
          }
        }
        await q.query('release savepoint campo');
      } catch (err) {
        await q.query('rollback to savepoint campo');
        this.log.warn(`campo ${m.target}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  /** Etapa do negócio pela situação: agendou › qualificado › não qualificado (cada mudança uma vez). */
  private async moveStage(actor: Actor, e: FormEvents, out: { dealId: string | null; crm: CrmConfig; row: any; sync: Sync }) {
    const { dealId, crm, row, sync } = out;
    if (!dealId) return;
    const finalQualified = row.is_qualified && (row.status === 'completed' || !!row.qualified_at);
    let target: string | null = null;
    let flag: keyof Sync | null = null;
    if (row.scheduled_at && crm.stages.scheduled && !sync.movedScheduled) { target = crm.stages.scheduled; flag = 'movedScheduled'; }
    else if (finalQualified && crm.stages.qualified && !sync.movedQualified) { target = crm.stages.qualified; flag = 'movedQualified'; }
    else if (row.status === 'completed' && !row.is_qualified && crm.stages.notQualified && !sync.movedNotQualified) { target = crm.stages.notQualified; flag = 'movedNotQualified'; }
    if (!target || !flag) return;
    const ctx = { tenantId: e.tenantId, userId: actor.userId };
    const open = await this.db.app(ctx, async (q) => (await q.query<{ stage_id: string }>(
      `select d.stage_id from deals d join pipeline_stages s on s.id = d.stage_id where d.id = $1 and s.kind = 'open'`, [dealId])).rows[0]);
    if (open && open.stage_id !== target) await this.deals.move(actor, dealId, { stageId: target });
    await this.db.app(ctx, (q) => q.query(`update qual_form_responses set crm_sync = crm_sync || jsonb_build_object($2::text, true) where id = $1`, [row.id, flag]));
  }

  // ---------------------------------------------------------------------------
  // Calendly → Agenda do CRM
  // ---------------------------------------------------------------------------

  /** Agendou pelo formulário com o Calendly: busca dia e horário e cria o compromisso. */
  private async meetingFromForm(actor: Actor, e: FormEvents, out: { contactId: string; dealId: string | null; ownerId: string; crm: CrmConfig; row: any }) {
    const m = out.row.meeting;
    if (!m || m.provider !== 'calendly' || !FormsCalendlyService.isApiUri(m.event_uri)) return;
    const ctx = { tenantId: e.tenantId, userId: actor.userId };
    const token = await this.db.app(ctx, (q) => this.calendly.token(q, e.formId));
    if (!token) return;
    const b = await this.calendly.booking(token, m.event_uri, m.invitee_uri ?? null);
    if (!b) return;
    await this.db.app(ctx, (q) => q.query(
      `update qual_form_responses set meeting = meeting || $2::jsonb where id = $1`,
      [out.row.id, JSON.stringify({ title: b.title, start_time: b.startTime, end_time: b.endTime, location: b.location, cancel_url: b.cancelUrl, reschedule_url: b.rescheduleUrl })]));
    await this.upsertBooking(actor, e.tenantId, e.formId, out.crm, b, { responseId: out.row.id, contactId: out.contactId, dealId: out.dealId, ownerId: out.ownerId });
    // A nota passa a mostrar dia e horário (já dentro da vez desta resposta).
    await this.run({ ...e, events: [] });
  }

  /**
   * Guarda a reunião e mantém o compromisso da Agenda igual ao Calendly: cria, muda o horário
   * (remarcação) ou cancela.
   */
  private async upsertBooking(actor: Actor, tenantId: string, formId: string, crm: CrmConfig, b: CalendlyBooking,
    link: { responseId: string | null; contactId: string | null; dealId: string | null; ownerId: string }) {
    const ctx = { tenantId, userId: actor.userId };
    const cur = await this.db.app(ctx, async (q) => (await q.query<any>(
      `select b.*, a.status as activity_status from calendly_bookings b left join activities a on a.id = b.activity_id where b.event_uri = $1`, [b.eventUri])).rows[0]);
    // Remarcação: o Calendly cria outra reunião; o compromisso antigo muda de horário.
    const old = !cur && b.oldInviteeUri ? await this.db.app(ctx, async (q) => (await q.query<any>(
      'select * from calendly_bookings where invitee_uri = $1', [b.oldInviteeUri])).rows[0]) : null;
    let activityId: string | null = cur?.activity_id ?? old?.activity_id ?? null;
    const contactId = cur?.contact_id ?? old?.contact_id ?? link.contactId;
    const dealId = cur?.deal_id ?? old?.deal_id ?? link.dealId;
    if (activityId && b.status === 'active' && b.startTime) {
      await this.db.app(ctx, (q) => q.query(
        `update activities set starts_at = $2, ends_at = $3, status = case when status = 'canceled' then 'open' else status end where id = $1 and status <> 'done'
            and (starts_at is distinct from $2::timestamptz or ends_at is distinct from $3::timestamptz or status = 'canceled')`,
        [activityId, b.startTime, b.endTime]));
    } else if (activityId && b.status === 'canceled' && !old && cur?.status !== 'canceled') {
      await this.db.app(ctx, (q) => q.query(`update activities set status = 'canceled' where id = $1 and status = 'open'`, [activityId]));
    } else if (!activityId && b.status === 'active' && b.startTime && crm.calendar.createActivity) {
      const who = b.name ?? 'lead';
      const created = await this.activities.create(actor, {
        type: 'meeting', title: `${b.title ?? 'Reunião'} – ${who}`.slice(0, 200), startsAt: b.startTime, endsAt: b.endTime ?? null,
        ownerId: link.ownerId, contactId, dealId, reminderMinutes: crm.calendar.reminderMinutes ?? null,
        description: [b.location && `Local: ${b.location}`, b.rescheduleUrl && `Remarcar: ${b.rescheduleUrl}`, b.cancelUrl && `Cancelar: ${b.cancelUrl}`, 'Marcada pelo Calendly.']
          .filter(Boolean).join('\n'),
      } as any);
      activityId = (created as { id: string }).id;
    }
    await this.db.app(ctx, async (q) => {
      await q.query(
        `insert into calendly_bookings (tenant_id, form_id, event_uri, invitee_uri, response_id, contact_id, deal_id, activity_id, status, start_time, end_time, name, email)
         values (app.tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         on conflict (tenant_id, event_uri) do update set invitee_uri = coalesce(excluded.invitee_uri, calendly_bookings.invitee_uri),
           response_id = coalesce(calendly_bookings.response_id, excluded.response_id), contact_id = coalesce(calendly_bookings.contact_id, excluded.contact_id),
           deal_id = coalesce(calendly_bookings.deal_id, excluded.deal_id), activity_id = coalesce(excluded.activity_id, calendly_bookings.activity_id),
           status = excluded.status, start_time = excluded.start_time, end_time = excluded.end_time`,
        [formId, b.eventUri, b.inviteeUri, link.responseId ?? cur?.response_id ?? old?.response_id ?? null, contactId, dealId, activityId, b.status,
          b.startTime, b.endTime, b.name?.slice(0, 300) ?? null, b.email?.slice(0, 320) ?? null]);
      if (old) await q.query(`update calendly_bookings set status = 'canceled' where id = $1`, [old.id]);
      // E-mail informado no Calendly: entra no contato (principal, se ele ainda não tiver) e na resposta.
      const em = b.status === 'active' && b.email ? normalizeEmail(b.email) : null;
      if (em && contactId) await this.addEmail(q, contactId, em);
      const rid = link.responseId ?? cur?.response_id ?? old?.response_id ?? null;
      if (em && rid) await q.query('update qual_form_responses set email = coalesce(email, $2) where id = $1', [rid, em]);
    });
  }

  /** Acrescenta o e-mail ao contato (sem repetir); vira o principal se o contato ainda não tiver um. */
  private async addEmail(q: Q, contactId: string, email: string) {
    await q.query(
      `insert into contact_emails (tenant_id, contact_id, email, is_primary)
       select app.tenant_id(), $1, $2, not exists (select 1 from contact_emails where contact_id = $1 and is_primary)
       on conflict do nothing`, [contactId, email]);
  }

  /**
   * Despachante: confere as reuniões do Calendly de cada formulário com token (a cada 5
   * minutos): remarcações, cancelamentos e reuniões marcadas direto no link do formulário.
   */
  async pollCalendly(force = false) {
    const forms = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; form_id: string }>('select tenant_id, form_id from app.qual_form_calendly_forms(200)')).rows);
    for (const f of forms) {
      if (!force && Date.now() - (this.lastPoll.get(f.form_id) ?? 0) < 5 * 60_000) continue;
      this.lastPoll.set(f.form_id, Date.now());
      try {
        await this.pollForm(f.tenant_id, f.form_id);
      } catch (err) {
        this.log.warn(`formulário ${f.form_id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  private async pollForm(tenantId: string, formId: string) {
    const ctx = { tenantId, userId: null };
    const base = await this.db.app(ctx, async (q) => {
      const form = (await q.query<any>('select id, name, crm, coalesce(published, config) as cfg, created_by, rr_cursor, secrets from qual_forms where id = $1', [formId])).rows[0];
      if (!form) return null;
      const crm = readCrm(form.crm);
      return { form, crm, actor: await this.actor(q, tenantId, form, crm), token: this.calendly.open(formId, form.secrets).calendlyToken ?? null };
    });
    if (!base?.token || !base.actor) return;
    const actor = base.actor;
    // Links do Calendly usados nas telas finais do formulário: só reuniões desses tipos entram.
    const urls = new Set<string>(((base.form.cfg?.endings ?? []) as any[])
      .filter((x) => x?.calendar?.provider === 'calendly' && x.calendar.url).map((x) => String(x.calendar.url).replace(/\/+$/, '').split('?')[0]!.toLowerCase()));
    const list = await this.calendly.recent(base.token, new Date(Date.now() - 2 * 86_400_000));
    for (const b of list) {
      const known = await this.db.app(ctx, async (q) => (await q.query<{ id: string }>('select id from calendly_bookings where event_uri = $1', [b.eventUri])).rows[0]);
      if (!known) {
        if (b.status !== 'active') continue;
        const url = b.eventTypeUri ? await this.calendly.schedulingUrl(base.token, b.eventTypeUri) : null;
        if (!url || !urls.has(url.replace(/\/+$/, '').toLowerCase())) continue;
      }
      // Remarcação: a reunião nova continua ligada ao mesmo contato e negócio da antiga.
      const old = !known && b.oldInviteeUri ? await this.db.app(ctx, async (q) => (await q.query<any>(
        'select response_id, contact_id, deal_id from calendly_bookings where invitee_uri = $1', [b.oldInviteeUri])).rows[0]) : null;
      const link = known || old
        ? { responseId: old?.response_id ?? null, contactId: old?.contact_id ?? null, dealId: old?.deal_id ?? null, ownerId: actor.membershipId! }
        : await this.linkInvitee(actor, tenantId, base.form, base.crm, b);
      await this.upsertBooking(actor, tenantId, formId, base.crm, b, link);
    }
  }

  /** Reunião marcada direto no link: acha o contato (e-mail, depois telefone) ou cria; usa o negócio em andamento do funil. */
  private async linkInvitee(actor: Actor, tenantId: string, form: any, crm: CrmConfig, b: CalendlyBooking) {
    return this.db.app({ tenantId, userId: actor.userId }, async (q) => {
      const email = b.email ? normalizeEmail(b.email) : null;
      const phone = b.phone ? normalizePhone(b.phone) : null;
      const tenantReach = { scope: 'tenant' as const, me: actor.membershipId!, teams: actor.teamIds };
      const dup = await this.contacts.findDuplicates(q, tenantReach, email ? [email] : [], phone ? [phone] : []);
      let contactId = (dup.find((d) => d.matchedBy.includes('email')) ?? dup[0])?.id ?? null;
      const resp = contactId ? (await q.query<{ id: string; crm_sync: Sync; deal_id: string | null }>(
        'select id, crm_sync, deal_id from qual_form_responses where form_id = $1 and contact_id = $2 order by created_at desc limit 1', [form.id, contactId])).rows[0] : undefined;
      const ownerId = resp?.crm_sync?.ownerId ?? (crm.owner.membershipIds[0] && await this.activeMember(q, crm.owner.membershipIds[0]) ? crm.owner.membershipIds[0] : actor.membershipId!);
      if (!contactId && (email || phone || b.name)) {
        const [first, ...rest] = String(b.name || email?.split('@')[0] || phone || 'Lead').trim().split(/\s+/);
        contactId = await this.contacts.createIn(q, actor, tenantReach, {
          firstName: first!, lastName: rest.join(' ') || null,
          emails: email ? [{ email, isPrimary: true }] : [], phones: phone ? [{ number: phone, isPrimary: true }] : [], ownerId,
        }, { allowDuplicate: true, touch: { source: 'calendly', via: 'form' } });
      }
      let dealId = resp?.deal_id ?? null;
      if (!dealId && contactId && crm.pipelineId) {
        dealId = (await q.query<{ id: string }>(
          `select d.id from deals d join pipeline_stages s on s.id = d.stage_id
            where d.contact_id = $1 and d.pipeline_id = $2 and s.kind = 'open' order by d.updated_at desc limit 1`, [contactId, crm.pipelineId])).rows[0]?.id ?? null;
      }
      if (contactId) await timeline(q, actor, 'form.scheduled', { contactId, dealId }, { formId: form.id, formName: form.name, via: 'calendly' });
      return { responseId: resp?.id ?? null, contactId, dealId, ownerId };
    });
  }

  /** Despachante: quem parou no meio (lead que não terminou) depois dos minutos do formulário. */
  async sweepAbandoned() {
    const due = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; response_id: string }>('select tenant_id, response_id from app.qual_form_abandon_due(200)')).rows);
    for (const d of due) {
      const formId = await this.db.app({ tenantId: d.tenant_id, userId: null }, async (q) => {
        const r = (await q.query<{ form_id: string }>(
          `update qual_form_responses set abandoned_at = now() where id = $1 and abandoned_at is null returning form_id`, [d.response_id])).rows[0];
        if (r) await this.pub.emit(q, 'lead.abandoned', d.response_id, []);
        return r?.form_id ?? null;
      });
      if (formId) await this.pub.deliver({ tenantId: d.tenant_id, formId, responseId: d.response_id, events: ['lead.abandoned'] });
    }
    return due.length;
  }
}

const plain = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Sigla do estado a partir de "SC", "Santa Catarina" ou "Santa Catarina (SC)". Fora do Brasil ou desconhecido: null. */
export function toUf(v: unknown): string | null {
  const t = String(v ?? '').trim();
  if (!t) return null;
  const sig = /\(([A-Za-z]{2})\)\s*$/.exec(t)?.[1] ?? (t.length === 2 ? t : null);
  if (sig) { const s = STATES.find((x: any) => x.uf === sig.toUpperCase()); if (s) return String(s.uf); }
  const s = STATES.find((x: any) => plain(x.name) === plain(t.replace(/\s*\([^)]*\)\s*$/, '')));
  return s ? String(s.uf) : null;
}

/** Resposta da pergunta de CEP ({ cep, street, district, city, state }) no formato do endereço do contato. */
function cepAddress(v: any): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of ['cep', 'street', 'district', 'city'] as const) if (typeof v[k] === 'string' && v[k].trim()) out[k] = v[k].trim().slice(0, 200);
  const uf = toUf(v.state);
  if (uf) out.state = uf;
  return out;
}
