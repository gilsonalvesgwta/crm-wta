-- 0040_mover_etapa_em_massa
-- Mover vários negócios de etapa de uma vez pode ser feito sem disparar as
-- automações de "mudou de etapa" (evento marcado com silent = true).
-- Só substitui a função de leitura dos eventos (mesma assinatura e permissões).

set local role crm_owner;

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
    select a.id, a.tenant_id, a.trigger->>'type' as kind, a.last_event_at
      from automation_rules a
      join tenants t on t.id = a.tenant_id and t.status = 'active'
     where a.active and a.trigger->>'type' in
       ('contact.created', 'lead.created', 'deal.created', 'deal.stage_changed', 'deal.won', 'deal.lost', 'message.received')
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
    on conflict (rule_id, source_key) do nothing;
    get diagnostics v_c = row_count;
    v_n := v_n + v_c;
    update automation_rules set last_event_at = v_until where id = r.id and last_event_at < v_until;
  end loop;
  return v_n;
end
$$;

-- Gatilhos agendados: aniversário (no horário da regra, no fuso da empresa) e

