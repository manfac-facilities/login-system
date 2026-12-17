-- ************************************************************
-- ATENÇÃO: NÃO rode este arquivo inteiro de uma vez. Executar o arquivo todo no SQL Editor roda também
-- a PARTE B, que GRAVA a carga, sem a Parte A ter passado pelo Jose. Primeiro rode SÓ a Parte A (A1 e A2,
-- separadas, só leitura) e mostre ao Jose. A Parte B só com o ok dele: selecionar do "begin;" da Parte B
-- até o fim do arquivo e rodar essa seleção.
-- ************************************************************
-- ============================================================
-- OBRAS — Carga inicial da "OS faturada antes da etapa" (16/12/2026)
--
-- NÃO EXECUTADO — rodar uma vez, com o ok do Jose, depois do SQL e do roteiro
--   (sdd-sql-obras-faturada-antes-da-etapa.sql aplicado e verificação 13/13 OK;
--    docs/obras/2026-12-16-verificacao-faturada-antes-da-etapa.sql com todos os casos OK).
-- Produção: iyytcavcgukfjnjjrerx. Confirme o ref antes de rodar.
-- Spec: docs/superpowers/specs/2026-12-16-faturada-antes-da-etapa-design.md §5.2 e (carga) e f (nota maior).
--
-- Parte A em 16/12/2026 (só leitura, pelo MCP, ~15h): A2 = 12 linhas, todas "bate". A1 = 23 OS:
--   14 "Faturada" (5 Em andamento; 4 Executado - pendente aprovação OS, entre elas a 1226-005600 como
--   "Faturada (nota maior)": valor R$ 397,12, notas R$ 624,15; 5 Fechar OS), 5 "vira Faturado" (1126-018559,
--   1126-018563, 1126-018576, 1126-018684, 1226-007495), 2 "Faturada em parte" (0726-018280: R$ 461,96 de
--   R$ 574,96; 0826-008756: R$ 918,51 de R$ 918,52) e 2 "Cancelada com nota" (0826-005453, 3199171).
--   Nenhuma nota sem número, nenhuma linha "aborta". A spec mediu 26 de manhã (8 em Fechar OS; hoje 5).
--
-- COMO RODAR
--   PARTE A  só leitura (dois SELECT), roda antes ou depois do SQL. Mostrar ao Jose antes da parte B.
--            A1: OS SPOT com nota viva fora de Faturado e o que a carga fará com cada uma.
--            A2: SPOT Faturado desde 01/12 com nota maior que o valor, conferidas contra a lista fixa do passo 4.
--            Qualquer linha da parte A que diga "aborta" = a parte B vai abortar (nada é gravado).
--            Pelo MCP ou pelo SQL Editor, rodar A1 e A2 separadas (cada um mostra só o último resultado).
--   PARTE B  do "begin;" até o fim do arquivo, DE UMA VEZ (o resultado final lê a tabela temporária da carga,
--            que só existe na mesma sessão). Uma transação só: qualquer guarda ou invariante que falha aborta
--            TUDO e nada é gravado.
--
-- O QUE A PARTE B FAZ
--   1. Guardas: o SQL da faturada antes da etapa está aplicado (funções, tabela, check do histórico, marcar
--      com o marcador) e a carga ainda não rodou (nenhuma linha de histórico com quem = carga-…@hub).
--   2. Toda OS SPOT com nota viva fora de Faturado: os números de obras_spot_notas que faltam entram em
--      fat_nfse (sem repetir, em ordem de data). Nas 7 etapas antes de Pendente faturamento e na cancelada,
--      se algum número entrou, 1 linha 'nota antes da etapa' (mesmo texto de obras_marcar_faturada).
--      Só fat_nfse muda: etapa, desde_etapa, marcos, valor, pedido e folhas ficam como estão.
--   3. obras_faturar_se_coberta em cada SPOT com nota em Pendente faturamento (as que a nota cobre viram
--      Faturado, quem = financeiro@hub; as em parte ficam).
--   4. As 12 SPOT Faturado de dezembro com nota maior que o valor (lista fixa medida em 16/12/2026): cada uma
--      tem de bater (uma linha só com o número, SPOT, Faturado, marco_faturou em dezembro, valor = antes,
--      soma = depois, sem ajuste anterior); senão ABORTA TUDO. Valor passa a ser a soma (2 casas), com a
--      linha de histórico e o registro em obras_valor_pela_nota (lista "Valor ajustado pela nota — conferir").
--   5. Invariantes antes do commit (aborta se falhar): nenhuma SPOT em Pendente faturamento com nota que
--      cobre; todo número de nota das SPOT com nota fora de Faturado está na lista; 12 ajustes novos;
--      nenhuma SPOT Faturado de dezembro com nota maior que o valor sobrou.
--   Depois do commit: contagens (esperado em 16/12, pela parte A das ~15h: 18 com selo — 14 cheias, 2 em parte,
--   2 canceladas —, 5 viraram Faturado, 16 linhas "nota antes da etapa", 12 ajustes). Se a data de aplicação for outra, a parte A daquele dia é a referência.
--
-- RODAR DE NOVO: a guarda do passo 1 aborta ("carga já aplicada"), e a do passo 4 também (as 12 já têm
-- ajuste e valor = depois). Nada se repete.
--
-- DESFAZER: não há rollback automático (o passo 3 nem pode ser desfeito por script: a OS que voltasse a
-- Pendente faturamento viraria Faturado de novo pela regra). O resultado final lista, da linha 100 em diante,
-- o antes e depois de cada OS tocada (fat_nfse, etapa, valor): GUARDAR essa saída junto com a parte A do dia.
-- Onde refazer, se preciso: fat_nfse das 7 etapas e da cancelada pelo histórico (linha 'nota antes da etapa',
-- quem = 'carga-faturada-antes-da-etapa@hub', com os números que entraram); fat_nfse das pendFat SÓ pela saída
-- final (o passo 2 não grava histórico nelas); passo 3 pelo histórico de quem = 'financeiro@hub' (motivo
-- '... já emitida (faturada antes da etapa)'); passo 4 por obras_valor_pela_nota (valor_antes) e pela linha
-- 'valor' do histórico. Correção, se preciso, OS por OS com o ok do Jose.
-- ============================================================


