-- Nicho imobiliária.

set role crm_app;
select t.ctx(t.a(), t.ua());
select t.ok(t.affected($$update tenants set niche = 'imobiliaria' where id = t.a()$$) = 1, 'aceita o nicho imobiliária');
select t.ok(t.affected($$update tenants set niche = 'consorcio' where id = t.a()$$) = 1, 'volta para consórcio');
select t.throws($$update tenants set niche = 'corretor' where id = t.a()$$, '23514', 'nicho fora da lista continua recusado');
select t.ctx(null, null);
reset role;
