-- ============================================================
-- Teste de comportamento de sdd-sql-obras-faturada-antes-da-etapa.sql (OS faturada antes da etapa)
--
-- NÃO EXECUTADO EM PRODUÇÃO. Rodar só com o ok do Jose, no SQL Editor, projeto iyytcavcgukfjnjjrerx.
-- Ensaiado em PGlite local (Postgres 17, stubs do catálogo de produção de 16/12/2026), antes e depois
-- de aplicar a migration.
-- Pode rodar ANTES de aplicar a migration: ela vem copiada aqui, dentro da transação, entre as
-- linhas ">>> MIGRATION" e "<<< MIGRATION" (o teste __tests__/sql-obras-faturada-antes-da-etapa.test.ts
-- confere que a cópia é idêntica ao arquivo). Depois de aplicada também roda (a migration é idempotente).
--
-- Rodar o arquivo INTEIRO de uma vez. NÃO GRAVA NADA: tudo roda numa transação e o bloco final
-- termina em erro de propósito (desfaz tudo, inclusive a migration, as funções e os gatilhos).
-- A mensagem de erro final é o relatório:
--   "RESUMO: 32/32 OK"               -> tudo certo
--   "RESUMO: x/32 OK — FALHOU: ..."  -> parar e não aplicar
-- Sem a linha "RESUMO" = algo quebrou antes (erro diferente do esperado).
--
-- TRAVAS: enquanto o script roda (segundos), a cópia da migration segura ACCESS EXCLUSIVE em
-- obras_obra e obras_nota_externa (gatilhos) e em obras_historico (check), até o rollback. Rodar
-- fora do minuto da sincronização do Field (job */5) e longe do horário de uso.
--
-- Padrão de docs/obras/2026-11-01-verificacao-obras-spot-financeiro.sql: cada caso roda num bloco
-- do $$ ... $$ que termina em erro (o esperado, ou raise 'ok:...'), o que desfaz o que ele fez,
-- inclusive a troca de role e o SET CONSTRAINTS. Booleanos como t/f.
--   * pg_temp.jwt(email): JWT simulado como postgres;
--   * pg_temp.como(role, email): troca a role (authenticated / anon) com o JWT daquele e-mail
--     (testa GRANT e RLS de verdade);
--   * pg_temp.rec(msg, tag): 'RECUSADO' quando a mensagem tem a tag OU é recusa de RLS;
--   * pg_temp.commit_simulado(): o que o commit faria — a regra adiada (gatilho de restrição
--     obras_obra_faturar_se_coberta) roda agora, sobre o estado final da OS. pg_temp.adiar_de_novo()
--     volta ao normal (a regra espera o "commit"), como numa transação nova;
--   * pg_temp.ir_pendfat(obra, de): o que a ficha faz ao levar a OS para Pendente faturamento
--     (update da etapa + linha da ida no histórico). O caso 32 faz o mesmo pelo caminho de verdade
--     da ficha: obras_aplicar_alteracao numa sessão authenticated, e o "commit" dispara ali.
-- marcar/desmarcar rodam como postgres SEM JWT (a rodada do Financeiro não tem usuário); o GRANT só
-- para service_role é conferido na verificação pós-commit da migration.
--
-- Fixture (só dentro da transação; e-mails .invalid, nada pessoal):
--   cada caso cria a própria OS TESTE-FATURADA-<n> (TESTE-FATURADA-<n>-<k> quando usa mais de uma),
--   com valor R$ 397,12 salvo indicação; notas do Financeiro criadas DENTRO do caso (pg_temp.nota),
--   de produção, no lote de teste 00000000-0000-4000-8000-0000000fa701.
--   acesso ao Obras: usuario.obras (sem.acesso não tem linha).
-- ============================================================

begin;

-- >>> MIGRATION (cópia literal de sdd-sql-obras-faturada-antes-da-etapa.sql entre "begin;" e "commit;"; não editar aqui)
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

-- OS de teste, criada dentro do caso (o bloco desfaz). Cancelada: os campos do cancelamento coerentes.
create function pg_temp.os(p_n int, p_etapa text, p_valor numeric, p_modalidade text default 'spot', p_k int default 1)
returns uuid language plpgsql as $$
declare
  v_id uuid := ('00000000-0000-4000-8000-0000fa7' || lpad((p_n * 100 + p_k)::text, 5, '0'))::uuid;
begin
  insert into public.obras_obra (id, os, modalidade, etapa, valor, desde_etapa,
                                 cancelado_por, cancelado_em, cancelado_quem, cancelado_etapa_anterior)
  values (v_id, 'TESTE-FATURADA-' || p_n || case when p_k > 1 then '-' || p_k else '' end,
          p_modalidade, p_etapa, p_valor, date '2026-12-01',
          case when p_etapa = 'cancelado' then 'manfac' end,
          case when p_etapa = 'cancelado' then now() end,
          case when p_etapa = 'cancelado' then 'teste-faturada@hub' end,
          case when p_etapa = 'cancelado' then 'andamento' end);
  return v_id;
end $$;

-- Nota de produção com UMA obra; parte da obra = valor da nota. Com número: autorizada; sem número
-- (p_nfse nulo): enviada, ainda sem número. p_autorizada: autorizada_em (nulo = a soma usa o dia de hoje).
create function pg_temp.nota(p_obra uuid, p_nfse text, p_centavos bigint, p_ambiente text default 'producao',
                             p_autorizada timestamptz default null) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.fin_fat_notas
    (lote_id, ambiente, tomador_cnpj, valor_total_centavos, situacao, nfse_numero, autorizada_em,
     codigo_servico_municipal, aliquota_iss, retem_iss, aliquota_inss, descricao, departamento, codigo_integracao)
  values ('00000000-0000-4000-8000-0000000fa701', p_ambiente, '00000000000000', p_centavos,
          case when p_nfse is null then 'enviada' else 'autorizada' end, p_nfse, p_autorizada,
          '0000', 0, false, 0, 'Teste faturada antes da etapa', 'TESTE',
          'TFA-' || coalesce(p_nfse, 'sem-numero') || '-' || right(p_obra::text, 5) || '-' || p_ambiente)
  returning id into v_id;
  insert into public.fin_fat_nota_obras (nota_id, obra_id, os, valor_centavos, forma)
  values (v_id, p_obra, null, p_centavos, 'manual');
  return v_id;
