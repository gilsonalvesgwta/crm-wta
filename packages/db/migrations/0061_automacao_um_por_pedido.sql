-- 0061_automacao_um_por_pedido
-- Automação "Compra aprovada" de todos os produtos: produto principal e order bump do
-- mesmo pedido chegavam como duas compras e a mensagem saía duas vezes. Agora vale uma
-- execução por pedido (mesmo comprador em até 30 min), com o produto principal.
-- Com um produto escolhido no gatilho, nada muda. Só troca a função.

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
  v_rule_until timestamptz;
  v_order boolean;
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
    -- Compra aprovada sem produto escolhido: uma execução por pedido (o mesmo comprador em
    -- até 30 min). Espera 45 s para os avisos do pedido chegarem e usa o produto principal
    -- (pelo papel em Vendas; sem papel, a compra de maior valor).
    v_order := r.kind = 'greenn.paid' and coalesce(r.product_id, '') = '';
    v_rule_until := case when v_order then v_until - interval '45 seconds' else v_until end;
    insert into automation_runs (tenant_id, rule_id, source_key, contact_id, deal_id, lead_id)
    select e.tenant_id, r.id, 'evento:' || e.id::text, e.contact_id, e.deal_id, e.lead_id
      from timeline_entries e
     where e.tenant_id = r.tenant_id and e.kind = r.kind
       and e.occurred_at > r.last_event_at and e.occurred_at <= v_rule_until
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
       and (not v_order or e.contact_id is null or (
         -- Outra compra do mesmo pedido já disparou esta automação.
         not exists (select 1 from timeline_entries p
                      where p.tenant_id = e.tenant_id and p.kind = 'greenn.paid' and p.contact_id = e.contact_id and p.id <> e.id
                        and p.occurred_at between e.occurred_at - interval '30 minutes' and e.occurred_at + interval '30 minutes'
                        and exists (select 1 from automation_runs ar where ar.rule_id = r.id and ar.source_key = 'evento:' || p.id::text))
         -- E esta é a compra principal do pedido.
         and e.id = (select p.id from timeline_entries p
                       left join sales_products sp on sp.tenant_id = p.tenant_id and sp.product_id = p.data->>'productId'
                      where p.tenant_id = e.tenant_id and p.kind = 'greenn.paid' and p.contact_id = e.contact_id
                        and p.occurred_at between e.occurred_at - interval '30 minutes' and e.occurred_at + interval '30 minutes'
                        and p.occurred_at <= v_rule_until
                      order by (coalesce(sp.role, 'main') <> 'main'),
                               case when p.data->>'amountCents' ~ '^[0-9]{1,15}$' then (p.data->>'amountCents')::bigint else 0 end desc,
                               p.occurred_at, p.id
                      limit 1)))
    on conflict (rule_id, source_key) do nothing;
    get diagnostics v_c = row_count;
    v_n := v_n + v_c;
    update automation_rules set last_event_at = v_rule_until where id = r.id and last_event_at < v_rule_until;
  end loop;
  return v_n;
end
$$;
