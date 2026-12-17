-- Alteração que não muda nada (ex.: tocar "Desfazer" duas vezes) não entra no histórico.
-- A data automática de produtos não conta como mudança.
create or replace function public.registrar_alteracao() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  antigo jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  novo jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and (antigo - 'atualizado_em') = (novo - 'atualizado_em') then
    return new;
  end if;
  insert into public.alteracoes (tabela, registro, acao, antes, depois, autor, origem)
  values (
    tg_table_name,
    coalesce(novo, antigo) ->> case tg_table_name when 'precos' then 'produto_id' when 'cores' then 'produto_id' else 'id' end,
    tg_op, antigo, novo, (select auth.uid()),
    coalesce(nullif(current_setting('app.origem', true), ''), 'painel')
  );
  return coalesce(new, old);
end;
$$;
revoke execute on function public.registrar_alteracao() from public, anon, authenticated;
