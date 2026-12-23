-- 0065_campos_por_nicho
-- Cada empresa vê só os campos do próprio nicho: os campos de negócio criados por outro nicho
-- (imobiliária ou escola) ficam arquivados. Nada é apagado: os valores continuam nos negócios
-- e o campo volta ao trocar de nicho ou ao desmarcar "Arquivado".

set local role crm_owner;

update custom_field_definitions f set archived_at = now()
  from tenants t
 where t.id = f.tenant_id and f.entity = 'deal' and f.archived_at is null
   and ((t.niche = 'escola' and f.key in ('negocio_imovel', 'tipo_imovel', 'bairro', 'faixa_valor', 'codigo_imovel'))
     or (t.niche = 'imobiliaria' and f.key in ('aluno_nome', 'serie_interesse', 'turno', 'melhor_dia_visita', 'data_visita', 'escola_atual', 'ano_letivo')));