end $$;

create function pg_temp.cancelar(p_nfse text) returns void language sql as $$
  update public.fin_fat_notas set situacao = 'cancelada'
   where codigo_integracao like 'TFA-' || p_nfse || '-%';
$$;

create function pg_temp.marcar(p_obra uuid, p_nfse text, p_pedido text default 'PED-1') returns jsonb language sql as $$
  select public.obras_marcar_faturada(array[p_obra], p_nfse, p_pedido, 'F1', date '2026-12-10', 'teste-faturada@hub');
$$;

create function pg_temp.desmarcar(p_obra uuid, p_nfse text) returns jsonb language sql as $$
  select public.obras_desmarcar_faturada(array[p_obra], p_nfse, 'teste-faturada@hub');
$$;

create function pg_temp.ir_pendfat(p_obra uuid, p_de text) returns void language sql as $$
  update public.obras_obra
     set etapa = 'pendFat', desde_etapa = (now() at time zone 'America/Sao_Paulo')::date,
         etapa_por = 'teste-faturada@hub', etapa_em = now()
   where id = p_obra;
  insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem)
  values (p_obra, 'Esteira', 'etapa', p_de, 'Pendente faturamento', 'teste', 'teste-faturada@hub');
$$;

create function pg_temp.commit_simulado() returns void language plpgsql as $$
begin
  set constraints public.obras_obra_faturar_se_coberta immediate;
end $$;

create function pg_temp.adiar_de_novo() returns void language plpgsql as $$
begin
  set constraints public.obras_obra_faturar_se_coberta deferred;
end $$;

-- Etapa, desde_etapa, marcos, aprovação, valor e autoria da etapa (o que a nota não pode mudar).
create function pg_temp.marcos(p_obra uuid) returns text language sql as $$
  select row(o.etapa, o.desde_etapa, o.marco_exec_fim, o.marco_relatorio, o.marco_os_aprov, o.marco_fechou_os,
             o.marco_liberou_fat, o.marco_faturou, o.aprovacao, o.os_aprovada, o.valor, o.etapa_por, o.etapa_em)::text
    from public.obras_obra o where o.id = p_obra;
$$;

select pg_temp.jwt(null);

insert into public.hub_system_access (user_email, system_slug, has_access, granted_by)
values ('usuario.obras@teste.invalid', 'obras', true, 'verificacao-faturada-antes-da-etapa');

-- Lote do faturamento (as notas nascem em cada caso)
insert into public.fin_fat_lotes (id, ambiente, tipo_id, referencia, criado_por_email, criado_por_nome)
select '00000000-0000-4000-8000-0000000fa701', 'producao', t.id, 'TESTE-FATURADA', 'fin.teste@teste.invalid', 'Fin Teste'
  from (select id from public.fin_fat_tipos order by id limit 1) t;

do $$ begin
  if not exists (select 1 from public.fin_fat_lotes where id = '00000000-0000-4000-8000-0000000fa701') then
    raise exception 'Fixture: não há fin_fat_tipos para o lote de teste. Nada foi gravado.';
  end if;
end $$;

-- ============================================================
-- Selo: marcar fora de Pendente faturamento não muda a etapa
-- ============================================================
do $$
declare v_os uuid; v_antes text; r jsonb;
begin
  v_os := pg_temp.os(1, 'andamento', 397.12);
  v_antes := pg_temp.marcos(v_os);
  r := pg_temp.marcar(v_os, '1831');
  raise exception 'ok:%|%|%|%|%|%', pg_temp.tf(pg_temp.marcos(v_os) = v_antes),
    (select fat_nfse from public.obras_obra where id = v_os),
    (select count(*) from public.obras_historico where obra_id = v_os and campo = 'nota antes da etapa'),
    (select para from public.obras_historico where obra_id = v_os and campo = 'nota antes da etapa'),
    pg_temp.tf(r -> 'com_selo' @> jsonb_build_array(jsonb_build_object('id', v_os))),
    jsonb_array_length(r -> 'marcadas');
exception when others then
  perform pg_temp.reg(1, 'marcar em andamento: etapa, desde_etapa e marcos iguais; NF na lista; 1 linha; com_selo; marcadas vazio',
    'ok:t|1831|1|NFS-e 1831 · etapa mantida (Em andamento)|t|0', sqlerrm);
end $$;

do $$
declare v_os uuid; v_e text; v_k int := 0; r jsonb; v text := '';
begin
  foreach v_e in array array['definir', 'levantamento', 'paralisado', 'relatorio', 'aprovarOS', 'fecharOS'] loop
    v_k := v_k + 1;
    v_os := pg_temp.os(2, v_e, 397.12, 'spot', v_k);
    r := pg_temp.marcar(v_os, '1831');
    v := v || case when v = '' then '' else ',' end || v_e || '='
         || (select etapa from public.obras_obra where id = v_os) || '/'
         || pg_temp.tf(r -> 'com_selo' @> jsonb_build_array(jsonb_build_object('id', v_os))) || '/'
         || (select substring(para from '\(([^()]*)\)$') from public.obras_historico
              where obra_id = v_os and campo = 'nota antes da etapa');
  end loop;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(2, 'marcar em definir, levantamento, paralisado, relatorio, aprovarOS e fecharOS: etapa mantida, com_selo, nome da etapa',
    'ok:definir=definir/t/Aguardando definição,levantamento=levantamento/t/Levantamento,paralisado=paralisado/t/Paralisado,'
    || 'relatorio=relatorio/t/Relatório de entrega,aprovarOS=aprovarOS/t/Executado - pendente aprovação OS,fecharOS=fecharOS/t/Fechar OS',
    sqlerrm);
