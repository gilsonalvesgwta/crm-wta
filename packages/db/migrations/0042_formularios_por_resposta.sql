-- 0042_formularios_por_resposta
-- Formulários que enviam a resposta aos poucos (um aviso a cada pergunta, todos com
-- o mesmo identificador da resposta, ex.: response_id do WTA Forms): o primeiro aviso
-- cria o contato, o negócio e a nota; os seguintes atualizam esses mesmos registros
-- (sem contato, negócio ou nota repetidos). Só cria tabela nova.
-- Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

create table lead_form_responses (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenants (id) on delete cascade,
  form_id       uuid not null,
  -- Identificador da resposta enviado pelo formulário.
  response_key  text not null check (length(response_key) between 1 and 200),
  contact_id    uuid,
  deal_id       uuid,
  note_id       uuid,
  -- Quantos campos chegaram no aviso mais completo (aviso atrasado com menos respostas não apaga a nota).
  field_count   int not null default 0,
  updates       int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (tenant_id, form_id, response_key),
  foreign key (tenant_id, form_id) references lead_forms (tenant_id, id) on delete cascade,
  foreign key (tenant_id, contact_id) references contacts (tenant_id, id) on delete set null (contact_id),
  foreign key (tenant_id, deal_id) references deals (tenant_id, id) on delete set null (deal_id),
  foreign key (tenant_id, note_id) references notes (tenant_id, id) on delete set null (note_id)
);
create trigger lead_form_responses_updated_at before update on lead_form_responses
  for each row execute function app.set_updated_at();
alter table lead_form_responses enable row level security;
alter table lead_form_responses force row level security;
create policy tenant_isolation on lead_form_responses for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on lead_form_responses to crm_app;
