import { Inject, Injectable } from '@nestjs/common';
import { ActivitiesService } from '../crm/activities.service.js';
import { actorForMembership } from '../crm/system-actor.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import { readCrm } from './crm-config.js';
import { FormsPublicService } from './forms-public.service.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Regras da agenda do CRM numa tela final (ending.calendar.crm), com limites. */
export type AgendaCfg = {
  duration: number; buffer: number; notice: number; days: number; step: number;
  weekdays: number[]; from: string; to: string; title: string; location: string;
};

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const num = (v: unknown, def: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
};

export function readAgenda(c: any): AgendaCfg {
  const duration = num(c?.duration, 45, 10, 480);
  const wd: number[] = Array.isArray(c?.weekdays) ? [...new Set<number>(c.weekdays.map(Number).filter((d: number) => d >= 1 && d <= 7))] : [];
  const from = typeof c?.from === 'string' && HHMM.test(c.from) ? c.from : '09:00';
  let to = typeof c?.to === 'string' && HHMM.test(c.to) ? c.to : '18:00';
  if (to <= from) to = '23:59';
  return {
    duration, buffer: num(c?.buffer, 15, 0, 240), notice: num(c?.notice, 120, 0, 20160), days: num(c?.days, 14, 1, 60),
    step: num(c?.step, 30, 5, 240), weekdays: wd.length ? wd.sort() : [1, 2, 3, 4, 5], from, to,
    title: typeof c?.title === 'string' && c.title.trim() ? c.title.trim().slice(0, 150) : 'Reunião – {{nome}}',
    location: typeof c?.location === 'string' ? c.location.trim().slice(0, 500) : '',
  };
}

type Slot = { start: Date; member: string };

/**
 * Agenda do CRM como tela final do formulário: horários livres do responsável (ou de quem
 * estiver livre no rodízio), pelas regras de duração, intervalo, antecedência e dias da
 * semana, no fuso da empresa; a reserva cria o compromisso na Agenda ligado ao contato e
 * ao negócio, numa transação (o mesmo horário não é marcado duas vezes).
 */