-- ============================================================
-- PARTE A — só leitura
-- ============================================================

-- A1. OS SPOT com nota viva fora de Faturado, e o que a carga fará com cada uma.
--     Esperado em 16/12/2026 (parte A das ~15h): 23 OS — 14 "Faturada" (5 Em andamento, 4 Pend. aprovação,
--     5 Fechar OS; a 1226-005600 aparece como "Faturada (nota maior)"), 5 "vira Faturado", 2 "Faturada em
--     parte" (0726-018280, 0826-008756) e 2 "Cancelada com nota" (0826-005453, 3199171).
with notas as (
  -- Mesma regra de obras_spot_notas / obras_spot_faturado_centavos, escrita aqui para a parte A rodar
  -- também antes do SQL: notas vivas de produção do Financeiro (parte nula = total da nota) + externas.
  select nob.obra_id,
         nullif(btrim(n.nfse_numero), '') as nfse,
         coalesce((n.autorizada_em at time zone 'America/Sao_Paulo')::date,
                  (now() at time zone 'America/Sao_Paulo')::date) as data,
         coalesce(nob.valor_centavos, n.valor_total_centavos)::bigint as centavos
    from public.fin_fat_nota_obras nob
    join public.fin_fat_notas n on n.id = nob.nota_id
   where n.ambiente = 'producao'
     and n.situacao in ('autorizada', 'enviada')
     and n.obras_devolvidas_em is null
  union all
  select e.obra_id, nullif(btrim(e.nfse), ''), e.emitida_em, e.valor_centavos::bigint
    from public.obras_nota_externa e
),
os as (
  select o.os, o.etapa, o.valor, o.fat_nfse,
         round(o.valor * 100)::bigint as alvo,
         s.soma, s.sem_numero,
         (select string_agg(u.nfse, ', ' order by u.data, u.nfse)
            from (select x.nfse, min(x.data) as data
                    from notas x
                   where x.obra_id = o.id
                     and x.nfse is not null
                     and x.nfse <> all (select btrim(y) from unnest(string_to_array(coalesce(o.fat_nfse, ''), ',')) y)
                   group by x.nfse) u) as entram
    from public.obras_obra o
    cross join lateral (select coalesce(sum(x.centavos), 0)::bigint as soma,
                               count(*) filter (where x.nfse is null) as sem_numero
                          from notas x
                         where x.obra_id = o.id) s
   where o.modalidade = 'spot'
     and o.etapa <> 'faturado'
     and s.soma > 0
),
previsto as (
  select os.*,
         case
           when etapa = 'cancelado' then 'Cancelada com nota'
           when etapa = 'pendFat' and (alvo is null or soma >= alvo) and sem_numero > 0
             then 'ABORTA a parte B: nota sem número'
           when etapa = 'pendFat' and alvo is not null and soma > alvo then 'vira Faturado (valor sobe para a soma)'
           when etapa = 'pendFat' and (alvo is null or soma >= alvo) then 'vira Faturado'
           when alvo is not null and soma < alvo then 'Faturada em parte'
           when alvo is not null and soma > alvo then 'Faturada (nota maior)'
           else 'Faturada'
         end as resultado_previsto
    from os
)
select resultado_previsto,
       count(*) over (partition by resultado_previsto) as no_grupo,
       count(*) over () as total,
       os, etapa, valor,
       round(soma / 100.0, 2) as soma_notas,
       fat_nfse as lista_hoje,
       entram as entram_na_lista,
       sem_numero as notas_sem_numero
  from previsto
 order by resultado_previsto, etapa, os;