end $$;

do $$
declare v_os uuid; r jsonb;
begin
  v_os := pg_temp.os(3, 'andamento', 397.12);
  perform pg_temp.marcar(v_os, '1831');
  r := pg_temp.marcar(v_os, '1831');
  raise exception 'ok:%|%|%', (select fat_nfse from public.obras_obra where id = v_os),
    (select count(*) from public.obras_historico where obra_id = v_os and campo = 'nota antes da etapa'),
    pg_temp.tf(r -> 'com_selo' @> jsonb_build_array(jsonb_build_object('id', v_os)));
exception when others then
  perform pg_temp.reg(3, 'mesma NF duas vezes em andamento: lista sem repetir, 1 linha só', 'ok:1831|1|t', sqlerrm);
end $$;

do $$
declare v_os uuid;
begin
  v_os := pg_temp.os(4, 'andamento', 397.12);
  perform pg_temp.marcar(v_os, '1831');
  perform pg_temp.marcar(v_os, '1874');
  raise exception 'ok:%|%', (select fat_nfse from public.obras_obra where id = v_os),
    (select count(*) from public.obras_historico where obra_id = v_os and campo = 'nota antes da etapa');
exception when others then
  perform pg_temp.reg(4, 'segunda NF em andamento: as duas na lista, uma linha cada', 'ok:1831, 1874|2', sqlerrm);
end $$;

do $$
declare v_os uuid; r jsonb;
begin
  v_os := pg_temp.os(5, 'cancelado', 397.12);
  r := pg_temp.marcar(v_os, '1831');
  raise exception 'ok:%|%|%|%|%|%', (select etapa from public.obras_obra where id = v_os),
    (select fat_nfse from public.obras_obra where id = v_os),
    (select count(*) from public.obras_historico where obra_id = v_os and campo = 'nota antes da etapa'),
    (select para from public.obras_historico where obra_id = v_os and campo = 'nota antes da etapa'),
    pg_temp.tf(r -> 'puladas' @> jsonb_build_array(jsonb_build_object('id', v_os))),
    jsonb_array_length(r -> 'com_selo');
exception when others then
  perform pg_temp.reg(5, 'marcar em cancelado: NF na lista, 1 linha, etapa cancelado, em puladas e fora de com_selo',
    'ok:cancelado|1831|1|NFS-e 1831 · etapa mantida (Cancelada)|t|0', sqlerrm);
end $$;

do $$
declare v_os uuid; r jsonb;
begin
  v_os := pg_temp.os(6, 'andamento', 2000.00, 'obra');
  r := pg_temp.marcar(v_os, '1831');
  raise exception 'ok:%|%|%|%', (select etapa from public.obras_obra where id = v_os),
    (select coalesce(fat_nfse, 'null') from public.obras_obra where id = v_os),
    (select count(*) from public.obras_historico where obra_id = v_os),
    pg_temp.tf(r -> 'puladas' @> jsonb_build_array(jsonb_build_object('id', v_os)));
exception when others then
  perform pg_temp.reg(6, 'OBRA em andamento: puladas, nada gravado', 'ok:andamento|null|0|t', sqlerrm);
end $$;

-- ============================================================
-- Pendente faturamento pelo marcar (regressão)
-- ============================================================
do $$
declare v_os uuid; r jsonb;
begin
  v_os := pg_temp.os(7, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 39712);
  r := pg_temp.marcar(v_os, '1831');
  raise exception 'ok:%|%|%|%', (select etapa || '|' || fat_nfse from public.obras_obra where id = v_os),
    jsonb_array_length(r -> 'marcadas') || '/' || jsonb_array_length(r -> 'parciais'),
    (select to_char(marco_faturou, 'DD/MM/YYYY') || '|' || valor::text from public.obras_obra where id = v_os),
    (select count(*) from public.obras_valor_pela_nota where obra_id = v_os);
exception when others then
  perform pg_temp.reg(7, 'pendFat com nota igual ao valor: Faturado como hoje (data do marcar, valor igual, sem ajuste)',
    'ok:faturado|1831|1/0|10/12/2026|397.12|0', sqlerrm);
end $$;

do $$
declare v_os uuid; r jsonb;
begin
  v_os := pg_temp.os(8, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 28412);
  r := pg_temp.marcar(v_os, '1831');
  raise exception 'ok:%|%|%', (select etapa || '|' || fat_nfse from public.obras_obra where id = v_os),
    jsonb_array_length(r -> 'parciais'),
    (select para from public.obras_historico where obra_id = v_os and campo = 'faturamento parcial');
exception when others then
  perform pg_temp.reg(8, 'pendFat em parte: fica, linha de faturamento parcial', 'ok:pendFat|1831|1|R$ 284,12 de R$ 397,12', sqlerrm);
end $$;

