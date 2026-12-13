-- Formulários do CRM (réplica do WTA Forms): isolamento, endereço e busca pública.

select set_config('t.slug_a', (select slug from tenants where id = t.a()), false);
select set_config('t.slug_b', (select slug from tenants where id = t.b()), false);
set role crm_app;
select t.ctx(t.a(), t.ua());
select t.ok((select count(*) from qual_forms) = 1, 'a empresa vê os próprios formulários');
select t.throws($$insert into qual_forms (tenant_id, name, slug, config) values (t.b(), 'X', 'x-1', '{}')$$, '42501', 'não cria formulário de outra empresa');
select t.throws($$insert into qual_forms (tenant_id, name, slug, config) values (t.a(), 'X', 'consultoria', '{}')$$, '23505', 'final do link único na empresa');
select t.throws($$insert into qual_forms (tenant_id, name, slug, config) values (t.a(), 'X', 'Com Espaço', '{}')$$, '23514', 'final do link só com letras minúsculas, números e hífen');
select t.throws($$insert into qual_forms (tenant_id, name, slug, config) values (t.a(), 'X', 'outro', '[]')$$, '23514', 'configuração é um objeto');
insert into qual_forms (tenant_id, name, slug, short_slug, status, config) values (t.a(), 'Curto', 'curto', 'consultoria-consorcio', 'published', '{}');
select t.ok((select count(*) from qual_form_responses where tenant_id = t.b()) = 0, 'não vê respostas de outra empresa');
select t.ctx(t.b(), t.ub());
select t.throws($$insert into qual_forms (tenant_id, name, slug, short_slug, config) values (t.b(), 'Y', 'yy', 'consultoria-consorcio', '{}')$$, '23505', 'link curto único em toda a plataforma');
select t.ctx(null, null);

-- Busca pública (sem contexto): pelo endereço da empresa e pelo link curto.
select t.ok((select count(*) from app.qual_form_public(current_setting('t.slug_a'), 'consultoria')) = 1, 'acha pelo endereço da empresa');
select t.ok((select tenant_id from app.qual_form_public(null, 'consultoria-consorcio')) = t.a(), 'acha pelo link curto');
select t.ok((select count(*) from app.qual_form_public(null, 'consultoria')) = 0, 'final da empresa não vale como link curto');
select t.ok((select count(*) from app.qual_form_public(current_setting('t.slug_b'), 'curto')) = 0, 'outra empresa não abre o formulário');
select t.ok(app.qual_form_owner((select form_id from app.qual_form_public(null, 'consultoria-consorcio')), null) = t.a(), 'dono do formulário');
reset role;
select set_config('t.qresp', (select id::text from qual_form_responses where tenant_id = t.a() limit 1), false);
update tenants set status = 'suspended' where id = t.a();
set role crm_app;
select t.ok(app.qual_form_owner(null, current_setting('t.qresp')::uuid) is null, 'empresa suspensa não recebe respostas');
select t.ok((select count(*) from app.qual_form_public(null, 'consultoria-consorcio')) = 0, 'nem abre a página');
reset role;
update tenants set status = 'active' where id = t.a();
set role crm_app;
select t.ok(app.qual_form_owner(null, current_setting('t.qresp')::uuid) = t.a(), 'dona da resposta');
reset role;
delete from qual_forms where slug = 'curto';

-- Entrega 2: reuniões do Calendly, despachante (parou no meio, Calendly) e gatilhos de formulário.
set role crm_app;
select t.ctx(t.a(), t.ua());
select t.ok((select count(*) from calendly_bookings) = 1, 'a empresa vê as próprias reuniões do Calendly');
select t.throws($$insert into calendly_bookings (tenant_id, form_id, event_uri) values (t.a(), (select id from qual_forms limit 1), 'https://exemplo.test/x')$$,
  '23514', 'só endereços da API do Calendly');
select t.throws($$select * from app.qual_form_abandon_due(10)$$, '42501', 'a aplicação não lê as respostas de todas as empresas');
select t.ctx(null, null);
reset role;
set session_replication_role = replica; -- sem o gatilho que atualiza updated_at
update qual_form_responses set updated_at = now() - interval '1 hour', status = 'in_progress', abandoned_at = null where tenant_id = t.a();
set session_replication_role = origin;
set role crm_dispatch;
select t.ok((select count(*) from app.qual_form_abandon_due(10) where tenant_id = t.a()) = 1, 'despachante acha quem parou no meio');
select t.ok((select count(*) from app.qual_form_calendly_forms(10)) = 0, 'sem token do Calendly, nada a conferir');
reset role;
update qual_form_responses set abandoned_at = now() where tenant_id = t.a();
set role crm_dispatch;
select t.ok((select count(*) from app.qual_form_abandon_due(10) where tenant_id = t.a()) = 0, 'avisa uma vez só');
reset role;

