-- APLICADO em 15/12/2026, a pedido do Jose Guilherme, com as 3 decisões dele no chat (abaixo). Primeiro em ensaio
-- (ensaio = true: "ENSAIO OK" e nada gravado, conferido em seguida), depois com ensaio = false.
-- Conferido no banco depois: as 47 OS da lista (43 da planilha com OS + 4 do complemento) em faturado, todas com
-- obras_spot_faturado_centavos >= valor; 11 com etapa_por desta carga; 9 ligações 'manual' novas; 8 eventos
-- 'obras_faturadas' no Financeiro; 48 linhas de histórico. Soma do hub R$ 112.405,20 = R$ 112.306,97 das listas
-- + R$ 98,23 de diferenças de valor que já existiam (2735992 −100,00; 3344434 −2,27; 3246329 −0,30; 3311471 +200,80
-- por ter também a NF 1629).
-- Produção: iyytcavcgukfjnjjrerx. Confirme o ref antes de rodar.
--
-- Faturadas da D1000 pela planilha "Pedidos Liberados" e pelo complemento colado pelo Jose em 15/12/2026
-- (docs/cliente/2026-12-15-pedidos-liberados-d1000.{xlsx,md} e docs/cliente/2026-12-15-faturadas-d1000-complemento.md).
-- Jose: "tudo que ta na planilha foi faturado ja, alem disso tambem faturamos essa tabela aqui".
--
-- Conferido no faturamento do Financeiro (fin_fat_notas, ambiente producao, só leitura, 15/12): todos os 41 pedidos
-- da planilha e os 3 novos do complemento têm NF autorizada e enviada, com título "A VENCER" em fin_fat_titulos_nf.
-- 36 OS da planilha já estavam em faturado (baixa do Financeiro em 11/12). Este script cuida das 11 OS que sobraram:
--
--   A) NF com a OS já ligada (fin_fat_nota_obras), mas a OS fora de Pendente faturamento: obras_marcar_faturada pulou.
--        NF 1857  pedido 4503352666  R$  3.071,82  3337153 TMO-134  (estava Em andamento)
--        NF 1863  pedido 4503352583  R$  1.101,56  2735992 TMO-111  (estava Cancelada; hub R$ 1.001,56, não mexido)
--   B) NF emitida sem OS ligada (chamados vazios): ligo a OS à nota, forma 'manual', parte = valor da OS.
--        NF 1847  pedido 4503352673  R$  4.275,00  DESMOBILIZAÇÃO - DML602
--        NF 1823  pedido 4503352670  R$  4.750,00  DESMOBILIZAÇÃO - DML631
--        NF 1852  pedido 4503352668  R$  4.275,00  DESMOBILIZAÇÃO - DML622
--        NF 1859  pedido 4503352669  R$  4.275,00  DESMOBILIZAÇÃO - DML637
--        NF 1885  pedido 4503353570  R$  9.025,00  DESMOBILIZAÇÃO - DML613            (complemento)
--        NF 1843  pedido 4503352691  R$  8.008,85  3041046 TMO-115 (estava Em andamento; hub R$ 8.008,25)
--        NF 1887  pedido 4503353566  R$ 13.911,40  3274596 TMO-133 (hub R$ 13.911,80)  (complemento)
--        NF 1889  pedido 4503353569  R$  8.798,00  3325508 + 3348548 TMO-224, R$ 4.399,00 cada (complemento, "17/11 e 30/11")
--
-- Decisões do Jose em 15/12 (perguntadas no chat):
--   - 2735992: "Reabrir e faturar" — a NF vale. O cancelamento é desfeito (o trigger obriga a voltar a Levantamento,
--     a etapa anterior), depois vai a Pendente faturamento e é faturada.
--   - 3274596: valor corrigido para o da NF (R$ 13.911,40); sem isso a OS ficaria como faturamento parcial.
--   - 3041046: valor ajustado para o da NF (R$ 8.008,85).
-- Fora do script: o DML-6 do complemento (pedido 4503352559, NF 1873) é a mesma linha da planilha, OS 3112726, já
-- faturada; os 3 pedidos de combustível dos geradores (NFs 1837, 1846, 1849) não são OS no hub.
--
-- Caminho: o mesmo do worker do Financeiro. obras_marcar_faturada (só age em pendFat e só fecha quando a soma das notas
-- ligadas >= valor) e, nas notas ainda sem baixa, fin_fat_registrar_obras (grava obras_baixadas_em e o evento), para o
-- worker não reprocessar. As notas são travadas com FOR UPDATE no começo (o worker pega com SKIP LOCKED).
-- Bloco único = transação única: qualquer estado fora do esperado aborta tudo.
--
-- Rodar primeiro com ensaio = true (termina com exceção e desfaz tudo, mostrando o resultado); depois com false.
do $$
<<carga>>
declare
  qm constant text := 'carga-15-12 (Claude, a pedido do Jose Guilherme)';
  ensaio constant boolean := true;
  hoje constant date := (now() at time zone 'America/Sao_Paulo')::date;
  notas constant uuid[] := array[
    '41943e5e-cc5e-4aec-aca6-ae35f852aa2c', -- 1857
    'bd8634a3-2b27-48b8-8052-d17f0147b347', -- 1863
    'd698bb64-8d9b-453d-b085-2785a1be05f4', -- 1847
    '2472983b-e1e2-44f8-86b0-ce22119f3474', -- 1823
    '1c3afbc7-ef7c-4c09-bfd7-1ae8f5a594e7', -- 1852
    '49c4eea1-bd94-4c3c-99d1-6f5ba20d5d8e', -- 1859
    '8a4c7ee7-c857-4b3b-a325-76ee09ebdc9d', -- 1885
    'aa088fab-8179-41cd-b8d7-f3bf012f952a', -- 1843
    '8283e0fe-7836-4e46-adc5-f9f06d584d50', -- 1887
    'd4d247f8-19a1-4a4a-8772-cf292c1e0b9e'  -- 1889
  ]::uuid[];
  notas_sem_os constant uuid[] := notas[3:10];
  obras constant uuid[] := array[
    '9167ad62-1e71-47bf-a07a-1d6c806753d2', -- 3337153
    '04f3b03d-6292-4d4d-ba27-469e9fb5be61', -- 2735992
    '8c9fd473-d66f-4f82-9a83-9392f63cd14b', -- DML602
    '584147ae-94d6-4335-bcc6-651a26bd4a67', -- DML631
    '6ae1f61e-4e36-4eb0-9b9f-a3cd14a904c2', -- DML622
    '8a55f2c0-1504-46ec-b042-499ecb4f31ac', -- DML637
    'e90565b7-c6a6-4a89-9995-813652cb7456', -- DML613
    'e4f43fd0-e91f-4ca2-8ccb-a3247bda171f', -- 3041046
    '838c5682-bd26-4ebb-908c-f3a907d2d226', -- 3274596
    '5f6e3ecd-132f-493f-a8bf-9e7e6467bd07', -- 3325508
    '211330c6-67c3-4367-b12a-d81af3f0929c'  -- 3348548
  ]::uuid[];
  r record;
  nt record;
  res jsonb;
  n int;
  resumo text;