-- ============================================================
-- Regra: chegou em Pendente faturamento com nota que cobre, vira Faturado
-- ============================================================
do $$
declare v_os uuid; v_ida public.obras_historico; v_volta public.obras_historico;
begin
  v_os := pg_temp.os(9, 'andamento', 397.12);
  perform pg_temp.nota(v_os, '1831', 39712, p_autorizada => '2026-12-10 12:00-03');
  perform pg_temp.marcar(v_os, '1831');
  perform pg_temp.ir_pendfat(v_os, 'Em andamento');
  perform pg_temp.commit_simulado();
  select * into v_ida from public.obras_historico
   where obra_id = v_os and campo = 'etapa' and para = 'Pendente faturamento';
  select * into v_volta from public.obras_historico
   where obra_id = v_os and campo = 'etapa' and para = 'Faturado';
  -- created_at maior (a ficha ordena por ele) e seq maior (a linha da volta foi gravada depois da ida:
  -- a regra é adiada, não roda no meio do update de quem chamou).
  raise exception 'ok:%|%|%|%', (select etapa || '|' || to_char(marco_faturou, 'DD/MM/YYYY') || '|' || to_char(desde_etapa, 'DD/MM/YYYY')
                                         || '|' || etapa_por || '|' || fat_nfse from public.obras_obra where id = v_os),
    v_volta.motivo, pg_temp.tf(v_volta.created_at > v_ida.created_at), pg_temp.tf(v_volta.seq > v_ida.seq);
exception when others then
  perform pg_temp.reg(9, 'andamento com nota que cobre -> pendFat: Faturado no commit, data da nota, financeiro@hub, volta depois da ida',
    'ok:faturado|10/12/2026|10/12/2026|financeiro@hub|1831|NFS-e 1831 já emitida (faturada antes da etapa)|t|t', sqlerrm);
end $$;

do $$
declare v_os uuid;
begin
  v_os := pg_temp.os(10, 'andamento', 397.12);
  perform pg_temp.nota(v_os, '1831', 28412);
  perform pg_temp.marcar(v_os, '1831');
  perform pg_temp.ir_pendfat(v_os, 'Em andamento');
  perform pg_temp.commit_simulado();
  raise exception 'ok:%|%|%', (select etapa || '|' || fat_nfse from public.obras_obra where id = v_os),
    (select count(*) from public.obras_historico where obra_id = v_os and quem = 'financeiro@hub'),
    (select count(*) from public.obras_historico where obra_id = v_os and campo = 'faturado automático');
exception when others then
  perform pg_temp.reg(10, 'andamento com nota em parte -> pendFat: fica, nenhuma linha automática', 'ok:pendFat|1831|0|0', sqlerrm);
end $$;

do $$
declare v_os uuid;
begin
  v_os := pg_temp.os(11, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 28412, p_autorizada => '2026-12-05 12:00-03');
  perform pg_temp.marcar(v_os, '1831');
  update public.obras_obra set valor = 284.12 where id = v_os;
  perform pg_temp.commit_simulado();
  raise exception 'ok:%|%', (select etapa || '|' || valor::text || '|' || to_char(marco_faturou, 'DD/MM/YYYY')
                               from public.obras_obra where id = v_os),
    (select count(*) from public.obras_valor_pela_nota where obra_id = v_os);
exception when others then
  perform pg_temp.reg(11, 'pendFat em parte, valor corrigido para a soma: Faturado', 'ok:faturado|284.12|05/12/2026|0', sqlerrm);
end $$;

do $$
declare v_os uuid; v_antes text;
begin
  v_os := pg_temp.os(12, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 28412, p_autorizada => '2026-12-05 12:00-03');
  perform pg_temp.marcar(v_os, '1831');
  v_antes := (select etapa from public.obras_obra where id = v_os);
  -- nota externa que completa a soma: o gatilho de insert reavalia na hora (não é adiado)
  insert into public.obras_nota_externa (obra_id, nfse, emitida_em, valor_centavos, criado_por)
  values (v_os, '1874', date '2026-12-12', 11300, 'carga@teste.invalid');
  raise exception 'ok:%|%', v_antes,
    (select etapa || '|' || fat_nfse || '|' || to_char(marco_faturou, 'DD/MM/YYYY') || '|' || to_char(desde_etapa, 'DD/MM/YYYY')
       from public.obras_obra where id = v_os);
exception when others then
  perform pg_temp.reg(12, 'pendFat em parte + nota externa que completa: Faturado, NF externa na lista, data da mais recente',
    'ok:pendFat|faturado|1831, 1874|12/12/2026|12/12/2026', sqlerrm);
end $$;

do $$
declare v_os uuid;
begin
  v_os := pg_temp.os(13, 'andamento', 397.12);
  perform pg_temp.nota(v_os, '1831', 39712, p_autorizada => '2026-12-16 01:30+00');
  perform pg_temp.ir_pendfat(v_os, 'Em andamento');
  perform pg_temp.commit_simulado();
  raise exception 'ok:%', (select etapa || '|' || to_char(marco_faturou, 'YYYY-MM-DD') || '|' || to_char(desde_etapa, 'YYYY-MM-DD')
                             from public.obras_obra where id = v_os);
exception when others then
  perform pg_temp.reg(13, 'nota autorizada 16/12 01:30 UTC (15/12 22:30 em São Paulo): marco_faturou e desde_etapa = 15/12',
    'ok:faturado|2026-12-15|2026-12-15', sqlerrm);
end $$;

do $$
declare v_os uuid; v text;
begin
  v_os := pg_temp.os(14, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 39712, p_autorizada => '2026-12-10 12:00-03');
  perform pg_temp.marcar(v_os, '1831');
  -- a ficha devolve para Pendente faturamento (marcos do passo pendFat em diante ficam vazios)
  update public.obras_obra
     set etapa = 'pendFat', desde_etapa = (now() at time zone 'America/Sao_Paulo')::date,
         marco_liberou_fat = null, marco_faturou = null, etapa_por = 'teste-faturada@hub', etapa_em = now()
   where id = v_os;
  insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem)
  values (v_os, 'Esteira', 'etapa', 'Faturado', 'Pendente faturamento', 'teste', 'teste-faturada@hub');
  perform pg_temp.commit_simulado();
  select string_agg(de || ' > ' || para || ' (' || quem || ')', '; ' order by created_at, seq) into v
    from public.obras_historico where obra_id = v_os and campo = 'etapa';
  raise exception 'ok:%|%', (select etapa from public.obras_obra where id = v_os), v;
