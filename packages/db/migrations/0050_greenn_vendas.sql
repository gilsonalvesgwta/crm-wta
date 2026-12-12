-- 0050_greenn_vendas
-- Vendas da empresa na Greenn: cada empresa tem um endereço de webhook só dela
-- (assinado pela aplicação, como os formulários externos). Cada aviso cria ou
-- atualiza o contato do comprador, fica registrado e entra na linha do tempo
-- como "greenn.*", que é gatilho das automações (entrega do produto, instruções).
-- Só acrescenta: tabelas novas e a função de varredura das automações com os
-- gatilhos novos e o filtro por produto. Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

create table sales_webhooks (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references tenants (id) on delete cascade,
  provider            text not null default 'greenn' check (provider in ('greenn')),
  active              boolean not null default true,
  token_version       int not null default 1 check (token_version between 1 and 1000000),
  -- Etiquetas para todo comprador (compra aprovada).
  tag_ids             uuid[] not null default '{}' check (cardinality(tag_ids) <= 10),
  owner_membership_id uuid,
  received_count      int not null default 0,
  last_received_at    timestamptz,
  last_error          text check (last_error is null or length(last_error) <= 500),
  created_by          uuid,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, provider),
  foreign key (tenant_id, owner_membership_id) references memberships (tenant_id, id) on delete set null (owner_membership_id),
  foreign key (tenant_id, created_by) references memberships (tenant_id, id) on delete set null (created_by)
);
create trigger sales_webhooks_updated_at before update on sales_webhooks
  for each row execute function app.set_updated_at();
alter table sales_webhooks enable row level security;
alter table sales_webhooks force row level security;
create policy tenant_isolation on sales_webhooks for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on sales_webhooks to crm_app;

create table sales_events (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references tenants (id) on delete cascade,
  webhook_id      uuid not null,
  -- Mesmo aviso reenviado pela Greenn: registrado uma vez só.
  fingerprint     text not null check (length(fingerprint) between 1 and 100),
  kind            text not null check (kind ~ '^greenn\.[a-z_]{1,40}$' or kind = 'ignorado'),
  event_type      text check (event_type is null or length(event_type) <= 20),
  status          text check (status is null or length(status) <= 40),
  product_id      text check (product_id is null or length(product_id) <= 40),
  product_name    text check (product_name is null or length(product_name) <= 300),
  sale_id         text check (sale_id is null or length(sale_id) <= 40),
  contract_id     text check (contract_id is null or length(contract_id) <= 40),
  amount_cents    bigint check (amount_cents is null or amount_cents between 0 and 100000000000),
  method          text check (method is null or length(method) <= 40),
  customer_name   text check (customer_name is null or length(customer_name) <= 200),
  customer_email  text check (customer_email is null or length(customer_email) <= 254),
  customer_phone  text check (customer_phone is null or length(customer_phone) <= 40),
  contact_id      uuid,
  result          text check (result is null or length(result) <= 500),
  received_at     timestamptz not null default now(),
  unique (tenant_id, fingerprint),
  foreign key (tenant_id, webhook_id) references sales_webhooks (tenant_id, id) on delete cascade,
  foreign key (tenant_id, contact_id) references contacts (tenant_id, id) on delete set null (contact_id)
);
create index sales_events_tenant_idx on sales_events (tenant_id, received_at desc);
alter table sales_events enable row level security;
alter table sales_events force row level security;
create policy tenant_isolation on sales_events for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on sales_events to crm_app;

-- Aviso da Greenn: de qual empresa é o endereço (já vem assinado). Só empresas ativas.
create function app.sales_webhook_lookup(p_id uuid)
returns table (tenant_id uuid, token_version int, active boolean)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select w.tenant_id, w.token_version, w.active from public.sales_webhooks w
  join public.tenants t on t.id = w.tenant_id and t.status = 'active'
  where w.id = p_id
$$;
revoke all on function app.sales_webhook_lookup(uuid) from public;
grant execute on function app.sales_webhook_lookup(uuid) to crm_app;

-- Automações: gatilhos da Greenn (de um produto, pelo código, ou de todos).
create or replace function app.automation_scan_events()
returns int
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  r record;
  v_until timestamptz := clock_timestamp() - interval '2 seconds';
  v_n int := 0;
  v_c int;
begin
  for r in
    select a.id, a.tenant_id, a.trigger->>'type' as kind, a.trigger->>'formId' as form_id,
           a.trigger->>'productId' as product_id, a.last_event_at
      from automation_rules a
      join tenants t on t.id = a.tenant_id and t.status = 'active'
     where a.active and a.trigger->>'type' in
       ('contact.created', 'lead.created', 'deal.created', 'deal.stage_changed', 'deal.won', 'deal.lost', 'message.received',
        'form.lead_created', 'form.answered', 'form.qualified', 'form.not_qualified', 'form.completed', 'form.scheduled', 'form.abandoned',
        'greenn.paid', 'greenn.waiting_payment', 'greenn.refused', 'greenn.refunded',
        'greenn.subscription_active', 'greenn.subscription_canceled', 'greenn.abandoned')
     for update of a skip locked
  loop
    insert into automation_runs (tenant_id, rule_id, source_key, contact_id, deal_id, lead_id)
    select e.tenant_id, r.id, 'evento:' || e.id::text, e.contact_id, e.deal_id, e.lead_id
      from timeline_entries e
     where e.tenant_id = r.tenant_id and e.kind = r.kind
       and e.occurred_at > r.last_event_at and e.occurred_at <= v_until
       -- Mensagem que uma automação mandou não dispara outra automação.
       and not (e.kind = 'message.received' and coalesce(e.data->>'automation', '') <> '')
       -- Movimentação em massa marcada para não disparar automações.
       and coalesce(e.data->>'silent', '') <> 'true'
       -- Gatilho de formulário: só o formulário escolhido (sem escolha, todos).
       and (r.form_id is null or r.form_id = '' or e.data->>'formId' = r.form_id)
       -- Gatilho da Greenn: só o produto escolhido (sem escolha, todos).
       and (r.product_id is null or r.product_id = '' or e.data->>'productId' = r.product_id)
    on conflict (rule_id, source_key) do nothing;
    get diagnostics v_c = row_count;
    v_n := v_n + v_c;
    update automation_rules set last_event_at = v_until where id = r.id and last_event_at < v_until;
  end loop;
  return v_n;
end
$$;
