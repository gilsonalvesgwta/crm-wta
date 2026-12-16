-- 0056_excluir_com_historico
-- Tabelas de histórico (origem do contato, linha do tempo, consentimentos) não
-- aceitam alteração. Mas ao excluir um negócio, lead ou usuário, o banco põe
-- "vazio" no vínculo (on delete set null), e isso é uma alteração: a exclusão
-- falhava com erro interno (ex.: negócio vindo de anúncio, com origem gravada).
-- Agora a alteração é aceita só quando vem da exclusão (gatilho em cascata) e
-- só esvazia colunas; qualquer outra mudança continua proibida.
-- Só acrescenta e troca gatilhos. Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

create function app.forbid_change_unless_unlink() returns trigger
language plpgsql
as $$
declare
  o jsonb := to_jsonb(old);
  n jsonb := to_jsonb(new);
  k text;
begin
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 then
    for k in select key from jsonb_each(n) loop
      if n->k is distinct from o->k and n->k <> 'null'::jsonb then
        raise exception 'a tabela % só aceita inserção', tg_table_name using errcode = '42501';
      end if;
    end loop;
    return new;
  end if;
  raise exception 'a tabela % só aceita inserção', tg_table_name using errcode = '42501';
end
$$;

drop trigger attribution_touches_no_update on attribution_touches;
create trigger attribution_touches_no_update before update on attribution_touches
  for each row execute function app.forbid_change_unless_unlink();

drop trigger timeline_entries_no_update on timeline_entries;
create trigger timeline_entries_no_update before update on timeline_entries
  for each row execute function app.forbid_change_unless_unlink();

drop trigger consents_no_update on consents;
create trigger consents_no_update before update on consents
  for each row execute function app.forbid_change_unless_unlink();