@Injectable()
export class FormsAgendaService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(FormsPublicService) private readonly pub: FormsPublicService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
  ) {}

  private ctx(tenantId: string) {
    return { tenantId, userId: null };
  }

  private async load(q: Q, responseId: string, token: unknown, endingId: unknown) {
    const row: any = await this.pub.lockResponse(q, responseId, token);
    const form = (await q.query<any>('select id, name, config, published, crm, created_by, status from qual_forms where id = $1', [row.form_id])).rows[0];
    if (!form || form.status !== 'published') throw Problem.notFound('Formulário não encontrado');
    const cfg = form.published ?? form.config;
    const id = typeof endingId === 'string' ? endingId : row.ending_id;
    const ending = (cfg.endings ?? []).find((e: any) => e?.id === id);
    if (!ending || ending.type !== 'calendar' || ending.calendar?.provider !== 'crm') throw Problem.badRequest('Esta tela não usa a agenda do CRM.');
    const tz = (await q.query<{ tz: string }>('select timezone as tz from tenants where id = app.tenant_id()')).rows[0]?.tz ?? 'America/Sao_Paulo';
    return { row, form, ending, agenda: readAgenda(ending.calendar.crm), tz };
  }

  /** Quem atende: o responsável já escolhido para a pessoa; senão o do destino (fixo ou rodízio); senão quem criou o formulário. */
  private async members(q: Q, form: any, row: any): Promise<string[]> {
    const active = async (ids: string[]) => {
      if (!ids.length) return [];
      const ok = new Set((await q.query<{ id: string }>(`select id from memberships where id = any($1::uuid[]) and status = 'active'`, [ids])).rows.map((r) => r.id));
      return ids.filter((x) => ok.has(x));
    };
    const crm = readCrm(form.crm);
    const own = row.crm_sync?.ownerId ? await active([row.crm_sync.ownerId]) : [];
    if (own.length) return own;
    const list = crm.owner.mode === 'fixed' ? crm.owner.membershipIds.slice(0, 1) : crm.owner.membershipIds;
    const team = await active(list);
    if (team.length) return team;
    return form.created_by ? active([form.created_by]) : [];
  }

  /** Horários livres (de agora + antecedência até os dias à frente), com quem está livre em cada um. */
  private async free(q: Q, tz: string, a: AgendaCfg, members: string[]): Promise<Slot[]> {
    if (!members.length) return [];
    const r = await q.query<{ start: Date; member: string | null }>(
      `with d as (
         select g::date as day from generate_series((now() at time zone $1)::date, (now() at time zone $1)::date + $2::int, interval '1 day') g
          where extract(isodow from g)::int = any($3::int[])),
       s as (
         select (t at time zone $1) as start
           from d, generate_series(d.day + $4::time, d.day + $5::time - make_interval(mins => $6::int), make_interval(mins => $7::int)) t)
       select s.start, (
         select m from unnest($8::uuid[]) with ordinality as x(m, i)
          where not exists (
            select 1 from activities a
             where a.owner_membership_id = x.m and a.status = 'open' and a.starts_at is not null and not a.all_day
               and a.type in ('meeting', 'call', 'visit', 'other')
               and tstzrange(a.starts_at - make_interval(mins => $9::int), coalesce(a.ends_at, a.starts_at + interval '30 minutes') + make_interval(mins => $9::int))
                   && tstzrange(s.start, s.start + make_interval(mins => $6::int)))
          order by x.i limit 1) as member
         from s
        where s.start >= now() + make_interval(mins => $10::int)
        order by s.start limit 2000`,
      [tz, a.days, a.weekdays, a.from, a.to, a.duration, a.step, members, a.buffer, a.notice]);
    return r.rows.filter((x) => x.member).map((x) => ({ start: new Date(x.start), member: x.member! }));
  }

  /** Horários livres para quem está respondendo (só com o token da própria resposta). */
  async slots(responseId: string, body: any, ip: string) {
    this.pub.rateLimit(`slots:${ip}`, 60);
    const tenantId = await this.pub.owner(null, responseId);
    return this.db.app(this.ctx(tenantId), async (q) => {
      const { row, form, agenda, tz } = await this.load(q, responseId, body?.token, body?.endingId);
      const list = await this.free(q, tz, agenda, await this.members(q, form, row));
      const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
      const dayLabel = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, weekday: 'short', day: '2-digit', month: 'short' });
      const hour = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
      const days = new Map<string, { date: string; label: string; slots: { start: string; label: string }[] }>();
      for (const s of list) {
        const k = dayKey.format(s.start);
        const d = days.get(k) ?? { date: k, label: dayLabel.format(s.start).replace(/\./g, ''), slots: [] };
        if (!d.slots.some((x) => x.start === s.start.toISOString())) d.slots.push({ start: s.start.toISOString(), label: hour.format(s.start) });
        days.set(k, d);
      }
      return { timezone: tz, duration: agenda.duration, scheduled: !!row.scheduled_at, meeting: row.scheduled_at ? row.meeting : null, days: [...days.values()] };
    });
  }

  /** Reserva o horário: compromisso na Agenda do CRM, resposta agendada e o evento "meeting.scheduled". */
  async book(responseId: string, body: any, ip: string) {
    this.pub.rateLimit(`book:${ip}`, 20);
    const tenantId = await this.pub.owner(null, responseId);
    const start = typeof body?.start === 'string' ? new Date(body.start) : null;
    if (!start || Number.isNaN(start.getTime())) throw Problem.badRequest('Escolha um horário.');
    const sink: string[] = [];
    let formId = '';
    const out = await this.db.app(this.ctx(tenantId), async (q) => {
      const { row, form, agenda, tz } = await this.load(q, responseId, body?.token, body?.endingId);
      formId = form.id;
      if (row.scheduled_at) return { meeting: row.meeting };
      const members = await this.members(q, form, row);
      if (!members.length) throw new Problem(409, 'A agenda está sem responsável disponível.');
      // Uma reserva de cada vez por pessoa da equipe: o mesmo horário não sai duas vezes.
      for (const m of [...members].sort()) await q.query(`select pg_advisory_xact_lock(hashtextextended('agenda:' || $1, 0))`, [m]);
      const slot = (await this.free(q, tz, agenda, members)).find((s) => s.start.getTime() === start.getTime());
      if (!slot) throw new Problem(409, 'Este horário não está mais livre. Escolha outro.');
      const actor = await actorForMembership(q, tenantId, slot.member);
      if (!actor) throw new Problem(409, 'A agenda está sem responsável disponível.');
      const end = new Date(start.getTime() + agenda.duration * 60_000);
      const contactId = row.contact_id ? (await q.query<{ id: string }>('select id from contacts where id = $1 and deleted_at is null', [row.contact_id])).rows[0]?.id ?? null : null;
      const dealId = row.deal_id ? (await q.query<{ id: string }>('select id from deals where id = $1', [row.deal_id])).rows[0]?.id ?? null : null;
      const who = String(row.name || 'lead').trim();
      const title = agenda.title.replace(/\{\{\s*nome\s*\}\}/gi, who).replace(/\{\{\s*primeiro_nome\s*\}\}/gi, who.split(/\s+/)[0]!).slice(0, 200);
      const crm = readCrm(form.crm);
      const activityId = await this.activities.createIn(q, actor, {
        type: 'meeting', title, startsAt: start.toISOString(), endsAt: end.toISOString(), ownerId: slot.member, contactId, dealId,
        reminderMinutes: crm.calendar.reminderMinutes ?? null,
        description: [agenda.location && `Local: ${agenda.location}`, `Marcada pelo formulário ${form.name}.`].filter(Boolean).join('\n'),
      } as any);
      const meeting = {
        provider: 'crm', activity_id: activityId, title, start_time: start.toISOString(), end_time: end.toISOString(), location: agenda.location || null,
      };
      await q.query('update qual_form_responses set meeting = $2, scheduled_at = now() where id = $1', [row.id, JSON.stringify(meeting)]);
      await this.pub.emit(q, 'meeting.scheduled', row.id, sink);
      return { meeting };
    });
    await this.pub.deliver({ tenantId, formId, responseId, events: sink });
    return out;
  }
}
