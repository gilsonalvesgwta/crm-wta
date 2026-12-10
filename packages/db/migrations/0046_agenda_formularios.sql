-- 0046_agenda_formularios
-- Formulários do CRM, entrega 6: gatilho de automação "antes do compromisso" (X minutos
-- antes de uma reunião, ligação ou visita da Agenda). A leitura dos agendamentos das
-- automações é substituída (mesma assinatura e permissões), com o novo gatilho.
-- A agenda própria do formulário usa as tabelas que já existem (activities).
-- Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

create or replace function app.automation_scan_schedules()
returns int
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  r record;
  v_local timestamp;
  v_today date;
  v_n int := 0;
  v_c int;
begin
  for r in
    select a.id, a.tenant_id, a.trigger, a.filters, t.timezone
      from automation_rules a
      join tenants t on t.id = a.tenant_id and t.status = 'active'
     where a.active and a.trigger->>'type' in ('birthday', 'deal.inactive', 'activity.before')
  loop
    v_local := now() at time zone r.timezone;
    v_today := v_local::date;
    if r.trigger->>'type' = 'birthday' then
      if v_local::time >= coalesce(nullif(r.trigger->>'time', '')::time, time '09:00') then
        insert into automation_runs (tenant_id, rule_id, source_key, contact_id)
        select c.tenant_id, r.id, 'aniversario:' || v_today::text || ':' || c.id::text, c.id
          from contacts c
         where c.tenant_id = r.tenant_id and c.anonymized_at is null and c.deleted_at is null and c.birth_day is not null
           and ((c.birth_month = extract(month from v_today) and c.birth_day = extract(day from v_today))
             -- 29 de fevereiro comemora no dia 28 nos anos que não são bissextos.
             or (c.birth_month = 2 and c.birth_day = 29 and extract(month from v_today) = 2 and extract(day from v_today) = 28
                 and extract(day from (date_trunc('year', v_today) + interval '2 months' - interval '1 day')) = 28))
        on conflict (rule_id, source_key) do nothing;
        get diagnostics v_c = row_count;
        v_n := v_n + v_c;
      end if;
    elsif r.trigger->>'type' = 'activity.before' then
      -- X minutos antes do compromisso (uma vez por horário: remarcar dispara de novo).
      insert into automation_runs (tenant_id, rule_id, source_key, contact_id, deal_id)
      select a.tenant_id, r.id, 'antes:' || a.id::text || ':' || to_char(a.starts_at at time zone 'UTC', 'YYYYMMDDHH24MI'), a.contact_id, a.deal_id
        from activities a
       where a.tenant_id = r.tenant_id and a.status = 'open' and a.starts_at is not null and not a.all_day
         and (a.contact_id is not null or a.deal_id is not null)
         and a.starts_at > now()
         and a.starts_at <= now() + make_interval(mins => least(greatest(coalesce((r.trigger->>'minutes')::int, 1440), 5), 20160))
         and (coalesce(r.trigger->>'activityType', 'meeting') = 'any' or a.type = coalesce(r.trigger->>'activityType', 'meeting'))
         and (r.filters->>'pipelineId' is null or exists (select 1 from deals d where d.id = a.deal_id and d.pipeline_id = (r.filters->>'pipelineId')::uuid))
         and (r.filters->>'stageId' is null or exists (select 1 from deals d where d.id = a.deal_id and d.stage_id = (r.filters->>'stageId')::uuid))
      on conflict (rule_id, source_key) do nothing;
      get diagnostics v_c = row_count;
      v_n := v_n + v_c;
    else
      insert into automation_runs (tenant_id, rule_id, source_key, contact_id, deal_id)
      select d.tenant_id, r.id, 'parado:' || d.id::text || ':' || coalesce(d.last_activity_at, d.created_at)::date::text, d.contact_id, d.id
        from deals d
       where d.tenant_id = r.tenant_id and d.status = 'open'
         and coalesce(d.last_activity_at, d.created_at) < now() - make_interval(days => greatest(coalesce((r.trigger->>'days')::int, 7), 1))
         and (r.filters->>'pipelineId' is null or d.pipeline_id = (r.filters->>'pipelineId')::uuid)
         and (r.filters->>'stageId' is null or d.stage_id = (r.filters->>'stageId')::uuid)
      on conflict (rule_id, source_key) do nothing;
      get diagnostics v_c = row_count;
      v_n := v_n + v_c;
    end if;
  end loop;
  return v_n;
end
$$;