-- A2. SPOT Faturado desde 01/12/2026 com nota maior que o valor, contra a lista fixa do passo 4
--     (mesma lista; se mudar aqui, mudar lá). Esperado em 16/12/2026: 12 linhas, todas "bate",
--     diferença total R$ 1.196,35.
with lista(os, antes, depois) as (values
  ('1226-005400',  352.12,  615.04),
  ('1226-007966',  727.12,  835.96),
  ('1226-007967',  682.12,  790.96),
  ('1226-007968',  772.12,  880.96),
  ('1226-007969',  682.12,  790.96),
  ('1226-007970',  717.12,  825.96),
  ('1226-007971',  607.12,  715.96),
  ('0726-018452',  692.12,  800.96),
  ('0826-004044', 1293.54, 1362.52),
  ('2735992',     1001.56, 1101.56),
  ('3246329',      913.60,  913.90),
  ('3344434',     1600.00, 1602.27)
),
notas as (
  select nob.obra_id, coalesce(nob.valor_centavos, n.valor_total_centavos)::bigint as centavos
    from public.fin_fat_nota_obras nob
    join public.fin_fat_notas n on n.id = nob.nota_id
   where n.ambiente = 'producao'
     and n.situacao in ('autorizada', 'enviada')
     and n.obras_devolvidas_em is null
  union all
  select e.obra_id, e.valor_centavos::bigint
    from public.obras_nota_externa e
),
dez as (
  select o.os, o.valor, o.marco_faturou, o.fat_nfse,
         round(o.valor * 100)::bigint as alvo,
         (select coalesce(sum(x.centavos), 0) from notas x where x.obra_id = o.id)::bigint as soma
    from public.obras_obra o
   where o.modalidade = 'spot'
     and o.etapa = 'faturado'
     and o.marco_faturou >= date '2026-12-01'
)
select coalesce(d.os, l.os) as os,
       (select count(*) from public.obras_obra o2 where o2.os = coalesce(d.os, l.os)) as linhas_com_o_numero,
       d.marco_faturou,
       d.valor as valor_hoje,
       round(d.soma / 100.0, 2) as soma_notas,
       l.antes as antes_medido,
       l.depois as depois_medido,
       d.fat_nfse,
       case
         when l.os is null then 'FORA DA LISTA FIXA (a parte B aborta)'
         when d.os is null and exists (select 1 from public.obras_obra o2 where o2.os = l.os and o2.valor = l.depois)
           then 'já com o valor da nota (carga já aplicada? a parte B aborta)'
         when d.os is null then 'NÃO ENCONTRADA entre as Faturado de dezembro com nota maior (a parte B aborta)'
         when (select count(*) from public.obras_obra o2 where o2.os = l.os) <> 1 then 'NÚMERO REPETIDO (a parte B aborta)'
         when d.valor = l.antes and d.soma = round(l.depois * 100)::bigint then 'bate'
         else 'NÃO BATE (a parte B aborta)'
       end as conferencia
  from (select * from dez where soma > alvo) d
  full join lista l on l.os = d.os
 order by 1;