exception when others then
  perform pg_temp.reg(14, 'Faturado coberto devolvido à mão para pendFat: volta a Faturado, ida e volta no histórico, em ordem',
    'ok:faturado|Pendente faturamento > Faturado (teste-faturada@hub); Faturado > Pendente faturamento (teste-faturada@hub); '
    || 'Pendente faturamento > Faturado (financeiro@hub)', sqlerrm);
end $$;

-- ============================================================
-- Desmarcar (nota cancelada no Omie)
-- ============================================================
do $$
declare v_os uuid; v_antes text; r jsonb;
begin
  v_os := pg_temp.os(15, 'andamento', 397.12);
  perform pg_temp.nota(v_os, '1831', 20000);
  perform pg_temp.nota(v_os, '1874', 19712);
  perform pg_temp.marcar(v_os, '1831');
  perform pg_temp.marcar(v_os, '1874');
  v_antes := pg_temp.marcos(v_os);
  perform pg_temp.cancelar('1831');
  r := pg_temp.desmarcar(v_os, '1831');
  raise exception 'ok:%|%|%|%', (select etapa || '|' || coalesce(fat_nfse, 'null') from public.obras_obra where id = v_os),
    (select count(*) from public.obras_historico where obra_id = v_os and campo = 'nota antes da etapa' and de = 'NFS-e 1831'),
    pg_temp.tf(r -> 'marcadas' @> jsonb_build_array(v_os)),
    pg_temp.tf(pg_temp.marcos(v_os) = v_antes);
exception when others then
  perform pg_temp.reg(15, 'desmarcar em andamento: NF sai da lista, etapa e marcos mantidos, 1 linha, em marcadas',
    'ok:andamento|1874|1|t|t', sqlerrm);
end $$;

do $$
declare v_os uuid; r jsonb;
begin
  v_os := pg_temp.os(16, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 39712);
  perform pg_temp.marcar(v_os, '1831');
  perform pg_temp.cancelar('1831');
  r := pg_temp.desmarcar(v_os, '1831');
  perform pg_temp.commit_simulado();
  raise exception 'ok:%|%|%', (select etapa || '|' || coalesce(fat_nfse, 'null') from public.obras_obra where id = v_os),
    jsonb_array_length(r -> 'marcadas'),
    (select count(*) from public.obras_historico where obra_id = v_os and quem = 'financeiro@hub');
exception when others then
  perform pg_temp.reg(16, 'desmarcar Faturado que deixa de cobrir: volta a pendFat (e a regra não refatura)', 'ok:pendFat|null|1|0', sqlerrm);
end $$;

-- ============================================================
-- Nota maior que a OS: o valor passa a ser o faturado
-- ============================================================
do $$
declare v_os uuid;
begin
  v_os := pg_temp.os(17, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 62415);
  perform pg_temp.marcar(v_os, '1831');
  raise exception 'ok:%|%|%|%', (select etapa || '|' || valor::text from public.obras_obra where id = v_os),
    (select de || ' > ' || para || ' (' || quem || ') ' || motivo from public.obras_historico where obra_id = v_os and campo = 'valor'),
    (select count(*) from public.obras_valor_pela_nota where obra_id = v_os),
    (select pg_temp.tf(nfse = '1831' and valor_antes = 397.12 and valor_depois = 624.15
                       and conferido_por is null and conferido_em is null)
       from public.obras_valor_pela_nota where obra_id = v_os);
exception when others then
  perform pg_temp.reg(17, 'nota maior pelo marcar em pendFat (R$ 397,12 x NF R$ 624,15): Faturado, valor 624.15, histórico, 1 ajuste sem conferência',
    'ok:faturado|624.15|R$ 397,12 > R$ 624,15 (teste-faturada@hub) NFS-e 1831 maior que o valor da OS: valor passa a ser o faturado|1|t',
    sqlerrm);
end $$;

do $$
declare v_os uuid;
begin
  v_os := pg_temp.os(18, 'andamento', 397.12);
  perform pg_temp.nota(v_os, '1831', 62415);
  perform pg_temp.ir_pendfat(v_os, 'Em andamento');
  perform pg_temp.commit_simulado();
  raise exception 'ok:%|%|%|%', (select etapa || '|' || valor::text from public.obras_obra where id = v_os),
    (select de || ' > ' || para || ' (' || quem || ') ' || motivo from public.obras_historico where obra_id = v_os and campo = 'valor'),
    (select count(*) from public.obras_valor_pela_nota where obra_id = v_os),
    (select pg_temp.tf(nfse = '1831' and valor_antes = 397.12 and valor_depois = 624.15
                       and conferido_por is null and conferido_em is null)
       from public.obras_valor_pela_nota where obra_id = v_os);
exception when others then
  perform pg_temp.reg(18, 'nota maior pela regra (andamento -> pendFat): igual ao 17, por financeiro@hub',
    'ok:faturado|624.15|R$ 397,12 > R$ 624,15 (financeiro@hub) NFS-e 1831 maior que o valor da OS: valor passa a ser o faturado|1|t',
    sqlerrm);
end $$;

