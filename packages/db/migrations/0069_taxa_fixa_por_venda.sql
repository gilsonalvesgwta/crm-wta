-- 0069_taxa_fixa_por_venda
-- Painel do cliente: além da taxa em % da plataforma de vendas, o valor fixo por venda
-- (ex.: Greenn 4,99% + R$ 1,00). Só colunas novas com valor padrão zero; nada muda no que existe.

set local role crm_owner;

alter table client_reports
  add column fee_fixed_cents integer not null default 0 check (fee_fixed_cents between 0 and 100000),
  add column fee_fixed_per text not null default 'payment' check (fee_fixed_per in ('payment', 'sale'));
