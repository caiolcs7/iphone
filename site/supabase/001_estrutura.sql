-- Estrutura da loja: catálogo, promoções, quem pode editar e registro de alterações.
-- Leitura pública só do que aparece no site; escrita só para quem está em admins.

create table public.admins (
  usuario uuid primary key references auth.users (id) on delete cascade
);

create table public.produtos (
  id text primary key,
  linha text not null,
  nome text not null,
  condicao text not null check (condicao in ('lacrado', 'seminovo')),
  lancamento boolean not null default false,
  descricao text not null default '',
  tamanho text not null default 'n',
  notas_quiz jsonb not null default '{}',
  ficha jsonb not null default '[]',
  ordem int not null default 0,
  visivel boolean not null default true,
  atualizado_em timestamptz not null default now()
);

create table public.precos (
  produto_id text not null references public.produtos (id) on delete cascade,
  armazenamento_gb int not null check (armazenamento_gb > 0),
  pix numeric(10, 2) not null check (pix > 0),
  cartao numeric(10, 2) not null check (cartao > 0),
  primary key (produto_id, armazenamento_gb)
);

create table public.cores (
  id bigint generated always as identity primary key,
  produto_id text not null references public.produtos (id) on delete cascade,
  nome text not null,
  hex text not null default '#888888' check (hex ~ '^#[0-9a-fA-F]{6}$'),
  fotos text[] not null default '{}',
  bateria int check (bateria between 1 and 100),
  vendido boolean not null default false,
  ordem int not null default 0
);

create table public.promocoes (
  id bigint generated always as identity primary key,
  titulo text not null check (char_length(titulo) <= 80),
  texto text not null default '' check (char_length(texto) <= 200),
  produto_id text references public.produtos (id) on delete cascade,
  preco_pix numeric(10, 2) check (preco_pix > 0),
  cor_destaque text not null default '#ff3b30' check (cor_destaque ~ '^#[0-9a-fA-F]{6}$'),
  inicio timestamptz not null default now(),
  fim timestamptz not null,
  ativa boolean not null default true,
  criada_em timestamptz not null default now(),
  check (fim > inicio)
);

create table public.alteracoes (
  id bigint generated always as identity primary key,
  tabela text not null,
  registro text not null,
  acao text not null,
  antes jsonb,
  depois jsonb,
  autor uuid,
  origem text not null default 'painel',
  criada_em timestamptz not null default now()
);

create index on public.precos (produto_id);
create index on public.cores (produto_id);
create index on public.promocoes (fim) where ativa;
create index on public.alteracoes (criada_em desc);

-- Quem pode editar. security definer para a checagem funcionar dentro das políticas.
create function public.eh_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where usuario = (select auth.uid()));
$$;

-- Registro automático de toda alteração no catálogo e nas promoções.
-- A origem ("painel" ou "voz") vem de app.origem, definida pelo assistente de voz.
create function public.registrar_alteracao() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  antigo jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  novo jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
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

create function public.marcar_atualizacao() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger produtos_atualizado before update on public.produtos
  for each row execute function public.marcar_atualizacao();

create trigger auditar_produtos after insert or update or delete on public.produtos
  for each row execute function public.registrar_alteracao();
create trigger auditar_precos after insert or update or delete on public.precos
  for each row execute function public.registrar_alteracao();
create trigger auditar_cores after insert or update or delete on public.cores
  for each row execute function public.registrar_alteracao();
create trigger auditar_promocoes after insert or update or delete on public.promocoes
  for each row execute function public.registrar_alteracao();

-- Segurança por linha: o site lê, só o admin escreve.
alter table public.admins enable row level security;
alter table public.produtos enable row level security;
alter table public.precos enable row level security;
alter table public.cores enable row level security;
alter table public.promocoes enable row level security;
alter table public.alteracoes enable row level security;

create policy "admin vê a si mesmo" on public.admins for select to authenticated using (usuario = (select auth.uid()));

create policy "site lê produtos visíveis" on public.produtos for select to anon, authenticated using (visivel or (select public.eh_admin()));
create policy "admin edita produtos" on public.produtos for all to authenticated using ((select public.eh_admin())) with check ((select public.eh_admin()));

create policy "site lê preços" on public.precos for select to anon, authenticated using (true);
create policy "admin edita preços" on public.precos for all to authenticated using ((select public.eh_admin())) with check ((select public.eh_admin()));

create policy "site lê cores" on public.cores for select to anon, authenticated using (true);
create policy "admin edita cores" on public.cores for all to authenticated using ((select public.eh_admin())) with check ((select public.eh_admin()));

create policy "site lê promoções vigentes" on public.promocoes for select to anon, authenticated
  using ((ativa and now() between inicio and fim) or (select public.eh_admin()));
create policy "admin edita promoções" on public.promocoes for all to authenticated using ((select public.eh_admin())) with check ((select public.eh_admin()));

create policy "admin lê alterações" on public.alteracoes for select to authenticated using ((select public.eh_admin()));

revoke execute on function public.registrar_alteracao() from public, anon, authenticated;
revoke execute on function public.marcar_atualizacao() from public, anon, authenticated;

-- Tempo real: o site aberto recebe a mudança na hora.
alter publication supabase_realtime add table public.produtos, public.precos, public.cores, public.promocoes;
