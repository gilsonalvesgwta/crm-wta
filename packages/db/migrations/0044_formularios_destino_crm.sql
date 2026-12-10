-- 0044_formularios_destino_crm
-- Formulários do CRM, entrega 2: destino no CRM (contato, negócio, nota, etiquetas,
-- etapas) sem duplicar, gatilhos de automação dos formulários, "Parou no meio" e as
-- reuniões do Calendly na Agenda. Só acrescenta colunas, uma tabela e funções; a
-- leitura dos eventos das automações é substituída (mesma assinatura e permissões).
-- Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

-- Rodízio de responsáveis: próximo da lista.
alter table qual_forms add column rr_cursor int not null default 0;
-- O que já foi feito no CRM para a resposta (etiquetas postas, etapas já mudadas…): não repete.
alter table qual_form_responses add column crm_sync jsonb not null default '{}'::jsonb check (jsonb_typeof(crm_sync) = 'object');

-- Reuniões do Calendly ligadas à Agenda do CRM (marcadas pelo formulário ou direto no link do Calendly).
create table calendly_bookings (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenants (id) on delete cascade,
  form_id       uuid not null,
  event_uri     text not null check (event_uri ~ '^https://api\.calendly\.com/' and length(event_uri) <= 300),
  invitee_uri   text check (invitee_uri is null or length(invitee_uri) <= 300),
  response_id   uuid,
  contact_id    uuid,
  deal_id       uuid,
  activity_id   uuid,
  status        text not null default 'active' check (status in ('active', 'canceled')),
  start_time    timestamptz,
  end_time      timestamptz,
  name          text check (name is null or length(name) <= 300),
  email         text check (email is null or length(email) <= 320),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, event_uri),
  foreign key (tenant_id, form_id) references qual_forms (tenant_id, id) on delete cascade,
  foreign key (tenant_id, response_id) references qual_form_responses (tenant_id, id) on delete set null (response_id),
  foreign key (tenant_id, contact_id) references contacts (tenant_id, id) on delete set null (contact_id),
  foreign key (tenant_id, deal_id) references deals (tenant_id, id) on delete set null (deal_id),
  foreign key (tenant_id, activity_id) references activities (tenant_id, id) on delete set null (activity_id)
);
create trigger calendly_bookings_updated_at before update on calendly_bookings
  for each row execute function app.set_updated_at();
alter table calendly_bookings enable row level security;
alter table calendly_bookings force row level security;
create policy tenant_isolation on calendly_bookings for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on calendly_bookings to crm_app;

-- Despachante: leads que pararam no meio há mais que os minutos do formulário (destino no CRM ou configuração; padrão 20, mínimo 2).
create function app.qual_form_abandon_due(p_limit int)
returns table (tenant_id uuid, response_id uuid)
language sql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select r.tenant_id, r.id from qual_form_responses r
  join qual_forms f on f.id = r.form_id
  join tenants t on t.id = r.tenant_id and t.status = 'active'
   where r.is_lead and r.status = 'in_progress' and r.abandoned_at is null
     and r.updated_at < now() - make_interval(mins => greatest(coalesce(
           case when f.crm->>'abandonMinutes' ~ '^[0-9]{1,5}$' then (f.crm->>'abandonMinutes')::int end,
           case when (coalesce(f.published, f.config) #>> '{integrations,abandonMinutes}') ~ '^[0-9]{1,5}$'
                then (coalesce(f.published, f.config) #>> '{integrations,abandonMinutes}')::int end, 20), 2))
   order by r.updated_at limit greatest(p_limit, 1)
$$;
grant execute on function app.qual_form_abandon_due(int) to crm_dispatch;

-- Despachante: formulários publicados com token do Calendly (conferir reuniões marcadas, remarcadas e canceladas).
create function app.qual_form_calendly_forms(p_limit int)
returns table (tenant_id uuid, form_id uuid)
language sql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select f.tenant_id, f.id from qual_forms f
  join tenants t on t.id = f.tenant_id and t.status = 'active'
   where f.status = 'published' and f.secrets is not null
   order by f.id limit greatest(p_limit, 1)
$$;
grant execute on function app.qual_form_calendly_forms(int) to crm_dispatch;

-- Automações: gatilhos dos formulários (opcionalmente de um formulário só, trigger.formId).
create or replace function app.automation_scan_events()
returns int
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  r record;
  v_until timestamptz := clock_timestamp() - interval '2 seconds';
  v_n int := 0;
  v_c int;
begin
  for r in
    select a.id, a.tenant_id, a.trigger->>'type' as kind, a.trigger->>'formId' as form_id, a.last_event_at
      from automation_rules a
      join tenants t on t.id = a.tenant_id and t.status = 'active'
     where a.active and a.trigger->>'type' in
       ('contact.created', 'lead.created', 'deal.created', 'deal.stage_changed', 'deal.won', 'deal.lost', 'message.received',
        'form.lead_created', 'form.answered', 'form.qualified', 'form.not_qualified', 'form.completed', 'form.scheduled', 'form.abandoned')
     for update of a skip locked
  loop
    insert into automation_runs (tenant_id, rule_id, source_key, contact_id, deal_id, lead_id)
    select e.tenant_id, r.id, 'evento:' || e.id::text, e.contact_id, e.deal_id, e.lead_id
      from timeline_entries e
     where e.tenant_id = r.tenant_id and e.kind = r.kind
       and e.occurred_at > r.last_event_at and e.occurred_at <= v_until
       -- Mensagem que uma automação mandou não dispara outra automação.
       and not (e.kind = 'message.received' and coalesce(e.data->>'automation', '') <> '')
       -- Movimentação em massa marcada para não disparar automações.
       and coalesce(e.data->>'silent', '') <> 'true'
       -- Gatilho de formulário: só o formulário escolhido (sem escolha, todos).
       and (r.form_id is null or r.form_id = '' or e.data->>'formId' = r.form_id)
    on conflict (rule_id, source_key) do nothing;
    get diagnostics v_c = row_count;
    v_n := v_n + v_c;
    update automation_rules set last_event_at = v_until where id = r.id and last_event_at < v_until;
  end loop;
  return v_n;
end
$$;
