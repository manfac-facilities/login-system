-- ============================================================
-- Teste de comportamento de sdd-sql-obras-responsaveis.sql
-- Rodar DEPOIS de aplicar a migration, no SQL Editor, projeto
-- iyytcavcgukfjnjjrerx.
-- Rodar o arquivo INTEIRO de uma vez. NÃO GRAVA NADA: tudo roda numa
-- transação e o bloco final termina em erro de propósito (desfaz tudo).
-- A mensagem de erro final é o relatório:
--   "RESUMO: N/N OK"               -> tudo certo
--   "RESUMO: x/N OK — FALHOU: ..." -> parar e não deployar
-- Sem a linha "RESUMO" = algo quebrou antes (erro diferente do esperado).
--
-- Cada teste de erro esperado roda num bloco
--   do $$ begin ...; raise exception 'NAO_FALHOU';
--   exception when others then ... end $$;
-- e cada teste que tem de PASSAR termina com raise exception 'ok:...'
-- (desfaz o que ele fez, inclusive a troca de role). Booleanos como t/f
-- (pg_temp.tf).
-- Dois modos:
--   * como postgres (acima da RLS) com o JWT simulado por
--     set_config('request.jwt.claims'): testa os TRIGGERS;
--   * com pg_temp.como(role, email): troca a role da transação para
--     authenticated / anon com o JWT daquele e-mail — testa a RLS e os
--     GRANTs DE VERDADE.
--
-- Cobre os casos da Task 1 (brief) / spec §6.2:
--   função obras_responsavel_ou_admin (t/f, nunca NULL, fechada) — 1–5;
--   1/2. cronograma (versão, atividade, execução, histórico): COP e
--        coordenador escrevem na obra A; outro.obras recusado; obra B (três
--        nulos) só admin — 6–25;
--   3/4. RDO: COP/coordenador não validam, engenheiro valida; COP e
--        coordenador marcam validado -> enviado; outro.obras e obra B não;
--        resto do corpo igual (conteúdo congelado, transições) — 26–35;
--   5.   semanal — 36–45;  6. relatório mensal — 46–54;
--   7.   envio: diário/semanal/mensal só de documento validado (da mesma
--        obra), ata/imediata livres, faseamento sem o COP, coordenador
--        fasea — 55–71;
--   8.   só admin cadastra os responsáveis (inclui UPDATE só da coluna nova,
--        que exige a coluna na lista do trigger) — 72–80;
--   9.   sessão com e-mail vazio recusada em todas as escritas (RLS) — 81–91;
--   10.  engenheiro continua fazendo tudo — 92–98;
--   rodada de correção 1: o envio do responsável não validador só aponta o
--        documento do próprio tipo (ata com rdo_id; diário/semanal/mensal
--        válidos com outra coluna de documento preenchida) — 99–102.
--
-- Fixture (só dentro da transação):
--   obra A TESTE-VERIF-RESP-A (OBRA; engenheiro eng.teste@teste.invalid;
--     coordenador '  Coord.Teste@Teste.INVALID ' — testa lower/trim;
--     controle operacional cop.teste@teste.invalid);
--   obra B TESTE-VERIF-RESP-B (OBRA; os três nulos);
--   hub_system_access slug obras para eng.teste, coord.teste, cop.teste e
--     outro.obras;
--   cronograma: A versão 1 RASCUNHO (…c1201) com a atividade 1; B versão 1
--     RASCUNHO (…c1211) sem atividade;
--   RDO: A rascunho 02/11 (…b1201), A validado 03/11 (…b1202), B validado
--     03/11 (…b1211);
--   semanal A: rascunho 09/11 (…a5201), validado 02/11 (…a5202);
--   relatório mensal A: rascunho 2026-10 (…a7201), validado 2026-09 (…a7202);
--   faseamento A: fase …f1201 com a revisão …e1201 EMITIDA (sem JWT).
-- "Administrador" = o primeiro e-mail com nivel 'administrador' em hub_user_roles.
-- ============================================================

begin;

-- 0. A migration tem de estar aplicada (e a leva6b, para o faseamento).
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'obras_obra'
                    and column_name = 'controle_operacional_email')
     or to_regprocedure('public.obras_responsavel_ou_admin(uuid)') is null then
    raise exception 'Pré-requisito ausente: sdd-sql-obras-responsaveis.sql não está aplicado.';
  end if;
  if to_regclass('public.obras_fase') is null
     or to_regclass('public.obras_fase_revisao') is null
     or to_regprocedure('public.obras_emitir_fase_revisao(uuid)') is null then
    raise exception 'Pré-requisito ausente: sdd-sql-obras-leva6b.sql não está aplicado.';
  end if;
  if not exists (select 1 from public.hub_user_roles where nivel = 'administrador') then
    raise exception 'Nenhum administrador em hub_user_roles: os testes de admin não rodam.';
  end if;
end $$;

create temp table _v (n int, teste text, esperado text, obtido text) on commit drop;

create function pg_temp.jwt(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
                    case when p_email is null then ''
                         else json_build_object('email', p_email, 'role', 'authenticated')::text end,
                    true);
$$;

-- Troca a role da transação (desfeita pelo erro que fecha o bloco).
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

create function pg_temp.admin_email() returns text language sql as $$
  select user_email from public.hub_user_roles where nivel = 'administrador' order by user_email limit 1;
$$;

select pg_temp.jwt(null);

insert into public.obras_obra (id, os, modalidade, engenheiro_email, coordenador_email, controle_operacional_email)
values ('00000000-0000-4000-8000-00000000a120', 'TESTE-VERIF-RESP-A', 'obra', 'eng.teste@teste.invalid',
        '  Coord.Teste@Teste.INVALID ', 'cop.teste@teste.invalid'),
       ('00000000-0000-4000-8000-00000000a121', 'TESTE-VERIF-RESP-B', 'obra', null, null, null);

insert into public.hub_system_access (user_email, system_slug, has_access, granted_by)
values ('eng.teste@teste.invalid', 'obras', true, 'verificacao-responsaveis'),
       ('coord.teste@teste.invalid', 'obras', true, 'verificacao-responsaveis'),
       ('cop.teste@teste.invalid', 'obras', true, 'verificacao-responsaveis'),
       ('outro.obras@teste.invalid', 'obras', true, 'verificacao-responsaveis');

insert into public.obras_cronograma_versao (id, obra_id, numero, criada_por)
values ('00000000-0000-4000-8000-0000000c1201', '00000000-0000-4000-8000-00000000a120', 1, 'verificacao'),
       ('00000000-0000-4000-8000-0000000c1211', '00000000-0000-4000-8000-00000000a121', 1, 'verificacao');
insert into public.obras_atividade (versao_id, obra_id, numero, descricao, duracao)
values ('00000000-0000-4000-8000-0000000c1201', '00000000-0000-4000-8000-00000000a120', 1, 'Demolição', 2);

