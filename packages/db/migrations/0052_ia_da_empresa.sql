-- 0052_ia_da_empresa
-- Qual IA a empresa usa nos fluxos (entender respostas e "Conversa com IA"):
-- a OpenAI (chave já guardada em transcription_settings) ou o Claude, da
-- Anthropic, com a chave da própria empresa.
-- Só acrescenta. Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

create table ai_settings (
  tenant_id       uuid primary key references tenants (id) on delete cascade,
  provider        text not null default 'openai' check (provider in ('openai', 'anthropic')),
  -- Chave da Anthropic cifrada (nunca volta para a tela; só os 4 últimos caracteres).
  anthropic_key   bytea,
  anthropic_hint  text check (anthropic_hint is null or length(anthropic_hint) <= 8),
  anthropic_model text not null default 'claude-haiku-5-5' check (anthropic_model ~ '^claude-[a-z0-9.-]{1,60}$'),
  check (provider = 'openai' or anthropic_key is not null),
  updated_by      uuid,
  updated_at      timestamptz not null default now(),
  foreign key (tenant_id, updated_by) references memberships (tenant_id, id) on delete set null (updated_by)
);
create trigger ai_settings_updated_at before update on ai_settings
  for each row execute function app.set_updated_at();
alter table ai_settings enable row level security;
alter table ai_settings force row level security;
create policy tenant_isolation on ai_settings for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on ai_settings to crm_app;
