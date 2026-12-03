-- ============================================================
-- OBRAS — Batimento de obras (Frente 2 dos SPOTs): conferência semanal e observação, 03/12/2026
-- Spec: docs/superpowers/specs/2026-12-03-spots-frente2-programacao-design.md §10.
-- Plano: docs/superpowers/plans/2026-12-03-spots-frente2-programacao.md, Task 1.
--
-- ESTADO: APLICADO em 03/12/2026 pelo Jose (verificação 9/9 OK conferida no banco no mesmo dia).
-- Como aplicar: à mão no SQL Editor, projeto iyytcavcgukfjnjjrerx, ANTES do deploy do app, e só
-- depois de o roteiro docs/obras/2026-12-03-verificacao-batimento.sql (traz esta migration dentro
-- da transação e desfaz tudo no fim) terminar em "RESUMO: 13/13 OK".
--
-- TERRITÓRIO DE RLS + AUTORIA (AGENTS.md): toda dúvida falha FECHADA. Autor e hora vêm do banco
-- (e-mail do JWT e now()), nunca do cliente; anon não tem nada.
--
-- O QUE FAZ
--   1. Duas tabelas novas, com RLS:
--      obras_batimento_conferencia: uma linha por obra e semana conferida (segunda-feira de São Paulo).
--        Conferir = insert; desconferir = delete da linha da semana.
--      obras_batimento_nota: a observação da obra (até 200 caracteres), uma por obra, com autor e
--        hora próprios; fica até alguém trocar (upsert) ou apagar (delete).
--   2. Gatilhos de autoria (before insert or update, uma função por tabela): autor = e-mail do JWT
--      (sem e-mail = recusa, 42501) e hora = now(). O que o cliente mandar nessas colunas é ignorado.
--   3. RLS: select, insert, update e delete para authenticated com obras_has_access() (mesma régua
--      das outras tabelas do Obras). anon sem privilégio nenhum; authenticated sem truncate.
--
-- Nenhuma escrita em obras_obra nem em outra tabela.
--
-- IDEMPOTENTE: create table if not exists, create or replace, drop ... if exists.
--
-- ROLLBACK (só depois de reverter o app):
--   drop table public.obras_batimento_conferencia, public.obras_batimento_nota;   -- apaga as marcações e as observações
--   drop function public.obras_batimento_conferencia_autor(), public.obras_batimento_nota_autor();
-- ============================================================

begin;

-- ============================================================
-- 0. Pré-requisitos (aborta se faltar; nada é alterado)
-- ============================================================
do $$
begin
  if to_regprocedure('public.obras_has_access()') is null
     or to_regclass('public.obras_obra') is null then
    raise exception 'Pré-requisito ausente: obras_has_access() ou public.obras_obra (sdd-sql-obras-v0.sql). Nada foi alterado.';
  end if;
end $$;

-- ============================================================
-- 1. Tabelas
-- ============================================================
create table if not exists public.obras_batimento_conferencia (
  obra_id uuid not null references public.obras_obra(id) on delete cascade,
  semana date not null,               -- segunda-feira (São Paulo) da semana conferida
  conferido_por text not null,        -- e-mail do JWT, forçado por gatilho
  conferido_em timestamptz not null default now(),
  primary key (obra_id, semana)
);

create table if not exists public.obras_batimento_nota (
  obra_id uuid primary key references public.obras_obra(id) on delete cascade,
  texto text not null check (char_length(btrim(texto)) between 1 and 200),
  escrito_por text not null,          -- e-mail do JWT, forçado por gatilho
  escrito_em timestamptz not null default now()
);

-- ============================================================
-- 2. Gatilhos de autoria (uma função por tabela: .claude/rules/sql.md, armadilha 2)
--    Sem security definer: rodam com a sessão de quem grava. O carimbo vale no insert e no update.
-- ============================================================
create or replace function public.obras_batimento_conferencia_autor() returns trigger
language plpgsql set search_path = public as $$
declare v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
begin
  if v_email is null then
    raise exception 'OBRAS_BATIMENTO: sem e-mail na sessão' using errcode = '42501';
  end if;
  new.conferido_por := v_email;
  new.conferido_em := now();
  return new;