insert into public.obras_rdo (id, obra_id, data, estado, validado_por, validado_em)
values ('00000000-0000-4000-8000-0000000b1201', '00000000-0000-4000-8000-00000000a120', '2026-11-02', 'rascunho', null, null),
       ('00000000-0000-4000-8000-0000000b1202', '00000000-0000-4000-8000-00000000a120', '2026-11-03', 'validado',
        'eng.teste@teste.invalid', now()),
       ('00000000-0000-4000-8000-0000000b1211', '00000000-0000-4000-8000-00000000a121', '2026-11-03', 'validado',
        'carga@teste.invalid', now());

insert into public.obras_semanal (id, obra_id, semana_inicio, estado, conteudo, validado_por, validado_em)
values ('00000000-0000-4000-8000-0000000a5201', '00000000-0000-4000-8000-00000000a120', '2026-11-09', 'rascunho', null, null, null),
       ('00000000-0000-4000-8000-0000000a5202', '00000000-0000-4000-8000-00000000a120', '2026-11-02', 'validado',
        '{"semana":"fixture"}', 'eng.teste@teste.invalid', now());

insert into public.obras_relatorio (id, obra_id, tipo, referencia, periodo_inicio, periodo_fim, estado, conteudo, validado_por, validado_em)
values ('00000000-0000-4000-8000-0000000a7201', '00000000-0000-4000-8000-00000000a120', 'mensal', '2026-10',
        '2026-10-01', '2026-10-31', 'rascunho', null, null, null),
       ('00000000-0000-4000-8000-0000000a7202', '00000000-0000-4000-8000-00000000a120', 'mensal', '2026-09',
        '2026-09-01', '2026-09-30', 'validado', '{"mes":"fixture"}', 'eng.teste@teste.invalid', now());

-- Faseamento da obra A sem JWT: fase, revisão e emissão (obra sem mapa = quadro branco).
insert into public.obras_fase (id, obra_id, nome)
values ('00000000-0000-4000-8000-0000000f1201', '00000000-0000-4000-8000-00000000a120', 'Fase teste');
insert into public.obras_fase_revisao (id, fase_id)
values ('00000000-0000-4000-8000-0000000e1201', '00000000-0000-4000-8000-0000000f1201');
select public.obras_emitir_fase_revisao('00000000-0000-4000-8000-0000000e1201');

-- ============================================================
-- Função obras_responsavel_ou_admin — t/f, nunca NULL, fechada
-- ============================================================
do $$
declare r text := '';
begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  r := r || pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a120')) || '|';
  perform pg_temp.jwt('coord.teste@teste.invalid');
  r := r || pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a120')) || '|';
  perform pg_temp.jwt('eng.teste@teste.invalid');
  r := r || pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a120')) || '|';
  perform pg_temp.jwt('outro.obras@teste.invalid');
  r := r || pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a120'));
  raise exception 'ok:%', r;
exception when others then
  perform pg_temp.reg(1, 'obra A: COP t, coordenador (JWT minúsculo × e-mail com maiúsculas/espaços) t, engenheiro t, outro.obras f',
    'ok:t|t|t|f', sqlerrm);
end $$;

do $$
declare r text := '';
begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  r := r || pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a121')) || '|';
  perform pg_temp.jwt('coord.teste@teste.invalid');
  r := r || pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a121')) || '|';
  perform pg_temp.jwt('eng.teste@teste.invalid');
  r := r || pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a121')) || '|';
  perform pg_temp.jwt('outro.obras@teste.invalid');
  r := r || pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a121')) || '|';
  perform pg_temp.jwt(pg_temp.admin_email());
  r := r || pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a121'));
  raise exception 'ok:%', r;
exception when others then
  perform pg_temp.reg(2, 'obra B (três nulos): COP, coordenador, engenheiro e outro.obras f; administrador t',
    'ok:f|f|f|f|t', sqlerrm);
end $$;

do $$
declare r text := '';
begin
  perform pg_temp.jwt(null);
  r := r || pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a120')) || '|';
  perform set_config('request.jwt.claims', '{"email":"","role":"authenticated"}', true);
  r := r || pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a120')) || '|';
  perform set_config('request.jwt.claims', '{"email":"  ","role":"authenticated"}', true);
  r := r || pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a120')) || '|';
  perform pg_temp.jwt('cop.teste@teste.invalid');
  r := r || pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-0000000fffff'));
  raise exception 'ok:%', r;
