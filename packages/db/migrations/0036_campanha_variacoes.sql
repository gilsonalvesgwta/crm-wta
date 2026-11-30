-- 0036_campanha_variacoes
-- Até duas versões extras da mensagem da campanha (escritas de outro jeito,
-- geradas pela IA e revisadas): cada contato recebe uma delas, sorteada.
-- Só acrescenta.

set local role crm_owner;

alter table campaigns add column body_variants text[] not null default '{}'
  check (cardinality(body_variants) <= 2);
-- Qual versão o contato recebeu (0 = a original).
alter table campaign_recipients add column variant smallint check (variant is null or variant between 0 and 2);
