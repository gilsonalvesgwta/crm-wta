-- 0064_nicho_escola
-- Novo tipo de negócio: escola particular (captação de matrículas). Ao escolher, a aplicação
-- cria o funil "Matrículas" e os campos do aluno se ainda não existirem. Só amplia a regra.

set local role crm_owner;

alter table tenants drop constraint tenants_niche_check;
alter table tenants add constraint tenants_niche_check check (niche in ('consorcio', 'infoproduto', 'imobiliaria', 'escola', 'outro'));
