-- ============================================================
-- Teste de comportamento de sdd-sql-obras-batimento.sql (Batimento de obras, Frente 2 dos SPOTs)
--
-- NÃO EXECUTADO. Rodar só com o ok do Jose, no SQL Editor, projeto iyytcavcgukfjnjjrerx.
-- Pode rodar ANTES de aplicar a migration: ela vem copiada aqui, dentro da transação, entre as
-- linhas ">>> MIGRATION" e "<<< MIGRATION" (o teste __tests__/sql-obras-batimento.test.ts
-- confere que a cópia é idêntica ao arquivo). Depois de aplicada também roda (a migration é idempotente).
--
-- Rodar o arquivo INTEIRO de uma vez. NÃO GRAVA NADA: tudo roda numa transação e o bloco final
-- termina em erro de propósito (desfaz tudo, inclusive as tabelas e os gatilhos).
-- A mensagem de erro final é o relatório:
--   "RESUMO: 13/13 OK"               -> tudo certo
--   "RESUMO: x/13 OK — FALHOU: ..."  -> parar e não aplicar
-- Sem a linha "RESUMO" = algo quebrou antes (erro diferente do esperado).
--
-- Padrão de docs/obras/2026-12-02-verificacao-ciclo-cliente.sql: cada teste roda num bloco
-- do $$ ... $$ que termina em erro (o esperado, ou raise 'ok:...'), o que desfaz o que ele fez,
-- inclusive a troca de role. Booleanos como t/f.
--   * pg_temp.jwt(email): JWT simulado como postgres (acima da RLS; o gatilho de autoria vale igual);
--   * pg_temp.como(role, email): troca a role (authenticated / anon) com o JWT daquele e-mail
--     (testa GRANT e RLS de verdade);
--   * pg_temp.rec(msg, tag): 'RECUSADO' quando a mensagem tem a tag OU é recusa de RLS;
--   * pg_temp.segunda(): segunda-feira da semana de hoje em São Paulo (a "semana" da conferência).
--
-- Fixture (só dentro da transação; e-mails .invalid, nada pessoal):
--   TESTE-BATIMENTO-1 (SPOT, andamento) e TESTE-BATIMENTO-2 (SPOT, definir)
--   acesso ao Obras: usuario.obras (sem.acesso não tem linha)
-- ============================================================

begin;

-- >>> MIGRATION (cópia literal de sdd-sql-obras-batimento.sql entre "begin;" e "commit;"; não editar aqui)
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
-- <<< MIGRATION

create temp table _v (n int, teste text, esperado text, obtido text) on commit drop;

create function pg_temp.jwt(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
                    case when p_email is null then ''
                         else json_build_object('email', p_email, 'role', 'authenticated')::text end,
                    true);
$$;

create function pg_temp.como(p_role text, p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
                    case when p_email is null then ''
                         else json_build_object('email', p_email, 'role', p_role)::text end,
                    true);
  select set_config('role', p_role, true);
$$;

create function pg_temp.reg(p_n int, p_teste text, p_esperado text, p_obtido text) returns void language sql as $$
  insert into _v values (p_n, p_teste, p_esperado, p_obtido);
$$;

create function pg_temp.tf(p boolean) returns text language sql as $$
  select case when p then 't' when not p then 'f' else 'NULL' end;
$$;

create function pg_temp.rec(p_msg text, p_tag text) returns text language sql as $$
  select case when strpos(p_msg, p_tag) > 0 or strpos(p_msg, 'row-level security') > 0
              then 'RECUSADO' else p_msg end;
$$;

-- 'ok:...' e 'RECUSADO' têm de ser IGUAIS; mensagens de erro esperadas, por trecho.
create function pg_temp.passou(p_obtido text, p_esperado text) returns boolean language sql as $$
  select coalesce(case when p_esperado like 'ok:%' or p_esperado = 'RECUSADO' then p_obtido = p_esperado
                       else strpos(p_obtido, p_esperado) > 0 end, false);
$$;

create function pg_temp.hoje() returns date language sql as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

