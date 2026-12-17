-- Pasta de fotos: leitura pública, escrita só do admin, 5 MB por foto, 700 MB no total.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 5242880, array['image/webp', 'image/jpeg', 'image/png', 'image/avif']);

create function public.espaco_usado_em_fotos() returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'fotos';
$$;
revoke execute on function public.espaco_usado_em_fotos() from public, anon;

-- 700 MB menos a folga de uma foto máxima, para o total nunca passar do limite.
create policy "admin envia fotos" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (select public.eh_admin()) and public.espaco_usado_em_fotos() < 700 * 1024 * 1024 - 5242880);
create policy "admin troca fotos" on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and (select public.eh_admin()));
create policy "admin apaga fotos" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (select public.eh_admin()));
