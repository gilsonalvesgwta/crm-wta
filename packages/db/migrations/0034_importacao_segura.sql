-- 0034_importacao_segura
-- Importação de contatos rastreável e reversível:
--  * cada importação guarda o que criou e o que mudou em cada contato (valores
--    anteriores e novos), para "Reverter importação" restaurar a base;
--  * linhas ambíguas (e-mail de um contato e telefone de outro, dois contatos
--    com o mesmo dado) esperam revisão em vez de atualizar sozinhas;
--  * etiqueta exclusiva por importação;
--  * lixeira de contatos: exclusão em lote (por etiqueta ou importação) e a
--    reversão só escondem os contatos, que podem ser restaurados até o prazo
--    da empresa (30 dias por padrão) e depois são apagados de vez.
-- Só acrescenta colunas, tabelas e regras: nada existente é apagado.
-- Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

-- ---- Lixeira de contatos ------------------------------------------------------------
-- Contato na lixeira: some de todas as telas e consultas (regra de acesso abaixo).
-- E-mails, telefones e etiquetas vão para deleted_snapshot (e saem das tabelas),
-- para o contato excluído não ser achado por número nem contar nas etiquetas.
alter table contacts add column deleted_at timestamptz;
alter table contacts add column deleted_batch_id uuid;
alter table contacts add column deleted_snapshot jsonb check (deleted_snapshot is null or jsonb_typeof(deleted_snapshot) = 'object');
create index contacts_trash_idx on contacts (tenant_id, deleted_at) where deleted_at is not null;

-- Só quem abre a lixeira (na mesma transação) vê os contatos excluídos.
create function app.show_deleted() returns boolean
language sql stable
set search_path = pg_catalog, pg_temp
as $$ select coalesce(current_setting('app.show_deleted', true), '') = 'on' $$;
grant execute on function app.show_deleted() to crm_app;

drop policy tenant_isolation on contacts;
create policy tenant_isolation on contacts for all to crm_app
  using (tenant_id = (select app.tenant_id()) and (deleted_at is null or (select app.show_deleted())))
  with check (tenant_id = (select app.tenant_id()));

-- Cada exclusão em lote (ou reversão): quem, quando, quantos, por qual etiqueta.
create table contact_deletions (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references tenants (id) on delete cascade,
  kind           text not null check (kind in ('tag', 'import', 'revert')),
  tag_name       text check (tag_name is null or length(tag_name) <= 60),
  import_id      uuid,
  contact_count  int not null default 0 check (contact_count >= 0),
  created_by     uuid,
  created_at     timestamptz not null default now(),
  restored_at    timestamptz,
  restored_by    uuid,
  restored_count int not null default 0 check (restored_count >= 0),
  purged_at      timestamptz,
  unique (tenant_id, id),
  foreign key (tenant_id, created_by) references memberships (tenant_id, id) on delete set null (created_by),
  foreign key (tenant_id, restored_by) references memberships (tenant_id, id) on delete set null (restored_by)
);
create index contact_deletions_tenant_idx on contact_deletions (tenant_id, created_at desc);
alter table contact_deletions enable row level security;
alter table contact_deletions force row level security;
create policy tenant_isolation on contact_deletions for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on contact_deletions to crm_app;

-- Prazo da lixeira de cada empresa.
create table contact_trash_settings (
  tenant_id   uuid primary key references tenants (id) on delete cascade,
  days        int not null default 30 check (days between 1 and 365),
  updated_by  uuid,
  updated_at  timestamptz not null default now(),
  foreign key (tenant_id, updated_by) references memberships (tenant_id, id) on delete set null (updated_by)
);
alter table contact_trash_settings enable row level security;
alter table contact_trash_settings force row level security;
create policy tenant_isolation on contact_trash_settings for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on contact_trash_settings to crm_app;

-- Apaga de vez o que passou do prazo da lixeira (chamado pelo despachante).
create function app.purge_contact_trash(p_limit int)
returns int
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_n int;
begin
  with gone as materialized (
    select c.id
      from contacts c
      left join contact_trash_settings s on s.tenant_id = c.tenant_id
     where c.deleted_at is not null
       and c.deleted_at < now() - make_interval(days => coalesce(s.days, 30))
     order by c.deleted_at
     limit greatest(p_limit, 1)
  )
  delete from contacts c using gone where c.id = gone.id;
  get diagnostics v_n = row_count;
  update contact_deletions d set purged_at = now()
   where d.purged_at is null and d.restored_at is null
     and not exists (select 1 from contacts c where c.deleted_batch_id = d.id);
  return v_n;
end
$$;
grant execute on function app.purge_contact_trash(int) to crm_dispatch;

-- Aniversário não dispara automação para contato na lixeira.
create or replace function app.automation_scan_schedules()
returns int
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  r record;
  v_local timestamp;
  v_today date;
  v_n int := 0;
  v_c int;
