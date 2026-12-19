-- 0060_nicho_imobiliaria
-- Novo tipo de negócio: imobiliária (leads de anúncios, quase sempre pelo WhatsApp).
-- Ao escolher, a aplicação cria o funil "Imobiliária" e os campos do imóvel se ainda não
-- existirem. Só troca a regra da coluna (acrescenta um valor). PostgreSQL 16 ou superior.

set local role crm_owner;

alter table tenants drop constraint tenants_niche_check;
alter table tenants add constraint tenants_niche_check check (niche in ('consorcio', 'infoproduto', 'imobiliaria', 'outro'));