-- Entrega 4: fila de envios (webhooks e API de Conversões).
set role crm_app;
select t.ctx(t.a(), t.ua());
select t.ok((select count(*) from qual_form_deliveries) = 1, 'a empresa vê os próprios envios');
select t.throws($$insert into qual_form_deliveries (tenant_id, form_id, kind, target_name, event, url, payload)
  values (t.a(), (select id from qual_forms limit 1), 'webhook', 'x', 'lead.created', 'file:///etc/passwd', '{}')$$, '23514', 'só endereços http(s)');
select t.throws($$insert into qual_form_deliveries (tenant_id, form_id, kind, target_name, event, url, payload)
  values (t.b(), (select id from qual_forms limit 1), 'webhook', 'x', 'lead.created', 'https://x.test', '{}')$$, '42501', 'não grava envio de outra empresa');
select t.throws($$select * from app.qual_form_deliveries_due(10)$$, '42501', 'a aplicação não lê a fila de todas as empresas');
select t.ctx(null, null);
reset role;
set role crm_dispatch;
select t.ok((select count(*) from app.qual_form_deliveries_due(10) where tenant_id = t.a()) = 1, 'despachante acha os envios na fila');
reset role;
update qual_form_deliveries set status = 'success' where tenant_id = t.a();
set role crm_dispatch;
select t.ok((select count(*) from app.qual_form_deliveries_due(10) where tenant_id = t.a()) = 0, 'enviado não volta para a fila');
reset role;

-- Entrega 6: automação "antes do compromisso".
insert into activities (id, tenant_id, type, title, starts_at, ends_at, owner_membership_id, contact_id)
select t.id(t.a(), 61), t.a(), 'meeting', 'Reunião', now() + interval '50 minutes', now() + interval '95 minutes', owner_membership_id, t.id(t.a(), 2)
  from activities where id = t.id(t.a(), 11);
insert into activities (id, tenant_id, type, title, starts_at, owner_membership_id, contact_id)
select t.id(t.a(), 62), t.a(), 'meeting', 'Reunião depois', now() + interval '5 hours', owner_membership_id, t.id(t.a(), 2)
  from activities where id = t.id(t.a(), 11);
insert into automation_rules (id, tenant_id, name, trigger, actions)
values (t.id(t.a(), 63), t.a(), 'Lembrete', '{"type": "activity.before", "minutes": 60, "activityType": "meeting"}', '[{"type": "add_tag", "tagId": "x"}]');
set role crm_dispatch;
select app.automation_scan_schedules();
reset role;
select t.ok((select count(*) from automation_runs where rule_id = t.id(t.a(), 63)) = 1, 'só a reunião que começa dentro de 1 hora');
select t.ok((select source_key from automation_runs where rule_id = t.id(t.a(), 63)) like 'antes:' || t.id(t.a(), 61)::text || ':%', 'a reunião certa');
set role crm_dispatch;
select app.automation_scan_schedules();
reset role;
select t.ok((select count(*) from automation_runs where rule_id = t.id(t.a(), 63)) = 1, 'uma vez só');
update activities set starts_at = now() + interval '40 minutes', ends_at = null where id = t.id(t.a(), 61);
set role crm_dispatch;
select app.automation_scan_schedules();
reset role;
select t.ok((select count(*) from automation_runs where rule_id = t.id(t.a(), 63)) = 2, 'remarcada: avisa de novo para o novo horário');
update activities set status = 'canceled' where id = t.id(t.a(), 62);

-- Entrega 7: gasto por anúncio.
set role crm_app;
select t.ctx(t.a(), t.ua());
select t.ok((select count(*) from ad_insights) = 1, 'a empresa vê o próprio gasto por anúncio');
select t.throws($$insert into ad_insights (tenant_id, ad_account_id, day, ad_id) values (t.a(), t.id(t.a(), 28), current_date, 'abc')$$, '23514', 'id do anúncio só com números');
select t.throws($$insert into ad_insights (tenant_id, ad_account_id, day, ad_id) values (t.b(), t.id(t.b(), 28), current_date, '1')$$, '42501', 'não grava gasto de outra empresa');
select t.ctx(null, null);
reset role;

