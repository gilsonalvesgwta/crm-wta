-- 0035_nomes_whatsapp
-- Busca única e lenta dos nomes do WhatsApp para os contatos que estão sem
-- nome (salvos com o número, "sem nome"...). Cada contato é consultado uma
-- vez só (whatsapp_name_checked_at); depois, só no início de uma conversa nova.
-- Só acrescenta.

set local role crm_owner;

alter table contacts add column whatsapp_name_checked_at timestamptz;

-- Uma busca por empresa (uma vez só): ritmo, andamento e pausa.
create table whatsapp_name_jobs (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null unique references tenants (id) on delete cascade,
  channel_account_id  uuid not null,
  status              text not null default 'running' check (status in ('running', 'paused', 'done')),
  total               int not null default 0 check (total >= 0),
  checked             int not null default 0 check (checked >= 0),
  updated             int not null default 0 check (updated >= 0),
  interval_s          int not null default 20 check (interval_s between 10 and 600),
  next_at             timestamptz not null default now(),
  last_error          text check (last_error is null or length(last_error) <= 500),
  started_by          uuid,
  created_at          timestamptz not null default now(),
  finished_at         timestamptz,
  unique (tenant_id, id),
  foreign key (tenant_id, channel_account_id) references channel_accounts (tenant_id, id) on delete cascade,
  foreign key (tenant_id, started_by) references memberships (tenant_id, id) on delete set null (started_by)
);
alter table whatsapp_name_jobs enable row level security;
alter table whatsapp_name_jobs force row level security;
create policy tenant_isolation on whatsapp_name_jobs for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on whatsapp_name_jobs to crm_app;

-- Despachante: buscas na vez (uma consulta por rodada em cada empresa).
create function app.whatsapp_name_due(p_limit int)
returns table (tenant_id uuid, job_id uuid)
language sql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select j.tenant_id, j.id from whatsapp_name_jobs j
   where j.status = 'running' and j.next_at <= now()
   order by j.next_at limit greatest(p_limit, 1)
$$;
grant execute on function app.whatsapp_name_due(int) to crm_dispatch;
