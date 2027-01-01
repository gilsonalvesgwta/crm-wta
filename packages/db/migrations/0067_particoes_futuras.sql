-- 0067_particoes_futuras
-- O histórico de ações (audit_log) e de acessos (auth_events) é guardado em partes por mês.
-- As partes eram criadas só na instalação (3 meses): na virada para um mês sem parte, tudo que
-- grava parava. Agora: cria já os próximos 24 meses e o trabalho de fundo garante sempre os
-- próximos 12, todo dia. Só cria partes novas e vazias; nada é apagado nem alterado.

set local role crm_owner;

select app.ensure_month_partitions('audit_log', current_date - 31, 26);
select app.ensure_month_partitions('auth_events', current_date - 31, 26);

create function app.ensure_partitions_ahead()
returns int
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select app.ensure_month_partitions('public.audit_log', current_date, 12)
       + app.ensure_month_partitions('public.auth_events', current_date, 12)
$$;
revoke all on function app.ensure_partitions_ahead() from public;
grant execute on function app.ensure_partitions_ahead() to crm_dispatch;