do $$
declare v_os uuid;
begin
  v_os := pg_temp.os(19, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 62415);
  perform pg_temp.marcar(v_os, '1831');
  perform pg_temp.cancelar('1831');
  perform pg_temp.desmarcar(v_os, '1831');
  perform pg_temp.commit_simulado();
  raise exception 'ok:%|%', (select etapa || '|' || valor::text from public.obras_obra where id = v_os),
    (select count(*) from public.obras_valor_pela_nota where obra_id = v_os);
exception when others then
  perform pg_temp.reg(19, 'nota maior e depois desmarcada: valor continua 624.15 e o ajuste continua na lista', 'ok:pendFat|624.15|1', sqlerrm);
end $$;

-- ============================================================
-- Conferir o ajuste (obras_conferir_valor_pela_nota) e quem lê/grava a tabela
-- ============================================================
do $$
declare v_os uuid; v_id uuid; r jsonb;
begin
  v_os := pg_temp.os(20, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 62415);
  perform pg_temp.marcar(v_os, '1831');
  select id into v_id from public.obras_valor_pela_nota where obra_id = v_os;
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  r := public.obras_conferir_valor_pela_nota(v_id);
  raise exception 'ok:%|%|%', r ->> 'conferido_por', pg_temp.tf(r ->> 'conferido_em' is not null),
    (select conferido_por || '/' || pg_temp.tf(conferido_em is not null) from public.obras_valor_pela_nota where id = v_id);
exception when others then
  perform pg_temp.reg(20, 'conferir como authenticated com acesso: grava o e-mail e a hora',
    'ok:usuario.obras@teste.invalid|t|usuario.obras@teste.invalid/t', sqlerrm);
end $$;

do $$
declare v_os uuid; v_id uuid;
begin
  v_os := pg_temp.os(21, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 62415);
  perform pg_temp.marcar(v_os, '1831');
  select id into v_id from public.obras_valor_pela_nota where obra_id = v_os;
  perform pg_temp.como('authenticated', 'sem.acesso@teste.invalid');
  perform public.obras_conferir_valor_pela_nota(v_id);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(21, 'conferir sem acesso ao Obras: recusado (42501)', 'RECUSADO|42501',
    pg_temp.rec(sqlerrm, 'OBRAS_VALOR_NOTA') || '|' || sqlstate);
end $$;

do $$
declare v_os uuid; v_id uuid;
begin
  v_os := pg_temp.os(22, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 62415);
  perform pg_temp.marcar(v_os, '1831');
  select id into v_id from public.obras_valor_pela_nota where obra_id = v_os;
  perform pg_temp.como('authenticated', null);
  perform public.obras_conferir_valor_pela_nota(v_id);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(22, 'conferir sem e-mail no JWT: recusado', 'RECUSADO', pg_temp.rec(sqlerrm, 'OBRAS_VALOR_NOTA'));
end $$;

do $$
declare v_os uuid; v_id uuid;
begin
  v_os := pg_temp.os(23, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 62415);
  perform pg_temp.marcar(v_os, '1831');
  select id into v_id from public.obras_valor_pela_nota where obra_id = v_os;
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  perform public.obras_conferir_valor_pela_nota(v_id);
  perform public.obras_conferir_valor_pela_nota(v_id);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(23, 'conferir duas vezes: a segunda é recusada com quem conferiu',
    'OBRAS_VALOR_NOTA: Este ajuste já foi conferido por usuario.obras@teste.invalid em ', sqlerrm);
end $$;

do $$
declare v_os uuid; v_id uuid; v text := '';
begin
  v_os := pg_temp.os(24, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 62415);
  perform pg_temp.marcar(v_os, '1831');
  select id into v_id from public.obras_valor_pela_nota where obra_id = v_os;
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  begin
    insert into public.obras_valor_pela_nota (obra_id, nfse, valor_antes, valor_depois) values (v_os, '9999', 1, 2);
    v := v || 'insert passou';
  exception when others then v := v || pg_temp.rec(sqlerrm, 'permission denied');
  end;
  begin
    update public.obras_valor_pela_nota set conferido_por = 'forjado@teste.invalid', conferido_em = now() where id = v_id;
    v := v || '|update passou';
  exception when others then v := v || '|' || pg_temp.rec(sqlerrm, 'permission denied');
  end;
  begin
    delete from public.obras_valor_pela_nota where id = v_id;
    v := v || '|delete passou';
  exception when others then v := v || '|' || pg_temp.rec(sqlerrm, 'permission denied');
  end;
  begin
    perform * from public.obras_spot_notas(v_os);
    v := v || '|obras_spot_notas passou';
  exception when others then v := v || '|' || pg_temp.rec(sqlerrm, 'permission denied');
  end;
  begin
    perform public.obras_registrar_valor_pela_nota(v_os, 1, 2, '9999', 'forjado@teste.invalid', now());
    v := v || '|obras_registrar_valor_pela_nota passou';
  exception when others then v := v || '|' || pg_temp.rec(sqlerrm, 'permission denied');
  end;
  begin
    perform public.obras_faturar_se_coberta(v_os);
    v := v || '|obras_faturar_se_coberta passou';
  exception when others then v := v || '|' || pg_temp.rec(sqlerrm, 'permission denied');
  end;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(24, 'authenticated: insert, update e delete na tabela e as 3 funções internas recusados',
    'ok:RECUSADO|RECUSADO|RECUSADO|RECUSADO|RECUSADO|RECUSADO', sqlerrm);
end $$;

do $$
declare v_os uuid; v_n bigint; v text;
begin
  v_os := pg_temp.os(25, 'pendFat', 397.12);
  perform pg_temp.nota(v_os, '1831', 62415);
  perform pg_temp.marcar(v_os, '1831');
  perform pg_temp.como('anon', null);
  begin
    select count(*) into v_n from public.obras_valor_pela_nota;
    v := case when v_n = 0 then 'RECUSADO' else 'anon leu ' || v_n || ' linha(s)' end;
  exception when others then
    v := pg_temp.rec(sqlerrm, 'permission denied');
  end;
  raise exception '%', v;
