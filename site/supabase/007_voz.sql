-- Aplica um comando de voz já confirmado pelo dono no painel.
-- security invoker: roda com as permissões de quem chama, então as regras de admin (RLS) valem.
-- A única diferença para o painel é a marca "voz" no registro de alterações.
create function public.aplicar_por_voz(acao text, dados jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not (select privado.eh_admin()) then
    raise exception 'sem permissão';
  end if;
  perform set_config('app.origem', 'voz', true);

  case acao
    when 'alterar_preco' then
      update public.precos set pix = (dados ->> 'pix')::numeric, cartao = (dados ->> 'cartao')::numeric
       where produto_id = dados ->> 'produto_id' and armazenamento_gb = (dados ->> 'armazenamento_gb')::int;
    when 'marcar_vendido' then
      update public.cores set vendido = (dados ->> 'vendido')::boolean where id = (dados ->> 'cor_id')::bigint;
    when 'visibilidade' then
      update public.produtos set visivel = (dados ->> 'visivel')::boolean where id = dados ->> 'produto_id';
    when 'criar_promocao' then
      -- uma promoção por modelo: a que estava valendo para ele é encerrada
      update public.promocoes set ativa = false where produto_id = dados ->> 'produto_id' and ativa and fim > now();
      insert into public.promocoes (titulo, texto, produto_id, armazenamento_gb, preco_pix, inicio, fim)
      values (dados ->> 'titulo', dados ->> 'texto', dados ->> 'produto_id', (dados ->> 'armazenamento_gb')::int,
              (dados ->> 'preco_pix')::numeric, now(), (dados ->> 'fim')::timestamptz);
    when 'encerrar_promocao' then
      update public.promocoes set ativa = false where id = (dados ->> 'promocao_id')::bigint;
    else
      raise exception 'ação desconhecida: %', acao;
  end case;

  if not found then
    raise exception 'nada encontrado para alterar';
  end if;
end;
$$;

revoke all on function public.aplicar_por_voz(text, jsonb) from public, anon;
grant execute on function public.aplicar_por_voz(text, jsonb) to authenticated;
