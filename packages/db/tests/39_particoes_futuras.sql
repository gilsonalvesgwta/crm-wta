-- Partes mensais do histórico: sempre existem as dos próximos 12 meses.

select t.ok(to_regclass(format('public.audit_log_y%s', to_char(current_date + interval '11 months', 'YYYY"m"MM'))) is not null,
  'auditoria já tem a parte de daqui a 11 meses');
select t.ok(to_regclass(format('public.auth_events_y%s', to_char(current_date + interval '11 months', 'YYYY"m"MM'))) is not null,
  'acessos já têm a parte de daqui a 11 meses');
set role crm_dispatch;
select t.ok(app.ensure_partitions_ahead() >= 0, 'o trabalho de fundo consegue garantir as partes');
reset role;
set role crm_app;
select t.throws($$select app.ensure_partitions_ahead()$$, '42501', 'a aplicação comum não chama');
reset role;
