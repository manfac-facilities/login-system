-- ============================================================
-- OBRAS — OS faturada antes da etapa (16/12/2026)
-- Spec: docs/superpowers/specs/2026-12-16-faturada-antes-da-etapa-design.md §5.2.
-- Plano: docs/superpowers/plans/ (faturada antes da etapa), Task 1 (seções 0 a 4).
--
-- ESTADO: NÃO APLICADO. Rodar à mão no SQL Editor, projeto iyytcavcgukfjnjjrerx, só com o
-- ok explícito do Jose. Ordem de deploy: spec §5.6 (este SQL antes do app do hub e do Financeiro).
-- O arquivo é montado em etapas: esta parte traz as seções 0 a 4; as seções 5 a 7
-- (marcar/desmarcar), a verificação pós-commit e o rollback completo entram nas Tasks 2 a 4.
--
-- TERRITÓRIO DE DINHEIRO + AUTORIZAÇÃO (AGENTS.md): toda dúvida falha FECHADA.
-- Nenhuma escrita, coluna, FK, trigger ou policy em cmp_*, fin_*, frn_*.
--
-- O QUE FAZ (seções 0 a 4)
--   0. Pré-requisitos (aborta, nada é alterado): funções, tabelas, check do histórico nos 23
--      valores de hoje (ou nos 25 da lista nova, se reaplicado) e o corpo de marcar/desmarcar
--      igual ao de 16/12 (md5) ou já com o marcador faturada-antes-da-etapa.
--   1. obras_historico_campo_check aceita 'nota antes da etapa' e 'faturado automático'.
--   2. obras_valor_pela_nota: registro de cada vez que o valor da OS subiu para o faturado
--      (nota maior que a OS). RLS só de leitura; ninguém grava pelo navegador.
--   3. obras_spot_notas(obra) -> (nfse, data, centavos): as MESMAS notas que
--      obras_spot_faturado_centavos soma, uma linha por nota. obras_registrar_valor_pela_nota:
--      grava histórico + linha de ajuste; NÃO faz o update do valor (quem chama faz, no mesmo
--      update da etapa). Execute só service_role.
--   4. obras_conferir_valor_pela_nota(id): quem tem acesso ao Obras confere o ajuste, uma vez só.
--
-- IDEMPOTENTE: create table if not exists, create or replace, drop ... if exists.
-- ARMADILHAS DO .claude/rules/sql.md: guardas usam `is not true`.
--
-- ROLLBACK (só depois de reverter o app; completo na Task 4):
--   drop function public.obras_conferir_valor_pela_nota(uuid),
--     public.obras_registrar_valor_pela_nota(uuid, numeric, numeric, text, text, timestamptz),
--     public.obras_spot_notas(uuid);
--   drop table public.obras_valor_pela_nota;   -- apaga dados (exportar antes)
--   os campos 'nota antes da etapa' e 'faturado automático' no check só saem sem linha com eles
--     no histórico.
-- ============================================================

begin;

-- ============================================================
-- 0. Pré-requisitos (aborta se faltar; nada é alterado)
-- ============================================================
do $$
declare
  v_def text;
  v_campos text[];
  v_esperado text[] := array[
    'pcm','equipe','prioridade','inicio_plan','duracao',
    'liberado_por','liberado_em','os_aprovada_em',
    'tipo','valor','origem','analista_cliente','mau_uso',
    'etapa','marco_exec_fim','marco_relatorio','marco_fechou_os',
    'marco_liberou_fat','marco_faturou',
    'diario_agendado_ate',
    'modalidade','faturamento parcial','fat_pedido'];
  v_md5_marcar constant text := '7b5a3997818d6ced3408d7a4f318a2d3';
  v_md5_desmarcar constant text := 'fedd19ec239062da68f034dd15d9c2d2';
  v_src text;
