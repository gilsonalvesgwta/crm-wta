-- 0043_formularios_nativos
-- Formulários de qualificação do próprio CRM (réplica do WTA Forms): o formulário
-- (configuração no mesmo JSON do WTA Forms, rascunho e versão publicada), as
-- respostas parciais gravadas a cada pergunta, a linha do tempo de cada resposta e
-- as visitas por dia. Só cria tabelas e funções novas.
-- Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

create table qual_forms (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenants (id) on delete cascade,
  name          text not null check (length(btrim(name)) between 1 and 200),
  -- Final do link: f.wtatech.com.br/{empresa}/{slug}.
  slug          text not null check (slug ~ '^[a-z0-9][a-z0-9-]{1,60}$'),
  -- Link curto opcional, único em toda a plataforma: f.wtatech.com.br/{short_slug}.
  short_slug    text check (short_slug is null or short_slug ~ '^[a-z0-9][a-z0-9-]{1,60}$'),
  status        text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  -- Rascunho (editado no painel) e versão publicada (a que o público vê).
  config        jsonb not null check (jsonb_typeof(config) = 'object'),
  published     jsonb check (published is null or jsonb_typeof(published) = 'object'),
  published_at  timestamptz,
  -- Destino no CRM (contato, negócio, etiquetas, campos) e segredos cifrados (tokens), nas próximas entregas.
  crm           jsonb not null default '{}'::jsonb check (jsonb_typeof(crm) = 'object'),
  secrets       bytea,
  imported_from text check (imported_from is null or length(imported_from) <= 200),
  created_by    uuid,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, slug),
  foreign key (tenant_id, created_by) references memberships (tenant_id, id) on delete set null (created_by)
);
create unique index qual_forms_short_slug_key on qual_forms (short_slug) where short_slug is not null;
create trigger qual_forms_updated_at before update on qual_forms
  for each row execute function app.set_updated_at();

create table qual_form_responses (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references tenants (id) on delete cascade,
  form_id          uuid not null,
  -- Só quem tem o token (o navegador de quem responde) atualiza a resposta; guardado como hash.
  token_hash       bytea not null,
  status           text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  answers          jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  path             jsonb not null default '[]'::jsonb check (jsonb_typeof(path) = 'array'),
  last_question_id text check (last_question_id is null or length(last_question_id) <= 60),
  score            int not null default 0,
  classification   text check (classification is null or length(classification) <= 60),
  is_lead          boolean not null default false,
  is_qualified     boolean not null default false,
  ending_id        text check (ending_id is null or length(ending_id) <= 60),
  name             text check (name is null or length(name) <= 300),
  email            text check (email is null or length(email) <= 320),
  phone            text check (phone is null or length(phone) <= 40),
  phone_e164       text check (phone_e164 is null or length(phone_e164) <= 20),
  state            text check (state is null or length(state) <= 10),
  tracking         jsonb not null default '{}'::jsonb check (jsonb_typeof(tracking) = 'object'),
  meta             jsonb not null default '{}'::jsonb check (jsonb_typeof(meta) = 'object'),
  meeting          jsonb,
  scheduled_at     timestamptz,
  lead_at          timestamptz,
  qualified_at     timestamptz,
  completed_at     timestamptz,
  abandoned_at     timestamptz,
  -- Registros do CRM desta resposta (um contato e um negócio por resposta: sem duplicar).
  contact_id       uuid,
  deal_id          uuid,
  note_id          uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, form_id) references qual_forms (tenant_id, id) on delete cascade,
  foreign key (tenant_id, contact_id) references contacts (tenant_id, id) on delete set null (contact_id),
  foreign key (tenant_id, deal_id) references deals (tenant_id, id) on delete set null (deal_id),
  foreign key (tenant_id, note_id) references notes (tenant_id, id) on delete set null (note_id)
);
create index qual_form_responses_form_idx on qual_form_responses (tenant_id, form_id, created_at desc);
create index qual_form_responses_abandon_idx on qual_form_responses (updated_at)
  where is_lead and status = 'in_progress' and abandoned_at is null;
create trigger qual_form_responses_updated_at before update on qual_form_responses
  for each row execute function app.set_updated_at();

create table qual_form_events (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenants (id) on delete cascade,
  response_id uuid not null,
  type        text not null check (length(type) between 1 and 60),
  data        jsonb,
  created_at  timestamptz not null default now(),
  foreign key (tenant_id, response_id) references qual_form_responses (tenant_id, id) on delete cascade
);
create index qual_form_events_response_idx on qual_form_events (tenant_id, response_id, created_at);

create table qual_form_daily (
  tenant_id  uuid not null references tenants (id) on delete cascade,
  form_id    uuid not null,
  day        date not null,
  views      int not null default 0,
  starts     int not null default 0,
  primary key (tenant_id, form_id, day),
  foreign key (tenant_id, form_id) references qual_forms (tenant_id, id) on delete cascade
);

do $$
declare t text;
begin
  foreach t in array array['qual_forms', 'qual_form_responses', 'qual_form_events', 'qual_form_daily'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I for all to crm_app using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()))', t);
    execute format('grant select, insert, update, delete on %I to crm_app', t);
  end loop;
end $$;

-- Página pública: de qual empresa é o formulário, pelo endereço (empresa + final) ou pelo link curto. Só empresas ativas.
create function app.qual_form_public(p_tenant_slug text, p_slug text)
returns table (tenant_id uuid, form_id uuid)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select f.tenant_id, f.id from public.qual_forms f
  join public.tenants t on t.id = f.tenant_id and t.status = 'active'
  where f.status <> 'archived'
    and case when p_tenant_slug is null then f.short_slug = lower(p_slug)
             else t.slug = lower(p_tenant_slug) and f.slug = lower(p_slug) end
  limit 1
$$;
revoke all on function app.qual_form_public(text, text) from public;
grant execute on function app.qual_form_public(text, text) to crm_app;

-- Envios do navegador (visita, resposta): de qual empresa é o formulário ou a resposta. Só empresas ativas.
create function app.qual_form_owner(p_form_id uuid, p_response_id uuid)
returns uuid
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select t.id from public.tenants t
  where t.status = 'active'
    and t.id = coalesce((select f.tenant_id from public.qual_forms f where f.id = p_form_id),
                        (select r.tenant_id from public.qual_form_responses r where r.id = p_response_id))
$$;
revoke all on function app.qual_form_owner(uuid, uuid) from public;
grant execute on function app.qual_form_owner(uuid, uuid) to crm_app;
