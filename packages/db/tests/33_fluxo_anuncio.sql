-- Gatilho "Quando a pessoa chega por um anúncio" (WhatsApp oficial).

set role crm_app;
select t.ctx(t.a(), t.ua());
select t.ok(t.affected($$insert into ig_flows (tenant_id, channel_account_id, name, trigger_type, draft, channel) values (t.a(), t.id(t.a(), 25), 'Anúncio', 'wa_ad', '{}', 'whatsapp')$$) = 1,
  'fluxo de anúncio no WhatsApp');
select t.throws($$insert into ig_flows (tenant_id, channel_account_id, name, trigger_type, draft) values (t.a(), t.id(t.a(), 25), 'X', 'wa_ad', '{}')$$,
  '23514', 'gatilho de anúncio precisa do canal whatsapp');
select t.ctx(null, null);
reset role;
