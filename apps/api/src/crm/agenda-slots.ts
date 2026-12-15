import type { Q } from '../infra/db.js';

/** Regras de horários livres de uma agenda (minutos, dias da semana 1–7 e horas HH:MM). */
export type SlotRules = { duration: number; buffer: number; notice: number; days: number; step: number; weekdays: number[]; from: string; to: string };

export type Slot = { start: Date; member: string };

/** Horários livres (de agora + antecedência até os dias à frente), com quem está livre em cada um. */
export async function freeSlots(q: Q, tz: string, a: SlotRules, members: string[]): Promise<Slot[]> {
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

