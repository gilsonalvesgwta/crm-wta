-- Nicho da empresa e papel dos produtos vendidos.

set role crm_app;
select t.ctx(t.a(), t.ua());
select t.ok((select niche from tenants where id = t.a()) = 'consorcio', 'empresa começa no nicho consórcio (como antes)');
select t.ok(t.affected($$update tenants set niche = 'infoproduto' where id = t.a()$$) = 1, 'muda o nicho');
select t.throws($$update tenants set niche = 'padaria' where id = t.a()$$, '23514', 'nicho fora da lista');
select t.throws($$update tenants set status = 'archived' where id = t.a()$$, '42501', 'continua sem poder mudar a situação da empresa');
select t.ok(t.affected($$insert into sales_products (tenant_id, product_id, role) values (t.a(), '210565', 'order_bump')$$) = 1, 'classifica o produto');
select t.throws($$insert into sales_products (tenant_id, product_id, role) values (t.a(), '9', 'brinde')$$, '23514', 'papel fora da lista');
select t.throws($$insert into sales_products (tenant_id, product_id, role) values (t.b(), '9', 'main')$$, '42501', 'não classifica produto de outra empresa');
select t.ctx(t.b(), t.ub());
select t.ok((select count(*) from sales_products where product_id = '210565') = 0, 'não vê a classificação de outra empresa');
select t.ctx(null, null);
reset role;
