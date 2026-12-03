-- 0041_formularios
-- Formulários externos (página de captura, Elementor, Typeform, Tally…): cada
-- formulário tem um endereço exclusivo de recebimento, sem chave de API e sem
-- n8n. O lead entra como contato (e negócio no funil e etapa escolhidos), com
-- as respostas na nota. O endereço é assinado pela aplicação (identificador +
-- versão); "Gerar novo endereço" aumenta a versão e o antigo para de valer.
-- Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

create table lead_forms (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references tenants (id) on delete cascade,
  name                text not null check (length(btrim(name)) between 1 and 120),
  active              boolean not null default true,
  token_version       int not null default 1 check (token_version between 1 and 1000000),
  -- Negócio: funil e etapa (sem funil = só o contato).
  pipeline_id         uuid,
  stage_id            uuid,
  -- Contato que já tem negócio em andamento neste funil: só acrescenta a nota nele.
  reuse_open_deal     boolean not null default true,
  deal_title          text check (deal_title is null or length(deal_title) <= 200),
  owner_membership_id uuid,
  tag_ids             uuid[] not null default '{}' check (cardinality(tag_ids) <= 10),
  -- Página de "obrigado" para formulário HTML simples (envio direto do navegador).
  redirect_url        text check (redirect_url is null or (length(redirect_url) <= 2000 and redirect_url ~ '^https?://')),
  received_count      int not null default 0,
  last_received_at    timestamptz,
  last_error          text check (last_error is null or length(last_error) <= 500),
  -- Campos do último envio (nomes e valores) para conferir o mapeamento na tela.
  last_fields         jsonb check (last_fields is null or jsonb_typeof(last_fields) = 'array'),
  created_by          uuid,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, pipeline_id) references pipelines (tenant_id, id) on delete set null (pipeline_id),
  foreign key (tenant_id, owner_membership_id) references memberships (tenant_id, id) on delete set null (owner_membership_id),
  foreign key (tenant_id, created_by) references memberships (tenant_id, id) on delete set null (created_by)
);
create index lead_forms_tenant_idx on lead_forms (tenant_id, created_at);
create trigger lead_forms_updated_at before update on lead_forms
  for each row execute function app.set_updated_at();
alter table lead_forms enable row level security;
alter table lead_forms force row level security;
create policy tenant_isolation on lead_forms for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on lead_forms to crm_app;

-- Envio do formulário: de qual empresa é o formulário (o endereço já vem assinado). Só empresas ativas.
create function app.lead_form_lookup(p_id uuid)
returns table (tenant_id uuid, token_version int, active boolean)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select f.tenant_id, f.token_version, f.active from public.lead_forms f
  join public.tenants t on t.id = f.tenant_id and t.status = 'active'
  where f.id = p_id
$$;
revoke all on function app.lead_form_lookup(uuid) from public;
grant execute on function app.lead_form_lookup(uuid) to crm_app;
