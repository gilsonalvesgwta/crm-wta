-- 0047_anuncios_por_anuncio
-- Entrega 7 dos formulários: gasto da Meta Ads por anúncio e por dia (com o conjunto e a
-- campanha, impressões e cliques), para os KPIs por anúncio (custo por lead, por lead
-- qualificado, por agendamento e por venda). O gasto da conta por dia (ad_spend) continua
-- igual. Só acrescenta uma coluna e uma tabela.
-- Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

-- Primeira importação por anúncio busca 90 dias; depois, os últimos 7 (como o gasto da conta).
alter table ad_accounts add column ads_synced_at timestamptz;

create table ad_insights (
  tenant_id      uuid not null references tenants (id) on delete cascade,
  ad_account_id  uuid not null,
  day            date not null,
  ad_id          text not null check (ad_id ~ '^[0-9]{1,30}$'),
  ad_name        text check (ad_name is null or length(ad_name) <= 400),
  adset_id       text check (adset_id is null or length(adset_id) <= 30),
  adset_name     text check (adset_name is null or length(adset_name) <= 400),
  campaign_id    text check (campaign_id is null or length(campaign_id) <= 30),
  campaign_name  text check (campaign_name is null or length(campaign_name) <= 400),
  spend_cents    bigint not null default 0 check (spend_cents >= 0),
  impressions    bigint not null default 0 check (impressions >= 0),
  clicks         bigint not null default 0 check (clicks >= 0),
  primary key (ad_account_id, day, ad_id),
  foreign key (tenant_id, ad_account_id) references ad_accounts (tenant_id, id) on delete cascade
);
create index ad_insights_period_idx on ad_insights (tenant_id, day);
create index ad_insights_ad_idx on ad_insights (tenant_id, ad_id);
alter table ad_insights enable row level security;
alter table ad_insights force row level security;
create policy tenant_isolation on ad_insights for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on ad_insights to crm_app;
