-- Painel do cliente: link público e público dos anúncios.

set role crm_app;
select t.ok(app.client_report_owner(encode(sha256(t.a()::text::bytea), 'hex')) = t.a(), 'o link aponta para a empresa certa');
select t.ok(app.client_report_owner(repeat('0', 64)) is null, 'link desconhecido não abre nada');
select t.ctx(t.a(), t.ua());
select t.ok((select count(*) from client_reports) = 1 and (select count(*) from ad_audience) = 1, 'a empresa vê só o próprio painel e público');
select t.throws($$update client_reports set tax_percent = 120$$, '23514', 'imposto até 100%');
select t.throws($$insert into ad_audience (tenant_id, ad_account_id, day, dimension, value) values (t.a(), t.id(t.a(), 28), current_date, 'pais', 'BR')$$, '23514', 'só idade e gênero');
select t.throws($$insert into client_reports (tenant_id) values (t.b())$$, '42501', 'não cria painel de outra empresa');
select t.ok(t.affected($$update client_reports set share_token_hash = null where tenant_id = t.a()$$) = 1, 'desliga o link');
select t.ctx(null, null);
select t.ok(app.client_report_owner(encode(sha256(t.a()::text::bytea), 'hex')) is null, 'link desligado não abre mais');
reset role;
