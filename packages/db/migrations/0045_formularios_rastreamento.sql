-- 0045_formularios_rastreamento
-- Formulários do CRM, entrega 4: webhooks externos (n8n, Make, Zapier…) e a API de
-- Conversões do Meta, com fila de envios, novas tentativas e histórico ("Reenviar").
-- Só acrescenta uma coluna, uma tabela e uma função.
-- Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

-- Integrações do formulário sem segredo: webhooks (nome, endereço, eventos, nomes dos
-- cabeçalhos) e o código de evento de teste do Meta. Os valores dos cabeçalhos e o token
-- da API de Conversões ficam cifrados em qual_forms.secrets.
alter table qual_forms add column hooks jsonb not null default '{}'::jsonb check (jsonb_typeof(hooks) = 'object');

-- Cada envio a um webhook ou à API de Conversões (fila + histórico).
create table qual_form_deliveries (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references tenants (id) on delete cascade,
  form_id         uuid not null,
  response_id     uuid,
  kind            text not null check (kind in ('webhook', 'capi')),
  -- Webhook do formulário (os cabeçalhos são lidos dele na hora de enviar).
  target_id       text check (target_id is null or length(target_id) <= 60),
  target_name     text not null check (length(target_name) between 1 and 200),
  event           text not null check (length(event) between 1 and 60),
  -- Sem token: o da API de Conversões entra só na hora de enviar.
  url             text not null check (url ~ '^https?://' and length(url) <= 2000),
  payload         jsonb not null check (jsonb_typeof(payload) = 'object'),
  status          text not null default 'pending' check (status in ('pending', 'success', 'failed')),
  attempts        int not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  last_code       int,
  last_error      text check (last_error is null or length(last_error) <= 500),
  last_body       text check (last_body is null or length(last_body) <= 2000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, form_id) references qual_forms (tenant_id, id) on delete cascade,
  foreign key (tenant_id, response_id) references qual_form_responses (tenant_id, id) on delete set null (response_id)
);
create index qual_form_deliveries_form_idx on qual_form_deliveries (tenant_id, form_id, created_at desc);
create index qual_form_deliveries_response_idx on qual_form_deliveries (tenant_id, response_id, created_at);
create index qual_form_deliveries_due_idx on qual_form_deliveries (next_attempt_at) where status = 'pending';
create trigger qual_form_deliveries_updated_at before update on qual_form_deliveries
  for each row execute function app.set_updated_at();
alter table qual_form_deliveries enable row level security;
alter table qual_form_deliveries force row level security;
create policy tenant_isolation on qual_form_deliveries for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on qual_form_deliveries to crm_app;

-- Despachante: envios na fila cuja hora chegou (novas tentativas), de empresas ativas.
create function app.qual_form_deliveries_due(p_limit int)
returns table (tenant_id uuid, delivery_id uuid)
language sql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select d.tenant_id, d.id from qual_form_deliveries d
  join tenants t on t.id = d.tenant_id and t.status = 'active'
   where d.status = 'pending' and d.next_attempt_at <= now()
   order by d.next_attempt_at, d.created_at limit greatest(p_limit, 1)
$$;
grant execute on function app.qual_form_deliveries_due(int) to crm_dispatch;
