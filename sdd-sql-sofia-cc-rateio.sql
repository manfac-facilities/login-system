-- ============================================================
-- *** NÃO APLICADO *** (escrito em 16/12/2026, branch feat/frotas-cc-rateio)
-- Rodado só em PGlite local com stubs de auth/hub/financeiro (ver o fim do
-- arquivo). Em produção, NUNCA RODOU. Aplicar só com autorização escrita do João.
--
-- Gestão de Frotas (Sofia) — RATEIO de uma equipe em vários centros de custo
-- (pedido do financeiro, 16/12/2026: MANFAC 20 e 28 = 50% DPSP - SPOT / 50%
-- PROFARMA - SPOT; Gabriel Vidal = 25% em 4 centros de custo).
--
-- DEPENDÊNCIAS (a seção 0 ABORTA sem elas):
--   * sdd-sql-sofia-extratos.sql     (tabelas, view sofia_extrato_consumo, funções do financeiro)
--   * sdd-sql-sofia-extratos-d3.sql  (ligação encerrada = equipe_id nulo)
--
-- ORDEM: ESTE (verificação 22/22) -> sdd-sql-sofia-cc-rateio-teste.sql (rollback
--        forçado, 22/22) -> deploy do app. O app novo grava lote/ordem/percentual:
--        sem este SQL, "Definir/Trocar centro de custo" falha. O app ANTIGO continua
--        funcionando depois deste SQL (as colunas novas têm default).
-- Rodar como postgres (SQL Editor ou Management API com o PAT), projeto
-- iyytcavcgukfjnjjrerx. Idempotente: add column if not exists, drop/add de
-- constraint, create or replace, drop/create de trigger, view e função do financeiro.
--
-- O QUE MUDA
--   sofia_equipe_centro_custo (continua SÓ INSERÇÃO, mesmas policies e grants):
--     + lote uuid        partes gravadas juntas (um INSERT) têm o mesmo lote
--     + ordem smallint   1..10 dentro do lote (desempate do centavo)
--     + percentual numeric(5,2)  >0 e <=100; o lote soma exatamente 100
--     Linhas que já existem viram lote de uma parte, 100% (default) — nada muda nelas.
--     Trigger AFTER INSERT por comando confere cada lote tocado: soma 100, ordens
--     1..n, mesma equipe e mesma data. Lote não se completa em dois comandos.
--   sofia_extrato_consumo (view do Frotas, security_invoker): UMA LINHA POR PARTE
--     do rateio. As 22 colunas de antes continuam na mesma ordem; "valor" passa a
--     ser o valor DA PARTE e 4 colunas entram no fim: rateio_parte, rateio_partes,
--     rateio_percentual, valor_transacao. Sem rateio (lote de uma parte, ou sem
--     centro de custo) a linha é idêntica à de antes, com valor = valor_transacao.
--   sofia_extrato_consumo_ler() / sofia_extrato_consumo_financeiro: recriadas
--     (o tipo de retorno muda) com as mesmas 11 colunas + rateio_parte,
--     rateio_partes, rateio_percentual, valor_transacao e arquivo_nome (o nome do
--     arquivo é o que separa o pré-pago RFCV_262780 do pós-pago RFCV_220903 da
--     Ticketlog). Mesma guarda sofia_extrato_pode_ler(), mesmos grants.
--
-- CENTAVO: cada transação é dividida sozinha. base = piso(valor x percentual);
--   os centavos que sobram vão, um a um, para as partes de maior resto
--   (empate: menor ordem). A soma das partes é SEMPRE o valor da transação.
--
-- Regras de negócio levantam errcode 'SOF01' (a Server Action mostra o texto).
-- ============================================================

begin;

-- ============================================================
-- 0. PRÉ-REQUISITOS — aborta a transação se algo não estiver como esperado
-- ============================================================
do $$
declare
  v_txt text;
