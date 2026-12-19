-- Compra aprovada (todos os produtos): uma execução por pedido, com o produto principal.

insert into automation_rules (id, tenant_id, name, trigger, actions, last_event_at)
values (t.id(t.a(), 90), t.a(), 'Boas-vindas compra', '{"type": "greenn.paid"}', '[{"type": "add_note", "text": "Comprou"}]', now() - interval '1 hour'),
       (t.id(t.a(), 91), t.a(), 'Só o bump', '{"type": "greenn.paid", "productId": "555"}', '[{"type": "add_note", "text": "Bump"}]', now() - interval '1 hour');
insert into contacts (id, tenant_id, first_name) values (t.id(t.a(), 97), t.a(), 'Pedido Dois'), (t.id(t.a(), 98), t.a(), 'Pedido Três');
insert into sales_products (tenant_id, product_id, role) values (t.a(), '555', 'order_bump');
-- O order bump chega antes do principal (e é o de maior valor só para provar que o papel manda).
insert into timeline_entries (id, tenant_id, kind, contact_id, occurred_at, data) values
  (t.id(t.a(), 92), t.a(), 'greenn.paid', t.id(t.a(), 2), now() - interval '3 minutes', '{"productId": "555", "amountCents": 99900}'),
  (t.id(t.a(), 93), t.a(), 'greenn.paid', t.id(t.a(), 2), now() - interval '3 minutes' + interval '1 second', '{"productId": "777", "amountCents": 9700}');
set role crm_dispatch;
select app.automation_scan_events();
reset role;
select t.ok((select array_agg(source_key) from automation_runs where rule_id = t.id(t.a(), 90)) = array['evento:' || t.id(t.a(), 93)::text],
  'uma mensagem por pedido, com o produto principal');
select t.ok((select count(*) from automation_runs where rule_id = t.id(t.a(), 91)) = 1, 'gatilho com produto escolhido continua igual');

-- Outra compra do mesmo pedido que chega depois não dispara de novo.
insert into timeline_entries (tenant_id, kind, contact_id, occurred_at, data)
values (t.a(), 'greenn.paid', t.id(t.a(), 2), now() - interval '2 minutes', '{"productId": "888", "amountCents": 2700}');
set role crm_dispatch;
select app.automation_scan_events();
reset role;
select t.ok((select count(*) from automation_runs where rule_id = t.id(t.a(), 90)) = 1, 'upsell do mesmo pedido não repete a mensagem');

-- Sem papel definido: vale a compra de maior valor. Compra recente espera os 45 s.
update automation_rules set last_event_at = now() - interval '10 minutes' where id = t.id(t.a(), 90);
insert into timeline_entries (id, tenant_id, kind, contact_id, occurred_at, data) values
  (t.id(t.a(), 94), t.a(), 'greenn.paid', t.id(t.a(), 97), now() - interval '90 seconds', '{"productId": "901", "amountCents": 2700}'),
  (t.id(t.a(), 95), t.a(), 'greenn.paid', t.id(t.a(), 97), now() - interval '89 seconds', '{"productId": "902", "amountCents": 19700}'),
  (t.id(t.a(), 96), t.a(), 'greenn.paid', t.id(t.a(), 98), now() - interval '5 seconds', '{"productId": "903", "amountCents": 4700}');
set role crm_dispatch;
select app.automation_scan_events();
reset role;
select t.ok(exists (select 1 from automation_runs where rule_id = t.id(t.a(), 90) and source_key = 'evento:' || t.id(t.a(), 95)::text)
  and not exists (select 1 from automation_runs where rule_id = t.id(t.a(), 90) and source_key = 'evento:' || t.id(t.a(), 94)::text),
  'sem papel: a compra de maior valor');
select t.ok(not exists (select 1 from automation_runs where rule_id = t.id(t.a(), 90) and source_key = 'evento:' || t.id(t.a(), 96)::text),
  'compra de agora espera os avisos do pedido');
