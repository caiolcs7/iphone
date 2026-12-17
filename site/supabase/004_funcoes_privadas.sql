-- As funções usadas pelas regras de acesso não precisam ficar expostas em /rest/v1/rpc.
-- Num schema fora da API elas continuam valendo nas políticas (que guardam a referência
-- pela função, não pelo nome), mas ninguém consegue chamá-las de fora.
create schema if not exists privado;
revoke all on schema privado from public;
grant usage on schema privado to anon, authenticated;

alter function public.eh_admin() set schema privado;
alter function public.espaco_usado_em_fotos() set schema privado;

revoke all on function privado.eh_admin() from public;
revoke all on function privado.espaco_usado_em_fotos() from public;
grant execute on function privado.eh_admin() to anon, authenticated;
grant execute on function privado.espaco_usado_em_fotos() to authenticated;

-- O registro de alterações começa limpo: a carga inicial do catálogo não é edição do dono.
truncate public.alteracoes;