end;
$$;
revoke execute on function public.obras_batimento_conferencia_autor() from public, anon, authenticated;
drop trigger if exists obras_batimento_conferencia_autor on public.obras_batimento_conferencia;
create trigger obras_batimento_conferencia_autor before insert or update on public.obras_batimento_conferencia
  for each row execute function public.obras_batimento_conferencia_autor();

create or replace function public.obras_batimento_nota_autor() returns trigger
language plpgsql set search_path = public as $$
declare v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
begin
  if v_email is null then
    raise exception 'OBRAS_BATIMENTO: sem e-mail na sessão' using errcode = '42501';
  end if;
  new.escrito_por := v_email;
  new.escrito_em := now();
  return new;
end;
$$;
revoke execute on function public.obras_batimento_nota_autor() from public, anon, authenticated;
drop trigger if exists obras_batimento_nota_autor on public.obras_batimento_nota;
create trigger obras_batimento_nota_autor before insert or update on public.obras_batimento_nota
  for each row execute function public.obras_batimento_nota_autor();

-- ============================================================
-- 3. RLS e privilégios
-- ============================================================
alter table public.obras_batimento_conferencia enable row level security;
alter table public.obras_batimento_nota enable row level security;

drop policy if exists "obras batimento leitura" on public.obras_batimento_conferencia;
create policy "obras batimento leitura" on public.obras_batimento_conferencia for select to authenticated
  using ((select public.obras_has_access()));
drop policy if exists "obras batimento insert" on public.obras_batimento_conferencia;
create policy "obras batimento insert" on public.obras_batimento_conferencia for insert to authenticated
  with check ((select public.obras_has_access()));
drop policy if exists "obras batimento update" on public.obras_batimento_conferencia;
create policy "obras batimento update" on public.obras_batimento_conferencia for update to authenticated
  using ((select public.obras_has_access()))
  with check ((select public.obras_has_access()));
drop policy if exists "obras batimento delete" on public.obras_batimento_conferencia;
create policy "obras batimento delete" on public.obras_batimento_conferencia for delete to authenticated
  using ((select public.obras_has_access()));

drop policy if exists "obras batimento leitura" on public.obras_batimento_nota;
create policy "obras batimento leitura" on public.obras_batimento_nota for select to authenticated
  using ((select public.obras_has_access()));
drop policy if exists "obras batimento insert" on public.obras_batimento_nota;
create policy "obras batimento insert" on public.obras_batimento_nota for insert to authenticated
  with check ((select public.obras_has_access()));
drop policy if exists "obras batimento update" on public.obras_batimento_nota;
create policy "obras batimento update" on public.obras_batimento_nota for update to authenticated
  using ((select public.obras_has_access()))
  with check ((select public.obras_has_access()));
drop policy if exists "obras batimento delete" on public.obras_batimento_nota;
create policy "obras batimento delete" on public.obras_batimento_nota for delete to authenticated
  using ((select public.obras_has_access()));

-- O Supabase dá todos os privilégios a anon e authenticated em tabela nova: anon fica sem nada e
-- authenticated sem truncate (truncate não passa pela RLS).
revoke all on public.obras_batimento_conferencia, public.obras_batimento_nota from anon;
revoke truncate on public.obras_batimento_conferencia, public.obras_batimento_nota from authenticated;

commit;