begin
  if to_regclass('public.sofia_equipe_centro_custo') is null
     or to_regclass('public.sofia_extrato_linhas') is null
     or to_regclass('public.sofia_extrato_envios') is null
     or to_regclass('public.sofia_extrato_ligacoes') is null
     or to_regclass('public.sofia_extrato_consumo') is null then
    raise exception 'ABORTADO: tabelas/view dos extratos não existem — aplique sdd-sql-sofia-extratos.sql antes';
  end if;
  if to_regprocedure('public.sofia_extrato_consumo_ler()') is null
     or to_regprocedure('public.sofia_extrato_pode_ler()') is null then
    raise exception 'ABORTADO: funções do financeiro dos extratos não existem (sdd-sql-sofia-extratos.sql)';
  end if;
  if (select prosecdef from pg_proc where oid = to_regprocedure('public.sofia_extrato_pode_ler()')) is not true then
    raise exception 'ABORTADO: sofia_extrato_pode_ler() não é security definer — difere de sdd-sql-sofia-extratos.sql';
  end if;
  if to_regprocedure('public.sofia_pode_gerir()') is null then
    raise exception 'ABORTADO: sofia_pode_gerir() não existe (sdd-sql-sofia-gestor-frotas.sql)';
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'sofia_extrato_ligacoes'
               and column_name = 'equipe_id' and is_nullable = 'NO') then
    raise exception 'ABORTADO: sofia_extrato_ligacoes.equipe_id ainda é NOT NULL — aplique sdd-sql-sofia-extratos-d3.sql antes';
  end if;
  -- a view do Frotas tem que começar pelas 22 colunas de sdd-sql-sofia-extratos.sql
  -- (o create or replace abaixo só acrescenta no fim)
  select string_agg(column_name, ',' order by ordinal_position) into v_txt
  from information_schema.columns
  where table_schema = 'public' and table_name = 'sofia_extrato_consumo' and ordinal_position <= 22;
  if v_txt is distinct from 'id,plataforma,codigo_transacao,data_uso,hora_uso,identificador,placa,valor,servico,tipo_movimento,litros,valor_litro,hodometro,estabelecimento,cidade,envio_id,recebido_em,equipe_id,equipe_codigo,centro_custo_codigo,centro_custo_nome,motivo_sem_centro_custo' then
    raise exception 'ABORTADO: sofia_extrato_consumo não tem as 22 colunas esperadas (achado: %)', coalesce(v_txt, '(nada)');
  end if;
  -- quem depende das views/funções que este arquivo recria: só o esperado
  if exists (select 1 from pg_depend d join pg_rewrite r on r.oid = d.objid
             where d.refobjid = 'public.sofia_extrato_consumo_ler()'::regprocedure
               and r.ev_class <> 'public.sofia_extrato_consumo_financeiro'::regclass) then
    raise exception 'ABORTADO: há outra view usando sofia_extrato_consumo_ler() além de sofia_extrato_consumo_financeiro';
  end if;
  if to_regclass('public.sofia_extrato_consumo_financeiro') is not null
     and exists (select 1 from pg_depend d join pg_rewrite r on r.oid = d.objid
                 where d.refobjid = 'public.sofia_extrato_consumo_financeiro'::regclass
                   and r.ev_class <> 'public.sofia_extrato_consumo_financeiro'::regclass) then
    raise exception 'ABORTADO: há view dependendo de sofia_extrato_consumo_financeiro (seria derrubada)';
  end if;
  -- colunas novas, se já existirem (reaplicação), têm o formato do arquivo
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'sofia_equipe_centro_custo'
               and ((column_name = 'lote' and data_type <> 'uuid')
                 or (column_name = 'ordem' and data_type <> 'smallint')
                 or (column_name = 'percentual' and not (data_type = 'numeric' and numeric_precision = 5 and numeric_scale = 2)))) then
    raise exception 'ABORTADO: sofia_equipe_centro_custo já tem lote/ordem/percentual com outro formato';
  end if;
end;
$$;


-- ============================================================
-- 1. COLUNAS NOVAS em sofia_equipe_centro_custo
--    gen_random_uuid() é volátil: cada linha que já existe ganha um lote próprio
--    (lote de uma parte, 100%).
-- ============================================================
alter table public.sofia_equipe_centro_custo
  add column if not exists lote       uuid         not null default gen_random_uuid(),
  add column if not exists ordem      smallint     not null default 1,
  add column if not exists percentual numeric(5,2) not null default 100;

