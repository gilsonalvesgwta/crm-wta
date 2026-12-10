-- Formulários externos: isolamento por empresa, limites e a busca do envio (endereço assinado).

set role crm_app;
select t.ctx(t.a(), t.ua());
insert into lead_forms (tenant_id, name) values (t.a(), 'Página de captura');
select t.ok((select count(*) from lead_forms) = 2, 'a empresa vê os próprios formulários');
select t.throws($$insert into lead_forms (tenant_id, name) values (t.b(), 'Outra')$$, '42501', 'não cria formulário de outra empresa');
select t.throws($$insert into lead_forms (tenant_id, name) values (t.a(), ' ')$$, '23514', 'nome obrigatório');
select t.throws($$insert into lead_forms (tenant_id, name, redirect_url) values (t.a(), 'X', 'javascript:alert(1)')$$, '23514', 'página de obrigado só http(s)');
select t.throws($$insert into lead_forms (tenant_id, name, tag_ids) values (t.a(), 'X', array_fill(gen_random_uuid(), array[11]))$$, '23514', 'no máximo 10 etiquetas');
select t.ctx(t.b(), null);
select t.ok((select count(*) from lead_forms where name = 'Página de captura') = 0, 'outra empresa não vê');
select t.ctx(null, null);
reset role;

select set_config('t.lead_form', (select id::text from lead_forms where tenant_id = t.a() limit 1), false);
set role crm_app;
select t.ok((select tenant_id from app.lead_form_lookup(current_setting('t.lead_form')::uuid)) = t.a(),
  'o envio acha a empresa pelo identificador do formulário');
reset role;
update tenants set status = 'suspended' where id = t.a();
set role crm_app;
select t.ok((select count(*) from app.lead_form_lookup(current_setting('t.lead_form')::uuid)) = 0,
  'empresa suspensa não recebe');
reset role;
update tenants set status = 'active' where id = t.a();
delete from lead_forms where tenant_id = t.a() and name = 'Página de captura';

-- Resposta enviada aos poucos: um registro por identificador da resposta, por formulário.
set role crm_app;
select t.ctx(t.a(), t.ua());
select t.ok((select count(*) from lead_form_responses) = 1, 'a empresa vê as próprias respostas');
select t.throws($$insert into lead_form_responses (tenant_id, form_id, response_key)
  values (t.a(), (select form_id from lead_form_responses limit 1), 'resp-1')$$, '23505', 'o mesmo identificador não se repete no formulário');
select t.throws($$insert into lead_form_responses (tenant_id, form_id, response_key)
  values (t.a(), (select form_id from lead_form_responses limit 1), '')$$, '23514', 'identificador obrigatório');
select t.throws($$insert into lead_form_responses (tenant_id, form_id, response_key)
  values (t.b(), (select form_id from lead_form_responses limit 1), 'x')$$, '42501', 'não grava resposta de outra empresa');
select t.ok((select count(*) from lead_form_responses where tenant_id = t.b()) = 0, 'não vê as respostas de outra empresa');
select t.ctx(null, null);
reset role;