exception when others then
  perform pg_temp.reg(25, 'anon lê obras_valor_pela_nota: recusado ou 0 linhas', 'RECUSADO', sqlerrm);
end $$;

-- ============================================================
-- A regra nunca derruba quem chamou; SPOT sem valor; várias OS no mesmo marcar
-- ============================================================
do $$
declare v_os uuid;
begin
  v_os := pg_temp.os(26, 'andamento', 397.12);
  perform pg_temp.nota(v_os, '1831', 62415);
  -- Força um erro dentro da regra: a tabela de ajustes passa a recusar qualquer linha nova.
  alter table public.obras_valor_pela_nota add constraint teste_falha_forcada check (false) not valid;
  perform pg_temp.ir_pendfat(v_os, 'Em andamento');
  perform pg_temp.commit_simulado();
  raise exception 'ok:%|%|%|%', (select etapa || '|' || valor::text from public.obras_obra where id = v_os),
    (select count(*) from public.obras_historico
      where obra_id = v_os and campo = 'etapa' and para = 'Pendente faturamento' and quem = 'teste-faturada@hub'),
    (select pg_temp.tf(para like 'não aplicado: %teste_falha_forcada%') from public.obras_historico
      where obra_id = v_os and campo = 'faturado automático'),
    (select count(*) from public.obras_historico
      where obra_id = v_os and quem = 'financeiro@hub' and campo <> 'faturado automático');
exception when others then
  perform pg_temp.reg(26, 'erro dentro da regra: OS fica em pendFat, linha faturado automático não aplicado, o update de quem chamou fica',
    'ok:pendFat|397.12|1|t|0', sqlerrm);
end $$;

do $$
declare v_os uuid;
begin
  v_os := pg_temp.os(27, 'andamento', null);
  perform pg_temp.nota(v_os, '1831', 39712);
  perform pg_temp.ir_pendfat(v_os, 'Em andamento');
  perform pg_temp.commit_simulado();
  raise exception 'ok:%|%', (select etapa || '|' || coalesce(valor::text, 'null') || '|' || fat_nfse from public.obras_obra where id = v_os),
    (select count(*) from public.obras_valor_pela_nota where obra_id = v_os);
exception when others then
  perform pg_temp.reg(27, 'SPOT sem valor em andamento com nota -> pendFat: Faturado, valor nulo, sem ajuste', 'ok:faturado|null|1831|0', sqlerrm);
end $$;

do $$
declare v_s1 uuid; v_o1 uuid; v_s2 uuid; r jsonb;
begin
  v_s1 := pg_temp.os(28, 'pendFat', 397.12, 'spot', 1);
  v_o1 := pg_temp.os(28, 'pendFat', 2000.00, 'obra', 2);
  v_s2 := pg_temp.os(28, 'pendFat', null, 'spot', 3);
  perform pg_temp.nota(v_s1, '1831', 62415);
  r := public.obras_marcar_faturada(array[v_s1, v_o1, v_s2], '1831', 'PED-1', 'F1', date '2026-12-10', 'teste-faturada@hub');
  raise exception 'ok:%|%|%|%|%|%', jsonb_array_length(r -> 'marcadas'),
    (select etapa || '/' || coalesce(valor::text, 'null') from public.obras_obra where id = v_s1),
    (select etapa || '/' || coalesce(valor::text, 'null') from public.obras_obra where id = v_o1),
    (select etapa || '/' || coalesce(valor::text, 'null') from public.obras_obra where id = v_s2),
    (select count(*) from public.obras_valor_pela_nota where obra_id in (v_s1, v_o1, v_s2)),
    (select count(*) from public.obras_historico where obra_id in (v_s1, v_o1, v_s2) and campo = 'valor');
exception when others then
  perform pg_temp.reg(28, 'um marcar com várias OS (SPOT nota maior, OBRA, SPOT sem valor): só a 1ª tem o valor ajustado',
    'ok:3|faturado/624.15|faturado/2000.00|faturado/null|1|1', sqlerrm);
end $$;

do $$
declare v_os uuid; v_1 text; v_2 text; r jsonb;
begin
  v_os := pg_temp.os(29, 'andamento', null);
  perform pg_temp.nota(v_os, '1831', 10000, p_autorizada => '2026-12-05 12:00-03');
  perform pg_temp.nota(v_os, '1874', 20000, p_autorizada => '2026-12-08 12:00-03');
  perform pg_temp.marcar(v_os, '1831');
  perform pg_temp.marcar(v_os, '1874');
  perform pg_temp.ir_pendfat(v_os, 'Em andamento');
  perform pg_temp.commit_simulado();
  v_1 := (select etapa from public.obras_obra where id = v_os);
  perform pg_temp.adiar_de_novo();
  perform pg_temp.cancelar('1831');
  r := pg_temp.desmarcar(v_os, '1831');
  v_2 := (select etapa from public.obras_obra where id = v_os);
  perform pg_temp.commit_simulado();
  raise exception 'ok:%|%|%|%', v_1, v_2,
    (select etapa || '|' || fat_nfse || '|' || to_char(marco_faturou, 'DD/MM/YYYY') from public.obras_obra where id = v_os),
    pg_temp.tf(r -> 'marcadas' @> jsonb_build_array(v_os));
exception when others then
  perform pg_temp.reg(29, 'SPOT sem valor, 2 notas, uma cancelada: desmarcar volta a pendFat e no commit a regra fatura pela que sobrou',
    'ok:faturado|pendFat|faturado|1874|08/12/2026|t', sqlerrm);
