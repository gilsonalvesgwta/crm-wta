-- 0051_whatsapp_coexistencia
-- WhatsApp oficial conectado pelo QR code da Meta (Embedded Signup com
-- coexistência: o número continua no app WhatsApp Business do celular).
-- 1) App da Meta da WTA, configurado na Plataforma (vale para todas as empresas).
-- 2) Clique em anúncio que leva ao WhatsApp (ctwa_clid) de cada contato.
-- 3) Fila das compras devolvidas para a Meta (API de Conversões para mensagens).
-- Só acrescenta. Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

create table meta_platform_app (
  id          boolean primary key default true check (id),
  app_id      text check (app_id is null or app_id ~ '^[0-9]{5,30}$'),
  config_id   text check (config_id is null or config_id ~ '^[0-9]{5,30}$'),
  -- Chave secreta do app, cifrada pela aplicação.
  app_secret  bytea,
  updated_by  uuid references users (id) on delete set null,
  updated_at  timestamptz not null default now()
);
alter table meta_platform_app enable row level security;
alter table meta_platform_app force row level security;
create policy platform_all on meta_platform_app for all to crm_platform using (true) with check (true);
create policy app_read on meta_platform_app for select to crm_app using (true);
grant select, insert, update, delete on meta_platform_app to crm_platform;
grant select on meta_platform_app to crm_app;

create table whatsapp_ad_clicks (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references tenants (id) on delete cascade,
  channel_account_id uuid not null,
  contact_id         uuid not null,
  ctwa_clid          text not null check (length(ctwa_clid) between 1 and 500),
  source_id          text check (source_id is null or length(source_id) <= 100),
  source_type        text check (source_type is null or length(source_type) <= 40),
  source_url         text check (source_url is null or length(source_url) <= 2000),
  headline           text check (headline is null or length(headline) <= 500),
  message_external_id text check (message_external_id is null or length(message_external_id) <= 200),
  clicked_at         timestamptz not null default now(),
  unique (tenant_id, id),
  unique (channel_account_id, ctwa_clid),
  foreign key (tenant_id, channel_account_id) references channel_accounts (tenant_id, id) on delete cascade,
  foreign key (tenant_id, contact_id) references contacts (tenant_id, id) on delete cascade
);
create index whatsapp_ad_clicks_contact_idx on whatsapp_ad_clicks (tenant_id, contact_id, clicked_at desc);
alter table whatsapp_ad_clicks enable row level security;
alter table whatsapp_ad_clicks force row level security;
create policy tenant_isolation on whatsapp_ad_clicks for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on whatsapp_ad_clicks to crm_app;

create table meta_conversions (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenants (id) on delete cascade,
  click_id      uuid not null,
  event_name    text not null check (event_name in ('Purchase', 'LeadSubmitted', 'QualifiedLead')),
  -- De onde veio: venda da Greenn ou negócio ganho.
  source        text not null check (source in ('greenn', 'deal')),
  source_id     text not null check (length(source_id) between 1 and 100),
  value_cents   bigint check (value_cents is null or value_cents between 0 and 100000000000),
  status        text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts      int not null default 0,
  next_at       timestamptz not null default now(),
  last_error    text check (last_error is null or length(last_error) <= 500),
  sent_at       timestamptz,
  created_at    timestamptz not null default now(),
  unique (tenant_id, source, source_id, event_name),
  foreign key (tenant_id, click_id) references whatsapp_ad_clicks (tenant_id, id) on delete cascade
);
create index meta_conversions_due_idx on meta_conversions (next_at) where status = 'pending';
alter table meta_conversions enable row level security;
alter table meta_conversions force row level security;
create policy tenant_isolation on meta_conversions for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on meta_conversions to crm_app;

-- Despachante: compras a devolver para a Meta (de todas as empresas ativas).
create function app.meta_conversions_due(p_limit int)
returns table (id uuid, tenant_id uuid)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select c.id, c.tenant_id from public.meta_conversions c
  join public.tenants t on t.id = c.tenant_id and t.status = 'active'
  where c.status = 'pending' and c.next_at <= now()
  order by c.next_at limit least(greatest(p_limit, 1), 200)
$$;
revoke all on function app.meta_conversions_due(int) from public;
grant execute on function app.meta_conversions_due(int) to crm_dispatch;

-- Despachante: compras novas (venda aprovada na Greenn ou negócio ganho) de contatos
-- que chegaram por anúncio do WhatsApp nos últimos 28 dias entram na fila para a Meta.
-- A mesma compra conta uma vez: negócio ganho no mesmo dia de uma venda da Greenn do
-- mesmo contato não conta de novo.
create function app.meta_conversions_scan()
returns int
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_n int := 0;
  v_c int;
begin
  insert into meta_conversions (tenant_id, click_id, event_name, source, source_id, value_cents)
  select e.tenant_id, k.id, 'Purchase', 'greenn', coalesce(e.data->>'saleEventId', e.id::text),
         case when jsonb_typeof(e.data->'amountCents') = 'number' then (e.data->>'amountCents')::bigint end
    from timeline_entries e
    join tenants t on t.id = e.tenant_id and t.status = 'active'
    cross join lateral (
      select c.id from whatsapp_ad_clicks c
       where c.tenant_id = e.tenant_id and c.contact_id = e.contact_id
         and c.clicked_at <= e.occurred_at and c.clicked_at > e.occurred_at - interval '28 days'
       order by c.clicked_at desc limit 1) k
   where e.kind = 'greenn.paid' and e.occurred_at > now() - interval '2 days' and e.contact_id is not null
  on conflict (tenant_id, source, source_id, event_name) do nothing;
  get diagnostics v_c = row_count;
  v_n := v_n + v_c;

  insert into meta_conversions (tenant_id, click_id, event_name, source, source_id, value_cents)
  select e.tenant_id, k.id, 'Purchase', 'deal', e.deal_id::text, nullif(d.value_cents, 0)
    from timeline_entries e
    join tenants t on t.id = e.tenant_id and t.status = 'active'
    join deals d on d.id = e.deal_id and d.tenant_id = e.tenant_id and d.contact_id is not null
    cross join lateral (
      select c.id from whatsapp_ad_clicks c
       where c.tenant_id = e.tenant_id and c.contact_id = d.contact_id
         and c.clicked_at <= e.occurred_at and c.clicked_at > e.occurred_at - interval '28 days'
       order by c.clicked_at desc limit 1) k
   where e.kind = 'deal.won' and e.occurred_at > now() - interval '2 days'
     and not exists (
       select 1 from meta_conversions mc join whatsapp_ad_clicks c2 on c2.id = mc.click_id
        where mc.tenant_id = e.tenant_id and mc.source = 'greenn' and c2.contact_id = d.contact_id
          and mc.created_at > e.occurred_at - interval '1 day')
  on conflict (tenant_id, source, source_id, event_name) do nothing;
  get diagnostics v_c = row_count;
  return v_n + v_c;
end
$$;
revoke all on function app.meta_conversions_scan() from public;
grant execute on function app.meta_conversions_scan() to crm_dispatch;
