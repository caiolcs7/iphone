-- Promoção relâmpago com preço de um armazenamento específico (ex.: 17 Pro 256 GB).
-- Sem modelo, ela é só um aviso no topo do site.
alter table public.promocoes
  add column armazenamento_gb int,
  add column preco_cartao numeric(10, 2) check (preco_cartao > 0),
  add constraint promocao_aponta_um_preco
    foreign key (produto_id, armazenamento_gb) references public.precos (produto_id, armazenamento_gb) on delete cascade,
  add constraint promocao_com_preco_tem_modelo
    check (preco_pix is null or (produto_id is not null and armazenamento_gb is not null));

-- O Realtime só avisa o visitante sobre linhas que ele pode ler. Para "encerrar agora" e
-- "agendada para as 18h" chegarem ao site na hora, o público lê também as promoções
-- agendadas e as encerradas há menos de 1 hora; o site mostra só as que estão valendo.
drop policy "site lê promoções vigentes" on public.promocoes;
create policy "site lê promoções recentes e agendadas" on public.promocoes for select to anon, authenticated
  using (fim > now() - interval '1 hour' or (select privado.eh_admin()));
