-- 0039_voz_tentativas_crm
-- Novas tentativas das ligações feitas pelo próprio CRM (e não mais pela
-- operadora): cada tentativa confere de novo o público, respeita pausa,
-- horário e limites, e sai da fila se o contato já recebeu por outra campanha.
-- Só acrescenta.

set local role crm_owner;

alter table campaign_recipients add column call_attempts smallint not null default 0 check (call_attempts between 0 and 20);
alter table campaign_recipients add column call_retry_at timestamptz;

create index campaign_recipients_retry on campaign_recipients (campaign_id, call_retry_at) where call_retry_at is not null;
