-- 0049_google_credencial_empresa
-- Credencial do Google (projeto no Google Cloud) de cada empresa: sem credencial global no
-- servidor, só a empresa que cadastrar a própria tem Google Agenda e Contatos. A chave
-- secreta fica cifrada. Só cria uma tabela.
-- Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

create table google_settings (
  tenant_id      uuid primary key references tenants (id) on delete cascade,
  client_id      text not null check (length(client_id) between 10 and 300),
  client_secret  bytea not null,
  updated_by     uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (tenant_id, updated_by) references memberships (tenant_id, id) on delete set null (updated_by)
);
create trigger google_settings_updated_at before update on google_settings
  for each row execute function app.set_updated_at();
alter table google_settings enable row level security;
alter table google_settings force row level security;
create policy tenant_isolation on google_settings for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on google_settings to crm_app;