begin
  if to_regprocedure('public.obras_has_access()') is null
     or to_regprocedure('public.obras_spot_faturado_centavos(uuid)') is null
     or to_regprocedure('public.obras_reais_txt(bigint)') is null
     or to_regprocedure('public.obras_ciclo_faturado_lote(uuid[])') is null
     or to_regprocedure('public.obras_marcar_faturada(uuid[], text, text, text, date, text)') is null
     or to_regprocedure('public.obras_desmarcar_faturada(uuid[], text, text)') is null then
    raise exception 'Pré-requisito ausente: função de obras_has_access / obras_spot_faturado_centavos / obras_reais_txt / obras_ciclo_faturado_lote / obras_marcar_faturada / obras_desmarcar_faturada. Nada foi alterado.';
  end if;
  if to_regclass('public.obras_nota_externa') is null
     or to_regclass('public.fin_fat_notas') is null
     or to_regclass('public.fin_fat_nota_obras') is null then
    raise exception 'Pré-requisito ausente: obras_nota_externa, fin_fat_notas ou fin_fat_nota_obras. Nada foi alterado.';
  end if;

  -- O check de campo é recriado com a lista inteira: tem de estar nos 23 valores de hoje
  -- (medido em 16/12/2026) ou já com os dois novos (reaplicação).
  select pg_get_constraintdef(oid) into v_def from pg_constraint
   where conrelid = 'public.obras_historico'::regclass and conname = 'obras_historico_campo_check';
  select array_agg(m[1] order by m[1]) into v_campos
    from regexp_matches(coalesce(v_def, ''), '''([^'']+)''', 'g') as m;
  if v_campos is distinct from (select array_agg(x order by x) from unnest(v_esperado) x)
     and v_campos is distinct from (select array_agg(x order by x)
                                      from unnest(v_esperado || array['nota antes da etapa', 'faturado automático']) x) then
    raise exception 'obras_historico_campo_check não está no estado esperado (%). Nada foi alterado.', v_def;
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.obras_historico'::regclass and conname = 'obras_historico_bloco_check'
                    and pg_get_constraintdef(oid) like '%''Esteira''%') then
    raise exception 'obras_historico_bloco_check não aceita Esteira. Nada foi alterado.';
  end if;

  -- Corpo de marcar/desmarcar: o de 16/12/2026 (md5) ou já com o marcador desta migration.
  -- Qualquer outro = alguém mudou a função depois: parar.
  select prosrc into v_src from pg_proc
   where oid = 'public.obras_marcar_faturada(uuid[], text, text, text, date, text)'::regprocedure;
  if md5(regexp_replace(v_src, '\s+', '', 'g')) is distinct from v_md5_marcar
     and position('faturada-antes-da-etapa' in v_src) = 0 then
    raise exception 'obras_marcar_faturada mudou depois de 16/12/2026 (md5 %). Nada foi alterado.',
      md5(regexp_replace(v_src, '\s+', '', 'g'));
  end if;
  select prosrc into v_src from pg_proc
   where oid = 'public.obras_desmarcar_faturada(uuid[], text, text)'::regprocedure;
  if md5(regexp_replace(v_src, '\s+', '', 'g')) is distinct from v_md5_desmarcar
     and position('faturada-antes-da-etapa' in v_src) = 0 then
    raise exception 'obras_desmarcar_faturada mudou depois de 16/12/2026 (md5 %). Nada foi alterado.',
      md5(regexp_replace(v_src, '\s+', '', 'g'));
  end if;
end $$;

-- ============================================================
-- 1. obras_historico aceita 'nota antes da etapa' e 'faturado automático'
--    (os 23 valores de hoje + os dois novos; a seção 0 conferiu)
-- ============================================================
alter table public.obras_historico drop constraint if exists obras_historico_campo_check;
alter table public.obras_historico add constraint obras_historico_campo_check
  check (campo in (
    'pcm','equipe','prioridade','inicio_plan','duracao',
    'liberado_por','liberado_em','os_aprovada_em',
    'tipo','valor','origem','analista_cliente','mau_uso',
    'etapa','marco_exec_fim','marco_relatorio','marco_fechou_os',
    'marco_liberou_fat','marco_faturou',
    'diario_agendado_ate',
    'modalidade',
    'faturamento parcial',
    'fat_pedido',
    'nota antes da etapa',
    'faturado automático'
  ));

-- ============================================================
-- 2. obras_valor_pela_nota — valor da OS que subiu para o faturado (nota maior que a OS)
-- ============================================================
create table if not exists public.obras_valor_pela_nota (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references public.obras_obra(id) on delete cascade,
  nfse text not null,
  valor_antes numeric not null,
  valor_depois numeric not null,
  ajustado_em timestamptz not null default now(),
  conferido_por text,
  conferido_em timestamptz,
  constraint obras_valor_pela_nota_sobe check (valor_depois > valor_antes),
  constraint obras_valor_pela_nota_conferencia check ((conferido_por is null) = (conferido_em is null))
);

create index if not exists obras_valor_pela_nota_obra_idx
  on public.obras_valor_pela_nota (obra_id);
create index if not exists obras_valor_pela_nota_pendentes_idx
  on public.obras_valor_pela_nota (ajustado_em) where conferido_em is null;

