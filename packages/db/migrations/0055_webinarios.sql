-- 0055_webinarios
-- Webinários automáticos: o webinário (configuração: vídeo do YouTube ou do Bunny,
-- horários, sala, chat, oferta com teste A/B, CRM), as inscrições (cada pessoa com a
-- sessão dela, o que assistiu, se clicou na oferta e se comprou), as mensagens (chat
-- da sala, mensagens da equipe, suporte com a IA ou com a equipe) e a retenção por
-- minuto. A página pública fica em forms.wtatech.com.br/w/{slug}.
-- Só cria tabelas e funções novas e acrescenta os gatilhos de webinário às automações.
-- Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

create table webinars (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenants (id) on delete cascade,
  name          text not null check (length(btrim(name)) between 1 and 200),
  -- Link exclusivo, único em toda a plataforma: forms.wtatech.com.br/w/{slug}.
  slug          text not null check (slug ~ '^[a-z0-9][a-z0-9-]{2,60}$'),
  status        text not null default 'draft' check (status in ('draft', 'published', 'paused', 'archived')),
  config        jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  published_at  timestamptz,
  created_by    uuid,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, created_by) references memberships (tenant_id, id) on delete set null (created_by)
);
create unique index webinars_slug_key on webinars (slug);
create trigger webinars_updated_at before update on webinars
  for each row execute function app.set_updated_at();

create table webinar_registrations (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references tenants (id) on delete cascade,
  webinar_id      uuid not null,
  -- Só o navegador de quem se inscreveu (com o token) entra na sala; guardado como hash.
  token_hash      bytea not null,
  name            text check (name is null or length(name) <= 200),
  email           text check (email is null or length(email) <= 320),
  phone           text check (phone is null or length(phone) <= 40),
  -- Início da sessão desta pessoa (horário fixo, a próxima sessão "just in time" ou o clique).
  session_at      timestamptz not null,
  -- Variante da oferta (teste A/B/C/D).
  variant         text not null default 'A' check (variant in ('A', 'B', 'C', 'D')),
  tracking        jsonb not null default '{}'::jsonb check (jsonb_typeof(tracking) = 'object'),
  joined_at       timestamptz,
  last_seen_at    timestamptz,
  -- Segundo mais longe do vídeo que a pessoa assistiu e quanto tempo ficou na sala.
  max_second      int not null default 0 check (max_second >= 0),
  watched_seconds int not null default 0 check (watched_seconds >= 0),
  replay          boolean not null default false,
  offer_seen_at   timestamptz,
  offer_clicked_at timestamptz,
  purchased_at    timestamptz,
  purchase_cents  bigint check (purchase_cents is null or purchase_cents >= 0),
  -- Etapas já mandadas para o CRM (etiquetas e gatilhos uma vez só).
  crm_sync        jsonb not null default '{}'::jsonb check (jsonb_typeof(crm_sync) = 'object'),
  contact_id      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, webinar_id) references webinars (tenant_id, id) on delete cascade,
  foreign key (tenant_id, contact_id) references contacts (tenant_id, id) on delete set null (contact_id)
);
create index webinar_registrations_webinar_idx on webinar_registrations (tenant_id, webinar_id, created_at desc);
create index webinar_registrations_session_idx on webinar_registrations (tenant_id, webinar_id, session_at);
create index webinar_registrations_contact_idx on webinar_registrations (tenant_id, contact_id) where contact_id is not null;
create trigger webinar_registrations_updated_at before update on webinar_registrations
  for each row execute function app.set_updated_at();

create table webinar_messages (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references tenants (id) on delete cascade,
  webinar_id      uuid not null,
  registration_id uuid,
  -- attendee: chat da sala; team: equipe no chat; support_in / support_out: suporte
  -- particular (pergunta da pessoa / resposta da IA ou da equipe).
  kind            text not null check (kind in ('attendee', 'team', 'support_in', 'support_out')),
  author_name     text not null check (length(btrim(author_name)) between 1 and 80),
  text            text not null check (length(btrim(text)) between 1 and 1000),
  session_at      timestamptz,
  -- Em que segundo do vídeo foi escrita (para reaparecer no mesmo ponto nas próximas sessões).
  video_second    int not null default 0 check (video_second >= 0),
  -- Comentário real aprovado pela equipe para reaparecer nas próximas sessões.
  replay_approved boolean not null default false,
  by_ai           boolean not null default false,
  hidden          boolean not null default false,
  created_at      timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, webinar_id) references webinars (tenant_id, id) on delete cascade,
  foreign key (tenant_id, registration_id) references webinar_registrations (tenant_id, id) on delete cascade
);
create index webinar_messages_session_idx on webinar_messages (tenant_id, webinar_id, session_at, created_at);
create index webinar_messages_replay_idx on webinar_messages (tenant_id, webinar_id, video_second) where replay_approved and not hidden;
create index webinar_messages_support_idx on webinar_messages (tenant_id, webinar_id, created_at desc) where kind in ('support_in', 'support_out');

