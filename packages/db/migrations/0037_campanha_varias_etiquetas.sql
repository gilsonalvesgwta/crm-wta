-- 0037_campanha_varias_etiquetas
-- Várias etiquetas para quem recebeu (ou atendeu a ligação) na campanha.
-- success_tag_id continua com a primeira (compatibilidade). Só acrescenta.

set local role crm_owner;

alter table campaigns add column success_tag_ids uuid[] not null default '{}' check (cardinality(success_tag_ids) <= 10);
update campaigns set success_tag_ids = array[success_tag_id] where success_tag_id is not null;