alter table public.obras_valor_pela_nota enable row level security;
-- Só leitura pelo navegador: quem grava é a função interna (service_role) e a de conferência (definer).
revoke all on public.obras_valor_pela_nota from anon, authenticated;
grant select on public.obras_valor_pela_nota to authenticated;
drop policy if exists "obras access select" on public.obras_valor_pela_nota;
create policy "obras access select" on public.obras_valor_pela_nota
  for select to authenticated
  using ((select public.obras_has_access()));

-- ============================================================
-- 3. Funções internas (só service_role)
-- ============================================================

-- As mesmas notas que obras_spot_faturado_centavos soma, uma linha por nota.
create or replace function public.obras_spot_notas(p_obra uuid)
returns table(nfse text, data date, centavos bigint)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  -- Financeiro: notas vivas de produção; parte nula = total da nota (mesma regra da soma).
  select btrim(n.nfse_numero) as nfse,
         coalesce((n.autorizada_em at time zone 'America/Sao_Paulo')::date,
                  (now() at time zone 'America/Sao_Paulo')::date) as data,
         coalesce(nob.valor_centavos, n.valor_total_centavos)::bigint as centavos
    from public.fin_fat_nota_obras nob
    join public.fin_fat_notas n on n.id = nob.nota_id
   where nob.obra_id = p_obra
     and n.ambiente = 'producao'
     and n.situacao in ('autorizada', 'enviada')
     and n.obras_devolvidas_em is null
  union all
  -- Notas externas.
  select e.nfse as nfse, e.emitida_em as data, e.valor_centavos::bigint as centavos
    from public.obras_nota_externa e
   where e.obra_id = p_obra;
$$;
revoke execute on function public.obras_spot_notas(uuid) from public, anon, authenticated;
grant execute on function public.obras_spot_notas(uuid) to service_role;

-- Grava o histórico e a linha de ajuste. NÃO faz o update do valor da OS.
create or replace function public.obras_registrar_valor_pela_nota(
  p_obra uuid, p_antes numeric, p_depois numeric, p_nfse text, p_quem text, p_quando timestamptz
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
  values (p_obra, 'Esteira', 'valor',
          public.obras_reais_txt(round(p_antes * 100)::bigint),
          public.obras_reais_txt(round(p_depois * 100)::bigint),
          'NFS-e ' || p_nfse || ' maior que o valor da OS: valor passa a ser o faturado',
          btrim(p_quem), p_quando);

  insert into public.obras_valor_pela_nota (obra_id, nfse, valor_antes, valor_depois, ajustado_em)
  values (p_obra, p_nfse, p_antes, p_depois, p_quando);
end;
$$;
revoke execute on function public.obras_registrar_valor_pela_nota(uuid, numeric, numeric, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.obras_registrar_valor_pela_nota(uuid, numeric, numeric, text, text, timestamptz) to service_role;

-- ============================================================
-- 4. Conferir o ajuste de valor (uma vez só, quem tem acesso ao Obras)
-- ============================================================
create or replace function public.obras_conferir_valor_pela_nota(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
  v_por text;
  v_em timestamptz;
begin
  if public.obras_has_access() is not true then
    raise exception 'OBRAS_VALOR_NOTA: sem acesso ao Gestão de Obras' using errcode = '42501';
  end if;
  if v_email is null then
    raise exception 'OBRAS_VALOR_NOTA: sessão sem e-mail' using errcode = '28000';
  end if;

  update public.obras_valor_pela_nota v
     set conferido_por = v_email, conferido_em = now()
   where v.id = p_id and v.conferido_em is null
  returning v.conferido_por, v.conferido_em into v_por, v_em;

  if not found then
    select v.conferido_por, v.conferido_em into v_por, v_em
      from public.obras_valor_pela_nota v where v.id = p_id;
    if found then
      raise exception 'OBRAS_VALOR_NOTA: Este ajuste já foi conferido por % em %.',
        v_por, to_char(v_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')
        using errcode = '22023';
    end if;
    raise exception 'OBRAS_VALOR_NOTA: ajuste não encontrado' using errcode = 'P0002';
  end if;

  return jsonb_build_object('id', p_id, 'conferido_por', v_por, 'conferido_em', v_em);
end;
$$;
revoke execute on function public.obras_conferir_valor_pela_nota(uuid) from public, anon;
grant execute on function public.obras_conferir_valor_pela_nota(uuid) to authenticated, service_role;

commit;