-- Retenção: quantas pessoas estavam assistindo em cada minuto do vídeo.
create table webinar_minutes (
  tenant_id   uuid not null references tenants (id) on delete cascade,
  webinar_id  uuid not null,
  minute      int not null check (minute >= 0),
  viewers     int not null default 0,
  primary key (tenant_id, webinar_id, minute),
  foreign key (tenant_id, webinar_id) references webinars (tenant_id, id) on delete cascade
);

do $$
declare t text;
begin
  foreach t in array array['webinars', 'webinar_registrations', 'webinar_messages', 'webinar_minutes'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I for all to crm_app using (tenant_id = (select app.tenant_id())) with check (tenant_id = (select app.tenant_id()))', t);
    execute format('grant select, insert, update, delete on %I to crm_app', t);
  end loop;
end $$;

-- Página pública: de qual empresa é o webinário, pelo link. Só empresas ativas.
create function app.webinar_public(p_slug text)
returns table (tenant_id uuid, webinar_id uuid)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select w.tenant_id, w.id from public.webinars w
  join public.tenants t on t.id = w.tenant_id and t.status = 'active'
  where w.slug = lower(p_slug) and w.status <> 'archived'
  limit 1
$$;
revoke all on function app.webinar_public(text) from public;
grant execute on function app.webinar_public(text) to crm_app;

-- Envios do navegador (sala, chat, suporte): de qual empresa é a inscrição. Só empresas ativas.
create function app.webinar_owner(p_registration_id uuid)
returns uuid
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select t.id from public.tenants t
  where t.status = 'active'
    and t.id = (select r.tenant_id from public.webinar_registrations r where r.id = p_registration_id)
$$;
revoke all on function app.webinar_owner(uuid) from public;
grant execute on function app.webinar_owner(uuid) to crm_app;

-- Link livre? (o link é único em toda a plataforma; a empresa não vê os webinários das outras).
create function app.webinar_slug_taken(p_slug text, p_except uuid)
returns boolean
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select exists (select 1 from public.webinars w where w.slug = lower(p_slug) and w.id is distinct from p_except)
$$;
revoke all on function app.webinar_slug_taken(text, uuid) from public;
grant execute on function app.webinar_slug_taken(text, uuid) to crm_app;

-- Automações: gatilhos de webinário (inscreveu, entrou, clicou na oferta, comprou, não
-- compareceu), de um webinário escolhido (webinarId) ou de todos.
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
           a.trigger->>'productId' as product_id, a.trigger->>'webinarId' as webinar_id, a.last_event_at
      from automation_rules a
      join tenants t on t.id = a.tenant_id and t.status = 'active'
     where a.active and a.trigger->>'type' in
       ('contact.created', 'lead.created', 'deal.created', 'deal.stage_changed', 'deal.won', 'deal.lost', 'message.received',
        'form.lead_created', 'form.answered', 'form.qualified', 'form.not_qualified', 'form.completed', 'form.scheduled', 'form.abandoned',
        'greenn.paid', 'greenn.waiting_payment', 'greenn.refused', 'greenn.refunded',
        'greenn.subscription_active', 'greenn.subscription_canceled', 'greenn.abandoned',
        'webinar.registered', 'webinar.attended', 'webinar.offer_clicked', 'webinar.purchased', 'webinar.missed', 'webinar.left_early')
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
       -- Gatilho de webinário: só o webinário escolhido (sem escolha, todos).
       and (r.webinar_id is null or r.webinar_id = '' or e.data->>'webinarId' = r.webinar_id)
    on conflict (rule_id, source_key) do nothing;
    get diagnostics v_c = row_count;
    v_n := v_n + v_c;
    update automation_rules set last_event_at = v_until where id = r.id and last_event_at < v_until;
  end loop;
  return v_n;
end
$$;

-- Despachante: inscrições cuja sessão acabou e que ainda não foram classificadas
-- (compareceu / não compareceu / saiu antes da oferta), para as etiquetas e gatilhos.
create function app.webinar_sessions_ended(p_limit int)
returns table (tenant_id uuid, registration_id uuid)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select r.tenant_id, r.id
    from public.webinar_registrations r
    join public.webinars w on w.id = r.webinar_id and w.tenant_id = r.tenant_id
    join public.tenants t on t.id = r.tenant_id and t.status = 'active'
   where coalesce(r.crm_sync->>'ended', '') = ''
     and r.session_at + make_interval(secs => case when (w.config->'video'->>'durationSeconds') ~ '^\d{2,6}$' then (w.config->'video'->>'durationSeconds')::int else 3600 end) + interval '15 minutes' < now()
   order by r.session_at
   limit least(greatest(p_limit, 1), 200)
$$;
revoke all on function app.webinar_sessions_ended(int) from public;
grant execute on function app.webinar_sessions_ended(int) to crm_dispatch;
