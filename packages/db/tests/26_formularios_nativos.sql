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
