-- Ajustes para o painel do dono.

-- Espaço já usado pelas fotos, para o painel mostrar "x MB de 700 MB".
-- Roda com as permissões de quem chama; a conta de verdade fica na função do schema privado.
create function public.espaco_das_fotos() returns bigint
language sql stable security invoker set search_path = '' as $$
  select privado.espaco_usado_em_fotos();
$$;
revoke all on function public.espaco_das_fotos() from public, anon;
grant execute on function public.espaco_das_fotos() to authenticated;

-- Textos que vão para a vitrine não aceitam < nem >: mesmo que a conta do dono seja
-- invadida, ninguém consegue colocar HTML ou script no site pelo catálogo.
alter table public.produtos
  add constraint produtos_texto_limpo check (nome !~ '[<>]' and linha !~ '[<>]' and descricao !~ '[<>]' and ficha::text !~ '[<>]');
alter table public.cores
  add constraint cores_texto_limpo check (nome !~ '[<>]' and array_to_string(fotos, ' ') !~ '[<>"]');
alter table public.promocoes
  add constraint promocoes_texto_limpo check (titulo !~ '[<>]' and texto !~ '[<>]');

-- Apagar arquivo no Storage também exige poder enxergá-lo pela API (a pasta é pública só por URL).
create policy "admin lista fotos" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (select privado.eh_admin()));