create function pg_temp.segunda() returns date language sql as $$
  select pg_temp.hoje() - (extract(isodow from pg_temp.hoje())::int - 1);
$$;

select pg_temp.jwt(null);

-- Fixture (sem JWT)
insert into public.obras_obra (id, os, modalidade, etapa)
values ('00000000-0000-4000-8000-0000000ba701', 'TESTE-BATIMENTO-1', 'spot', 'andamento'),
       ('00000000-0000-4000-8000-0000000ba702', 'TESTE-BATIMENTO-2', 'spot', 'definir');

insert into public.hub_system_access (user_email, system_slug, has_access, granted_by)
values ('usuario.obras@teste.invalid', 'obras', true, 'verificacao-batimento');

do $$ begin
  raise exception 'ok:%|%',
    (select count(*) from public.obras_obra where os like 'TESTE-BATIMENTO-%'),
    (select count(*) from public.hub_system_access
      where user_email in ('usuario.obras@teste.invalid', 'sem.acesso@teste.invalid')
        and system_slug = 'obras' and has_access);
exception when others then
  perform pg_temp.reg(1, 'fixture: 2 OS de teste e o acesso do usuário (sem.acesso sem linha)', 'ok:2|1', sqlerrm);
end $$;

-- ============================================================
-- Conferência
-- ============================================================
do $$ begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  insert into public.obras_batimento_conferencia (obra_id, semana, conferido_por)
  values ('00000000-0000-4000-8000-0000000ba701', pg_temp.segunda(), 'outro@teste.invalid');
  raise exception 'ok:%', (select conferido_por from public.obras_batimento_conferencia
                            where obra_id = '00000000-0000-4000-8000-0000000ba701' and semana = pg_temp.segunda());