alter table public.sofia_equipe_centro_custo drop constraint if exists sofia_equipe_cc_ordem;
alter table public.sofia_equipe_centro_custo
  add constraint sofia_equipe_cc_ordem check (ordem between 1 and 10);
alter table public.sofia_equipe_centro_custo drop constraint if exists sofia_equipe_cc_percentual;
alter table public.sofia_equipe_centro_custo
  add constraint sofia_equipe_cc_percentual check (percentual > 0 and percentual <= 100);
alter table public.sofia_equipe_centro_custo drop constraint if exists sofia_equipe_cc_lote_ordem;
alter table public.sofia_equipe_centro_custo
  add constraint sofia_equipe_cc_lote_ordem unique (lote, ordem);
alter table public.sofia_equipe_centro_custo drop constraint if exists sofia_equipe_cc_lote_codigo;
alter table public.sofia_equipe_centro_custo
  add constraint sofia_equipe_cc_lote_codigo unique (lote, codigo);

comment on column public.sofia_equipe_centro_custo.lote is
  'Partes do mesmo rateio (gravadas num INSERT só). A vigência escolhe o lote; o lote dá as partes.';
comment on column public.sofia_equipe_centro_custo.ordem is
  'Posição da parte no lote (1..n). Desempata o centavo que sobra na divisão.';
comment on column public.sofia_equipe_centro_custo.percentual is
  'Percentual da parte (2 casas). As partes de um lote somam exatamente 100.';


-- ============================================================
-- 2. CONFERÊNCIA DO LOTE — trigger por comando, com tabela de transição
--    SECURITY DEFINER para enxergar o lote inteiro sem depender da RLS de quem grava.
--    Só lê e recusa; não grava nada.
-- ============================================================
create or replace function public.sofia_equipe_cc_conferir_lote()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v record;
begin
  for v in
    select c.lote,
           count(*)                        as n,
           count(distinct c.equipe_id)     as n_equipes,
           count(distinct c.vigente_desde) as n_datas,
           sum(c.percentual)               as soma,
           min(c.ordem)                    as min_ordem,
           max(c.ordem)                    as max_ordem
    from public.sofia_equipe_centro_custo c
    where c.lote in (select distinct x.lote from novas x)
    group by c.lote
  loop
    if v.n_equipes <> 1 or v.n_datas <> 1 then
      raise exception 'As partes do rateio têm que ser da mesma equipe e da mesma data.' using errcode = 'SOF01';
    end if;
    if v.soma <> 100 then
      raise exception 'Os percentuais do rateio somam %; precisam somar 100%%.', replace(v.soma::text, '.', ',') || '%'
        using errcode = 'SOF01';
    end if;
    if v.min_ordem <> 1 or v.max_ordem <> v.n then
      raise exception 'As partes do rateio têm que ser numeradas de 1 a %.', v.n using errcode = 'SOF01';
    end if;
  end loop;
  return null;
end;
$$;

revoke all on function public.sofia_equipe_cc_conferir_lote() from public, anon, authenticated, service_role;

drop trigger if exists sofia_equipe_cc_conferir_lote on public.sofia_equipe_centro_custo;
create trigger sofia_equipe_cc_conferir_lote
  after insert on public.sofia_equipe_centro_custo
  referencing new table as novas
  for each statement
  execute function public.sofia_equipe_cc_conferir_lote();