begin
  for r in
    select a.id, a.tenant_id, a.trigger, a.filters, t.timezone
      from automation_rules a
      join tenants t on t.id = a.tenant_id and t.status = 'active'
     where a.active and a.trigger->>'type' in ('birthday', 'deal.inactive')
  loop
    v_local := now() at time zone r.timezone;
    v_today := v_local::date;
    if r.trigger->>'type' = 'birthday' then
      if v_local::time >= coalesce(nullif(r.trigger->>'time', '')::time, time '09:00') then
        insert into automation_runs (tenant_id, rule_id, source_key, contact_id)
        select c.tenant_id, r.id, 'aniversario:' || v_today::text || ':' || c.id::text, c.id
          from contacts c
         where c.tenant_id = r.tenant_id and c.anonymized_at is null and c.deleted_at is null and c.birth_day is not null
           and ((c.birth_month = extract(month from v_today) and c.birth_day = extract(day from v_today))
             -- 29 de fevereiro comemora no dia 28 nos anos que não são bissextos.
             or (c.birth_month = 2 and c.birth_day = 29 and extract(month from v_today) = 2 and extract(day from v_today) = 28
                 and extract(day from (date_trunc('year', v_today) + interval '2 months' - interval '1 day')) = 28))
        on conflict (rule_id, source_key) do nothing;
        get diagnostics v_c = row_count;
        v_n := v_n + v_c;
      end if;
    else
      insert into automation_runs (tenant_id, rule_id, source_key, contact_id, deal_id)
      select d.tenant_id, r.id, 'parado:' || d.id::text || ':' || coalesce(d.last_activity_at, d.created_at)::date::text, d.contact_id, d.id
        from deals d
       where d.tenant_id = r.tenant_id and d.status = 'open'
         and coalesce(d.last_activity_at, d.created_at) < now() - make_interval(days => greatest(coalesce((r.trigger->>'days')::int, 7), 1))
         and (r.filters->>'pipelineId' is null or d.pipeline_id = (r.filters->>'pipelineId')::uuid)
         and (r.filters->>'stageId' is null or d.stage_id = (r.filters->>'stageId')::uuid)
      on conflict (rule_id, source_key) do nothing;
      get diagnostics v_c = row_count;
      v_n := v_n + v_c;
    end if;
  end loop;
  return v_n;
end
$$;

-- ---- Importações ---------------------------------------------------------------------
-- Etiqueta da importação, linhas em revisão, sem alteração e a reversão.
alter table imports add column tag_id uuid;
alter table imports add column tag_name text check (tag_name is null or length(tag_name) <= 60);
alter table imports add column review_count int not null default 0 check (review_count >= 0);
alter table imports add column unchanged_count int not null default 0 check (unchanged_count >= 0);
alter table imports add column reverted_at timestamptz;
alter table imports add column reverted_by uuid;
alter table imports add column revert_report jsonb check (revert_report is null or jsonb_typeof(revert_report) = 'object');
alter table imports add constraint imports_tag_fk foreign key (tenant_id, tag_id) references tags (tenant_id, id) on delete set null (tag_id);
alter table imports add constraint imports_reverted_by_fk foreign key (tenant_id, reverted_by) references memberships (tenant_id, id) on delete set null (reverted_by);

-- "review": esperando alguém escolher o contato; "resolved": já decidida na revisão.
alter table import_rows drop constraint import_rows_status_check;
alter table import_rows add constraint import_rows_status_check
  check (status in ('created', 'updated', 'skipped', 'error', 'review', 'resolved'));
-- Linha em revisão: os dados da planilha e os contatos candidatos.
alter table import_rows add column data jsonb check (data is null or jsonb_typeof(data) = 'object');

-- O que cada importação fez em cada contato (base da reversão).
create table import_changes (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references tenants (id) on delete cascade,
  import_id      uuid not null,
  contact_id     uuid not null,
  row_number     int,
  action         text not null check (action in ('created', 'updated')),
  -- Valores antes e depois dos campos que mudaram (nome, cargo, aniversário…).
  before         jsonb not null default '{}'::jsonb check (jsonb_typeof(before) = 'object'),
  after          jsonb not null default '{}'::jsonb check (jsonb_typeof(after) = 'object'),
  fields         text[] not null default '{}',
  -- E-mails, telefones e etiquetas que a importação acrescentou: {"emails": [], "phones": [], "tags": []}.
  added          jsonb not null default '{}'::jsonb check (jsonb_typeof(added) = 'object'),
  changed_at     timestamptz not null default now(),
  -- Resultado da reversão: revertido, conflito (mudou depois), mantido ou nada a fazer.
  revert_status  text check (revert_status is null or revert_status in ('reverted', 'conflict', 'kept', 'skipped')),
  conflict       jsonb check (conflict is null or jsonb_typeof(conflict) = 'object'),
  unique (tenant_id, id),
  foreign key (tenant_id, import_id) references imports (tenant_id, id) on delete cascade,
  foreign key (tenant_id, contact_id) references contacts (tenant_id, id) on delete cascade
);
create index import_changes_import_idx on import_changes (import_id, action);
create index import_changes_contact_idx on import_changes (tenant_id, contact_id);
create index import_changes_conflict_idx on import_changes (import_id) where revert_status = 'conflict';
alter table import_changes enable row level security;
alter table import_changes force row level security;
create policy tenant_isolation on import_changes for all to crm_app
  using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()));
grant select, insert, update, delete on import_changes to crm_app;
