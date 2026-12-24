-- 0066_meta_numero_roteamento
-- O app da Meta manda os avisos (mensagens, entregue, lida) para um endereço só por conta do
-- WhatsApp Business. Quando chegam no endereço de outra conta do CRM, achamos a conta certa pelo
-- id do número (os avisos já vêm assinados com a chave do app). Só leitura; nada é apagado.

set local role crm_owner;

create function app.cloud_account_by_phone(p_phone_number_id text)
returns table (tenant_id uuid, account_id uuid)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select a.tenant_id, a.id
  from public.channel_accounts a
  join public.tenants t on t.id = a.tenant_id and t.status = 'active'
  where a.kind = 'whatsapp_cloud' and a.external_id = p_phone_number_id
  order by a.created_at desc
  limit 1
$$;
revoke all on function app.cloud_account_by_phone(text) from public;
grant execute on function app.cloud_account_by_phone(text) to crm_app;
