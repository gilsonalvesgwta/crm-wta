-- 0053_calendly_da_empresa
-- Calendly da empresa para a "Conversa com IA" dos fluxos oferecer os horários
-- livres (os formulários continuam com o token de cada formulário).
-- Só acrescenta. Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

create table calendly_settings (
  tenant_id   uuid primary key references tenants (id) on delete cascade,
  -- Token pessoal do Calendly cifrado (nunca volta para a tela; só os 4 últimos caracteres).
  token       bytea not null,
  token_hint  text check (token_hint is null or length(token_hint) <= 8),
  updated_by  uuid,
  updated_at  timestamptz not null default now(),
  foreign key (tenant_id, updated_by) references memberships (tenant_id, id) on delete set null (updated_by)
);
create trigger calendly_settings_updated_at before update on calendly_settings
  for each row execute function app.set_updated_at();
alter table calendly_settings enable row level security;
alter table calendly_settings force row level security;
create policy tenant_isolation on calendly_settings for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on calendly_settings to crm_app;