exception when others then
  perform pg_temp.reg(3, 'obra A sem JWT, com e-mail vazio e com e-mail só espaços; COP numa obra inexistente: f|f|f|f (nunca NULL)',
    'ok:f|f|f|f', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  perform public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a120');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(4, 'authenticated não executa obras_responsavel_ou_admin (/rpc)', 'permission denied', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('anon', null);
  perform public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a120');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(5, 'anon não executa obras_responsavel_ou_admin (/rpc)', 'permission denied', sqlerrm);
end $$;

-- ============================================================
-- 1/2. Cronograma e status
-- ============================================================
do $$
declare v_n int; v_por text;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_cronograma_versao (obra_id, numero, criada_por)
  values ('00000000-0000-4000-8000-00000000a120', 2, 'forjado')
  returning numero, criada_por into v_n, v_por;
  raise exception 'ok:%|%', v_n, v_por;
exception when others then
  perform pg_temp.reg(6, 'COP (authenticated) cria a versão 2 na obra A; autoria = JWT', 'ok:2|cop.teste@teste.invalid', sqlerrm);
end $$;

do $$
declare v_n int; v_por text;
begin
  perform pg_temp.como('authenticated', 'coord.teste@teste.invalid');
  insert into public.obras_cronograma_versao (obra_id, numero, criada_por)
  values ('00000000-0000-4000-8000-00000000a120', 2, 'forjado')
  returning numero, criada_por into v_n, v_por;
  raise exception 'ok:%|%', v_n, v_por;
exception when others then
  perform pg_temp.reg(7, 'coordenador (authenticated) cria a versão 2 na obra A', 'ok:2|coord.teste@teste.invalid', sqlerrm);
end $$;

do $$
declare n int;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  update public.obras_cronograma_versao set motivo = 'Ajuste pelo COP'
   where id = '00000000-0000-4000-8000-0000000c1201';
  get diagnostics n = row_count;
  raise exception 'ok:%', n;
exception when others then
  perform pg_temp.reg(8, 'COP (authenticated) altera a versão 1 (rascunho) da obra A', 'ok:1', sqlerrm);
end $$;

do $$
declare n1 int; n2 int; n3 int;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_atividade (versao_id, obra_id, numero, descricao, duracao)
  values ('00000000-0000-4000-8000-0000000c1201', '00000000-0000-4000-8000-00000000a120', 2, 'Pelo COP', 1);
  get diagnostics n1 = row_count;
  update public.obras_atividade set descricao = 'Alterada pelo COP'
   where versao_id = '00000000-0000-4000-8000-0000000c1201' and numero = 1;
  get diagnostics n2 = row_count;
  delete from public.obras_atividade where versao_id = '00000000-0000-4000-8000-0000000c1201' and numero = 2;
  get diagnostics n3 = row_count;
  raise exception 'ok:%|%|%', n1, n2, n3;
exception when others then
  perform pg_temp.reg(9, 'COP (authenticated) insere, altera e apaga atividade na versão em rascunho', 'ok:1|1|1', sqlerrm);
end $$;

do $$
declare n1 int; n2 int; n3 int;
begin
  perform pg_temp.como('authenticated', 'coord.teste@teste.invalid');
  insert into public.obras_atividade (versao_id, obra_id, numero, descricao, duracao)
  values ('00000000-0000-4000-8000-0000000c1201', '00000000-0000-4000-8000-00000000a120', 2, 'Pelo coordenador', 1);
  get diagnostics n1 = row_count;
  update public.obras_atividade set descricao = 'Alterada pelo coordenador'
   where versao_id = '00000000-0000-4000-8000-0000000c1201' and numero = 1;
  get diagnostics n2 = row_count;
  delete from public.obras_atividade where versao_id = '00000000-0000-4000-8000-0000000c1201' and numero = 2;
  get diagnostics n3 = row_count;
  raise exception 'ok:%|%|%', n1, n2, n3;
exception when others then
  perform pg_temp.reg(10, 'coordenador (authenticated) insere, altera e apaga atividade', 'ok:1|1|1', sqlerrm);
end $$;

do $$
declare v_p numeric; v_por text;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_atividade_exec (obra_id, numero, status, percentual)
  values ('00000000-0000-4000-8000-00000000a120', 1, 'em_andamento', 0.3);
  update public.obras_atividade_exec set percentual = 0.6
   where obra_id = '00000000-0000-4000-8000-00000000a120' and numero = 1
  returning percentual, atualizado_por into v_p, v_por;
  raise exception 'ok:%|%', v_p, v_por;
exception when others then
  perform pg_temp.reg(11, 'COP (authenticated) insere e atualiza a execução (o %; percentual é numeric(5,4))', 'ok:0.6000|cop.teste@teste.invalid', sqlerrm);
end $$;

do $$
declare v_p numeric; v_por text;
begin
  perform pg_temp.como('authenticated', 'coord.teste@teste.invalid');
  insert into public.obras_atividade_exec (obra_id, numero, status, percentual)
  values ('00000000-0000-4000-8000-00000000a120', 1, 'em_andamento', 0.3);
  update public.obras_atividade_exec set percentual = 0.6
   where obra_id = '00000000-0000-4000-8000-00000000a120' and numero = 1
  returning percentual, atualizado_por into v_p, v_por;
  raise exception 'ok:%|%', v_p, v_por;
exception when others then
  perform pg_temp.reg(12, 'coordenador (authenticated) insere e atualiza a execução (numeric(5,4))', 'ok:0.6000|coord.teste@teste.invalid', sqlerrm);
end $$;

do $$
declare v_por text;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_atividade_status_hist (obra_id, numero, data_status, status, origem, percentual, registrado_por)
  values ('00000000-0000-4000-8000-00000000a120', 1, current_date, 'em_andamento', 'status', 0.5, 'forjado@teste.invalid')
  returning registrado_por into v_por;
  raise exception 'ok:%', v_por;
exception when others then
  perform pg_temp.reg(13, 'COP (authenticated) registra o histórico de status; autoria = JWT', 'ok:cop.teste@teste.invalid', sqlerrm);
end $$;

do $$
declare v_por text;
begin
  perform pg_temp.como('authenticated', 'coord.teste@teste.invalid');
  insert into public.obras_atividade_status_hist (obra_id, numero, data_status, status, origem, percentual)
  values ('00000000-0000-4000-8000-00000000a120', 1, current_date, 'em_andamento', 'status', 0.5)
  returning registrado_por into v_por;
  raise exception 'ok:%', v_por;
exception when others then
  perform pg_temp.reg(14, 'coordenador (authenticated) registra o histórico de status', 'ok:coord.teste@teste.invalid', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'outro.obras@teste.invalid');
  insert into public.obras_cronograma_versao (obra_id, numero, criada_por)
  values ('00000000-0000-4000-8000-00000000a120', 2, 'x');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(15, 'outro.obras (authenticated, acesso ao Obras, sem papel) não cria versão na obra A',
    'OBRAS_CRONOGRAMA: só o engenheiro, o coordenador, o controle operacional da obra ou administrador', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'outro.obras@teste.invalid');
  update public.obras_cronograma_versao set motivo = 'Intruso' where id = '00000000-0000-4000-8000-0000000c1201';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(16, 'outro.obras (authenticated) não altera a versão 1 da obra A',
    'OBRAS_CRONOGRAMA: só o engenheiro, o coordenador, o controle operacional da obra ou administrador', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('outro.obras@teste.invalid');
  insert into public.obras_atividade (versao_id, obra_id, numero, descricao, duracao)
  values ('00000000-0000-4000-8000-0000000c1201', '00000000-0000-4000-8000-00000000a120', 2, 'Intrusa', 1);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(17, 'outro.obras não insere atividade na obra A',
    'OBRAS_CRONOGRAMA: só o engenheiro, o coordenador, o controle operacional da obra ou administrador', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'outro.obras@teste.invalid');
  delete from public.obras_atividade where versao_id = '00000000-0000-4000-8000-0000000c1201' and numero = 1;
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(18, 'outro.obras (authenticated) não apaga atividade da obra A',
    'OBRAS_CRONOGRAMA: só o engenheiro, o coordenador, o controle operacional da obra ou administrador', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('outro.obras@teste.invalid');
  insert into public.obras_atividade_exec (obra_id, numero, status, percentual)
  values ('00000000-0000-4000-8000-00000000a120', 1, 'em_andamento', 0.3);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(19, 'outro.obras não insere execução na obra A',
    'OBRAS_EXECUCAO: só o engenheiro, o coordenador, o controle operacional da obra ou administrador', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('outro.obras@teste.invalid');
  insert into public.obras_atividade_status_hist (obra_id, numero, data_status, status, origem)
  values ('00000000-0000-4000-8000-00000000a120', 1, current_date, 'em_andamento', 'status');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(20, 'outro.obras não registra histórico de status na obra A',
    'OBRAS_HISTORICO: só o engenheiro, o coordenador, o controle operacional da obra ou administrador', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  insert into public.obras_cronograma_versao (obra_id, numero, criada_por)
  values ('00000000-0000-4000-8000-00000000a121', 2, 'x');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(21, 'obra B (três nulos): o COP da obra A não cria versão',
    'OBRAS_CRONOGRAMA: só o engenheiro, o coordenador, o controle operacional da obra ou administrador', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('coord.teste@teste.invalid');
  insert into public.obras_atividade (versao_id, obra_id, numero, descricao, duracao)
  values ('00000000-0000-4000-8000-0000000c1211', '00000000-0000-4000-8000-00000000a121', 1, 'Na obra B', 1);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(22, 'obra B: o coordenador da obra A não insere atividade',
    'OBRAS_CRONOGRAMA: só o engenheiro, o coordenador, o controle operacional da obra ou administrador', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('eng.teste@teste.invalid');
  insert into public.obras_atividade_exec (obra_id, numero, status, percentual)
  values ('00000000-0000-4000-8000-00000000a121', 1, 'em_andamento', 0.3);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(23, 'obra B: o engenheiro da obra A não insere execução',
    'OBRAS_EXECUCAO: só o engenheiro, o coordenador, o controle operacional da obra ou administrador', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  insert into public.obras_atividade_status_hist (obra_id, numero, data_status, status, origem)
  values ('00000000-0000-4000-8000-00000000a121', 1, current_date, 'em_andamento', 'status');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(24, 'obra B: o COP da obra A não registra histórico',
    'OBRAS_HISTORICO: só o engenheiro, o coordenador, o controle operacional da obra ou administrador', sqlerrm);
end $$;

do $$
declare v_n int;
begin
  perform pg_temp.jwt(pg_temp.admin_email());
  insert into public.obras_cronograma_versao (obra_id, numero, criada_por)
  values ('00000000-0000-4000-8000-00000000a121', 2, 'x')
  returning numero into v_n;
  raise exception 'ok:%', v_n;
exception when others then
  perform pg_temp.reg(25, 'obra B: administrador cria a versão 2', 'ok:2', sqlerrm);
end $$;

-- ============================================================
-- 3/4. Diário (RDO)
-- ============================================================
do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  update public.obras_rdo set estado = 'validado' where id = '00000000-0000-4000-8000-0000000b1201';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(26, 'COP NÃO valida RDO (rascunho -> validado)',
    'OBRAS_RDO_ESTADO: só o engenheiro da obra ou administrador valida o RDO', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'coord.teste@teste.invalid');
  update public.obras_rdo set estado = 'validado' where id = '00000000-0000-4000-8000-0000000b1201';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(27, 'coordenador (authenticated) NÃO valida RDO',
    'OBRAS_RDO_ESTADO: só o engenheiro da obra ou administrador valida o RDO', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('outro.obras@teste.invalid');
  update public.obras_rdo set estado = 'validado' where id = '00000000-0000-4000-8000-0000000b1201';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(28, 'outro.obras NÃO valida RDO',
    'OBRAS_RDO_ESTADO: só o engenheiro da obra ou administrador valida o RDO', sqlerrm);
end $$;

do $$
declare v_e text; v_por text;
begin
  perform pg_temp.como('authenticated', 'eng.teste@teste.invalid');
  update public.obras_rdo set estado = 'validado' where id = '00000000-0000-4000-8000-0000000b1201'
  returning estado, validado_por into v_e, v_por;
  raise exception 'ok:%|%', v_e, v_por;
exception when others then
  perform pg_temp.reg(29, 'engenheiro (authenticated) valida o RDO; validado_por = JWT', 'ok:validado|eng.teste@teste.invalid', sqlerrm);
end $$;

do $$
declare v_e text;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  update public.obras_rdo set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000b1202'
  returning estado into v_e;
  raise exception 'ok:%', v_e;
exception when others then
  perform pg_temp.reg(30, 'COP (authenticated) marca o RDO validado como enviado', 'ok:enviado', sqlerrm);
end $$;

do $$
declare v_e text;
begin
  perform pg_temp.como('authenticated', 'coord.teste@teste.invalid');
  update public.obras_rdo set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000b1202'
  returning estado into v_e;
  raise exception 'ok:%', v_e;
exception when others then
  perform pg_temp.reg(31, 'coordenador (authenticated) marca o RDO validado como enviado', 'ok:enviado', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'outro.obras@teste.invalid');
  update public.obras_rdo set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000b1202';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(32, 'outro.obras (authenticated) NÃO marca o RDO como enviado',
    'OBRAS_RDO_ESTADO: só os responsáveis da obra ou administrador marcam o RDO como enviado', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  update public.obras_rdo set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000b1211';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(33, 'obra B: o COP da obra A NÃO marca o RDO validado da obra B como enviado',
    'OBRAS_RDO_ESTADO: só os responsáveis da obra ou administrador marcam o RDO como enviado', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  update public.obras_rdo set efetivo = 99 where id = '00000000-0000-4000-8000-0000000b1202';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(34, 'RDO validado continua com o conteúdo congelado (COP muda o efetivo)',
    'RDO validado não pode ter o conteúdo alterado', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  update public.obras_rdo set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000b1201';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(35, 'COP não pula de rascunho para enviado (transições iguais a antes)',
    'transição rascunho -> enviado não permitida', sqlerrm);
end $$;

-- ============================================================
-- 5. Relatório semanal
-- ============================================================
do $$
declare v_id uuid; v_e text; v_obs text;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_semanal (obra_id, semana_inicio)
  values ('00000000-0000-4000-8000-00000000a120', '2026-11-16')
  returning id into v_id;
  update public.obras_semanal set observacoes = 'cop editou' where id = v_id
  returning estado, observacoes into v_e, v_obs;
  raise exception 'ok:%|%', v_e, v_obs;
exception when others then
  perform pg_temp.reg(36, 'COP (authenticated) cria e edita semanal em rascunho', 'ok:rascunho|cop editou', sqlerrm);
end $$;

do $$
declare n int;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  delete from public.obras_semanal where id = '00000000-0000-4000-8000-0000000a5201';
  get diagnostics n = row_count;
  raise exception 'ok:%', n;
exception when others then
  perform pg_temp.reg(37, 'COP (authenticated) apaga semanal em rascunho', 'ok:1', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'outro.obras@teste.invalid');
  update public.obras_semanal set observacoes = 'intruso' where id = '00000000-0000-4000-8000-0000000a5201';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(38, 'outro.obras (authenticated) não edita o rascunho do semanal',
    'OBRAS_SEMANAL: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o relatório semanal', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'outro.obras@teste.invalid');
  delete from public.obras_semanal where id = '00000000-0000-4000-8000-0000000a5201';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(39, 'outro.obras (authenticated) não apaga o rascunho do semanal',
    'OBRAS_SEMANAL: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o relatório semanal', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  update public.obras_semanal set estado = 'validado', conteudo = '{"semana":"teste"}'
   where id = '00000000-0000-4000-8000-0000000a5201';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(40, 'COP NÃO valida o semanal',
    'OBRAS_SEMANAL: só o engenheiro da obra ou administrador valida o relatório semanal', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'coord.teste@teste.invalid');
  update public.obras_semanal set estado = 'validado', conteudo = '{"semana":"teste"}'
   where id = '00000000-0000-4000-8000-0000000a5201';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(41, 'coordenador (authenticated) NÃO valida o semanal',
    'OBRAS_SEMANAL: só o engenheiro da obra ou administrador valida o relatório semanal', sqlerrm);
end $$;

do $$
declare v_e text; v_por text;
begin
  perform pg_temp.como('authenticated', 'eng.teste@teste.invalid');
  update public.obras_semanal set estado = 'validado', conteudo = '{"semana":"teste"}'
   where id = '00000000-0000-4000-8000-0000000a5201'
  returning estado, validado_por into v_e, v_por;
  raise exception 'ok:%|%', v_e, v_por;
exception when others then
  perform pg_temp.reg(42, 'engenheiro (authenticated) valida o semanal', 'ok:validado|eng.teste@teste.invalid', sqlerrm);
end $$;

do $$
declare v_e text;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  update public.obras_semanal set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000a5202'
  returning estado into v_e;
  raise exception 'ok:%', v_e;
exception when others then
  perform pg_temp.reg(43, 'COP (authenticated) marca o semanal validado como enviado', 'ok:enviado', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('outro.obras@teste.invalid');
  update public.obras_semanal set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000a5202';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(44, 'outro.obras NÃO marca o semanal como enviado',
    'OBRAS_SEMANAL: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o relatório semanal', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  insert into public.obras_semanal (obra_id, semana_inicio) values ('00000000-0000-4000-8000-00000000a121', '2026-11-16');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(45, 'obra B: o COP da obra A não cria semanal',
    'OBRAS_SEMANAL: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o relatório semanal', sqlerrm);
end $$;

-- ============================================================
-- 6. Relatório de período (mensal)
-- ============================================================
do $$
declare v_id uuid; v_e text; v_obs text;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_relatorio (obra_id, tipo, referencia, periodo_inicio, periodo_fim)
  values ('00000000-0000-4000-8000-00000000a120', 'mensal', '2026-08', '2026-08-01', '2026-08-31')
  returning id into v_id;
  update public.obras_relatorio set observacoes = 'cop editou' where id = v_id
  returning estado, observacoes into v_e, v_obs;
  raise exception 'ok:%|%', v_e, v_obs;
exception when others then
  perform pg_temp.reg(46, 'COP (authenticated) cria e edita relatório mensal em rascunho', 'ok:rascunho|cop editou', sqlerrm);
end $$;

do $$
declare n int;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  delete from public.obras_relatorio where id = '00000000-0000-4000-8000-0000000a7201';
  get diagnostics n = row_count;
  raise exception 'ok:%', n;
exception when others then
  perform pg_temp.reg(47, 'COP (authenticated) apaga relatório em rascunho', 'ok:1', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'outro.obras@teste.invalid');
  update public.obras_relatorio set observacoes = 'intruso' where id = '00000000-0000-4000-8000-0000000a7201';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(48, 'outro.obras (authenticated) não edita o rascunho do relatório',
    'OBRAS_RELATORIO: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o relatório', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  update public.obras_relatorio set estado = 'validado', conteudo = '{"mes":"teste"}'
   where id = '00000000-0000-4000-8000-0000000a7201';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(49, 'COP NÃO valida o relatório',
    'OBRAS_RELATORIO: só o engenheiro da obra ou administrador valida o relatório', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'coord.teste@teste.invalid');
  update public.obras_relatorio set estado = 'validado', conteudo = '{"mes":"teste"}'
   where id = '00000000-0000-4000-8000-0000000a7201';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(50, 'coordenador (authenticated) NÃO valida o relatório',
    'OBRAS_RELATORIO: só o engenheiro da obra ou administrador valida o relatório', sqlerrm);
end $$;

do $$
declare v_e text; v_por text;
begin
  perform pg_temp.como('authenticated', 'eng.teste@teste.invalid');
  update public.obras_relatorio set estado = 'validado', conteudo = '{"mes":"teste"}'
   where id = '00000000-0000-4000-8000-0000000a7201'
  returning estado, validado_por into v_e, v_por;
  raise exception 'ok:%|%', v_e, v_por;
exception when others then
  perform pg_temp.reg(51, 'engenheiro (authenticated) valida o relatório', 'ok:validado|eng.teste@teste.invalid', sqlerrm);
end $$;

do $$
declare v_e text;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  update public.obras_relatorio set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000a7202'
  returning estado into v_e;
  raise exception 'ok:%', v_e;
exception when others then
  perform pg_temp.reg(52, 'COP (authenticated) marca o relatório validado como enviado', 'ok:enviado', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('outro.obras@teste.invalid');
  update public.obras_relatorio set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000a7202';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(53, 'outro.obras NÃO marca o relatório como enviado',
    'OBRAS_RELATORIO: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o relatório', sqlerrm);
end $$;

do $$
declare v_adm text := pg_temp.admin_email(); v_e text; v_por text;
begin
  perform pg_temp.jwt(v_adm);
  update public.obras_relatorio set estado = 'validado', conteudo = '{"mes":"teste"}'
   where id = '00000000-0000-4000-8000-0000000a7201'
  returning estado, validado_por into v_e, v_por;
  raise exception 'ok:%|%', v_e, pg_temp.tf(v_por = lower(trim(v_adm)));
exception when others then
  perform pg_temp.reg(54, 'administrador valida o relatório (validador = engenheiro ou admin)', 'ok:validado|t', sqlerrm);
end $$;

-- ============================================================
-- 7. Envio
-- ============================================================
do $$
declare v_por text;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, rdo_id, resultado, destinatarios)
  values ('00000000-0000-4000-8000-00000000a120', 'diario', '2026-11-03', '00000000-0000-4000-8000-0000000b1202',
          'ok', array['cliente@teste.invalid'])
  returning enviado_por into v_por;
  raise exception 'ok:%', v_por;
exception when others then
  perform pg_temp.reg(55, 'COP (authenticated) registra envio diário de RDO validado', 'ok:cop.teste@teste.invalid', sqlerrm);
end $$;

do $$
declare v_e text; n int;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  update public.obras_rdo set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000b1202'
  returning estado into v_e;
  insert into public.obras_envio (obra_id, tipo, referencia, rdo_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'diario', '2026-11-03', '00000000-0000-4000-8000-0000000b1202', 'ok');
  get diagnostics n = row_count;
  raise exception 'ok:%|%', v_e, n;
exception when others then
  perform pg_temp.reg(56, 'COP (authenticated) marca enviado e registra (de novo) envio diário do RDO já enviado', 'ok:enviado|1', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, rdo_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'diario', '2026-11-02', '00000000-0000-4000-8000-0000000b1201', 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(57, 'COP NÃO registra envio diário de RDO em rascunho',
    'OBRAS_ENVIO: só documento validado pelo engenheiro pode ser enviado pelos demais responsáveis', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'diario', '2026-11-03', 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(58, 'COP NÃO registra envio diário sem rdo_id',
    'OBRAS_ENVIO: só documento validado pelo engenheiro pode ser enviado pelos demais responsáveis', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, rdo_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'diario', '2026-11-03', '00000000-0000-4000-8000-0000000b1211', 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(59, 'COP NÃO registra, na obra A, envio diário de RDO validado da obra B',
    'OBRAS_ENVIO: só documento validado pelo engenheiro pode ser enviado pelos demais responsáveis', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, semanal_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'semanal', '2026-11-09', '00000000-0000-4000-8000-0000000a5201', 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(60, 'COP NÃO registra envio semanal de semanal em rascunho',
    'OBRAS_ENVIO: só documento validado pelo engenheiro pode ser enviado pelos demais responsáveis', sqlerrm);
end $$;

do $$
declare n int;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, semanal_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'semanal', '2026-11-02', '00000000-0000-4000-8000-0000000a5202', 'ok');
  get diagnostics n = row_count;
  raise exception 'ok:%', n;
exception when others then
  perform pg_temp.reg(61, 'COP (authenticated) registra envio semanal de semanal validado', 'ok:1', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, relatorio_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'mensal', current_date, '00000000-0000-4000-8000-0000000a7201', 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(62, 'COP NÃO registra envio mensal de relatório em rascunho',
    'OBRAS_ENVIO: só documento validado pelo engenheiro pode ser enviado pelos demais responsáveis', sqlerrm);
end $$;

do $$
declare n int;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, relatorio_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'mensal', current_date, '00000000-0000-4000-8000-0000000a7202', 'ok');
  get diagnostics n = row_count;
  raise exception 'ok:%', n;
exception when others then
  perform pg_temp.reg(63, 'COP (authenticated) registra envio mensal de relatório validado', 'ok:1', sqlerrm);
end $$;

do $$
declare n1 int; n2 int;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'ata', current_date, 'ok');
  get diagnostics n1 = row_count;
  insert into public.obras_envio (obra_id, tipo, referencia, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'imediata', current_date, 'ok');
  get diagnostics n2 = row_count;
  raise exception 'ok:%|%', n1, n2;
exception when others then
  perform pg_temp.reg(64, 'COP (authenticated) registra envio de ata e de comunicação imediata', 'ok:1|1', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, referencia, resultado)
  values ('00000000-0000-4000-8000-00000000a120', current_date, 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(65, 'COP NÃO registra envio com tipo nulo',
    'OBRAS_ENVIO: só documento validado pelo engenheiro pode ser enviado pelos demais responsáveis', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, fase_revisao_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'faseamento', current_date, '00000000-0000-4000-8000-0000000e1201', 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(66, 'COP (authenticated) NÃO registra envio de faseamento (revisão emitida)',
    'só o engenheiro da obra, o coordenador ou administrador registra envio do faseamento', sqlerrm);
end $$;

do $$
declare v_por text;
begin
  perform pg_temp.como('authenticated', 'coord.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, fase_revisao_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'faseamento', current_date, '00000000-0000-4000-8000-0000000e1201', 'ok')
  returning enviado_por into v_por;
  raise exception 'ok:%', v_por;
exception when others then
  perform pg_temp.reg(67, 'coordenador (authenticated) registra envio de faseamento da revisão emitida', 'ok:coord.teste@teste.invalid', sqlerrm);
end $$;

do $$
declare n int;
begin
  perform pg_temp.como('authenticated', 'coord.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, rdo_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'diario', '2026-11-03', '00000000-0000-4000-8000-0000000b1202', 'ok');
  get diagnostics n = row_count;
  raise exception 'ok:%', n;
exception when others then
  perform pg_temp.reg(68, 'coordenador (authenticated) registra envio diário de RDO validado', 'ok:1', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'outro.obras@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'ata', current_date, 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(69, 'outro.obras (authenticated) NÃO registra envio (nem ata)',
    'OBRAS_ENVIO: só os responsáveis da obra ou administrador registram envio', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, resultado)
  values ('00000000-0000-4000-8000-00000000a121', 'ata', current_date, 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(70, 'obra B: o COP da obra A NÃO registra envio de ata',
    'OBRAS_ENVIO: só os responsáveis da obra ou administrador registram envio', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, rdo_id, resultado)
  values ('00000000-0000-4000-8000-00000000a121', 'diario', '2026-11-03', '00000000-0000-4000-8000-0000000b1211', 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(71, 'obra B: o COP da obra A NÃO registra envio diário do RDO validado da obra B',
    'OBRAS_ENVIO: só os responsáveis da obra ou administrador registram envio', sqlerrm);
end $$;

-- ============================================================
-- 8. Só administrador cadastra os responsáveis
-- ============================================================
do $$ begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  update public.obras_obra set controle_operacional_email = 'outro.obras@teste.invalid'
   where id = '00000000-0000-4000-8000-00000000a120';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(72, 'COP (authenticated) não troca controle_operacional_email', 'OBRAS_PARAMETROS: só administrador altera', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'outro.obras@teste.invalid');
  update public.obras_obra set controle_operacional_email = 'outro.obras@teste.invalid'
   where id = '00000000-0000-4000-8000-00000000a121';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(73, 'outro.obras (authenticated) não se cadastra como controle operacional da obra B (UPDATE só da coluna nova)',
    'OBRAS_PARAMETROS: só administrador altera', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  update public.obras_obra set coordenador_email = 'cop.teste@teste.invalid'
   where id = '00000000-0000-4000-8000-00000000a120';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(74, 'COP (authenticated) não troca coordenador_email', 'OBRAS_PARAMETROS: só administrador altera', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  update public.obras_obra set engenheiro_email = 'cop.teste@teste.invalid'
   where id = '00000000-0000-4000-8000-00000000a120';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(75, 'COP (authenticated) não troca engenheiro_email', 'OBRAS_PARAMETROS: só administrador altera', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('eng.teste@teste.invalid');
  update public.obras_obra set controle_operacional_email = null
   where id = '00000000-0000-4000-8000-00000000a120';
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(76, 'engenheiro (não admin) não troca (nem apaga) controle_operacional_email', 'OBRAS_PARAMETROS: só administrador altera', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('outro.obras@teste.invalid');
  insert into public.obras_obra (os, controle_operacional_email) values ('TESTE-VERIF-RESP-X', 'outro.obras@teste.invalid');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(77, 'não-admin não cria obra com controle_operacional_email', 'OBRAS_PARAMETROS: só administrador cria obra', sqlerrm);
end $$;

do $$
declare v_e text; v_c text; v_o text;
begin
  perform pg_temp.jwt(pg_temp.admin_email());
  update public.obras_obra set engenheiro_email = 'novo.eng@teste.invalid', coordenador_email = 'novo.coord@teste.invalid',
                               controle_operacional_email = 'novo.cop@teste.invalid'
   where id = '00000000-0000-4000-8000-00000000a120'
  returning engenheiro_email, coordenador_email, controle_operacional_email into v_e, v_c, v_o;
  raise exception 'ok:%|%|%', v_e, v_c, v_o;
exception when others then
  perform pg_temp.reg(78, 'administrador troca engenheiro, coordenador e controle operacional',
    'ok:novo.eng@teste.invalid|novo.coord@teste.invalid|novo.cop@teste.invalid', sqlerrm);
end $$;

do $$
declare v_n int; v_r text;
begin
  perform pg_temp.jwt(pg_temp.admin_email());
  update public.obras_obra set controle_operacional_email = 'Outro.Obras@Teste.INVALID'
   where id = '00000000-0000-4000-8000-00000000a121';
  perform pg_temp.jwt('outro.obras@teste.invalid');
  v_r := pg_temp.tf(public.obras_responsavel_ou_admin('00000000-0000-4000-8000-00000000a121'));
  insert into public.obras_cronograma_versao (obra_id, numero, criada_por)
  values ('00000000-0000-4000-8000-00000000a121', 2, 'x')
  returning numero into v_n;
  raise exception 'ok:%|%', v_r, v_n;
exception when others then
  perform pg_temp.reg(79, 'administrador cadastra outro.obras como COP da obra B; ele passa a escrever no cronograma da B', 'ok:t|2', sqlerrm);
end $$;

do $$
declare n int;
begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  update public.obras_obra set pendencia = 'teste do COP' where id = '00000000-0000-4000-8000-00000000a120';
  get diagnostics n = row_count;
  raise exception 'ok:%', n;
exception when others then
  perform pg_temp.reg(80, 'COP (authenticated) continua alterando coluna comum da obra (pendencia): a guarda não pega a mais', 'ok:1', sqlerrm);
end $$;

-- ============================================================
-- 9. Sessão com e-mail vazio ({"email":""}) — a RLS fecha tudo
-- (INSERT: erro de RLS; UPDATE: nenhuma linha visível, 0 linhas)
-- ============================================================
do $$ begin
  perform pg_temp.como('authenticated', '');
  insert into public.obras_cronograma_versao (obra_id, numero, criada_por)
  values ('00000000-0000-4000-8000-00000000a120', 2, 'x');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(81, 'e-mail vazio: não cria versão', 'row-level security', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', '');
  insert into public.obras_atividade (versao_id, obra_id, numero, descricao, duracao)
  values ('00000000-0000-4000-8000-0000000c1201', '00000000-0000-4000-8000-00000000a120', 2, 'Vazio', 1);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(82, 'e-mail vazio: não insere atividade', 'row-level security', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', '');
  insert into public.obras_atividade_exec (obra_id, numero, status, percentual)
  values ('00000000-0000-4000-8000-00000000a120', 1, 'em_andamento', 0.3);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(83, 'e-mail vazio: não insere execução', 'row-level security', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', '');
  insert into public.obras_atividade_status_hist (obra_id, numero, data_status, status, origem)
  values ('00000000-0000-4000-8000-00000000a120', 1, current_date, 'em_andamento', 'status');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(84, 'e-mail vazio: não registra histórico de status', 'row-level security', sqlerrm);
end $$;

do $$
declare n1 int; n2 int;
begin
  perform pg_temp.como('authenticated', '');
  update public.obras_rdo set estado = 'validado' where id = '00000000-0000-4000-8000-0000000b1201';
  get diagnostics n1 = row_count;
  update public.obras_rdo set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000b1202';
  get diagnostics n2 = row_count;
  raise exception 'ok:%|%', n1, n2;
exception when others then
  perform pg_temp.reg(85, 'e-mail vazio: não valida nem marca enviado o RDO (0 linhas)', 'ok:0|0', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', '');
  insert into public.obras_semanal (obra_id, semana_inicio) values ('00000000-0000-4000-8000-00000000a120', '2026-11-16');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(86, 'e-mail vazio: não cria semanal', 'row-level security', sqlerrm);
end $$;

do $$
declare n1 int; n2 int;
begin
  perform pg_temp.como('authenticated', '');
  update public.obras_semanal set estado = 'validado', conteudo = '{"semana":"x"}' where id = '00000000-0000-4000-8000-0000000a5201';
  get diagnostics n1 = row_count;
  update public.obras_semanal set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000a5202';
  get diagnostics n2 = row_count;
  raise exception 'ok:%|%', n1, n2;
exception when others then
  perform pg_temp.reg(87, 'e-mail vazio: não valida nem marca enviado o semanal (0 linhas)', 'ok:0|0', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', '');
  insert into public.obras_relatorio (obra_id, tipo, referencia, periodo_inicio, periodo_fim)
  values ('00000000-0000-4000-8000-00000000a120', 'mensal', '2026-08', '2026-08-01', '2026-08-31');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(88, 'e-mail vazio: não cria relatório', 'row-level security', sqlerrm);
end $$;

do $$
declare n1 int; n2 int;
begin
  perform pg_temp.como('authenticated', '');
  update public.obras_relatorio set estado = 'validado', conteudo = '{"mes":"x"}' where id = '00000000-0000-4000-8000-0000000a7201';
  get diagnostics n1 = row_count;
  update public.obras_relatorio set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000a7202';
  get diagnostics n2 = row_count;
  raise exception 'ok:%|%', n1, n2;
exception when others then
  perform pg_temp.reg(89, 'e-mail vazio: não valida nem marca enviado o relatório (0 linhas)', 'ok:0|0', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', '');
  insert into public.obras_envio (obra_id, tipo, referencia, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'ata', current_date, 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(90, 'e-mail vazio: não registra envio', 'row-level security', sqlerrm);
end $$;

do $$
declare n int;
begin
  perform pg_temp.como('authenticated', '');
  update public.obras_obra set controle_operacional_email = 'x@teste.invalid'
   where id in ('00000000-0000-4000-8000-00000000a120', '00000000-0000-4000-8000-00000000a121');
  get diagnostics n = row_count;
  raise exception 'ok:%', n;
exception when others then
  perform pg_temp.reg(91, 'e-mail vazio: não troca controle_operacional_email (0 linhas)', 'ok:0', sqlerrm);
end $$;

-- ============================================================
-- 10. O engenheiro continua fazendo tudo o que fazia
-- ============================================================
do $$
declare v_n int; n1 int; n2 int; n3 int;
begin
  perform pg_temp.como('authenticated', 'eng.teste@teste.invalid');
  insert into public.obras_cronograma_versao (obra_id, numero, criada_por)
  values ('00000000-0000-4000-8000-00000000a120', 2, 'x')
  returning numero into v_n;
  insert into public.obras_atividade (versao_id, obra_id, numero, descricao, duracao)
  values ('00000000-0000-4000-8000-0000000c1201', '00000000-0000-4000-8000-00000000a120', 2, 'Pelo engenheiro', 1);
  get diagnostics n1 = row_count;
  insert into public.obras_atividade_exec (obra_id, numero, status, percentual)
  values ('00000000-0000-4000-8000-00000000a120', 1, 'em_andamento', 0.3);
  get diagnostics n2 = row_count;
  insert into public.obras_atividade_status_hist (obra_id, numero, data_status, status, origem, percentual)
  values ('00000000-0000-4000-8000-00000000a120', 1, current_date, 'em_andamento', 'status', 0.3);
  get diagnostics n3 = row_count;
  raise exception 'ok:%|%|%|%', v_n, n1, n2, n3;
exception when others then
  perform pg_temp.reg(92, 'engenheiro (authenticated): versão, atividade, execução e histórico', 'ok:2|1|1|1', sqlerrm);
end $$;

do $$
declare v_por text; v_e text; n int;
begin
  perform pg_temp.como('authenticated', 'eng.teste@teste.invalid');
  update public.obras_rdo set estado = 'validado' where id = '00000000-0000-4000-8000-0000000b1201'
  returning validado_por into v_por;
  update public.obras_rdo set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000b1201'
  returning estado into v_e;
  insert into public.obras_envio (obra_id, tipo, referencia, rdo_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'diario', '2026-11-02', '00000000-0000-4000-8000-0000000b1201', 'ok');
  get diagnostics n = row_count;
  raise exception 'ok:%|%|%', v_e, v_por, n;
exception when others then
  perform pg_temp.reg(93, 'engenheiro (authenticated) valida, marca enviado e registra o envio do diário ("Validar e enviar")',
    'ok:enviado|eng.teste@teste.invalid|1', sqlerrm);
end $$;

do $$
declare v_e text; n int;
begin
  perform pg_temp.como('authenticated', 'eng.teste@teste.invalid');
  update public.obras_semanal set estado = 'validado', conteudo = '{"semana":"teste"}'
   where id = '00000000-0000-4000-8000-0000000a5201';
  update public.obras_semanal set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000a5201'
  returning estado into v_e;
  insert into public.obras_envio (obra_id, tipo, referencia, semanal_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'semanal', '2026-11-09', '00000000-0000-4000-8000-0000000a5201', 'ok');
  get diagnostics n = row_count;
  raise exception 'ok:%|%', v_e, n;
exception when others then
  perform pg_temp.reg(94, 'engenheiro (authenticated) valida, marca enviado e registra o envio do semanal', 'ok:enviado|1', sqlerrm);
end $$;

do $$
declare v_e text; n int;
begin
  perform pg_temp.como('authenticated', 'eng.teste@teste.invalid');
  update public.obras_relatorio set estado = 'validado', conteudo = '{"mes":"teste"}'
   where id = '00000000-0000-4000-8000-0000000a7201';
  update public.obras_relatorio set estado = 'enviado' where id = '00000000-0000-4000-8000-0000000a7201'
  returning estado into v_e;
  insert into public.obras_envio (obra_id, tipo, referencia, relatorio_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'mensal', current_date, '00000000-0000-4000-8000-0000000a7201', 'ok');
  get diagnostics n = row_count;
  raise exception 'ok:%|%', v_e, n;
exception when others then
  perform pg_temp.reg(95, 'engenheiro (authenticated) valida, marca enviado e registra o envio do relatório mensal', 'ok:enviado|1', sqlerrm);
end $$;

do $$
declare n1 int; n2 int;
begin
  perform pg_temp.como('authenticated', 'eng.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, rdo_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'diario', '2026-11-02', '00000000-0000-4000-8000-0000000b1201', 'ok');
  get diagnostics n1 = row_count;
  insert into public.obras_envio (obra_id, referencia, resultado)
  values ('00000000-0000-4000-8000-00000000a120', current_date, 'ok');
  get diagnostics n2 = row_count;
  raise exception 'ok:%|%', n1, n2;
exception when others then
  perform pg_temp.reg(96, 'engenheiro (validador) registra envio de qualquer tipo, como antes (diário de RDO em rascunho; tipo nulo)', 'ok:1|1', sqlerrm);
end $$;

do $$
declare n int;
begin
  perform pg_temp.como('authenticated', 'eng.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, fase_revisao_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'faseamento', current_date, '00000000-0000-4000-8000-0000000e1201', 'ok');
  get diagnostics n = row_count;
  raise exception 'ok:%', n;
exception when others then
  perform pg_temp.reg(97, 'engenheiro (authenticated) registra envio de faseamento', 'ok:1', sqlerrm);
end $$;

do $$
declare n1 int; n2 int;
begin
  perform pg_temp.como('authenticated', 'eng.teste@teste.invalid');
  delete from public.obras_semanal where id = '00000000-0000-4000-8000-0000000a5201';
  get diagnostics n1 = row_count;
  delete from public.obras_relatorio where id = '00000000-0000-4000-8000-0000000a7201';
  get diagnostics n2 = row_count;
  raise exception 'ok:%|%', n1, n2;
exception when others then
  perform pg_temp.reg(98, 'engenheiro (authenticated) apaga os rascunhos do semanal e do relatório', 'ok:1|1', sqlerrm);
end $$;

-- ============================================================
-- Rodada de correção 1 — envio do responsável não validador só aponta o
-- documento do próprio tipo (as outras colunas de documento vazias)
-- ============================================================
do $$ begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, rdo_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'ata', current_date, '00000000-0000-4000-8000-0000000b1201', 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(99, 'COP (authenticated) NÃO registra envio de ata apontando rdo_id (RDO em rascunho)',
    'OBRAS_ENVIO: o envio dos demais responsáveis só aponta o documento do próprio tipo', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, rdo_id, semanal_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'diario', '2026-11-03', '00000000-0000-4000-8000-0000000b1202',
          '00000000-0000-4000-8000-0000000a5201', 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(100, 'COP (authenticated) NÃO registra envio diário válido com semanal_id preenchido (semanal em rascunho)',
    'OBRAS_ENVIO: o envio dos demais responsáveis só aponta o documento do próprio tipo', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('cop.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, semanal_id, rdo_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'semanal', '2026-11-02', '00000000-0000-4000-8000-0000000a5202',
          '00000000-0000-4000-8000-0000000b1201', 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(101, 'COP NÃO registra envio semanal válido com rdo_id preenchido (RDO em rascunho)',
    'OBRAS_ENVIO: o envio dos demais responsáveis só aponta o documento do próprio tipo', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.jwt('coord.teste@teste.invalid');
  insert into public.obras_envio (obra_id, tipo, referencia, relatorio_id, semanal_id, resultado)
  values ('00000000-0000-4000-8000-00000000a120', 'mensal', current_date, '00000000-0000-4000-8000-0000000a7202',
          '00000000-0000-4000-8000-0000000a5201', 'ok');
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(102, 'coordenador NÃO registra envio mensal válido com semanal_id preenchido (semanal em rascunho)',
    'OBRAS_ENVIO: o envio dos demais responsáveis só aponta o documento do próprio tipo', sqlerrm);
end $$;

-- ============================================================
-- Relatório (a tabela abaixo; no SQL Editor vale a mensagem do bloco final)
-- Comparação por strpos (no LIKE o '_' dos nomes é curinga).
-- ============================================================
select n, teste, esperado, obtido,
       case when strpos(obtido, esperado) > 0 then 'OK' else '*** FALHOU ***' end as resultado
  from _v order by n;

do $$
declare
  v_total int;
  v_ok    int;
  v_falhas text;
begin
  select count(*), count(*) filter (where strpos(obtido, esperado) > 0),
         string_agg(n::text || ' (' || coalesce(obtido, 'NULL') || ')', '; ' order by n)
           filter (where obtido is null or strpos(obtido, esperado) = 0)
    into v_total, v_ok, v_falhas
    from _v;
  if v_total <> 102 then
    v_falhas := coalesce(v_falhas || '; ', '') || 'só ' || v_total || ' de 102 testes rodaram';
  end if;
  raise exception 'RESUMO: %/102 OK%  (rollback: nada foi gravado)', v_ok,
    case when v_falhas is null then '' else ' — FALHOU: ' || v_falhas end;
end $$;

rollback;
