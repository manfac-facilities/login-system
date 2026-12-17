-- ============================================================
-- OBRAS — OS faturada antes da etapa (16/12/2026)
-- Spec: docs/superpowers/specs/2026-12-16-faturada-antes-da-etapa-design.md §5.2.
-- Plano: docs/superpowers/plans/ (faturada antes da etapa), Tasks 1 (seções 0 a 4), 2 (seções 5 e 6)
-- e 3 (seção 7).
--
-- ESTADO: NÃO APLICADO. Rodar à mão no SQL Editor, projeto iyytcavcgukfjnjjrerx, só com o
-- ok explícito do Jose. Ordem de deploy: spec §5.6 (este SQL antes do app do hub e do Financeiro).
-- Depois do commit, a verificação (última linha "RESUMO: 13/13 OK"; qualquer *** FALHOU *** = parar
-- e não deployar). Teste de comportamento com rollback (32 casos, roda antes ou depois de aplicar):
-- docs/obras/2026-12-16-verificacao-faturada-antes-da-etapa.sql. Rollback comentado no fim do arquivo.
--
-- TERRITÓRIO DE DINHEIRO + AUTORIZAÇÃO (AGENTS.md): toda dúvida falha FECHADA.
-- Nenhuma escrita, coluna, FK, trigger ou policy em cmp_*, fin_*, frn_*.
--
-- O QUE FAZ (seções 0 a 7)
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
--   5. obras_marcar_faturada (mesma assinatura, invoker, só service_role): SPOT antes de pendFat
--      guarda a nota e volta em com_selo (etapa e marcos intactos); SPOT cancelado guarda a nota
--      e fica em puladas; no caminho cheio, nota maior que a OS faz o valor passar a ser o faturado.
--   6. obras_desmarcar_faturada (mesma assinatura): no SPOT, tira a nota da lista também antes
--      de pendFat e na cancelada, sem mudar etapa nem valor.
--   7. obras_faturar_se_coberta(obra): SPOT em pendFat cuja soma cobre o valor vira Faturado
--      sozinha (quem 'financeiro@hub'); nunca derruba quem chamou. Disparada pelo gatilho de
--      restrição adiado obras_obra_faturar_se_coberta e pelo gatilho obras_nota_externa_reavaliar.
--
-- IDEMPOTENTE: create table if not exists, create or replace, drop ... if exists.
-- ARMADILHAS DO .claude/rules/sql.md: guardas usam `is not true`.
--
-- ROLLBACK: no fim do arquivo, comentado (só depois de reverter o app do hub; o Financeiro fica).
-- Antes dele, rodar a consulta do passo 0b: o rollback NÃO limpa as NFs que o selo guardou.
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

