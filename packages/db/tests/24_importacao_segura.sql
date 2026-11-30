-- Importação reversível e lixeira de contatos.

insert into contacts (id, tenant_id, first_name) values ('00000000-0000-7000-8000-00000000ce01', t.a(), 'Lixeira');
insert into contact_phones (tenant_id, contact_id, e164, is_primary) values (t.a(), '00000000-0000-7000-8000-00000000ce01', '+5511988887777', true);

set role crm_app;
select t.ctx(t.a(), t.ua());
select t.ok((select count(*) from contacts where id = '00000000-0000-7000-8000-00000000ce01') = 1, 'contato visível antes de excluir');
select t.throws($$update contacts set deleted_at = now() where id = '00000000-0000-7000-8000-00000000ce01'$$, '42501', 'excluir só com a lixeira aberta');
select set_config('app.show_deleted', 'on', false);
update contacts set deleted_at = now() where id = '00000000-0000-7000-8000-00000000ce01';
select set_config('app.show_deleted', 'off', false);
select t.ok((select count(*) from contacts where id = '00000000-0000-7000-8000-00000000ce01') = 0, 'contato na lixeira some das consultas');
select t.ok(t.affected($$update contacts set first_name = 'Mudou' where id = '00000000-0000-7000-8000-00000000ce01'$$) = 0, 'contato na lixeira não é alterado sem abrir a lixeira');
select set_config('app.show_deleted', 'on', false);
select t.ok((select count(*) from contacts where id = '00000000-0000-7000-8000-00000000ce01') = 1, 'lixeira aberta mostra o contato');
select t.ctx(t.b(), null);
select t.ok((select count(*) from contacts where id = '00000000-0000-7000-8000-00000000ce01') = 0, 'outra empresa não vê a lixeira');
select t.ctx(t.a(), t.ua());
update contacts set deleted_at = null where id = '00000000-0000-7000-8000-00000000ce01';
select set_config('app.show_deleted', 'off', false);
select t.ok((select count(*) from contacts where id = '00000000-0000-7000-8000-00000000ce01') = 1, 'restaurado volta a aparecer');

-- Histórico da importação.
insert into files (id, tenant_id, original_name, content_type, size_bytes, sha256, storage_key, purpose)
  values ('00000000-0000-7000-8000-00000000ce0f', t.a(), 'base.csv', 'text/csv', 10, decode(repeat('aa', 32), 'hex'), t.a()::text || '/imp/ce0f', 'import');
insert into imports (id, tenant_id, entity, file_id, mapping, tag_name)
  values ('00000000-0000-7000-8000-00000000ce1a', t.a(), 'contacts', '00000000-0000-7000-8000-00000000ce0f', '{}', 'IMPORTACAO_TESTE');
insert into import_rows (tenant_id, import_id, row_number, status, data)
  values (t.a(), '00000000-0000-7000-8000-00000000ce1a', 2, 'review', '{"reason": "dois contatos"}');
insert into import_changes (tenant_id, import_id, contact_id, action, before, after, fields)
  values (t.a(), '00000000-0000-7000-8000-00000000ce1a', '00000000-0000-7000-8000-00000000ce01', 'updated', '{"job_title": null}', '{"job_title": "Gerente"}', '{job_title}');
select t.throws($$insert into import_changes (tenant_id, import_id, contact_id, action) values (t.a(), '00000000-0000-7000-8000-00000000ce1a', '00000000-0000-7000-8000-00000000ce01', 'deleted')$$, '23514', 'ação da importação só criado ou atualizado');
select t.throws($$insert into contact_deletions (tenant_id, kind) values (t.b(), 'tag')$$, '42501', 'não registra exclusão em outra empresa');
select t.throws($$update contact_trash_settings set days = 0 where tenant_id = t.a()$$, '23514', 'lixeira guarda de 1 a 365 dias');
select t.ctx(t.b(), null);
select t.ok((select count(*) from import_changes) = 0, 'outra empresa não vê o histórico da importação');
select t.ctx(null, null);
reset role;

-- Passou do prazo: o despachante apaga de vez.
update contacts set deleted_at = now() - interval '31 days' where id = '00000000-0000-7000-8000-00000000ce01';
set role crm_dispatch;
select t.ok(app.purge_contact_trash(100) >= 1, 'lixeira vencida é apagada de vez');
reset role;
select t.ok(not exists (select 1 from contacts where id = '00000000-0000-7000-8000-00000000ce01'), 'contato apagado depois do prazo');

-- Busca de nomes do WhatsApp: uma por empresa e isolada.
set role crm_app;
select t.ctx(t.a(), t.ua());
delete from whatsapp_name_jobs;
insert into whatsapp_name_jobs (tenant_id, channel_account_id, status) select t.a(), id, 'paused' from channel_accounts limit 1;
select t.ok((select count(*) from whatsapp_name_jobs) = 1, 'busca de nomes criada');
select t.throws($$insert into whatsapp_name_jobs (tenant_id, channel_account_id) select t.a(), id from channel_accounts limit 1$$, '23505', 'uma busca de nomes por empresa');
select t.throws($$update whatsapp_name_jobs set interval_s = 1$$, '23514', 'ritmo mínimo de 10 segundos');
select t.ctx(null, null);
reset role;
set role crm_dispatch;
select t.ok((select count(*) from app.whatsapp_name_due(10)) = 0, 'busca pausada não entra na vez');
reset role;

-- Campanha com até 2 versões extras da mensagem.
select t.throws($$update campaigns set body_variants = '{a,b,c}'$$, '23514', 'no máximo 2 versões extras da mensagem');
select t.throws($$update campaign_recipients set variant = 3$$, '23514', 'versão sorteada entre 0 e 2');
select t.throws($$update campaigns set success_tag_ids = array_fill(gen_random_uuid(), array[11])$$, '23514', 'no máximo 10 etiquetas de quem recebeu');