-- ============================================================
-- 3. VIEW sofia_extrato_consumo — uma linha por parte do rateio
--    Mesmas 22 colunas na mesma ordem (create or replace só acrescenta no fim).
--    Vigência: o lote da linha de maior vigente_desde <= data de uso (empate:
--    registrada por último), como antes; o lote dá todas as partes.
-- ============================================================
create or replace view public.sofia_extrato_consumo
with (security_invoker = true) as
select
  l.id,
  l.plataforma,
  l.codigo_transacao,
  l.data_uso,
  l.hora_uso,
  l.identificador,
  l.placa,
  coalesce(pt.valor_parte, l.valor)::numeric(12,2) as valor,
  l.servico,
  l.tipo_movimento,
  l.litros,
  l.valor_litro,
  l.hodometro,
  l.estabelecimento,
  l.cidade,
  l.envio_id,
  l.recebido_em,
  lg.equipe_id,
  e.codigo  as equipe_codigo,
  pt.codigo as centro_custo_codigo,
  pt.nome   as centro_custo_nome,
  case
    when lg.equipe_id is null then 'sem_equipe'
    when pt.codigo is null    then 'sem_centro_custo'
  end as motivo_sem_centro_custo,
  coalesce(pt.ordem, 1)::smallint                as rateio_parte,
  coalesce(pt.partes, 1)::smallint               as rateio_partes,
  coalesce(pt.percentual, 100)::numeric(5,2)     as rateio_percentual,
  l.valor                                        as valor_transacao
from public.sofia_extrato_linhas l
left join lateral (
  select g.equipe_id
  from public.sofia_extrato_ligacoes g
  where g.plataforma = l.plataforma
    and g.identificador = l.identificador
    and g.vigente_desde <= l.data_uso
  order by g.vigente_desde desc, g.criado_em desc, g.id desc
  limit 1
) lg on true
left join public.equipes e on e.id = lg.equipe_id
left join lateral (
  select c.lote
  from public.sofia_equipe_centro_custo c
  where c.equipe_id = lg.equipe_id
    and c.vigente_desde <= l.data_uso
  order by c.vigente_desde desc, c.criado_em desc, c.id desc
  limit 1
) lt on true
left join lateral (
  select x.ordem, x.codigo, x.nome, x.percentual, x.partes,
         (x.base
          + case when row_number() over (order by x.fracao desc, x.ordem)
                      <= x.centavos - sum(x.base) over ()
                 then 1 else 0 end) / 100.0 as valor_parte
  from (
    select p.ordem, p.codigo, p.nome, p.percentual,
           count(*) over ()                                   as partes,
           l.valor * 100                                      as centavos,
           -- valor x 100 (centavos) x percentual / 100 = valor x percentual
           floor(l.valor * p.percentual)                      as base,
           l.valor * p.percentual - floor(l.valor * p.percentual) as fracao
    from public.sofia_equipe_centro_custo p
    where p.lote = lt.lote
  ) x
) pt on true;

revoke all on table public.sofia_extrato_consumo from public, anon, authenticated, service_role;
grant select on table public.sofia_extrato_consumo to authenticated, service_role;

comment on view public.sofia_extrato_consumo is
  'Consumo Ticketlog/Veloe com equipe e centro de custo resolvidos na data de uso. Uma linha por parte do rateio da equipe: valor = valor da parte (soma das partes = valor_transacao). Sem rateio, uma linha por transação.';


-- ============================================================
-- 4. ENTREGA AO FINANCEIRO — recriada (o tipo de retorno muda)
--    Mesma guarda e mesmos grants de sdd-sql-sofia-extratos.sql.
-- ============================================================
drop view if exists public.sofia_extrato_consumo_financeiro;
drop function if exists public.sofia_extrato_consumo_ler();

create function public.sofia_extrato_consumo_ler()
returns table (
  plataforma              text,
  codigo_transacao        text,
  data_uso                date,
  hora_uso                time,
  valor                   numeric(12,2),
  servico                 text,
  equipe_codigo           text,
  centro_custo_codigo     text,
  centro_custo_nome       text,
  motivo_sem_centro_custo text,
  recebido_em             timestamptz,
  rateio_parte            smallint,
  rateio_partes           smallint,
  rateio_percentual       numeric(5,2),
  valor_transacao         numeric(12,2),
  arquivo_nome            text
)
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select c.plataforma, c.codigo_transacao, c.data_uso, c.hora_uso, c.valor, c.servico,
         c.equipe_codigo, c.centro_custo_codigo, c.centro_custo_nome,
         c.motivo_sem_centro_custo, c.recebido_em,
         c.rateio_parte, c.rateio_partes, c.rateio_percentual, c.valor_transacao,
         v.arquivo_nome
  from public.sofia_extrato_consumo c
  join public.sofia_extrato_envios v on v.id = c.envio_id
  where public.sofia_extrato_pode_ler() is true;
