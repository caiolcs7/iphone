-- Assistente do painel: cadastrar modelo e mudar preços ou estoque em lote (planilha).
-- Continua security invoker: só roda para admin, e cada linha passa pelas regras (RLS) e pelo histórico.
create or replace function public.aplicar_por_voz(acao text, dados jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb;
  mexeu int := 0;
  n int;
  origem record;
begin
  if not (select privado.eh_admin()) then
    raise exception 'sem permissão';
  end if;
  perform set_config('app.origem', 'voz', true);

  case acao
    when 'alterar_preco' then
      update public.precos set pix = (dados ->> 'pix')::numeric, cartao = (dados ->> 'cartao')::numeric
       where produto_id = dados ->> 'produto_id' and armazenamento_gb = (dados ->> 'armazenamento_gb')::int;
      get diagnostics mexeu = row_count;
    when 'marcar_vendido' then
      update public.cores set vendido = (dados ->> 'vendido')::boolean where id = (dados ->> 'cor_id')::bigint;
      get diagnostics mexeu = row_count;
    when 'visibilidade' then
      update public.produtos set visivel = (dados ->> 'visivel')::boolean where id = dados ->> 'produto_id';
      get diagnostics mexeu = row_count;
    when 'criar_promocao' then
      update public.promocoes set ativa = false where produto_id = dados ->> 'produto_id' and ativa and fim > now();
      insert into public.promocoes (titulo, texto, produto_id, armazenamento_gb, preco_pix, inicio, fim)
      values (dados ->> 'titulo', dados ->> 'texto', dados ->> 'produto_id', (dados ->> 'armazenamento_gb')::int,
              (dados ->> 'preco_pix')::numeric, now(), (dados ->> 'fim')::timestamptz);
      mexeu := 1;
    when 'encerrar_promocao' then
      update public.promocoes set ativa = false where id = (dados ->> 'promocao_id')::bigint;
      get diagnostics mexeu = row_count;

    when 'precos_lote' then
      for item in select * from jsonb_array_elements(dados -> 'itens') loop
        insert into public.precos (produto_id, armazenamento_gb, pix, cartao)
        values (item ->> 'produto_id', (item ->> 'armazenamento_gb')::int, (item ->> 'pix')::numeric, (item ->> 'cartao')::numeric)
        on conflict (produto_id, armazenamento_gb) do update set pix = excluded.pix, cartao = excluded.cartao;
        mexeu := mexeu + 1;
      end loop;

    when 'estoque_lote' then
      for item in select * from jsonb_array_elements(dados -> 'itens') loop
        update public.cores set vendido = (item ->> 'vendido')::boolean where id = (item ->> 'cor_id')::bigint;
        get diagnostics n = row_count;
        mexeu := mexeu + n;
      end loop;

    when 'cadastrar_modelo' then
      select descricao, tamanho, notas_quiz, ficha, ordem, linha into origem from public.produtos where id = dados ->> 'copiar_de';
      insert into public.produtos (id, nome, linha, condicao, descricao, tamanho, notas_quiz, ficha, ordem, lancamento)
      values (dados ->> 'id', dados ->> 'nome', coalesce(dados ->> 'linha', origem.linha, ''), dados ->> 'condicao',
              coalesce(nullif(dados ->> 'descricao', ''), origem.descricao, ''),
              coalesce(origem.tamanho, 'n'),
              coalesce(origem.notas_quiz, '{"cam":3,"bat":3,"leve":3,"perf":3}'::jsonb),
              coalesce(case when jsonb_array_length(coalesce(dados -> 'ficha', '[]')) > 0 then dados -> 'ficha' end, origem.ficha, '[]'::jsonb),
              coalesce(origem.ordem, (select coalesce(max(ordem), 0) + 1 from public.produtos)),
              false);
      for item in select * from jsonb_array_elements(dados -> 'precos') loop
        insert into public.precos (produto_id, armazenamento_gb, pix, cartao)
        values (dados ->> 'id', (item ->> 'armazenamento_gb')::int, (item ->> 'pix')::numeric, (item ->> 'cartao')::numeric);
      end loop;
      n := 0;
      for item in select * from jsonb_array_elements(dados -> 'cores') loop
        insert into public.cores (produto_id, nome, hex, bateria, ordem, fotos)
        values (dados ->> 'id', item ->> 'nome', item ->> 'hex', nullif(item ->> 'bateria', '')::int, n,
                coalesce((select c.fotos from public.cores c where c.produto_id = dados ->> 'copiar_de' and lower(c.nome) = lower(item ->> 'nome') and cardinality(c.fotos) > 0 limit 1),
                         (select c.fotos from public.cores c where c.produto_id = dados ->> 'copiar_de' and cardinality(c.fotos) > 0 order by c.ordem limit 1),
                         '{}'));
        n := n + 1;
      end loop;
      mexeu := 1;
    else
      raise exception 'ação desconhecida: %', acao;
  end case;

  if mexeu = 0 then
    raise exception 'nada encontrado para alterar';
  end if;
end;
$$;

revoke all on function public.aplicar_por_voz(text, jsonb) from public, anon;
grant execute on function public.aplicar_por_voz(text, jsonb) to authenticated;
