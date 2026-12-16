-- Webinários: isolamento, link único em toda a plataforma, busca pública e o despachante.

set role crm_app;
select t.ctx(t.a(), t.ua());
select t.ok((select count(*) from webinars) = 1, 'a empresa vê os próprios webinários');
select t.throws($$insert into webinars (tenant_id, name, slug) values (t.b(), 'X', 'outro-x')$$, '42501', 'não cria webinário de outra empresa');
select t.throws($$insert into webinars (tenant_id, name, slug) values (t.a(), 'X', 'Com Espaço')$$, '23514', 'link só com letras minúsculas, números e hífen');
select t.throws($$insert into webinars (tenant_id, name, slug, status) values (t.a(), 'X', 'status-x', 'ao_vivo')$$, '23514', 'situação fora da lista');
insert into webinars (tenant_id, name, slug, status) values (t.a(), 'Aberta', 'aula-aberta', 'published');
select t.throws($$insert into webinar_messages (tenant_id, webinar_id, kind, author_name, text) values (t.a(), t.id(t.a(), 71), 'fake', 'X', 'oi')$$, '23514', 'tipo de mensagem fora da lista');
select t.ok(app.webinar_slug_taken('aula-aberta', null), 'link em uso');
select t.ok(not app.webinar_slug_taken('aula-aberta', (select id from webinars where slug = 'aula-aberta')), 'o próprio webinário não conta');
select t.ctx(t.b(), t.ub());
select t.throws($$insert into webinars (tenant_id, name, slug) values (t.b(), 'Y', 'aula-aberta')$$, '23505', 'link único em toda a plataforma');
select t.ok(app.webinar_slug_taken('aula-aberta', null), 'outra empresa sabe que o link está em uso (sem ver o webinário)');
select t.ok((select count(*) from webinars where slug = 'aula-aberta') = 0, 'mas não vê o webinário');
select t.ok((select count(*) from webinar_registrations where tenant_id = t.a()) = 0, 'não vê inscrições de outra empresa');
select t.ctx(null, null);

-- Busca pública (sem contexto).
select t.ok((select tenant_id from app.webinar_public('AULA-ABERTA')) = t.a(), 'acha pelo link (sem diferenciar maiúsculas)');
select t.ok(app.webinar_owner(t.id(t.a(), 72)) = t.a(), 'dono da inscrição');
reset role;
update webinars set status = 'archived' where slug = 'aula-aberta';
set role crm_app;
select t.ok((select count(*) from app.webinar_public('aula-aberta')) = 0, 'arquivado não abre');
reset role;

-- Despachante: sessão de 1 h que começou há 3 h aparece para classificar (uma vez).
set role crm_dispatch;
select t.ok((select count(*) from app.webinar_sessions_ended(50) where registration_id = t.id(t.a(), 72)) = 1, 'sessão encerrada para classificar');
reset role;
update webinar_registrations set crm_sync = '{"ended": "attended"}' where id = t.id(t.a(), 72);
set role crm_dispatch;
select t.ok((select count(*) from app.webinar_sessions_ended(50) where registration_id = t.id(t.a(), 72)) = 0, 'classificada não volta');
reset role;