$$;

revoke all on function public.sofia_extrato_consumo_ler() from public, anon;
grant execute on function public.sofia_extrato_consumo_ler() to authenticated;

create view public.sofia_extrato_consumo_financeiro
with (security_invoker = true) as
select * from public.sofia_extrato_consumo_ler();

comment on view public.sofia_extrato_consumo_financeiro is
  'Entrega ao Financeiro (E4): consumo com centro de custo resolvido na data de uso, uma linha por parte do rateio (valor = parte; soma por transação = valor_transacao). arquivo_nome separa o pré-pago (RFCV_262780) do pós-pago (RFCV_220903) da Ticketlog. Sem nome de motorista. Leitura: papel financeiro/diretor, gestor de frotas, admin.';

revoke all on table public.sofia_extrato_consumo_financeiro from public, anon, authenticated, service_role;
grant select on table public.sofia_extrato_consumo_financeiro to authenticated;

commit;


-- ============================================================
-- VERIFICAÇÃO (depois do commit) — uma linha por invariante.
-- 22 linhas. Qualquer "*** FALHOU ***" = parar, não deployar.
-- As linhas 9 e 10 valem LOGO DEPOIS de aplicar (antes de alguém cadastrar rateio).
-- ============================================================
select n as "#", verificacao, esperado, encontrado,
       case when encontrado = esperado then 'OK' else '*** FALHOU ***' end as resultado
