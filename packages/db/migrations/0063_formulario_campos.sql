-- 0063_formulario_campos
-- Formulários externos: para onde vai cada resposta (campo do negócio, campo do contato ou
-- etiqueta com a resposta). O que não for escolhido continua na nota. Só acrescenta uma coluna.

set local role crm_owner;

alter table lead_forms add column field_map jsonb not null default '[]'::jsonb
  check (jsonb_typeof(field_map) = 'array' and jsonb_array_length(field_map) <= 40);