-- Google Agenda e Contatos.
set role crm_app;
select t.ctx(t.a(), t.ua());
select t.ok((select count(*) from google_connections) = 2, 'a empresa vê as próprias contas Google (agenda e contatos)');
select t.ok((select count(*) from google_settings) = 1, 'a empresa vê só a própria credencial do Google');
select t.ok((select count(*) from google_event_links) = 1 and (select count(*) from google_contact_links) = 1, 'e os vínculos dela');
select t.throws($$insert into google_connections (tenant_id, membership_id, purpose, email, secret) values (t.b(), (select membership_id from google_connections limit 1), 'calendar', 'x@y.z', '\x00')$$, '42501', 'não grava conta de outra empresa');
select t.throws($$select * from app.google_sync_due(10)$$, '42501', 'a aplicação não lê as contas de todas as empresas');
select t.ctx(null, null);
reset role;
set role crm_dispatch;
select t.ok((select count(*) from app.google_sync_due(10) where tenant_id = t.a()) = 2, 'despachante acha as contas ligadas');
reset role;
select t.throws($$insert into google_connections (tenant_id, membership_id, purpose, email, secret, contacts_enabled) select tenant_id, id, 'contacts', 'outra@gmail.test', '\x00', true from memberships where tenant_id = t.a() and id <> (select membership_id from google_connections where tenant_id = t.a() limit 1) limit 1$$, '23505', 'uma conta de contatos por empresa');
select t.throws($$insert into google_connections (tenant_id, membership_id, purpose, email, secret, contacts_enabled) values (t.a(), (select membership_id from google_connections where tenant_id = t.a() limit 1), 'calendar', 'x@gmail.test', '\x00', true)$$, '23514', 'contatos só numa conexão de contatos');

-- Vendas na Greenn (webhook por empresa).
set role crm_app;
select t.ctx(t.a(), t.ua());
select t.ok((select count(*) from sales_webhooks) = 1 and (select count(*) from sales_events) = 1, 'a empresa vê o próprio webhook e as próprias vendas');
select t.throws($$insert into sales_webhooks (tenant_id) values (t.a())$$, '23505', 'um webhook da Greenn por empresa');
select t.throws($$insert into sales_events (tenant_id, webhook_id, fingerprint, kind) values (t.b(), t.id(t.b(), 66), 'x', 'greenn.paid')$$, '42501', 'não grava venda de outra empresa');
select t.throws($$insert into sales_events (tenant_id, webhook_id, fingerprint, kind) values (t.a(), t.id(t.a(), 66), 'fp-' || t.a()::text, 'greenn.paid')$$, '23505', 'aviso repetido fica uma vez só');
select t.ok((select tenant_id from app.sales_webhook_lookup(t.id(t.a(), 66))) = t.a(), 'endereço assinado acha a empresa do webhook');
select t.ctx(null, null);
reset role;

-- WhatsApp oficial por QR code: app da Meta da WTA, cliques em anúncio e compras devolvidas.
set role crm_app;
select t.ctx(t.a(), t.ua());
select t.ok((select count(*) from whatsapp_ad_clicks where tenant_id <> t.a()) = 0 and (select count(*) from meta_conversions where tenant_id <> t.a()) = 0, 'a empresa não vê cliques e compras de outra');
insert into contacts (id, tenant_id, first_name) values (t.id(t.a(), 68), t.a(), 'Clique');
insert into channel_accounts (id, tenant_id, kind, name, status, external_id) values (t.id(t.a(), 70), t.a(), 'whatsapp_cloud', 'Anúncios', 'pending', '109876543210');
insert into whatsapp_ad_clicks (id, tenant_id, channel_account_id, contact_id, ctwa_clid) values (t.id(t.a(), 69), t.a(), t.id(t.a(), 70), t.id(t.a(), 68), 'clid-teste');
insert into meta_conversions (tenant_id, click_id, event_name, source, source_id) values (t.a(), t.id(t.a(), 69), 'Purchase', 'greenn', 'venda-teste');
select t.throws($$insert into meta_conversions (tenant_id, click_id, event_name, source, source_id) values (t.a(), t.id(t.a(), 69), 'Purchase', 'greenn', 'venda-teste')$$, '23505', 'a mesma venda vai uma vez só');
select t.throws($$insert into whatsapp_ad_clicks (tenant_id, channel_account_id, contact_id, ctwa_clid) values (t.a(), t.id(t.a(), 70), t.id(t.a(), 68), 'clid-teste')$$, '23505', 'o mesmo clique fica uma vez só');
select t.throws($$insert into meta_platform_app (app_id) values ('123456')$$, '42501', 'empresa não muda o app da Meta da plataforma');
select t.ctx(null, null);
reset role;
set role crm_dispatch;
select t.ok((select count(*) from app.meta_conversions_due(50)) >= 1, 'o despachante vê as compras pendentes');
reset role;

-- Compra de quem chegou por anúncio entra na fila (uma vez só).
insert into timeline_entries (tenant_id, kind, contact_id, data)
values (t.a(), 'greenn.paid', t.id(t.a(), 68), '{"saleEventId": "venda-fila", "amountCents": 9700}');
set role crm_dispatch;
select t.ok(app.meta_conversions_scan() = 1, 'venda aprovada de quem clicou no anúncio entra na fila');
select t.ok(app.meta_conversions_scan() = 0, 'e só uma vez');
reset role;
select t.ok((select value_cents from meta_conversions where source_id = 'venda-fila') = 9700, 'com o valor da venda');