from (values
  (1, 'colunas novas: lote uuid, ordem smallint, percentual numeric(5,2), todas NOT NULL com default', '3',
      (select count(*)::text from information_schema.columns
       where table_schema = 'public' and table_name = 'sofia_equipe_centro_custo' and is_nullable = 'NO'
         and column_default is not null
         and ((column_name = 'lote' and data_type = 'uuid')
           or (column_name = 'ordem' and data_type = 'smallint')
           or (column_name = 'percentual' and data_type = 'numeric' and numeric_precision = 5 and numeric_scale = 2)))),
  (2, 'checks de ordem (1..10) e percentual (>0 e <=100)', '2',
      (select count(*)::text from pg_constraint
       where conrelid = to_regclass('public.sofia_equipe_centro_custo') and contype = 'c'
         and conname in ('sofia_equipe_cc_ordem', 'sofia_equipe_cc_percentual'))),
  (3, 'unique (lote, ordem) e (lote, codigo)', '2',
      (select count(*)::text from pg_constraint
       where conrelid = to_regclass('public.sofia_equipe_centro_custo') and contype = 'u'
         and conname in ('sofia_equipe_cc_lote_ordem', 'sofia_equipe_cc_lote_codigo'))),
  (4, 'trigger de conferência: AFTER INSERT, por comando, com tabela de transição', 'true',
      (select (count(*) = 1)::text from pg_trigger
       where tgrelid = to_regclass('public.sofia_equipe_centro_custo') and tgname = 'sofia_equipe_cc_conferir_lote'
         and tgenabled = 'O' and (tgtype & 1) = 0 and (tgtype & 2) = 0 and (tgtype & 4) = 4
         and tgnewtable = 'novas')),
  (5, 'função da conferência: security definer, search_path fixo, sem execute para anon/authenticated', 'true',
      (select (prosecdef and 'search_path=pg_catalog, public' = any(proconfig)
               and not has_function_privilege('anon', oid, 'EXECUTE')
               and not has_function_privilege('authenticated', oid, 'EXECUTE'))::text
       from pg_proc where oid = to_regprocedure('public.sofia_equipe_cc_conferir_lote()'))),
  (6, 'todo lote soma 100%, ordens 1..n, uma equipe e uma data', '0',
      (select count(*)::text from (
         select lote from public.sofia_equipe_centro_custo group by lote
         having sum(percentual) <> 100 or min(ordem) <> 1 or max(ordem) <> count(*)
             or count(distinct equipe_id) <> 1 or count(distinct vigente_desde) <> 1) x)),
  (7, 'sofia_equipe_centro_custo continua só inserção (authenticated/service_role sem UPDATE/DELETE/TRUNCATE)', 'false',
      (select (has_table_privilege('authenticated', 'public.sofia_equipe_centro_custo', 'UPDATE')
            or has_table_privilege('authenticated', 'public.sofia_equipe_centro_custo', 'DELETE')
            or has_table_privilege('authenticated', 'public.sofia_equipe_centro_custo', 'TRUNCATE')
            or has_table_privilege('service_role', 'public.sofia_equipe_centro_custo', 'UPDATE')
            or has_table_privilege('service_role', 'public.sofia_equipe_centro_custo', 'DELETE')
            or has_table_privilege('service_role', 'public.sofia_equipe_centro_custo', 'TRUNCATE'))::text)),
  (8, 'policies das 5 tabelas dos extratos continuam 10 (ler + gravar)', '10',
      (select count(*)::text from pg_policies
       where schemaname = 'public'
         and tablename in ('sofia_extrato_ligacoes','sofia_equipe_centro_custo','sofia_extrato_envios','sofia_extrato_linhas','sofia_extrato_saldos'))),
  (9, '(logo depois de aplicar) nenhum lote com mais de uma parte', '0',
      (select count(*)::text from (select lote from public.sofia_equipe_centro_custo group by lote having count(*) > 1) x)),
  (10, '(logo depois de aplicar) a view do Frotas tem uma linha por transação', 'true',
      (select ((select count(*) from public.sofia_extrato_consumo) = (select count(*) from public.sofia_extrato_linhas))::text)),
  (11, 'soma das partes = valor da transação, em toda transação', '0',
      (select count(*)::text from (
         select c.id from public.sofia_extrato_consumo c
         group by c.id having sum(c.valor) <> min(c.valor_transacao) or count(*) <> min(c.rateio_partes)) x)),
  (12, 'view do Frotas: security_invoker', 'true',
      (select (coalesce('security_invoker=true' = any(reloptions), false))::text
       from pg_class where oid = to_regclass('public.sofia_extrato_consumo'))),
  (13, 'view do Frotas: 22 colunas antigas na ordem + 4 novas no fim', 'id,plataforma,codigo_transacao,data_uso,hora_uso,identificador,placa,valor,servico,tipo_movimento,litros,valor_litro,hodometro,estabelecimento,cidade,envio_id,recebido_em,equipe_id,equipe_codigo,centro_custo_codigo,centro_custo_nome,motivo_sem_centro_custo,rateio_parte,rateio_partes,rateio_percentual,valor_transacao',
      (select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns
       where table_schema = 'public' and table_name = 'sofia_extrato_consumo')),
  (14, 'view do Frotas: valor e valor_transacao em numeric(12,2)', '2',
      (select count(*)::text from information_schema.columns
       where table_schema = 'public' and table_name = 'sofia_extrato_consumo'
         and column_name in ('valor', 'valor_transacao') and numeric_precision = 12 and numeric_scale = 2)),
  (15, 'view do financeiro: security_invoker', 'true',
      (select (coalesce('security_invoker=true' = any(reloptions), false))::text
       from pg_class where oid = to_regclass('public.sofia_extrato_consumo_financeiro'))),
  (16, 'view do financeiro: colunas exatas (sem motorista)', 'arquivo_nome,centro_custo_codigo,centro_custo_nome,codigo_transacao,data_uso,equipe_codigo,hora_uso,motivo_sem_centro_custo,plataforma,rateio_parte,rateio_partes,rateio_percentual,recebido_em,servico,valor,valor_transacao',
      (select string_agg(column_name, ',' order by column_name) from information_schema.columns
       where table_schema = 'public' and table_name = 'sofia_extrato_consumo_financeiro')),
  (17, 'sofia_extrato_consumo_ler: security definer, search_path fixo, filtra "sofia_extrato_pode_ler() is true"', 'true',
      (select (prosecdef and 'search_path=pg_catalog, public' = any(proconfig)
               and position('sofia_extrato_pode_ler() is true' in prosrc) > 0)::text
       from pg_proc where oid = to_regprocedure('public.sofia_extrato_consumo_ler()'))),
  (18, 'sofia_extrato_consumo_ler: authenticated executa, anon não', 'true',
      (select (has_function_privilege('authenticated', 'public.sofia_extrato_consumo_ler()', 'EXECUTE')
               and not has_function_privilege('anon', 'public.sofia_extrato_consumo_ler()', 'EXECUTE'))::text)),
  (19, 'views: authenticated lê, anon nada; financeiro sem service_role', 'true',
      (select (has_table_privilege('authenticated', 'public.sofia_extrato_consumo', 'SELECT')
               and has_table_privilege('authenticated', 'public.sofia_extrato_consumo_financeiro', 'SELECT')
               and not has_table_privilege('anon', 'public.sofia_extrato_consumo', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
               and not has_table_privilege('anon', 'public.sofia_extrato_consumo_financeiro', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
               and not has_table_privilege('service_role', 'public.sofia_extrato_consumo_financeiro', 'SELECT'))::text)),
  (20, 'sem JWT a view do financeiro devolve 0 linhas', '0',
      (select count(*)::text from public.sofia_extrato_consumo_financeiro)),
  (21, 'nenhuma coluna de motorista/CPF/matrícula nas duas views', '0',
      (select count(*)::text from information_schema.columns
       where table_schema = 'public'
         and table_name in ('sofia_extrato_consumo', 'sofia_extrato_consumo_financeiro')
         and column_name ~* '(motorista|condutor|cpf|cnpj|matricula|responsavel)')),
  (22, 'as 18 policies "sofia access" continuam 18 (nenhuma criada aqui)', '18',
      (select count(*)::text from pg_policies where schemaname = 'public' and policyname = 'sofia access'))
) as t(n, verificacao, esperado, encontrado)
order by n;


-- ============================================================
-- ROLLBACK (comentado). Reverter o app ANTES (o app novo grava lote/ordem/percentual).
-- TRAVA: se alguém já cadastrou rateio (lote com mais de uma parte), o rollback
-- ABORTA — a view antiga pegaria só a última parte e mudaria o centro de custo
-- calado. Antes, cadastre um centro de custo único para essas equipes.
-- Volta a view e as funções exatamente às de sdd-sql-sofia-extratos.sql.
-- ============================================================
-- begin;
-- do $$ begin
--   if exists (select 1 from public.sofia_equipe_centro_custo group by lote having count(*) > 1) then
--     raise exception 'ROLLBACK ABORTADO: há rateio cadastrado (lote com mais de uma parte)';
--   end if;
-- end $$;
-- drop view if exists public.sofia_extrato_consumo_financeiro;
-- drop function if exists public.sofia_extrato_consumo_ler();
-- drop view if exists public.sofia_extrato_consumo;
-- -- recriar a view sofia_extrato_consumo, a função sofia_extrato_consumo_ler(),
-- -- a view sofia_extrato_consumo_financeiro, os comments e os grants copiando as
-- -- seções 3 e 5 de sdd-sql-sofia-extratos.sql (só esses blocos; nada de tabela)
-- drop trigger if exists sofia_equipe_cc_conferir_lote on public.sofia_equipe_centro_custo;
-- drop function if exists public.sofia_equipe_cc_conferir_lote();
-- alter table public.sofia_equipe_centro_custo
--   drop constraint if exists sofia_equipe_cc_lote_codigo,
--   drop constraint if exists sofia_equipe_cc_lote_ordem,
--   drop constraint if exists sofia_equipe_cc_percentual,
--   drop constraint if exists sofia_equipe_cc_ordem,
--   drop column if exists percentual,
--   drop column if exists ordem,
--   drop column if exists lote;
-- commit;