-- ============================================================
-- VERIFICAÇÃO — rodar depois do commit. A última linha é "RESUMO: N/N OK".
-- Qualquer *** FALHOU *** = parar e não deployar.
-- ============================================================
with v(n, verificacao, ok) as (values
  (1, 'as duas tabelas obras_batimento_* existem com RLS ligada',
      (select count(*) from pg_class
        where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity
          and relname in ('obras_batimento_conferencia', 'obras_batimento_nota')) = 2),
  (2, 'quatro policies por tabela (select, insert, update, delete), só para authenticated, todas com obras_has_access()',
      (select count(*) from pg_policies
        where schemaname = 'public' and tablename in ('obras_batimento_conferencia', 'obras_batimento_nota')
          and roles = array['authenticated']::name[]
          and (cmd = 'INSERT' or qual like '%obras_has_access()%')
          and (cmd in ('SELECT', 'DELETE') or with_check like '%obras_has_access()%')) = 8
      and (select string_agg(tablename || ':' || cmd, ',' order by tablename, cmd) from pg_policies
            where schemaname = 'public' and tablename in ('obras_batimento_conferencia', 'obras_batimento_nota'))
          = 'obras_batimento_conferencia:DELETE,obras_batimento_conferencia:INSERT,obras_batimento_conferencia:SELECT,'
            || 'obras_batimento_conferencia:UPDATE,obras_batimento_nota:DELETE,obras_batimento_nota:INSERT,'
            || 'obras_batimento_nota:SELECT,obras_batimento_nota:UPDATE'),
  (3, 'nenhuma policy para anon ou public nas duas tabelas',
      not exists (select 1 from pg_policies
                   where schemaname = 'public' and tablename in ('obras_batimento_conferencia', 'obras_batimento_nota')
                     and roles && array['anon', 'public']::name[])),
  (4, 'anon sem select/insert/update/delete; authenticated com os quatro e sem truncate',
      (select bool_and(not has_table_privilege('anon', t, 'select') and not has_table_privilege('anon', t, 'insert')
                       and not has_table_privilege('anon', t, 'update') and not has_table_privilege('anon', t, 'delete')
                       and has_table_privilege('authenticated', t, 'select') and has_table_privilege('authenticated', t, 'insert')
                       and has_table_privilege('authenticated', t, 'update') and has_table_privilege('authenticated', t, 'delete')
                       and not has_table_privilege('authenticated', t, 'truncate'))
         from unnest(array['public.obras_batimento_conferencia', 'public.obras_batimento_nota']) t)),
  (5, 'chaves primárias (obra_id, semana) na conferência e (obra_id) na nota',
      exists (select 1 from pg_constraint
               where conrelid = 'public.obras_batimento_conferencia'::regclass and contype = 'p'
                 and pg_get_constraintdef(oid) = 'PRIMARY KEY (obra_id, semana)')
      and exists (select 1 from pg_constraint
                   where conrelid = 'public.obras_batimento_nota'::regclass and contype = 'p'
                     and pg_get_constraintdef(oid) = 'PRIMARY KEY (obra_id)')),
  (6, 'as duas FKs obra_id para obras_obra com on delete cascade',
      (select count(*) from pg_constraint
        where contype = 'f' and confrelid = 'public.obras_obra'::regclass and confdeltype = 'c'
          and conrelid in ('public.obras_batimento_conferencia'::regclass, 'public.obras_batimento_nota'::regclass)
          and pg_get_constraintdef(oid) like 'FOREIGN KEY (obra_id) REFERENCES %obras_obra(id) ON DELETE CASCADE') = 2),
  (7, 'nota: check de 1 a 200 caracteres sem os espaços das pontas',
      exists (select 1 from pg_constraint
               where conrelid = 'public.obras_batimento_nota'::regclass and contype = 'c'
                 and pg_get_constraintdef(oid) like '%char_length(btrim(texto)) >= 1%'
                 and pg_get_constraintdef(oid) like '%char_length(btrim(texto)) <= 200%')),
  (8, 'gatilhos de autoria before insert or update, por linha e ligados, nas duas tabelas',
      (select count(*) from pg_trigger
        where not tgisinternal and tgenabled = 'O' and tgtype = 23   -- 23 = row + before + insert + update
          and ((tgname = 'obras_batimento_conferencia_autor' and tgrelid = 'public.obras_batimento_conferencia'::regclass
                and tgfoid = 'public.obras_batimento_conferencia_autor()'::regprocedure)
            or (tgname = 'obras_batimento_nota_autor' and tgrelid = 'public.obras_batimento_nota'::regclass
                and tgfoid = 'public.obras_batimento_nota_autor()'::regprocedure))) = 2),
  (9, 'authenticated e anon não executam as funções de gatilho',
      not has_function_privilege('authenticated', 'public.obras_batimento_conferencia_autor()', 'execute')
      and not has_function_privilege('authenticated', 'public.obras_batimento_nota_autor()', 'execute')
      and not has_function_privilege('anon', 'public.obras_batimento_conferencia_autor()', 'execute')
      and not has_function_privilege('anon', 'public.obras_batimento_nota_autor()', 'execute'))
)
select n, verificacao, case when ok then 'OK' else '*** FALHOU ***' end as resultado from v
union all
select 99, 'RESUMO: ' || count(*) filter (where ok) || '/' || count(*) || ' OK', null from v
order by n;