begin
  -- 0. Travar as 10 notas e conferir o estado delas.
  select count(*) into n from (
    select 1 from fin_fat_notas f
     where f.id = any (notas) and f.ambiente = 'producao' and f.situacao in ('autorizada', 'enviada')
       and f.obras_devolvidas_em is null and (f.travada_ate is null or f.travada_ate <= now())
     for update
  ) x;
  if n <> 10 then raise exception 'notas fora do estado esperado: % de 10', n; end if;
  if exists (select 1 from fin_fat_notas f where f.id = any (notas_sem_os) and f.obras_baixadas_em is not null)
     or exists (select 1 from fin_fat_nota_obras l where l.nota_id = any (notas_sem_os)) then
    raise exception 'nota sem OS já tem baixa ou OS ligada';
  end if;
  if exists (select 1 from fin_fat_notas f where f.id = any (notas[1:2]) and f.obras_baixadas_em is null) then
    raise exception 'NF 1857/1863 sem baixa (esperado: baixadas em 11/12)';
  end if;

  -- 1. Valores iguais aos das NFs (decisão do Jose, 15/12).
  for r in select * from (values
    ('838c5682-bd26-4ebb-908c-f3a907d2d226'::uuid, '3274596', 'pendFat',   13911.80, 13911.40, 'R$ 13.911,80', 'R$ 13.911,40', 'NF 1887, pedido 4503353566'),
    ('e4f43fd0-e91f-4ca2-8ccb-a3247bda171f'::uuid, '3041046', 'andamento',  8008.25,  8008.85, 'R$ 8.008,25',  'R$ 8.008,85',  'NF 1843, pedido 4503352691')
  ) v(id, os, etapa, de, para, de_txt, para_txt, nf) loop
    update obras_obra o set valor = r.para, atualizacao = hoje
     where o.id = r.id and o.os = r.os and o.etapa = r.etapa and o.valor = r.de and o.fat_nfse is null
       and o.modalidade = 'spot' and upper(btrim(o.cliente)) = 'D1000';
    get diagnostics n = row_count;
    if n <> 1 then raise exception 'valor: estado inesperado na OS %', r.os; end if;
    insert into obras_historico (obra_id, bloco, campo, de, para, motivo, quem)
    values (r.id, 'Identificação', 'valor', r.de_txt, r.para_txt,
            'Igual ao valor da ' || r.nf || ' (decisão do Jose em 15/12)', qm);
  end loop;

  -- 2. Desfazer o cancelamento da 2735992 (o trigger obriga a voltar à etapa anterior, Levantamento).
  update obras_obra o set etapa = 'levantamento',
         cancelado_por = null, cancelado_obs = null, cancelado_em = null, cancelado_quem = null,
         cancelado_etapa_anterior = null, etapa_por = qm, etapa_em = now(), atualizacao = hoje
   where o.id = '04f3b03d-6292-4d4d-ba27-469e9fb5be61' and o.os = '2735992' and o.etapa = 'cancelado'
     and o.cancelado_etapa_anterior = 'levantamento' and o.fat_nfse is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'desfazer cancelamento: estado inesperado na 2735992'; end if;
  insert into obras_historico (obra_id, bloco, campo, de, para, motivo, quem)
  values ('04f3b03d-6292-4d4d-ba27-469e9fb5be61', 'Cancelamento', 'etapa', 'Cancelada', 'Levantamento',
          'Cancelamento desfeito: NF 1863 (pedido 4503352583) emitida e enviada à D1000 em 11/12 (decisão do Jose em 15/12)', qm);

  -- 3. As três OS que não estavam em Pendente faturamento vão para lá.
  for r in select * from (values
    ('9167ad62-1e71-47bf-a07a-1d6c806753d2'::uuid, '3337153', 'andamento',    'Em andamento', 'NF 1857'),
    ('e4f43fd0-e91f-4ca2-8ccb-a3247bda171f'::uuid, '3041046', 'andamento',    'Em andamento', 'NF 1843'),
    ('04f3b03d-6292-4d4d-ba27-469e9fb5be61'::uuid, '2735992', 'levantamento', 'Levantamento', 'NF 1863')
  ) v(id, os, de, de_txt, nf) loop
    update obras_obra o set etapa = 'pendFat', etapa_por = qm, etapa_em = now(), desde_etapa = hoje, atualizacao = hoje
     where o.id = r.id and o.os = r.os and o.etapa = r.de and o.fat_nfse is null;
    get diagnostics n = row_count;
    if n <> 1 then raise exception 'pendFat: estado inesperado na OS %', r.os; end if;
    insert into obras_historico (obra_id, bloco, campo, de, para, motivo, quem)
    values (r.id, 'Esteira', 'etapa', r.de_txt, 'Pendente faturamento',
            r.nf || ' já emitida e enviada pelo Financeiro (carga de 15/12)', qm);
  end loop;

  -- 4. Ligar as OS às 8 notas emitidas sem OS (forma 'manual'; parte = valor da OS).
  for r in select * from (values
    ('d698bb64-8d9b-453d-b085-2785a1be05f4'::uuid, '0000000001847', '4503352673',  427500::bigint, '8c9fd473-d66f-4f82-9a83-9392f63cd14b'::uuid, 'DESMOBILIZAÇÃO - DML602', 'DML-602',  427500::bigint),
    ('2472983b-e1e2-44f8-86b0-ce22119f3474'::uuid, '0000000001823', '4503352670',  475000::bigint, '584147ae-94d6-4335-bcc6-651a26bd4a67'::uuid, 'DESMOBILIZAÇÃO - DML631', 'DML-631',  475000::bigint),
    ('1c3afbc7-ef7c-4c09-bfd7-1ae8f5a594e7'::uuid, '0000000001852', '4503352668',  427500::bigint, '6ae1f61e-4e36-4eb0-9b9f-a3cd14a904c2'::uuid, 'DESMOBILIZAÇÃO - DML622', 'DML-622',  427500::bigint),
    ('49c4eea1-bd94-4c3c-99d1-6f5ba20d5d8e'::uuid, '0000000001859', '4503352669',  427500::bigint, '8a55f2c0-1504-46ec-b042-499ecb4f31ac'::uuid, 'DESMOBILIZAÇÃO - DML637', 'DML-637',  427500::bigint),
    ('8a4c7ee7-c857-4b3b-a325-76ee09ebdc9d'::uuid, '0000000001885', '4503353570',  902500::bigint, 'e90565b7-c6a6-4a89-9995-813652cb7456'::uuid, 'DESMOBILIZAÇÃO - DML613', 'DML-613',  902500::bigint),
    ('aa088fab-8179-41cd-b8d7-f3bf012f952a'::uuid, '0000000001843', '4503352691',  800885::bigint, 'e4f43fd0-e91f-4ca2-8ccb-a3247bda171f'::uuid, '3041046',                 'TMO-115',  800885::bigint),
    ('8283e0fe-7836-4e46-adc5-f9f06d584d50'::uuid, '0000000001887', '4503353566', 1391140::bigint, '838c5682-bd26-4ebb-908c-f3a907d2d226'::uuid, '3274596',                 'TMO-133', 1391140::bigint),
    ('d4d247f8-19a1-4a4a-8772-cf292c1e0b9e'::uuid, '0000000001889', '4503353569',  879800::bigint, '5f6e3ecd-132f-493f-a8bf-9e7e6467bd07'::uuid, '3325508',                 'TMO-224',  439900::bigint),
    ('d4d247f8-19a1-4a4a-8772-cf292c1e0b9e'::uuid, '0000000001889', '4503353569',  879800::bigint, '211330c6-67c3-4367-b12a-d81af3f0929c'::uuid, '3348548',                 'TMO-224',  439900::bigint)
  ) v(nota, nfse, pedido, total, obra, os, loja, parte) loop
    perform 1 from fin_fat_notas f
     where f.id = r.nota and f.nfse_numero = r.nfse and f.pedido = r.pedido and f.valor_total_centavos = r.total;
    if not found then raise exception 'ligar: nota % fora do esperado', r.nfse; end if;
    perform 1 from obras_obra o
     where o.id = r.obra and o.os = r.os and o.loja = r.loja and o.etapa = 'pendFat' and o.fat_nfse is null
       and round(o.valor * 100)::bigint = r.parte and o.modalidade = 'spot' and upper(btrim(o.cliente)) = 'D1000'
     for update;
    if not found then raise exception 'ligar: OS % fora do esperado', r.os; end if;
    if exists (select 1 from fin_fat_nota_obras l where l.obra_id = r.obra) then
      raise exception 'ligar: OS % já está ligada a uma nota', r.os;
    end if;
    insert into fin_fat_nota_obras (nota_id, obra_id, os, loja, valor_centavos, etapa, forma)
    values (r.nota, r.obra, r.os, r.loja, r.parte, 'pendFat', 'manual');
  end loop;
  if exists (select 1 from fin_fat_notas f
              where f.id = any (notas_sem_os)
                and f.valor_total_centavos is distinct from
                    (select sum(l.valor_centavos) from fin_fat_nota_obras l where l.nota_id = f.id)) then
    raise exception 'ligar: soma das partes diferente do total da nota';
  end if;

  -- 5. Faturar pela função do hub, nota a nota, como o worker do Financeiro.
  for nt in
    select f.id, f.nfse_numero, f.pedido, f.folhas, f.obras_baixadas_em,
           (f.autorizada_em at time zone 'America/Sao_Paulo')::date as aut,
           array_agg(l.obra_id order by l.obra_id) as obras
      from fin_fat_notas f join fin_fat_nota_obras l on l.nota_id = f.id
     where f.id = any (notas)
     group by f.id
  loop
    res := obras_marcar_faturada(nt.obras, nt.nfse_numero, nt.pedido,
                                 case when cardinality(nt.folhas) > 0 then array_to_string(nt.folhas, '/') end,
                                 nt.aut, qm);
    if jsonb_array_length(res->'marcadas') <> cardinality(nt.obras)
       or jsonb_array_length(res->'puladas') <> 0 or jsonb_array_length(coalesce(res->'parciais', '[]')) <> 0 then
      raise exception 'faturar: NF % voltou %', nt.nfse_numero, res;
    end if;
    if nt.obras_baixadas_em is null then
      perform fin_fat_registrar_obras(jsonb_build_object('id', nt.id, 'marcadas', cardinality(nt.obras),
                                                         'puladas', '[]'::jsonb, 'teste', false));
    end if;
  end loop;

  -- 6. Conferência final.
  select count(*) into n from obras_obra o
   where o.id = any (obras) and o.etapa = 'faturado' and o.marco_faturou is not null and o.fat_nfse is not null
     and public.obras_spot_faturado_centavos(o.id) >= round(o.valor * 100)::bigint;
  if n <> 11 then raise exception 'conferência: % de 11 OS faturadas', n; end if;
  select count(*) into n from fin_fat_notas f where f.id = any (notas) and f.obras_baixadas_em is not null;
  if n <> 10 then raise exception 'conferência: % de 10 notas com baixa', n; end if;

  select string_agg(format('%s %s R$%s NF %s em %s', o.os, o.etapa, o.valor, o.fat_nfse, to_char(o.marco_faturou, 'DD/MM')), ' | ' order by o.os)
    into resumo from obras_obra o where o.id = any (obras);

  if ensaio then
    raise exception 'ENSAIO OK, nada gravado: %', resumo;
  end if;
  raise notice 'GRAVADO: %', resumo;
end $$;