-- ============================================================
-- PARTE B — a carga (uma transação; qualquer guarda ou invariante que falha aborta TUDO)
-- ============================================================
begin;

-- O que a carga fez, para o resultado depois do commit (só nesta sessão).
drop table if exists pg_temp.carga_faturada_resultado;
create temp table carga_faturada_resultado (
  passo int not null,
  obra_id uuid not null,
  os text,
  etapa_antes text,
  detalhe text
);

do $$
declare
  v_quem constant text := 'carga-faturada-antes-da-etapa@hub';
  v_quando constant timestamptz := now();
  v_o public.obras_obra;
  v_depois public.obras_obra;
  v_r record;
  v_novos text;
  v_lista text;
  v_nfse text;
  v_soma bigint;
  v_n int;
  v_ids uuid[] := '{}';
  v_falha text;
begin
  -- ------------------------------------------------------------
  -- 1. Guardas
  -- ------------------------------------------------------------
  if to_regprocedure('public.obras_spot_notas(uuid)') is null
     or to_regprocedure('public.obras_faturar_se_coberta(uuid)') is null
     or to_regprocedure('public.obras_registrar_valor_pela_nota(uuid, numeric, numeric, text, text, timestamptz)') is null
     or to_regprocedure('public.obras_spot_faturado_centavos(uuid)') is null
     or to_regprocedure('public.obras_marcar_faturada(uuid[], text, text, text, date, text)') is null
     or to_regclass('public.obras_valor_pela_nota') is null then
    raise exception 'CARGA: sdd-sql-obras-faturada-antes-da-etapa.sql não está aplicado (falta função ou tabela). Nada foi alterado.';
  end if;
  if (select position('faturada-antes-da-etapa' in p.prosrc) > 0 from pg_proc p
       where p.oid = to_regprocedure('public.obras_marcar_faturada(uuid[], text, text, text, date, text)')) is not true then
    raise exception 'CARGA: obras_marcar_faturada ainda é a de antes do SQL (sem o marcador faturada-antes-da-etapa). Nada foi alterado.';
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.obras_historico'::regclass and conname = 'obras_historico_campo_check'
                    and pg_get_constraintdef(oid) like '%nota antes da etapa%') then
    raise exception 'CARGA: obras_historico_campo_check não aceita ''nota antes da etapa''. Nada foi alterado.';
  end if;
  if exists (select 1 from public.obras_historico h where h.quem = v_quem) then
    raise exception 'CARGA: já aplicada em % (há linhas de histórico de %). Nada foi alterado.',
      (select to_char(min(h.created_at) at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI')
         from public.obras_historico h where h.quem = v_quem), v_quem;
  end if;

  -- ------------------------------------------------------------
  -- 2. Lista de notas das SPOT com nota fora de Faturado (+ linha 'nota antes da etapa')
  -- ------------------------------------------------------------
  for v_o in
    select o.* from public.obras_obra o
     where o.modalidade = 'spot'
       and o.etapa <> 'faturado'
       and public.obras_spot_faturado_centavos(o.id) > 0
     order by o.os, o.id
     for update
  loop
    -- Números que faltam na lista, sem repetir, em ordem de data (a mesma conta de obras_faturar_se_coberta).
    select string_agg(u.nfse, ', ' order by u.data, u.nfse) into v_novos
      from (select btrim(x.nfse) as nfse, min(x.data) as data
              from public.obras_spot_notas(v_o.id) x
             where nullif(btrim(x.nfse), '') is not null
               and btrim(x.nfse) <> all (select btrim(y) from unnest(string_to_array(coalesce(v_o.fat_nfse, ''), ',')) y)
             group by btrim(x.nfse)) u;

    if v_novos is not null then
      v_lista := case when nullif(btrim(v_o.fat_nfse), '') is null then v_novos
                      else v_o.fat_nfse || ', ' || v_novos end;
      update public.obras_obra o set fat_nfse = v_lista where o.id = v_o.id;

      -- Mesmo texto de obras_marcar_faturada (sdd-sql-obras-faturada-antes-da-etapa.sql, seção 5).
      if v_o.etapa in ('definir', 'levantamento', 'andamento', 'paralisado',
                       'relatorio', 'aprovarOS', 'fecharOS', 'cancelado') then
        insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
        values (v_o.id, 'Esteira', 'nota antes da etapa', null,
                'NFS-e ' || v_novos || ' · etapa mantida ('
                  || case v_o.etapa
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
                'Carga inicial de ' || to_char((v_quando at time zone 'America/Sao_Paulo')::date, 'DD/MM/YYYY')
                  || ': nota emitida antes da etapa', v_quem, v_quando);
        insert into carga_faturada_resultado values (2, v_o.id, v_o.os, v_o.etapa,
          'fat_nfse: ' || coalesce(v_o.fat_nfse, '(vazia)') || ' -> ' || v_lista || ' · com linha "nota antes da etapa"');
      else
        insert into carga_faturada_resultado values (2, v_o.id, v_o.os, v_o.etapa,
          'fat_nfse: ' || coalesce(v_o.fat_nfse, '(vazia)') || ' -> ' || v_lista || ' · sem linha de histórico (pendFat)');
      end if;
    end if;
  end loop;

  -- ------------------------------------------------------------
  -- 3. Pendente faturamento com nota: a regra decide (cobre = Faturado; em parte = fica)
  -- ------------------------------------------------------------
  for v_r in
    select o.id, o.os, o.valor, o.fat_nfse from public.obras_obra o
     where o.modalidade = 'spot'
       and o.etapa = 'pendFat'
       and public.obras_spot_faturado_centavos(o.id) > 0
     order by o.os, o.id
  loop
    if public.obras_faturar_se_coberta(v_r.id) then
      select * into v_depois from public.obras_obra o where o.id = v_r.id;
      insert into carga_faturada_resultado values (3, v_r.id, v_r.os, 'pendFat',
        'etapa: Pendente faturamento -> ' || case v_depois.etapa when 'faturado' then 'Faturado' else v_depois.etapa end
        || case when v_depois.valor is distinct from v_r.valor
                then ' · valor: ' || coalesce(v_r.valor::text, '(vazio)') || ' -> ' || coalesce(v_depois.valor::text, '(vazio)') else '' end
        || case when v_depois.fat_nfse is distinct from v_r.fat_nfse
                then ' · fat_nfse: ' || coalesce(v_r.fat_nfse, '(vazia)') || ' -> ' || coalesce(v_depois.fat_nfse, '(vazia)') else '' end);
    end if;
  end loop;

  -- ------------------------------------------------------------
  -- 4. As 12 Faturado de dezembro com nota maior (lista fixa medida em 16/12/2026; mesma lista da parte A2)
  -- ------------------------------------------------------------
  for v_r in
    select * from (values
      ('1226-005400',  352.12,  615.04),
      ('1226-007966',  727.12,  835.96),
      ('1226-007967',  682.12,  790.96),
      ('1226-007968',  772.12,  880.96),
      ('1226-007969',  682.12,  790.96),
      ('1226-007970',  717.12,  825.96),
      ('1226-007971',  607.12,  715.96),
      ('0726-018452',  692.12,  800.96),
      ('0826-004044', 1293.54, 1362.52),
      ('2735992',     1001.56, 1101.56),
      ('3246329',      913.60,  913.90),
      ('3344434',     1600.00, 1602.27)
    ) as t(os, antes, depois)
  loop
    select count(*) into v_n from public.obras_obra o where o.os = v_r.os;
    if v_n is distinct from 1 then
      raise exception 'CARGA: a OS % aparece % vez(es) em obras_obra (esperado 1). Nada foi alterado.', v_r.os, v_n;
    end if;

    select * into v_o from public.obras_obra o where o.os = v_r.os for update;
    if v_o.modalidade is distinct from 'spot'
       or v_o.etapa is distinct from 'faturado'
       or (v_o.marco_faturou >= date '2026-12-01') is not true then
      raise exception 'CARGA: a OS % não está como em 16/12 (SPOT, Faturado em dezembro): modalidade %, etapa %, marco_faturou %. Nada foi alterado.',
        v_r.os, v_o.modalidade, v_o.etapa, v_o.marco_faturou;
    end if;
    if exists (select 1 from public.obras_valor_pela_nota v where v.obra_id = v_o.id) then
      raise exception 'CARGA: a OS % já tem ajuste de valor pela nota (carga já aplicada?). Nada foi alterado.', v_r.os;
    end if;
    if v_o.valor is distinct from v_r.antes then
      raise exception 'CARGA: o valor da OS % é % no banco; o medido em 16/12 é %. Nada foi alterado.',
        v_r.os, v_o.valor, v_r.antes;
    end if;
    v_soma := public.obras_spot_faturado_centavos(v_o.id);
    if v_soma is distinct from round(v_r.depois * 100)::bigint then
      raise exception 'CARGA: a soma das notas da OS % é % centavos no banco; a medida em 16/12 é % centavos. Nada foi alterado.',
        v_r.os, v_soma, round(v_r.depois * 100)::bigint;
    end if;

    -- As notas da soma (as mesmas de obras_spot_faturado_centavos), em ordem de data.
    select string_agg(u.nfse, ', ' order by u.data, u.nfse) into v_nfse
      from (select btrim(x.nfse) as nfse, min(x.data) as data
              from public.obras_spot_notas(v_o.id) x
             where nullif(btrim(x.nfse), '') is not null
             group by btrim(x.nfse)) u;
    if v_nfse is null then
      raise exception 'CARGA: a OS % não tem número de nota na soma. Nada foi alterado.', v_r.os;
    end if;

    -- O gatilho obras_obra_faturar_se_coberta não dispara (a OS está em Faturado, não em pendFat).
    update public.obras_obra o set valor = round(v_r.depois, 2) where o.id = v_o.id;
    perform public.obras_registrar_valor_pela_nota(v_o.id, v_o.valor, round(v_r.depois, 2), v_nfse, v_quem, v_quando);

    v_ids := v_ids || v_o.id;
    insert into carga_faturada_resultado values (4, v_o.id, v_o.os, v_o.etapa,
      'valor: ' || v_o.valor || ' -> ' || round(v_r.depois, 2) || ' (NFS-e ' || v_nfse || ')');
  end loop;

  -- ------------------------------------------------------------
  -- 5. Invariantes (qualquer falha aborta tudo)
  -- ------------------------------------------------------------
  select string_agg(o.os, ', ' order by o.os) into v_falha
    from public.obras_obra o
   where o.modalidade = 'spot'
     and o.etapa = 'pendFat'
     and public.obras_spot_faturado_centavos(o.id) > 0
     and (o.valor is null or public.obras_spot_faturado_centavos(o.id) >= round(o.valor * 100)::bigint);
  if v_falha is not null then
    raise exception 'CARGA: SPOT em Pendente faturamento com nota que cobre o valor não virou Faturado: % (nota da soma sem número ou erro na regra; ver a parte A1). Nada foi alterado.', v_falha;
  end if;

  select string_agg(distinct o.os, ', ' order by o.os) into v_falha
    from public.obras_obra o
    cross join lateral public.obras_spot_notas(o.id) x
   where o.modalidade = 'spot'
     and o.etapa <> 'faturado'
     and public.obras_spot_faturado_centavos(o.id) > 0
     and nullif(btrim(x.nfse), '') is not null
     and (btrim(x.nfse) = any (select btrim(y) from unnest(string_to_array(coalesce(o.fat_nfse, ''), ',')) y)) is not true;
  if v_falha is not null then
    raise exception 'CARGA: SPOT com nota fora de Faturado com número de nota fora da lista: %. Nada foi alterado.', v_falha;
  end if;

  select count(*) into v_n
    from public.obras_valor_pela_nota v
   where v.obra_id = any (v_ids) and v.ajustado_em = v_quando;
  if cardinality(v_ids) is distinct from 12 or v_n is distinct from 12 then
    raise exception 'CARGA: esperados 12 ajustes de valor pela nota, gravados % (OS %). Nada foi alterado.', v_n, cardinality(v_ids);
  end if;

  select string_agg(o.os, ', ' order by o.os) into v_falha
    from public.obras_obra o
   where o.modalidade = 'spot'
     and o.etapa = 'faturado'
     and o.marco_faturou >= date '2026-12-01'
     and public.obras_spot_faturado_centavos(o.id) > round(o.valor * 100)::bigint;
  if v_falha is not null then
    raise exception 'CARGA: SPOT Faturado de dezembro com nota maior que o valor fora da lista fixa: % (atualizar a lista com o ok do Jose). Nada foi alterado.', v_falha;
  end if;
end $$;

commit;

-- ============================================================
-- RESULTADO — roda junto, logo depois do commit (mesma sessão).
-- Linhas 1 a 6: contagens do dia, comparadas com 16/12 (se a data for outra, a parte A do dia é a referência).
-- Linhas 7 a 10: invariantes; a linha 99 é "RESUMO: 4/4 OK". Qualquer *** FALHOU *** = parar e avisar.
-- Linhas 100 em diante: uma por OS tocada, com o antes e depois (GUARDAR esta saída; ver DESFAZER no cabeçalho).
-- ============================================================
with spot as (
  select o.id, o.os, o.etapa, o.fat_nfse, o.marco_faturou,
         round(o.valor * 100)::bigint as alvo,
         public.obras_spot_faturado_centavos(o.id) as soma
    from public.obras_obra o
   where o.modalidade = 'spot'
),
selo as (
  select * from spot where etapa <> 'faturado' and soma > 0
),
r(n, item, quantidade, esperado, invariante) as (values
  (1, 'OS SPOT com selo (nota viva, fora de Faturado)',
      (select count(*) from selo), 18, false),
  (2, '  cheias (Faturada)',
      (select count(*) from selo where etapa <> 'cancelado' and (alvo is null or soma >= alvo)), 14, false),
  (3, '  em parte (Faturada em parte)',
      (select count(*) from selo where etapa <> 'cancelado' and soma < alvo), 2, false),
  (4, '  canceladas com nota',
      (select count(*) from selo where etapa = 'cancelado'), 2, false),
  (5, 'viraram Faturado na carga (passo 3)',
      (select count(*) from pg_temp.carga_faturada_resultado where passo = 3), 5, false),
  (6, 'linhas "nota antes da etapa" gravadas (passo 2; as pendFat não ganham linha)',
      (select count(*) from pg_temp.carga_faturada_resultado where passo = 2 and detalhe like '%com linha "nota antes da etapa"'), 16, false),
  (7, 'ajustes de valor pela nota gravados (passo 4), esperando conferência',
      (select count(*) from public.obras_valor_pela_nota v
        where v.conferido_em is null
          and v.obra_id in (select c.obra_id from pg_temp.carga_faturada_resultado c where c.passo = 4)), 12, true),
  (8, 'SPOT em Pendente faturamento com nota que cobre o valor',
      (select count(*) from spot where etapa = 'pendFat' and soma > 0 and (alvo is null or soma >= alvo)), 0, true),
  (9, 'SPOT com selo com número de nota fora da lista',
      (select count(distinct s.id) from selo s cross join lateral public.obras_spot_notas(s.id) x
        where nullif(btrim(x.nfse), '') is not null
          and (btrim(x.nfse) = any (select btrim(y) from unnest(string_to_array(coalesce(s.fat_nfse, ''), ',')) y)) is not true), 0, true),
  (10, 'SPOT Faturado de dezembro com nota maior que o valor',
      (select count(*) from spot
        where etapa = 'faturado' and marco_faturou >= date '2026-12-01' and soma > alvo), 0, true)
)
select n, item, quantidade, esperado,
       case
         when invariante and quantidade = esperado then 'OK'
         when invariante then '*** FALHOU ***'
         when esperado is null then 'conferir com a parte A'
         when quantidade = esperado then 'igual a 16/12'
         else 'diferente de 16/12: conferir com a parte A do dia'
       end as resultado
  from r
union all
select 99, 'RESUMO: ' || count(*) filter (where quantidade = esperado) || '/' || count(*) || ' OK', null, null, null
  from r where invariante
union all
select (100 + row_number() over (order by c.passo, c.os))::int, c.os || ' (' || c.etapa_antes || ')', null, null,
       'passo ' || c.passo || ': ' || c.detalhe
  from pg_temp.carga_faturada_resultado c
order by n;