-- ============================================================
-- 5. Marca como faturada (spec §5.2 a, f). Corpo de partida: sdd-sql-obras-spot-financeiro.sql §6.
--    pendFat: igual a hoje; no caminho cheio do SPOT com valor, nota maior que a OS faz o
--    valor passar a ser o faturado (no mesmo update) e grava o ajuste.
--    SPOT antes de pendFat (com ou sem valor): guarda a nota e volta em com_selo; etapa,
--    desde_etapa e marcos NÃO mudam. SPOT cancelado: guarda a nota e continua em puladas.
--    OBRA fora de pendFat e OS inexistente: puladas, igual a hoje.
-- ============================================================
create or replace function public.obras_marcar_faturada(
  p_obras uuid[], p_nfse text, p_pedido text, p_folhas text, p_data date, p_quem text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
-- faturada-antes-da-etapa (sdd-sql-obras-faturada-antes-da-etapa.sql, seção 5)
declare
  v_id uuid;
  v_antes public.obras_obra;
  v_depois public.obras_obra;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_quando timestamptz := now();
  v_nfse text := btrim(p_nfse);
  v_motivo text;
  v_spot boolean;
  v_ja boolean;
  v_lista text;
  v_alvo bigint;
  v_faturado bigint;
  v_marcadas jsonb := '[]'::jsonb;
  v_puladas jsonb := '[]'::jsonb;
  v_parciais jsonb := '[]'::jsonb;
  v_com_selo jsonb := '[]'::jsonb;
begin
  if nullif(v_nfse, '') is null then
    raise exception 'obras_marcar_faturada: NFS-e vazia' using errcode = '22023';
  end if;
  if nullif(btrim(p_quem), '') is null or p_data is null then
    raise exception 'obras_marcar_faturada: quem e data são obrigatórios' using errcode = '22023';
  end if;
  v_motivo := concat_ws(' · ', 'NFS-e ' || v_nfse,
                        'Pedido ' || nullif(btrim(p_pedido), ''),
                        'Folha(s) ' || nullif(btrim(p_folhas), ''));

  foreach v_id in array coalesce(p_obras, '{}'::uuid[]) loop
    select * into v_antes from public.obras_obra o where o.id = v_id for update;
    if not found then
      v_puladas := v_puladas || jsonb_build_object('id', v_id, 'etapa', null::text);
      continue;
    end if;

    -- Faturada antes da etapa: SPOT (com ou sem valor) antes de pendFat, ou cancelado.
    -- Guarda a nota na lista (sem repetir) e o último pedido/folhas não vazios, como a parcial.
    -- A nota nunca muda a etapa: etapa, desde_etapa e marcos ficam como estão.
    if v_antes.modalidade = 'spot'
       and v_antes.etapa in ('definir', 'levantamento', 'andamento', 'paralisado',
                             'relatorio', 'aprovarOS', 'fecharOS', 'cancelado') then
      v_ja := v_nfse = any (select btrim(x) from unnest(string_to_array(v_antes.fat_nfse, ',')) x);
      v_lista := case when nullif(btrim(v_antes.fat_nfse), '') is null then v_nfse
                      when v_ja then v_antes.fat_nfse
                      else v_antes.fat_nfse || ', ' || v_nfse end;

      update public.obras_obra o set
        atualizacao = v_hoje,
        fat_nfse = v_lista,
        fat_pedido = coalesce(nullif(btrim(p_pedido), ''), o.fat_pedido),
        fat_folhas = coalesce(nullif(btrim(p_folhas), ''), o.fat_folhas)
      where o.id = v_id;

      -- A mesma NFS-e chamada de novo (nova tentativa) não repete o histórico.
      -- Nome da etapa igual a app/obras/_lib/tipos.ts.
      if v_ja is not true then
        insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
        values (v_id, 'Esteira', 'nota antes da etapa', null,
                'NFS-e ' || v_nfse || ' · etapa mantida ('
                  || case v_antes.etapa
                       when 'definir' then 'Aguardando definição'
                       when 'levantamento' then 'Levantamento'
                       when 'andamento' then 'Em andamento'
                       when 'paralisado' then 'Paralisado'
                       when 'relatorio' then 'Relatório de entrega'
                       when 'aprovarOS' then 'Executado - pendente aprovação OS'
                       when 'fecharOS' then 'Fechar OS'
                       when 'cancelado' then 'Cancelada'
                     end
                  || ')',
                v_motivo, btrim(p_quem), v_quando);
      end if;

      -- Cancelada com nota: quem decide é a pessoa; continua em puladas.
      if v_antes.etapa = 'cancelado' then
        v_puladas := v_puladas || jsonb_build_object('id', v_id, 'etapa', v_antes.etapa);
      else
        v_com_selo := v_com_selo || jsonb_build_object('id', v_id, 'etapa', v_antes.etapa);
      end if;
      continue;
    end if;

    if v_antes.etapa is distinct from 'pendFat' then
      v_puladas := v_puladas || jsonb_build_object('id', v_id, 'etapa', v_antes.etapa);
      continue;
    end if;

    -- SPOT com valor: fat_nfse é a LISTA das notas ("735, 812"), sem repetir.
    v_spot := v_antes.modalidade = 'spot' and v_antes.valor is not null;
    if v_spot then
      v_ja := v_nfse = any (select btrim(x) from unnest(string_to_array(v_antes.fat_nfse, ',')) x);
      v_lista := case when nullif(btrim(v_antes.fat_nfse), '') is null then v_nfse
                      when v_ja then v_antes.fat_nfse
                      else v_antes.fat_nfse || ', ' || v_nfse end;
      v_alvo := round(v_antes.valor * 100)::bigint;
      v_faturado := public.obras_spot_faturado_centavos(v_id);

      if v_faturado < v_alvo then
        -- Parcial: fica em pendFat; guarda a nota e o último pedido/folhas não vazios.
        update public.obras_obra o set
          atualizacao = v_hoje,
          fat_nfse = v_lista,
          fat_pedido = coalesce(nullif(btrim(p_pedido), ''), o.fat_pedido),
          fat_folhas = coalesce(nullif(btrim(p_folhas), ''), o.fat_folhas)
        where o.id = v_id;

        -- A mesma NFS-e chamada de novo (nova tentativa) não repete o histórico.
        if v_ja is not true then
          insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
          values (v_id, 'Esteira', 'faturamento parcial', null,
                  public.obras_reais_txt(v_faturado) || ' de ' || public.obras_reais_txt(v_alvo),
                  v_motivo, btrim(p_quem), v_quando);
        end if;

        v_parciais := v_parciais || jsonb_build_object('id', v_id, 'faturado_centavos', v_faturado,
                                                       'falta_centavos', v_alvo - v_faturado);
        continue;
      end if;
    end if;

    -- Mesma conta de calcularMarcosDaEsteira para a nova etapa `faturado`:
    -- marcos de passos anteriores recebem data só se vazios; marco_faturou recebe a
    -- data da autorização (no SPOT, a da nota que fechou a soma); marco_exec_fim
    -- recebe hoje se vazio (pós-campo).
    -- Nota maior que a OS (SPOT com valor): o valor passa a ser o faturado, no mesmo update.
    -- v_faturado/v_alvo só valem com v_spot (senão sobram da OS anterior do laço).
    update public.obras_obra o set
      etapa = 'faturado',
      desde_etapa = p_data,
      atualizacao = v_hoje,
      etapa_por = btrim(p_quem),
      etapa_em = v_quando,
      marco_relatorio = coalesce(o.marco_relatorio, v_hoje),
      marco_fechou_os = coalesce(o.marco_fechou_os, v_hoje),
      marco_liberou_fat = coalesce(o.marco_liberou_fat, v_hoje),
      marco_faturou = coalesce(o.marco_faturou, p_data),
      marco_exec_fim = coalesce(o.marco_exec_fim, v_hoje),
      valor = case when v_spot and v_faturado > v_alvo then round(v_faturado / 100.0, 2) else o.valor end,
      fat_nfse = case when v_spot then v_lista else v_nfse end,
      fat_pedido = case when v_spot then coalesce(nullif(btrim(p_pedido), ''), o.fat_pedido)
                        else nullif(btrim(p_pedido), '') end,
      fat_folhas = case when v_spot then coalesce(nullif(btrim(p_folhas), ''), o.fat_folhas)
                        else nullif(btrim(p_folhas), '') end
    where o.id = v_id
    returning * into v_depois;

    -- Histórico no formato de app/obras/_lib/historico.ts (formatarValor): etapa pelo
    -- nome de tela, datas dd/mm/aaaa, uma linha por campo que mudou.
    insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
    select v_id, 'Esteira', x.campo, x.de, x.para, v_motivo, btrim(p_quem), v_quando
      from (values
        ('etapa', 'Pendente faturamento', 'Faturado'),
        ('marco_relatorio', to_char(v_antes.marco_relatorio, 'DD/MM/YYYY'), to_char(v_depois.marco_relatorio, 'DD/MM/YYYY')),
        ('marco_fechou_os', to_char(v_antes.marco_fechou_os, 'DD/MM/YYYY'), to_char(v_depois.marco_fechou_os, 'DD/MM/YYYY')),
        ('marco_liberou_fat', to_char(v_antes.marco_liberou_fat, 'DD/MM/YYYY'), to_char(v_depois.marco_liberou_fat, 'DD/MM/YYYY')),
        ('marco_faturou', to_char(v_antes.marco_faturou, 'DD/MM/YYYY'), to_char(v_depois.marco_faturou, 'DD/MM/YYYY')),
        ('marco_exec_fim', to_char(v_antes.marco_exec_fim, 'DD/MM/YYYY'), to_char(v_depois.marco_exec_fim, 'DD/MM/YYYY'))
      ) as x(campo, de, para)
     where x.de is distinct from x.para;

    -- Valor subiu: linha de histórico (campo valor) e registro para conferência.
    if v_spot and v_faturado > v_alvo then
      perform public.obras_registrar_valor_pela_nota(v_id, v_antes.valor, round(v_faturado / 100.0, 2),
                                                     v_lista, btrim(p_quem), v_quando);
    end if;

    v_marcadas := v_marcadas || to_jsonb(v_id);
  end loop;

  return jsonb_build_object('marcadas', v_marcadas, 'puladas', v_puladas, 'parciais', v_parciais,
                            'com_selo', v_com_selo);
end;
$$;

revoke execute on function public.obras_marcar_faturada(uuid[], text, text, text, date, text) from public, anon, authenticated;
grant execute on function public.obras_marcar_faturada(uuid[], text, text, text, date, text) to service_role;

-- ============================================================
-- 6. Desmarca (NFS-e cancelada no Omie; spec §5.2 c). Corpo de partida:
--    sdd-sql-obras-spot-financeiro.sql §7.
--    OBRA: só obra em `faturado` com ESTA NFS-e (igual a hoje).
--    SPOT: obra em `faturado`, `pendFat`, etapa antes de pendFat ou cancelada, com a NFS-e EM
--    QUALQUER POSIÇÃO da lista. Antes de pendFat e cancelada: só a lista muda (etapa e marcos
--    intactos). Nada aqui mexe no valor (o valor ajustado pela nota não volta sozinho).
-- ============================================================
create or replace function public.obras_desmarcar_faturada(p_obras uuid[], p_nfse text, p_quem text)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
-- faturada-antes-da-etapa (sdd-sql-obras-faturada-antes-da-etapa.sql, seção 6)
declare
  v_id uuid;
  v_antes public.obras_obra;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_quando timestamptz := now();
  v_nfse text := btrim(p_nfse);
  v_motivo text;
  v_spot boolean;
  v_lista text;
  v_alvo bigint;
  v_faturado bigint;
  v_marcadas jsonb := '[]'::jsonb;
  v_puladas jsonb := '[]'::jsonb;
begin
  if nullif(v_nfse, '') is null or nullif(btrim(p_quem), '') is null then
    raise exception 'obras_desmarcar_faturada: NFS-e e quem são obrigatórios' using errcode = '22023';
  end if;

  foreach v_id in array coalesce(p_obras, '{}'::uuid[]) loop
    select * into v_antes from public.obras_obra o where o.id = v_id for update;
    v_spot := found and v_antes.modalidade = 'spot';
    if not found
       or (v_spot is not true
           and (v_antes.etapa is distinct from 'faturado' or v_antes.fat_nfse is distinct from v_nfse))
       or (v_spot
           and ((v_antes.etapa in ('faturado', 'pendFat',
                                   'definir', 'levantamento', 'andamento', 'paralisado',
                                   'relatorio', 'aprovarOS', 'fecharOS', 'cancelado')) is not true
                or (v_nfse = any (select btrim(x) from unnest(string_to_array(v_antes.fat_nfse, ',')) x)) is not true)) then
      v_puladas := v_puladas || jsonb_build_object('id', v_id, 'etapa', v_antes.etapa);
      continue;
    end if;
    v_motivo := concat_ws(' · ', 'NFS-e ' || v_nfse || ' cancelada no Omie',
                          'Pedido ' || v_antes.fat_pedido, 'Folha(s) ' || v_antes.fat_folhas);

    if v_spot then
      -- A lista sem esta NFS-e (ordem mantida; vazia vira NULL).
      v_lista := nullif(array_to_string(array(
                   select btrim(x.v)
                     from unnest(string_to_array(v_antes.fat_nfse, ',')) with ordinality as x(v, i)
                    where btrim(x.v) <> v_nfse and btrim(x.v) <> ''
                    order by x.i), ', '), '');

      -- Faturada antes da etapa (ou cancelada com nota): só a lista muda, como a parcial.
      -- Etapa, desde_etapa, marcos e valor ficam como estão.
      if v_antes.etapa in ('definir', 'levantamento', 'andamento', 'paralisado',
                           'relatorio', 'aprovarOS', 'fecharOS', 'cancelado') then
        update public.obras_obra o set
          atualizacao = v_hoje,
          fat_nfse = v_lista,
          fat_pedido = case when v_lista is null then null else o.fat_pedido end,
          fat_folhas = case when v_lista is null then null else o.fat_folhas end
        where o.id = v_id;

        insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
        values (v_id, 'Esteira', 'nota antes da etapa', 'NFS-e ' || v_nfse, null,
                v_motivo, btrim(p_quem), v_quando);

        v_marcadas := v_marcadas || to_jsonb(v_id);
        continue;
      end if;

      v_faturado := public.obras_spot_faturado_centavos(v_id);
      v_alvo := round(v_antes.valor * 100)::bigint;

      -- pendFat parcial, ou faturado que continua coberto: só a lista muda.
      if v_antes.etapa = 'pendFat' or (v_alvo is not null and v_faturado >= v_alvo) then
        update public.obras_obra o set
          atualizacao = v_hoje,
          fat_nfse = v_lista,
          fat_pedido = case when v_lista is null then null else o.fat_pedido end,
          fat_folhas = case when v_lista is null then null else o.fat_folhas end
        where o.id = v_id;

        insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
        values (v_id, 'Esteira', 'faturamento parcial', null,
                case when v_alvo is null then public.obras_reais_txt(v_faturado)
                     else public.obras_reais_txt(v_faturado) || ' de ' || public.obras_reais_txt(v_alvo) end,
                v_motivo, btrim(p_quem), v_quando);

        v_marcadas := v_marcadas || to_jsonb(v_id);
        continue;
      end if;
    end if;

    -- Nova etapa pendFat: marco do passo pendFat (marco_liberou_fat) e marco_faturou
    -- viram nulos (índice >= N); os anteriores ficam. SPOT guarda as notas que sobraram.
    update public.obras_obra o set
      etapa = 'pendFat',
      desde_etapa = v_hoje,
      atualizacao = v_hoje,
      etapa_por = btrim(p_quem),
      etapa_em = v_quando,
      marco_liberou_fat = null,
      marco_faturou = null,
      fat_nfse = case when v_spot then v_lista end,
      fat_pedido = case when v_spot and v_lista is not null then o.fat_pedido end,
      fat_folhas = case when v_spot and v_lista is not null then o.fat_folhas end
    where o.id = v_id;

    insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
    select v_id, 'Esteira', x.campo, x.de, x.para, v_motivo, btrim(p_quem), v_quando
      from (values
        ('etapa', 'Faturado', 'Pendente faturamento'),
        ('marco_liberou_fat', to_char(v_antes.marco_liberou_fat, 'DD/MM/YYYY'), null),
        ('marco_faturou', to_char(v_antes.marco_faturou, 'DD/MM/YYYY'), null)
      ) as x(campo, de, para)
     where x.de is distinct from x.para;

    v_marcadas := v_marcadas || to_jsonb(v_id);
  end loop;

  return jsonb_build_object('marcadas', v_marcadas, 'puladas', v_puladas);
end;
$$;

revoke execute on function public.obras_desmarcar_faturada(uuid[], text, text) from public, anon, authenticated;
grant execute on function public.obras_desmarcar_faturada(uuid[], text, text) to service_role;

-- ============================================================
-- 7. Regra "chegou em Pendente faturamento, vira Faturado" (spec §5.2 b e f)
--    obras_faturar_se_coberta(obra): SPOT em pendFat com soma das notas > 0 que cobre o valor
--    (ou valor nulo) vira Faturado, com a mesma escrita do caminho cheio de obras_marcar_faturada:
--    desde_etapa e marco_faturou = data da nota mais recente da soma; quem = 'financeiro@hub';
--    nota maior que a OS faz o valor passar a ser o faturado (e grava o ajuste).
--    NUNCA derruba quem chamou: erro inesperado é capturado, a OS fica em pendFat (falha
--    fechada) e o histórico ganha a linha 'faturado automático' com o erro.
--    Disparada por: gatilho de restrição ADIADO em obras_obra (roda no fim da transação, sobre o
--    estado final da OS, depois da linha da ida para pendFat) e gatilho em obras_nota_externa
--    depois de insert (a nota de fora passa a reavaliar).
-- ============================================================
create or replace function public.obras_faturar_se_coberta(p_obra uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  -- clock_timestamp(), não now(): a regra roda no fim da transação e a linha automática tem de
  -- ficar DEPOIS da linha da ida para pendFat (o histórico ordena por created_at).
  v_quando timestamptz := clock_timestamp();
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_quem constant text := 'financeiro@hub';
  v_antes public.obras_obra;
  v_depois public.obras_obra;
  v_soma bigint;
  v_alvo bigint;
  v_data date;
  v_sem_numero bigint;
  v_novos text;
  v_lista text;
  v_motivo text;
begin
  -- Tudo sai da linha lida aqui, travada: nada de estado de chamada anterior.
  select * into v_antes from public.obras_obra o where o.id = p_obra for update;
  if not found
     or v_antes.modalidade is distinct from 'spot'
     or v_antes.etapa is distinct from 'pendFat' then
    return false;
  end if;

  -- Uma leitura só das notas da soma (as mesmas de obras_spot_faturado_centavos): soma, data da
  -- mais recente (dia de autorizada_em em São Paulo; nota externa: emitida_em), quantas estão sem
  -- número e os números que ainda não estão na lista da OS (sem repetir, como marcar).
  with notas as materialized (
    select nullif(btrim(n.nfse), '') as nfse, n.data, n.centavos
      from public.obras_spot_notas(p_obra) n
  )
  select coalesce(sum(t.centavos), 0)::bigint,
         max(t.data),
         count(*) filter (where t.nfse is null),
         (select string_agg(u.nfse, ', ' order by u.data, u.nfse)
            from (select x.nfse, min(x.data) as data
                    from notas x
                   where x.nfse is not null
                     and x.nfse <> all (select btrim(y) from unnest(string_to_array(coalesce(v_antes.fat_nfse, ''), ',')) y)
                   group by x.nfse) u)
    into v_soma, v_data, v_sem_numero, v_novos
    from notas t;

  -- "Não cobre" não é erro: só não age.
  if (v_soma > 0) is not true then
    return false;
  end if;
  -- Nota da soma ainda sem número: na dúvida, não vira Faturado (sem o número na lista, o
  -- cancelamento da nota não acharia a OS). O caminho cheio de marcar faz quando o número vier.
  if (v_sem_numero = 0) is not true then
    return false;
  end if;
  v_alvo := round(v_antes.valor * 100)::bigint;
  if v_alvo is not null and v_soma < v_alvo then
    return false;
  end if;

  -- A lista da OS mais os números que faltam (igual à lista de marcar). Nunca vazia aqui: há nota
  -- na soma e todas têm número.
  v_lista := case when nullif(btrim(v_antes.fat_nfse), '') is null then v_novos
                  when v_novos is null then v_antes.fat_nfse
                  else v_antes.fat_nfse || ', ' || v_novos end;
  v_motivo := 'NFS-e ' || v_lista || ' já emitida (faturada antes da etapa)';

  -- Mesma conta do caminho cheio de obras_marcar_faturada (calcularMarcosDaEsteira).
  update public.obras_obra o set
    etapa = 'faturado',
    desde_etapa = v_data,
    atualizacao = v_hoje,
    etapa_por = v_quem,
    etapa_em = v_quando,
    marco_relatorio = coalesce(o.marco_relatorio, v_hoje),
    marco_fechou_os = coalesce(o.marco_fechou_os, v_hoje),
    marco_liberou_fat = coalesce(o.marco_liberou_fat, v_hoje),
    marco_faturou = coalesce(o.marco_faturou, v_data),
    marco_exec_fim = coalesce(o.marco_exec_fim, v_hoje),
    valor = case when v_alvo is not null and v_soma > v_alvo then round(v_soma / 100.0, 2) else o.valor end,
    fat_nfse = v_lista
  where o.id = p_obra
  returning * into v_depois;

  -- Histórico no formato de obras_marcar_faturada: etapa pelo nome de tela e um marco por linha.
  insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
  select p_obra, 'Esteira', x.campo, x.de, x.para, v_motivo, v_quem, v_quando
    from (values
      ('etapa', 'Pendente faturamento', 'Faturado'),
      ('marco_relatorio', to_char(v_antes.marco_relatorio, 'DD/MM/YYYY'), to_char(v_depois.marco_relatorio, 'DD/MM/YYYY')),
      ('marco_fechou_os', to_char(v_antes.marco_fechou_os, 'DD/MM/YYYY'), to_char(v_depois.marco_fechou_os, 'DD/MM/YYYY')),
      ('marco_liberou_fat', to_char(v_antes.marco_liberou_fat, 'DD/MM/YYYY'), to_char(v_depois.marco_liberou_fat, 'DD/MM/YYYY')),
      ('marco_faturou', to_char(v_antes.marco_faturou, 'DD/MM/YYYY'), to_char(v_depois.marco_faturou, 'DD/MM/YYYY')),
      ('marco_exec_fim', to_char(v_antes.marco_exec_fim, 'DD/MM/YYYY'), to_char(v_depois.marco_exec_fim, 'DD/MM/YYYY'))
    ) as x(campo, de, para)
   where x.de is distinct from x.para;

  -- Valor subiu: linha de histórico (campo valor) e registro para conferência.
  if v_alvo is not null and v_soma > v_alvo then
    perform public.obras_registrar_valor_pela_nota(p_obra, v_antes.valor, round(v_soma / 100.0, 2),
                                                   v_lista, v_quem, v_quando);
  end if;

  return true;
exception when others then
  -- O bloco desfez tudo o que fez (a OS continua em pendFat). O erro fica visível no histórico;
  -- quem chamou segue normalmente.
  insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
  values (p_obra, 'Esteira', 'faturado automático', null, 'não aplicado: ' || left(sqlerrm, 200),
          'chegou em Pendente faturamento com nota que cobre o valor', v_quem, v_quando);
  return false;
end;
$$;
revoke execute on function public.obras_faturar_se_coberta(uuid) from public, anon, authenticated;
grant execute on function public.obras_faturar_se_coberta(uuid) to service_role;

-- Os dois gatilhos são security definer porque disparam na sessão de quem grava (ficha, quadro,
-- admin da nota externa), que não tem execute em obras_faturar_se_coberta. Não levantam erro.
create or replace function public.obras_obra_faturar_se_coberta_gatilho()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.obras_faturar_se_coberta(new.id);
  return null;
end;
$$;
revoke execute on function public.obras_obra_faturar_se_coberta_gatilho() from public, anon, authenticated;

-- Gatilho de restrição não aceita "or replace": drop antes do create (reaplicável).
drop trigger if exists obras_obra_faturar_se_coberta on public.obras_obra;
create constraint trigger obras_obra_faturar_se_coberta
  after update of etapa, valor on public.obras_obra
  deferrable initially deferred
  for each row
  when (new.modalidade = 'spot' and new.etapa = 'pendFat'
        and (old.etapa is distinct from new.etapa or old.valor is distinct from new.valor))
  execute function public.obras_obra_faturar_se_coberta_gatilho();

create or replace function public.obras_nota_externa_reavaliar()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.obras_faturar_se_coberta(new.obra_id);
  return null;
end;
$$;
revoke execute on function public.obras_nota_externa_reavaliar() from public, anon, authenticated;

drop trigger if exists obras_nota_externa_reavaliar on public.obras_nota_externa;
create trigger obras_nota_externa_reavaliar
  after insert on public.obras_nota_externa
  for each row execute function public.obras_nota_externa_reavaliar();

commit;

-- ============================================================
-- VERIFICAÇÃO — rodar depois do commit. A última linha é "RESUMO: N/N OK".
-- Qualquer *** FALHOU *** = parar e não deployar. Função ou tabela ausente vira FALHOU (não erro).
-- ============================================================
with v(n, verificacao, ok) as (values
  (1, 'obras_spot_notas, obras_registrar_valor_pela_nota, obras_faturar_se_coberta e as duas funções de gatilho: security definer com search_path = pg_catalog, public',
      (select count(*) from pg_proc
        where oid in (to_regprocedure('public.obras_spot_notas(uuid)'),
                      to_regprocedure('public.obras_registrar_valor_pela_nota(uuid, numeric, numeric, text, text, timestamptz)'),
                      to_regprocedure('public.obras_faturar_se_coberta(uuid)'),
                      to_regprocedure('public.obras_obra_faturar_se_coberta_gatilho()'),
                      to_regprocedure('public.obras_nota_externa_reavaliar()'))
          and prosecdef and proconfig = array['search_path=pg_catalog, public']) = 5),
  (2, 'obras_conferir_valor_pela_nota: security definer com search_path = public e a guarda obras_has_access() is not true',
      (select count(*) from pg_proc
        where oid = to_regprocedure('public.obras_conferir_valor_pela_nota(uuid)')
          and prosecdef and proconfig = array['search_path=public']
          and prosrc like '%obras_has_access() is not true%') = 1),
  (3, 'funções internas (notas da OS, registro do ajuste, regra): execute só para service_role',
      (select bool_and(not has_function_privilege('anon', f, 'execute')
                       and not has_function_privilege('authenticated', f, 'execute')
                       and has_function_privilege('service_role', f, 'execute'))
         from unnest(array[to_regprocedure('public.obras_spot_notas(uuid)'),
                           to_regprocedure('public.obras_registrar_valor_pela_nota(uuid, numeric, numeric, text, text, timestamptz)'),
                           to_regprocedure('public.obras_faturar_se_coberta(uuid)')]::oid[]) f)),
  (4, 'funções de gatilho: anon e authenticated não executam',
      (select bool_and(not has_function_privilege('anon', f, 'execute')
                       and not has_function_privilege('authenticated', f, 'execute'))
         from unnest(array[to_regprocedure('public.obras_obra_faturar_se_coberta_gatilho()'),
                           to_regprocedure('public.obras_nota_externa_reavaliar()')]::oid[]) f)),
  (5, 'obras_conferir_valor_pela_nota: authenticated executa, anon não',
      has_function_privilege('authenticated', to_regprocedure('public.obras_conferir_valor_pela_nota(uuid)')::oid, 'execute')
      and not has_function_privilege('anon', to_regprocedure('public.obras_conferir_valor_pela_nota(uuid)')::oid, 'execute')),
  (6, 'obras_marcar_faturada e obras_desmarcar_faturada: assinatura de antes, security invoker, search_path fixo, marcador no corpo',
      (select count(*) from pg_proc
        where oid in (to_regprocedure('public.obras_marcar_faturada(uuid[], text, text, text, date, text)'),
                      to_regprocedure('public.obras_desmarcar_faturada(uuid[], text, text)'))
          and not prosecdef and proconfig = array['search_path=pg_catalog, public']
          and prorettype = 'jsonb'::regtype
          and position('faturada-antes-da-etapa' in prosrc) > 0) = 2),
  (7, 'obras_marcar_faturada e obras_desmarcar_faturada: só service_role executa',
      (select bool_and(not has_function_privilege('anon', f, 'execute')
                       and not has_function_privilege('authenticated', f, 'execute')
                       and has_function_privilege('service_role', f, 'execute'))
         from unnest(array[to_regprocedure('public.obras_marcar_faturada(uuid[], text, text, text, date, text)'),
                           to_regprocedure('public.obras_desmarcar_faturada(uuid[], text, text)')]::oid[]) f)),
  (8, 'obras_valor_pela_nota: RLS ligada e uma policy só, de select, para authenticated, com obras_has_access()',
      exists (select 1 from pg_class where oid = to_regclass('public.obras_valor_pela_nota') and relrowsecurity)
      and (select string_agg(cmd || ':' || array_to_string(roles, ','), ' ') from pg_policies
            where schemaname = 'public' and tablename = 'obras_valor_pela_nota') = 'SELECT:authenticated'
      and (select bool_and(qual like '%obras_has_access()%') from pg_policies
            where schemaname = 'public' and tablename = 'obras_valor_pela_nota')),
  (9, 'obras_valor_pela_nota: anon sem nada; authenticated só lê (sem insert, update, delete, truncate)',
      (select not has_table_privilege('anon', t, 'select') and not has_table_privilege('anon', t, 'insert')
              and not has_table_privilege('anon', t, 'update') and not has_table_privilege('anon', t, 'delete')
              and has_table_privilege('authenticated', t, 'select') and not has_table_privilege('authenticated', t, 'insert')
              and not has_table_privilege('authenticated', t, 'update') and not has_table_privilege('authenticated', t, 'delete')
              and not has_table_privilege('authenticated', t, 'truncate')
         from (select to_regclass('public.obras_valor_pela_nota')::oid as t) x)),
  (10, 'obras_valor_pela_nota: checks do valor que só sobe e da conferência (quem e quando juntos)',
      (select count(*) from pg_constraint
        where conrelid = to_regclass('public.obras_valor_pela_nota') and contype = 'c'
          and conname in ('obras_valor_pela_nota_sobe', 'obras_valor_pela_nota_conferencia')) = 2),
  (11, 'histórico: obras_historico_campo_check com os 25 valores (os 23 de antes + nota antes da etapa + faturado automático)',
      (select array_agg(m[1] order by m[1])
         from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''', 'g') as m
        where c.conrelid = 'public.obras_historico'::regclass and c.conname = 'obras_historico_campo_check')
      = (select array_agg(x order by x) from unnest(array[
          'pcm','equipe','prioridade','inicio_plan','duracao',
          'liberado_por','liberado_em','os_aprovada_em',
          'tipo','valor','origem','analista_cliente','mau_uso',
          'etapa','marco_exec_fim','marco_relatorio','marco_fechou_os',
          'marco_liberou_fat','marco_faturou',
          'diario_agendado_ate',
          'modalidade','faturamento parcial','fat_pedido',
          'nota antes da etapa','faturado automático']) x)),
  (12, 'gatilho de restrição obras_obra_faturar_se_coberta: adiado, depois de update of etapa, valor, por linha, ligado',
      (select count(*) from pg_trigger
        where tgname = 'obras_obra_faturar_se_coberta' and tgrelid = 'public.obras_obra'::regclass
          and tgconstraint <> 0 and tgdeferrable and tginitdeferred and tgenabled = 'O'
          and tgfoid = to_regprocedure('public.obras_obra_faturar_se_coberta_gatilho()')
          and pg_get_triggerdef(oid) like '%AFTER UPDATE OF etapa, valor ON %obras_obra %FOR EACH ROW%') = 1),
  (13, 'gatilho obras_nota_externa_reavaliar: depois de insert, por linha, ligado',
      (select count(*) from pg_trigger
        where tgname = 'obras_nota_externa_reavaliar' and tgrelid = 'public.obras_nota_externa'::regclass
          and not tgisinternal and tgenabled = 'O'
          and tgfoid = to_regprocedure('public.obras_nota_externa_reavaliar()')
          and pg_get_triggerdef(oid) like '%AFTER INSERT ON %obras_nota_externa FOR EACH ROW%') = 1)
)
select n, verificacao, case when ok then 'OK' else '*** FALHOU ***' end as resultado from v
union all
select 99, 'RESUMO: ' || count(*) filter (where ok) || '/' || count(*) || ' OK', null from v
order by n;

-- ============================================================
-- ROLLBACK — comentado de propósito. Só depois de reverter o app do hub: ele lê
-- obras_valor_pela_nota e chama obras_conferir_valor_pela_nota. O app do Financeiro NÃO precisa
-- voltar: sem com_selo no retorno do marcar, o zod dele assume lista vazia (default []).
--
-- 0. EXPORTAR obras_valor_pela_nota antes (o drop da tabela APAGA os ajustes e os checks já dados):
--      select * from public.obras_valor_pela_nota order by ajustado_em;
--
-- 0b. ANTES do rollback, guardar esta lista (só leitura): as SPOT fora de Faturado que receberam NF
--     pelo selo. O rollback não mexe no dado: a NF continua em fat_nfse.
--      select o.os, o.loja, o.etapa, o.fat_nfse,
--             string_agg(h.para, ' | ' order by h.created_at) as notas_pelo_selo
--        from public.obras_obra o
--        join public.obras_historico h on h.obra_id = o.id and h.campo = 'nota antes da etapa'
--       where o.modalidade = 'spot' and o.etapa <> 'faturado'
--       group by o.id, o.os, o.loja, o.etapa, o.fat_nfse
--       order by o.etapa, o.os;
--     ATENÇÃO: depois do rollback, cada OS dessa lista fica presa. Quando ela chegar em
--     Pendente faturamento, nem o marcar antigo nem a regra (apagada) a movem, e a repescagem do
--     Financeiro PULA a OS justamente porque a NF já está em fat_nfse: ela fica em "pendente
--     faturamento" com a nota emitida, que é o defeito original da spec. Cada uma tem de ser
--     movida para Faturado ou ter a NF tirada de fat_nfse À MÃO, caso a caso, com o ok do Jose.
--
-- 1. Recriar obras_marcar_faturada e obras_desmarcar_faturada com o corpo de 16/12: rodar as
--    seções 6 e 7 de sdd-sql-obras-spot-financeiro.sql (do "create or replace function
--    public.obras_marcar_faturada(" até o "grant execute ... obras_desmarcar_faturada ... to service_role;"),
--    ANTES dos drops abaixo (o marcar desta migration chama obras_registrar_valor_pela_nota).
--    Conferir: md5(regexp_replace(prosrc, '\s+', '', 'g')) volta a 7b5a3997818d6ced3408d7a4f318a2d3 (marcar)
--    e fedd19ec239062da68f034dd15d9c2d2 (desmarcar), os mesmos da seção 0.
--
-- 2. O resto, numa transação:
-- begin;
-- drop trigger if exists obras_obra_faturar_se_coberta on public.obras_obra;
-- drop trigger if exists obras_nota_externa_reavaliar on public.obras_nota_externa;
-- drop function if exists public.obras_obra_faturar_se_coberta_gatilho(), public.obras_nota_externa_reavaliar(),
--   public.obras_faturar_se_coberta(uuid), public.obras_conferir_valor_pela_nota(uuid),
--   public.obras_registrar_valor_pela_nota(uuid, numeric, numeric, text, text, timestamptz),
--   public.obras_spot_notas(uuid);
-- drop table if exists public.obras_valor_pela_nota;   -- APAGA os ajustes e os checks (passo 0)
-- commit;
--
-- 3. O check do histórico pode ficar com os 25 valores (o app antigo não grava os campos novos).
--    Só volta aos 23 se não houver linha com os campos novos (apagar histórico de cliente, não):
-- begin;
-- do $$ begin
--   if exists (select 1 from public.obras_historico where campo in ('nota antes da etapa', 'faturado automático')) then
--     raise exception 'Há linhas com nota antes da etapa / faturado automático no histórico: o check fica com 25.';
--   end if;
-- end $$;
-- alter table public.obras_historico drop constraint obras_historico_campo_check;
-- alter table public.obras_historico add constraint obras_historico_campo_check
--   check (campo in (
--     'pcm','equipe','prioridade','inicio_plan','duracao',
--     'liberado_por','liberado_em','os_aprovada_em',
--     'tipo','valor','origem','analista_cliente','mau_uso',
--     'etapa','marco_exec_fim','marco_relatorio','marco_fechou_os',
--     'marco_liberou_fat','marco_faturou',
--     'diario_agendado_ate',
--     'modalidade',
--     'faturamento parcial',
--     'fat_pedido'
--   ));
-- commit;
-- ============================================================
