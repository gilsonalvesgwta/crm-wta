-- 0038_voz_whatsapp_fila
-- WhatsApp de depois da ligação (atendeu, não atendeu, tecla) entra numa fila
-- e sai devagar (um por vez por WhatsApp), para não disparar muitos de uma vez.
-- Só acrescenta.

set local role crm_owner;

create index campaign_recipients_whatsapp_fila on campaign_recipients (tenant_id)
  where call_extras->>'whatsapp' = 'queued';

create function app.voice_queued_whatsapp(p_limit int)
returns table (tenant_id uuid, recipient_id uuid)
language sql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select r.tenant_id, r.id from campaign_recipients r
  join tenants t on t.id = r.tenant_id and t.status = 'active'
  where r.call_extras->>'whatsapp' = 'queued'
  order by r.call_ended_at nulls last, r.id
  limit greatest(least(p_limit, 200), 1)
$$;
revoke all on function app.voice_queued_whatsapp(int) from public;
grant execute on function app.voice_queued_whatsapp(int) to crm_dispatch;
