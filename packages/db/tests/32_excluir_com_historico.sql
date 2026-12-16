-- Excluir negócio ou lead que tem origem (UTM) gravada: o vínculo fica vazio, o histórico fica.

set role crm_app;
select t.ctx(t.a(), t.ua());
insert into deals (tenant_id, pipeline_id, stage_id, title)
  select t.a(), s.pipeline_id, s.id, 'Negócio com origem' from pipeline_stages s where s.tenant_id = t.a() and s.kind = 'open' limit 1;
insert into attribution_touches (tenant_id, contact_id, deal_id, recorded_via, source, medium)
  values (t.a(), t.id(t.a(), 2), (select id from deals where title = 'Negócio com origem'), 'form', 'facebook', 'paid');
select t.throws($$update attribution_touches set source = 'outra' where source = 'facebook'$$, '42501', 'origem continua sem alteração direta');
select t.throws($$update attribution_touches set deal_id = null where source = 'facebook'$$, '42501', 'nem esvaziar o vínculo direto');
delete from deals where title = 'Negócio com origem';
select t.ok((select count(*) from deals where title = 'Negócio com origem') = 0, 'exclui o negócio que tem origem gravada');
select t.ok((select deal_id from attribution_touches where source = 'facebook') is null, 'a origem fica, sem o negócio');
select t.ctx(null, null);
reset role;
