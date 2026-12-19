-- 0059_funil_campanhas
-- Funil de campanhas: mais números da Meta por anúncio e por dia (visualizações da
-- página, leads, checkouts, compras e conversas que a Meta contou) e o objetivo da
-- campanha. Junto com as vendas do CRM, mostra campanha › conjunto › anúncio até a venda.
-- Só acrescenta colunas. Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

alter table ad_insights
  add column objective           text check (objective is null or length(objective) <= 60),
  add column landing_page_views  bigint not null default 0 check (landing_page_views >= 0),
  add column leads               bigint not null default 0 check (leads >= 0),
  add column add_to_cart         bigint not null default 0 check (add_to_cart >= 0),
  add column checkouts           bigint not null default 0 check (checkouts >= 0),
  add column add_payment_info    bigint not null default 0 check (add_payment_info >= 0),
  add column meta_purchases      bigint not null default 0 check (meta_purchases >= 0),
  add column meta_purchase_cents bigint not null default 0 check (meta_purchase_cents >= 0),
  add column conversations       bigint not null default 0 check (conversations >= 0),
  add column video_views         bigint not null default 0 check (video_views >= 0);

-- A próxima importação por anúncio busca de novo os últimos 90 dias, já com os números novos.
update ad_accounts set ads_synced_at = null;
