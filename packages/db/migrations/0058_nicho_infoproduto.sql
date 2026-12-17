-- 0058_nicho_infoproduto
-- Nicho da empresa: muda o painel inicial para o tipo de negócio. "consorcio"
-- (o padrão, igual a hoje), "infoproduto" (vendas na Greenn: produto principal,
-- order bump, upsell, reembolso, ticket médio) e "outro".
-- Papel de cada produto vendido (principal, order bump, upsell, downsell) e a
-- origem (UTM) que vier no aviso da venda, para as métricas de infoproduto.
-- Só acrescenta. Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

alter table tenants add column niche text not null default 'consorcio'
  check (niche in ('consorcio', 'infoproduto', 'outro'));
grant update (niche) on tenants to crm_app;

create table sales_products (
  tenant_id   uuid not null references tenants (id) on delete cascade,
  product_id  text not null check (length(product_id) between 1 and 40),
  role        text not null default 'main' check (role in ('main', 'order_bump', 'upsell', 'downsell')),
  updated_at  timestamptz not null default now(),
  primary key (tenant_id, product_id)
);
create trigger sales_products_updated_at before update on sales_products
  for each row execute function app.set_updated_at();
alter table sales_products enable row level security;
alter table sales_products force row level security;
create policy tenant_isolation on sales_products for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on sales_products to crm_app;

alter table sales_events
  add column utm_source   text check (utm_source is null or length(utm_source) <= 200),
  add column utm_medium   text check (utm_medium is null or length(utm_medium) <= 200),
  add column utm_campaign text check (utm_campaign is null or length(utm_campaign) <= 200),
  add column utm_content  text check (utm_content is null or length(utm_content) <= 200);
create index sales_events_tenant_kind_idx on sales_events (tenant_id, kind, received_at);