end $$;

do $$
declare v_os uuid;
begin
  v_os := pg_temp.os(30, 'andamento', 397.12);
  perform pg_temp.nota(v_os, '1831', 20000);
  perform pg_temp.nota(v_os, null, 19712);   -- enviada, ainda sem número: entra na soma
  perform pg_temp.ir_pendfat(v_os, 'Em andamento');
  perform pg_temp.commit_simulado();
  raise exception 'ok:%|%|%', (select etapa || '|' || coalesce(fat_nfse, 'null') from public.obras_obra where id = v_os),
    (select count(*) from public.obras_historico where obra_id = v_os and quem = 'financeiro@hub'),
    (select count(*) from public.obras_historico where obra_id = v_os and campo = 'faturado automático');
exception when others then
  perform pg_temp.reg(30, 'nota da soma sem número: fica em pendFat, sem linha automática', 'ok:pendFat|null|0|0', sqlerrm);
end $$;

do $$
declare v_os uuid; v_1 text; r jsonb;
begin
  v_os := pg_temp.os(31, 'andamento', 397.12);
  perform pg_temp.nota(v_os, '1831', 20000, p_autorizada => '2026-12-05 12:00-03');
  perform pg_temp.marcar(v_os, '1831');
  perform pg_temp.nota(v_os, '1874', 19712, p_autorizada => '2026-12-08 12:00-03');   -- o marcar desta não chegou
  perform pg_temp.ir_pendfat(v_os, 'Em andamento');
  perform pg_temp.commit_simulado();
  v_1 := (select etapa || '|' || fat_nfse from public.obras_obra where id = v_os);
  perform pg_temp.adiar_de_novo();
  perform pg_temp.cancelar('1874');
  r := pg_temp.desmarcar(v_os, '1874');
  perform pg_temp.commit_simulado();
  raise exception 'ok:%|%|%', v_1, pg_temp.tf(r -> 'marcadas' @> jsonb_build_array(v_os)),
    (select etapa || '|' || coalesce(fat_nfse, 'null') from public.obras_obra where id = v_os);
exception when others then
  perform pg_temp.reg(31, 'a regra grava a NF na lista (1831 + 1874) e o desmarcar da 1874 acha a OS',
    'ok:faturado|1831, 1874|t|pendFat|1831', sqlerrm);
end $$;

-- ============================================================
-- Caminho principal: a ficha, numa sessão authenticated (obras_aplicar_alteracao, como mudarEtapaAction)
-- ============================================================
do $$
declare v_os uuid; v text;
begin
  v_os := pg_temp.os(32, 'fecharOS', 397.12);
  perform pg_temp.nota(v_os, '1831', 39712, p_autorizada => '2026-12-10 12:00-03');
  perform pg_temp.marcar(v_os, '1831');
  -- Daqui em diante é a sessão de quem usa a ficha: role authenticated, JWT de quem tem acesso ao Obras.
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  -- O que mudarEtapaAction manda ao levar Fechar OS -> Pendente faturamento: etapa e marcos numa chamada só.
  perform public.obras_aplicar_alteracao(v_os,
    jsonb_build_object('etapa', 'pendFat', 'marco_exec_fim', '2026-12-15', 'marco_relatorio', '2026-12-15',
                       'marco_fechou_os', '2026-12-15', 'desde_etapa', '2026-12-15', 'atualizacao', '2026-12-15',
                       'etapa_por', 'usuario.obras@teste.invalid', 'etapa_em', now()),
    jsonb_build_array(
      jsonb_build_object('bloco', 'Esteira', 'campo', 'etapa', 'de', 'Fechar OS', 'para', 'Pendente faturamento', 'motivo', null),
      jsonb_build_object('bloco', 'Esteira', 'campo', 'marco_exec_fim', 'de', null, 'para', '15/12/2026', 'motivo', null),
      jsonb_build_object('bloco', 'Esteira', 'campo', 'marco_relatorio', 'de', null, 'para', '15/12/2026', 'motivo', null),
      jsonb_build_object('bloco', 'Esteira', 'campo', 'marco_fechou_os', 'de', null, 'para', '15/12/2026', 'motivo', null)));
  -- O commit da ficha: o gatilho adiado dispara ainda como authenticated (definer -> regra como dona).
  perform pg_temp.commit_simulado();
  select string_agg(de || ' > ' || para || ' (' || quem || ')', '; ' order by created_at, seq) into v
    from public.obras_historico where obra_id = v_os and campo = 'etapa';
  raise exception 'ok:%|%|%', (select etapa || '|' || etapa_por || '|' || to_char(marco_faturou, 'DD/MM/YYYY')
                                     || '|' || to_char(marco_fechou_os, 'DD/MM/YYYY') from public.obras_obra where id = v_os),
    v, (select count(*) from public.obras_historico where obra_id = v_os and campo = 'faturado automático');
exception when others then
  perform pg_temp.reg(32, 'ficha como authenticated (obras_aplicar_alteracao) leva OS coberta a pendFat: Faturado no commit, ida e volta em ordem',
    'ok:faturado|financeiro@hub|10/12/2026|15/12/2026|Fechar OS > Pendente faturamento (usuario.obras@teste.invalid); '
    || 'Pendente faturamento > Faturado (financeiro@hub)|0', sqlerrm);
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
  if v_total <> 32 then
    v_falhas := coalesce(v_falhas || '; ', '') || 'só ' || v_total || ' de 32 testes rodaram';
  end if;
  raise exception 'RESUMO: %/32 OK%  (rollback: nada foi gravado)', v_ok,
    case when v_falhas is null then '' else ' — FALHOU: ' || v_falhas end
    using errcode = 'P0001';
end $$;

rollback;