exception when others then
  perform pg_temp.reg(2, 'conferir grava o e-mail do JWT, não o enviado', 'ok:usuario.obras@teste.invalid', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  insert into public.obras_batimento_conferencia (obra_id, semana, conferido_em)
  values ('00000000-0000-4000-8000-0000000ba701', pg_temp.segunda(), timestamptz '2020-01-01 00:00:00-03');
  raise exception 'ok:%', (select pg_temp.tf(conferido_em = now()) from public.obras_batimento_conferencia
                            where obra_id = '00000000-0000-4000-8000-0000000ba701' and semana = pg_temp.segunda());
exception when others then
  perform pg_temp.reg(3, 'conferido_em é now(), não o enviado', 'ok:t', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  insert into public.obras_batimento_conferencia (obra_id, semana)
  values ('00000000-0000-4000-8000-0000000ba701', pg_temp.segunda());
  insert into public.obras_batimento_conferencia (obra_id, semana)
  values ('00000000-0000-4000-8000-0000000ba701', pg_temp.segunda());
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(4, 'conferir duas vezes na mesma semana é recusado pela chave', 'duplicate key', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  insert into public.obras_batimento_conferencia (obra_id, semana)
  values ('00000000-0000-4000-8000-0000000ba701', pg_temp.segunda()),
         ('00000000-0000-4000-8000-0000000ba701', pg_temp.segunda() - 7);
  delete from public.obras_batimento_conferencia
   where obra_id = '00000000-0000-4000-8000-0000000ba701' and semana = pg_temp.segunda();
  raise exception 'ok:%|%',
    (select count(*) from public.obras_batimento_conferencia
      where obra_id = '00000000-0000-4000-8000-0000000ba701' and semana = pg_temp.segunda()),
    (select count(*) from public.obras_batimento_conferencia
      where obra_id = '00000000-0000-4000-8000-0000000ba701' and semana = pg_temp.segunda() - 7);
exception when others then
  perform pg_temp.reg(5, 'desconferir apaga só a semana atual (a anterior fica)', 'ok:0|1', sqlerrm);
end $$;

-- ============================================================
-- Acesso
-- ============================================================
-- Linhas gravadas como postgres (com o e-mail do usuário do Obras); o sem.acesso não as vê,
-- não grava linha nova e update/delete não alcançam nada.
do $$
declare v text; v_n int;
begin
  perform pg_temp.jwt('usuario.obras@teste.invalid');
  insert into public.obras_batimento_conferencia (obra_id, semana)
  values ('00000000-0000-4000-8000-0000000ba701', pg_temp.segunda());
  insert into public.obras_batimento_nota (obra_id, texto)
  values ('00000000-0000-4000-8000-0000000ba701', 'aguardando material');
  perform pg_temp.como('authenticated', 'sem.acesso@teste.invalid');
  v := (select count(*) from public.obras_batimento_conferencia)::text
       || '|' || (select count(*) from public.obras_batimento_nota)::text;
  begin
    insert into public.obras_batimento_conferencia (obra_id, semana)
    values ('00000000-0000-4000-8000-0000000ba702', pg_temp.segunda());
    v := v || '|passou';
  exception when others then v := v || '|' || pg_temp.rec(sqlerrm, 'row-level security');
  end;
  begin
    insert into public.obras_batimento_nota (obra_id, texto)
    values ('00000000-0000-4000-8000-0000000ba702', 'forjada');
    v := v || '|passou';
  exception when others then v := v || '|' || pg_temp.rec(sqlerrm, 'row-level security');
  end;
  update public.obras_batimento_conferencia set semana = semana;
  get diagnostics v_n = row_count;
  v := v || '|' || v_n;
  update public.obras_batimento_nota set texto = 'trocada';
  get diagnostics v_n = row_count;
  v := v || '|' || v_n;
  delete from public.obras_batimento_conferencia;
  get diagnostics v_n = row_count;
  v := v || '|' || v_n;
  delete from public.obras_batimento_nota;
  get diagnostics v_n = row_count;
  v := v || '|' || v_n;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(6, 'usuário sem acesso não lê nem grava: lê 0|0, insert recusado nas duas, update e delete alcançam 0',
    'ok:0|0|RECUSADO|RECUSADO|0|0|0|0', sqlerrm);
end $$;

do $$
declare v text;
begin
  perform pg_temp.como('anon', null);
  begin
    insert into public.obras_batimento_conferencia (obra_id, semana)
    values ('00000000-0000-4000-8000-0000000ba701', pg_temp.segunda());
    v := 'passou';
  exception when others then
    v := case when strpos(sqlerrm, 'permission denied') > 0 then 'permission denied' else sqlerrm end;
  end;
  begin
    insert into public.obras_batimento_nota (obra_id, texto)
    values ('00000000-0000-4000-8000-0000000ba701', 'anon');
    v := v || '|passou';
  exception when others then
    v := v || '|' || case when strpos(sqlerrm, 'permission denied') > 0 then 'permission denied' else sqlerrm end;
  end;
  begin
    perform count(*) from public.obras_batimento_conferencia;
    v := v || '|passou';
  exception when others then
    v := v || '|' || case when strpos(sqlerrm, 'permission denied') > 0 then 'permission denied' else sqlerrm end;
  end;
  begin
    perform count(*) from public.obras_batimento_nota;
    v := v || '|passou';
  exception when others then
    v := v || '|' || case when strpos(sqlerrm, 'permission denied') > 0 then 'permission denied' else sqlerrm end;
  end;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(7, 'anon não grava nem lê: permission denied no insert e no select das duas tabelas',
    'ok:permission denied|permission denied|permission denied|permission denied', sqlerrm);
end $$;

-- Como postgres (acima da RLS) e sem e-mail na sessão: o gatilho recusa insert e update nas duas.
do $$
declare v text;
begin
  perform pg_temp.jwt('usuario.obras@teste.invalid');
  insert into public.obras_batimento_conferencia (obra_id, semana)
  values ('00000000-0000-4000-8000-0000000ba701', pg_temp.segunda());
  insert into public.obras_batimento_nota (obra_id, texto)
  values ('00000000-0000-4000-8000-0000000ba701', 'aguardando material');
  perform pg_temp.jwt(null);
  begin
    insert into public.obras_batimento_conferencia (obra_id, semana)
    values ('00000000-0000-4000-8000-0000000ba702', pg_temp.segunda());
    v := 'passou';
  exception when others then
    v := case when sqlerrm = 'OBRAS_BATIMENTO: sem e-mail na sessão' then sqlstate else sqlerrm end;
  end;
  begin
    insert into public.obras_batimento_nota (obra_id, texto)
    values ('00000000-0000-4000-8000-0000000ba702', 'sem e-mail');
    v := v || '|passou';
  exception when others then
    v := v || '|' || case when sqlerrm = 'OBRAS_BATIMENTO: sem e-mail na sessão' then sqlstate else sqlerrm end;
  end;
  begin
    update public.obras_batimento_conferencia set conferido_em = now()
     where obra_id = '00000000-0000-4000-8000-0000000ba701';
    v := v || '|passou';
  exception when others then
    v := v || '|' || case when sqlerrm = 'OBRAS_BATIMENTO: sem e-mail na sessão' then sqlstate else sqlerrm end;
  end;
  begin
    update public.obras_batimento_nota set texto = 'sem e-mail'
     where obra_id = '00000000-0000-4000-8000-0000000ba701';
    v := v || '|passou';
  exception when others then
    v := v || '|' || case when sqlerrm = 'OBRAS_BATIMENTO: sem e-mail na sessão' then sqlstate else sqlerrm end;
  end;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(8, 'sem e-mail no JWT é recusado (OBRAS_BATIMENTO, 42501) no insert e no update das duas tabelas',
    'ok:42501|42501|42501|42501', sqlerrm);
end $$;

-- ============================================================
-- Observação (nota)
-- ============================================================
do $$ begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  insert into public.obras_batimento_nota (obra_id, texto, escrito_por, escrito_em)
  values ('00000000-0000-4000-8000-0000000ba701', 'aguardando material', 'outro@teste.invalid',
          timestamptz '2020-01-01 00:00:00-03');
  raise exception 'ok:%', (select escrito_por || '|' || pg_temp.tf(escrito_em = now())
                             from public.obras_batimento_nota where obra_id = '00000000-0000-4000-8000-0000000ba701');
exception when others then
  perform pg_temp.reg(9, 'nota grava o autor do JWT e a hora now(), não os enviados', 'ok:usuario.obras@teste.invalid|t', sqlerrm);
end $$;

-- A nota antiga (de outra pessoa, de 2020) entra como postgres com o gatilho desligado só neste
-- bloco (o erro do fim desfaz também o desligar). O usuário do Obras troca a nota por upsert,
-- mandando autor e hora antigos no "do update": o gatilho de update carimba os dele.
do $$ begin
  alter table public.obras_batimento_nota disable trigger obras_batimento_nota_autor;
  insert into public.obras_batimento_nota (obra_id, texto, escrito_por, escrito_em)
  values ('00000000-0000-4000-8000-0000000ba701', 'aguardando material', 'primeiro.autor@teste.invalid',
          timestamptz '2020-01-01 00:00:00-03');
  alter table public.obras_batimento_nota enable trigger obras_batimento_nota_autor;
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  insert into public.obras_batimento_nota (obra_id, texto)
  values ('00000000-0000-4000-8000-0000000ba701', 'material chegou')
  on conflict (obra_id) do update
    set texto = excluded.texto, escrito_por = 'primeiro.autor@teste.invalid',
        escrito_em = timestamptz '2020-01-01 00:00:00-03';
  raise exception 'ok:%', (select texto || '|' || escrito_por || '|' || pg_temp.tf(escrito_em = now())
                             from public.obras_batimento_nota where obra_id = '00000000-0000-4000-8000-0000000ba701');
exception when others then
  perform pg_temp.reg(10, 'nota trocada fica com o último autor e a hora nova (upsert por outro usuário com acesso)',
    'ok:material chegou|usuario.obras@teste.invalid|t', sqlerrm);
end $$;

do $$
declare v text;
begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  begin
    insert into public.obras_batimento_nota (obra_id, texto) values ('00000000-0000-4000-8000-0000000ba701', '');
    v := 'passou';
  exception when others then
    v := case when strpos(sqlerrm, 'check constraint') > 0 then 'check constraint' else sqlerrm end;
  end;
  begin
    insert into public.obras_batimento_nota (obra_id, texto) values ('00000000-0000-4000-8000-0000000ba702', '   ');
    v := v || '|passou';
  exception when others then
    v := v || '|' || case when strpos(sqlerrm, 'check constraint') > 0 then 'check constraint' else sqlerrm end;
  end;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(11, 'nota vazia ou só espaços recusada', 'ok:check constraint|check constraint', sqlerrm);
end $$;

do $$
declare v text;
begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  begin
    insert into public.obras_batimento_nota (obra_id, texto) values ('00000000-0000-4000-8000-0000000ba701', repeat('a', 201));
    v := 'aceita';
  exception when others then
    v := case when strpos(sqlerrm, 'check constraint') > 0 then 'recusada' else sqlerrm end;
  end;
  begin
    insert into public.obras_batimento_nota (obra_id, texto) values ('00000000-0000-4000-8000-0000000ba702', repeat('a', 200));
    v := v || '|aceita';
  exception when others then
    v := v || '|' || case when strpos(sqlerrm, 'check constraint') > 0 then 'recusada' else sqlerrm end;
  end;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(12, 'nota de 201 caracteres recusada e de 200 aceita', 'ok:recusada|aceita', sqlerrm);
end $$;

-- ============================================================
-- Cascata
-- ============================================================
-- A guarda de apagar obra (obras_obra_delete_guarda) só deixa passar sem JWT ou administrador:
-- o delete roda como postgres sem e-mail na sessão.
do $$ begin
  perform pg_temp.jwt('usuario.obras@teste.invalid');
  insert into public.obras_batimento_conferencia (obra_id, semana)
  values ('00000000-0000-4000-8000-0000000ba701', pg_temp.segunda()),
         ('00000000-0000-4000-8000-0000000ba701', pg_temp.segunda() - 7);
  insert into public.obras_batimento_nota (obra_id, texto)
  values ('00000000-0000-4000-8000-0000000ba701', 'aguardando material');
  perform pg_temp.jwt(null);
  delete from public.obras_obra where id = '00000000-0000-4000-8000-0000000ba701';
  raise exception 'ok:%|%',
    (select count(*) from public.obras_batimento_conferencia where obra_id = '00000000-0000-4000-8000-0000000ba701'),
    (select count(*) from public.obras_batimento_nota where obra_id = '00000000-0000-4000-8000-0000000ba701');
exception when others then
  perform pg_temp.reg(13, 'apagar a obra apaga conferência e nota (on delete cascade)', 'ok:0|0', sqlerrm);
end $$;

-- ============================================================
-- Relatório (a tabela abaixo; no SQL Editor vale a mensagem do bloco final)
-- ============================================================
select n, teste, esperado, obtido,
       case when pg_temp.passou(obtido, esperado) then 'OK' else '*** FALHOU ***' end as resultado
  from _v order by n;

do $$
declare
  v_total int;
  v_ok    int;
  v_falhas text;
begin
  select count(*), count(*) filter (where pg_temp.passou(obtido, esperado)),
         string_agg(n::text || ' (' || coalesce(obtido, 'NULL') || ')', '; ' order by n)
           filter (where not pg_temp.passou(obtido, esperado))
    into v_total, v_ok, v_falhas
    from _v;
  if v_total <> 13 then
    v_falhas := coalesce(v_falhas || '; ', '') || 'só ' || v_total || ' de 13 testes rodaram';
  end if;
  raise exception 'RESUMO: %/13 OK%  (rollback: nada foi gravado)', v_ok,
    case when v_falhas is null then '' else ' — FALHOU: ' || v_falhas end
    using errcode = 'P0001';
end $$;

rollback;
