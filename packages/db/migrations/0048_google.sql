-- 0048_google
-- Google Agenda (nos dois sentidos, por pessoa da equipe) e Google Contatos (uma conta da
-- empresa recebe os contatos do CRM). Só cria tabelas e uma função do despachante.
-- Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

-- Conta Google ligada por uma pessoa da equipe, para a agenda dela ou para os contatos da
-- empresa (podem ser contas Google diferentes). O token de renovação fica cifrado.
create table google_connections (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references tenants (id) on delete cascade,
  membership_id      uuid not null,
  purpose            text not null check (purpose in ('calendar', 'contacts')),
  email              text not null check (length(email) between 3 and 320),
  scopes             text not null default '' check (length(scopes) <= 2000),
  secret             bytea not null,
  status             text not null default 'connected' check (status in ('connected', 'error')),
  last_error         text check (last_error is null or length(last_error) <= 1000),
  -- Agenda: qual agenda, ligada ou não, e o ponto da última leitura incremental do Google.
  calendar_id        text check (calendar_id is null or length(calendar_id) <= 300),
  calendar_name      text check (calendar_name is null or length(calendar_name) <= 300),
  calendar_enabled   boolean not null default false,
  calendar_sync_token text check (calendar_sync_token is null or length(calendar_sync_token) <= 2000),
  calendar_synced_at timestamptz,
  -- Contatos: esta conta recebe os contatos da empresa (uma por empresa).
  contacts_enabled   boolean not null default false,
  contacts_backfill_at timestamptz,
  contacts_synced_at timestamptz,
  sync_after         timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, membership_id, purpose),
  check (purpose = 'calendar' or not calendar_enabled),
  check (purpose = 'contacts' or not contacts_enabled),
  foreign key (tenant_id, membership_id) references memberships (tenant_id, id) on delete cascade
);
create unique index google_connections_contacts_one on google_connections (tenant_id) where contacts_enabled;
create trigger google_connections_updated_at before update on google_connections
  for each row execute function app.set_updated_at();

-- Compromisso do CRM ↔ evento do Google (sem chave estrangeira para a atividade: se ela for
-- apagada, o vínculo continua e o evento sai do Google).
create table google_event_links (
  tenant_id       uuid not null references tenants (id) on delete cascade,
  connection_id   uuid not null,
  activity_id     uuid not null,
  event_id        text not null check (length(event_id) between 1 and 1024),
  -- Quem criou: o CRM (evento enviado) ou o Google (evento importado como compromisso).
  origin          text not null check (origin in ('crm', 'google')),
  -- updated_at da atividade e "updated" do evento na última sincronização (não repete o que já foi).
  activity_synced timestamptz,
  google_updated  timestamptz,
  primary key (connection_id, activity_id),
  unique (connection_id, event_id),
  foreign key (tenant_id, connection_id) references google_connections (tenant_id, id) on delete cascade
);
create index google_event_links_activity_idx on google_event_links (tenant_id, activity_id);

-- Contato do CRM ↔ contato no Google Contatos da conta da empresa.
create table google_contact_links (
  tenant_id       uuid not null references tenants (id) on delete cascade,
  connection_id   uuid not null,
  contact_id      uuid not null,
  resource_name   text not null check (length(resource_name) between 1 and 300),
  etag            text check (etag is null or length(etag) <= 300),
  -- Assinatura do que foi enviado (nome, telefones, e-mails): só atualiza quando muda.
  synced_hash     text,
  synced_at       timestamptz not null default now(),
  primary key (connection_id, contact_id),
  foreign key (tenant_id, connection_id) references google_connections (tenant_id, id) on delete cascade,
  foreign key (tenant_id, contact_id) references contacts (tenant_id, id) on delete cascade
);

do $$
declare t text;
begin
  foreach t in array array['google_connections', 'google_event_links', 'google_contact_links'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I for all to crm_app using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()))', t);
    execute format('grant select, insert, update, delete on %I to crm_app', t);
  end loop;
end $$;

-- Despachante: contas Google ligadas (agenda ou contatos) cuja vez chegou, de empresas ativas.
create function app.google_sync_due(p_limit int)
returns table (tenant_id uuid, connection_id uuid)
language sql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select g.tenant_id, g.id from google_connections g
  join tenants t on t.id = g.tenant_id and t.status = 'active'
   where (g.calendar_enabled or g.contacts_enabled) and g.sync_after <= now()
   order by g.sync_after limit greatest(p_limit, 1)
$$;
grant execute on function app.google_sync_due(int) to crm_dispatch;
