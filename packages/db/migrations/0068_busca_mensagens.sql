-- 0068_busca_mensagens
-- Busca nas conversas por qualquer texto das mensagens ("agendar uma visita"): índice de
-- trechos de texto para a busca ficar rápida. Só cria um índice; nada é apagado ou alterado.

set local role crm_owner;

create index if not exists messages_body_trgm on messages using gin (app.norm(body) gin_trgm_ops) where body is not null;
