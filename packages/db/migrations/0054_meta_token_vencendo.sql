-- 0054_meta_token_vencendo
-- WhatsApp oficial conectado pelo QR code da Meta: o token da conexão vale 60 dias.
-- O despachante acha as contas perto de vencer (ou vencidas) para avisar os
-- administradores da empresa, no máximo a cada 3 dias por conta.
-- Só acrescenta. Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

create function app.meta_tokens_expiring(p_limit int)
returns table (tenant_id uuid, account_id uuid, name text, expires_at timestamptz)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select a.tenant_id, a.id, a.name, (a.config->>'tokenExpiresAt')::timestamptz
    from public.channel_accounts a
    join public.tenants t on t.id = a.tenant_id and t.status = 'active'
   where a.kind = 'whatsapp_cloud'
     and a.config->>'tokenExpiresAt' ~ '^\d{4}-\d{2}-\d{2}T'
     and (a.config->>'tokenExpiresAt')::timestamptz <= now() + interval '10 days'
     and (a.config->>'expiryNoticeAt' is null or a.config->>'expiryNoticeAt' !~ '^\d{4}-\d{2}-\d{2}T'
          or (a.config->>'expiryNoticeAt')::timestamptz <= now() - interval '3 days')
   order by 4 limit least(greatest(p_limit, 1), 200)
$$;
revoke all on function app.meta_tokens_expiring(int) from public;
grant execute on function app.meta_tokens_expiring(int) to crm_dispatch;
