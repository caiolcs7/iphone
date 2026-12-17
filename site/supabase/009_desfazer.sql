-- Desfazer pelo banco: volta a linha ao estado de "antes" e marca a alteração como desfeita.
-- security invoker: valem as mesmas regras de admin (RLS) do painel.
alter table public.alteracoes add column desfeita_em timestamptz;

-- O admin pode marcar uma alteração como desfeita, e só essa coluna; antes/depois continuam intocáveis.
revoke update on public.alteracoes from authenticated;
grant update (desfeita_em) on public.alteracoes to authenticated;
create policy "admin marca desfeita" on public.alteracoes for update to authenticated
  using ((select privado.eh_admin())) with check ((select privado.eh_admin()));

create function public.desfazer_alteracao(alteracao_id bigint) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  a public.alteracoes;
  pr public.precos;
  co public.cores;
  pd public.produtos;
  pm public.promocoes;
begin
  if not (select privado.eh_admin()) then raise exception 'sem permissão'; end if;
  select * into a from public.alteracoes where id = alteracao_id;
  if not found then raise exception 'alteração não encontrada'; end if;
  if a.desfeita_em is not null then raise exception 'essa alteração já foi desfeita'; end if;
  perform set_config('app.origem', 'desfazer', true);

  if a.tabela = 'precos' then
    pr := jsonb_populate_record(null::public.precos, coalesce(a.antes, a.depois));
    if a.acao = 'INSERT' then
      delete from public.precos where produto_id = pr.produto_id and armazenamento_gb = pr.armazenamento_gb;
    elsif a.acao = 'DELETE' then
      insert into public.precos select pr.*;
    else
      update public.precos set pix = pr.pix, cartao = pr.cartao
       where produto_id = pr.produto_id and armazenamento_gb = pr.armazenamento_gb;
    end if;
  elsif a.tabela = 'cores' then
    co := jsonb_populate_record(null::public.cores, coalesce(a.antes, a.depois));
    if a.acao = 'INSERT' then
      delete from public.cores where id = co.id;
    elsif a.acao = 'DELETE' then
      insert into public.cores (produto_id, nome, hex, fotos, bateria, vendido, ordem)
      values (co.produto_id, co.nome, co.hex, co.fotos, co.bateria, co.vendido, co.ordem);
    else
      update public.cores set nome = co.nome, hex = co.hex, fotos = co.fotos, bateria = co.bateria,
        vendido = co.vendido, ordem = co.ordem where id = co.id;
    end if;
  elsif a.tabela = 'produtos' then
    pd := jsonb_populate_record(null::public.produtos, coalesce(a.antes, a.depois));
    if a.acao = 'INSERT' then
      delete from public.produtos where id = pd.id;
    elsif a.acao = 'DELETE' then
      insert into public.produtos (id, linha, nome, condicao, lancamento, descricao, tamanho, notas_quiz, ficha, ordem, visivel)
      values (pd.id, pd.linha, pd.nome, pd.condicao, pd.lancamento, pd.descricao, pd.tamanho, pd.notas_quiz, pd.ficha, pd.ordem, pd.visivel);
    else
      update public.produtos set linha = pd.linha, nome = pd.nome, condicao = pd.condicao, lancamento = pd.lancamento,
        descricao = pd.descricao, tamanho = pd.tamanho, notas_quiz = pd.notas_quiz, ficha = pd.ficha,
        ordem = pd.ordem, visivel = pd.visivel where id = pd.id;
    end if;
  elsif a.tabela = 'promocoes' then
    pm := jsonb_populate_record(null::public.promocoes, coalesce(a.antes, a.depois));
    if a.acao = 'INSERT' then
      delete from public.promocoes where id = pm.id;
    elsif a.acao = 'DELETE' then
      insert into public.promocoes (titulo, texto, produto_id, armazenamento_gb, preco_pix, preco_cartao, cor_destaque, inicio, fim, ativa)
      values (pm.titulo, pm.texto, pm.produto_id, pm.armazenamento_gb, pm.preco_pix, pm.preco_cartao, pm.cor_destaque, pm.inicio, pm.fim, pm.ativa);
    else
      update public.promocoes set titulo = pm.titulo, texto = pm.texto, produto_id = pm.produto_id,
        armazenamento_gb = pm.armazenamento_gb, preco_pix = pm.preco_pix, preco_cartao = pm.preco_cartao,
        cor_destaque = pm.cor_destaque, inicio = pm.inicio, fim = pm.fim, ativa = pm.ativa where id = pm.id;
    end if;
  else
    raise exception 'tabela desconhecida: %', a.tabela;
  end if;

  update public.alteracoes set desfeita_em = now() where id = alteracao_id;
end;
$$;
revoke all on function public.desfazer_alteracao(bigint) from public, anon;
grant execute on function public.desfazer_alteracao(bigint) to authenticated;
