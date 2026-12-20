-- 0062_painel_cliente
-- Painel do cliente: relatório de resultados que o gestor mostra ao cliente (expert), no CRM
-- e por um link só de leitura, sem login, que pode ser desligado a qualquer hora.
-- Também guarda o público dos anúncios da Meta por idade e por gênero (por dia).
-- Só cria tabelas e uma função de leitura; a próxima importação busca 90 dias de novo.

set local role crm_owner;

-- Público dos anúncios por dia: idade (18-24, 25-34…) e gênero (male, female, unknown).
create table ad_audience (
  tenant_id            uuid not null references tenants (id) on delete cascade,
  ad_account_id        uuid not null,
  day                  date not null,
  dimension            text not null check (dimension in ('age', 'gender')),
  value                text not null check (length(value) between 1 and 40),
  spend_cents          bigint not null default 0 check (spend_cents >= 0),
  impressions          bigint not null default 0 check (impressions >= 0),
  clicks               bigint not null default 0 check (clicks >= 0),
  meta_purchases       bigint not null default 0 check (meta_purchases >= 0),
  meta_purchase_cents  bigint not null default 0 check (meta_purchase_cents >= 0),
  primary key (ad_account_id, day, dimension, value),
  foreign key (tenant_id, ad_account_id) references ad_accounts (tenant_id, id) on delete cascade
);
create index ad_audience_period_idx on ad_audience (tenant_id, day);
alter table ad_audience enable row level security;
alter table ad_audience force row level security;
create policy tenant_isolation on ad_audience for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on ad_audience to crm_app;

-- Configuração do painel do cliente (um por empresa).
create table client_reports (
  tenant_id         uuid primary key references tenants (id) on delete cascade,
  title             text not null default 'Resultados das campanhas' check (length(btrim(title)) between 1 and 120),
  blocks            jsonb not null default '{}'::jsonb check (jsonb_typeof(blocks) = 'object'),
  tax_percent       numeric(5, 2) not null default 0 check (tax_percent between 0 and 100),
  fee_percent       numeric(5, 2) not null default 0 check (fee_percent between 0 and 100),
  share_token_hash  text unique check (share_token_hash is null or share_token_hash ~ '^[0-9a-f]{64}$'),
  share_token_sealed bytea,
  shared_at         timestamptz,
  updated_by        uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
alter table client_reports enable row level security;
alter table client_reports force row level security;
create policy tenant_isolation on client_reports for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on client_reports to crm_app;

-- Link público: de qual empresa é o painel (só empresas ativas e link ligado).
create function app.client_report_owner(p_token_hash text)
returns uuid
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select r.tenant_id from public.client_reports r
  join public.tenants t on t.id = r.tenant_id and t.status = 'active'
  where r.share_token_hash = p_token_hash
  limit 1
$$;
revoke all on function app.client_report_owner(text) from public;
grant execute on function app.client_report_owner(text) to crm_app;

-- Busca de novo 90 dias de anúncios (agora com o público).
update ad_accounts set ads_synced_at = null;
