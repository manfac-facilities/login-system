-- ============================================================
-- Ajuste de 14 pedidos do Compras com o Omie (02/12/2026)
-- Pedido: docs/cliente/2026-12-01-pedidos-compras-vincular-obras.md
-- Autorizado pelo Jose no chat em 02/12/2026 ("pode aplicar"), itens 1 a 3:
--   1. 549 (DML-56) e 586 (DP Teresópolis 2): pedidos que falharam no Omie (API bloqueada
--      por consumo) e foram lançados à mão no Omie -> emitido, com número, código e valor do Omie.
--      No 586 também o fornecedor do Omie (o pedido manual saiu em outro cadastro).
--   2. 588 -> 587 (DP Teresópolis 2): o 588 do Compras foi apagado no Omie; o pedido vivo é o 587.
--   3. Valor (total_centavos) dos 11 pedidos que divergiam = total atual do pedido no Omie
--      (soma de nValTot dos itens: mercadoria + frete + impostos), lido em 02/12/2026.
-- Só cmp_pedidos (sem gatilho). Não mexe em solicitação, mapa, entrega, pagamento nem atualizado_em.
-- Projeto: iyytcavcgukfjnjjrerx.
--
-- APLICADO em 02/12/2026 pelo Claude via MCP do Supabase, autorizado pelo Jose. Seção 0 passou
-- (14/14 no estado lido); verificação 4/4 OK; gravação conferida numa consulta separada.
-- Fora deste ajuste (não autorizado, só informado): o 639 (DP Teresópolis 2, SC 111) está
-- R$ 209,38 no Compras e R$ 406,38 no Omie; a SC 58 continua com etapa "falha_no_omie".
-- ============================================================
begin;

create temp table _ajuste (
  id uuid primary key, ped text,
  situacao_antes text, numero_antes text, codigo_antes bigint, total_antes bigint, fornecedor_antes bigint,
  situacao_depois text, numero_depois text, codigo_depois bigint, total_depois bigint, fornecedor_depois bigint
);
insert into _ajuste values
  ('417a3693-c38a-418c-99dd-f34ef1dacc0b','543','emitido','543',10295976333,  10866,10173725341,'emitido','543',10295976333,  38598,10173725341),
  ('f11c610a-5d88-44db-b84f-d6b0db27b980','544','emitido','544',10295976347, 112286,10295976337,'emitido','544',10295976347, 108295,10295976337),
  ('3e6ec66e-265b-4bd2-bb6c-f1bf1cb31795','545','emitido','545',10295976384,  54743,10281185213,'emitido','545',10295976384,  59500,10281185213),
  ('83044a93-5e45-4652-965a-4f1986c7f083','546','emitido','546',10295976428,  13649,10173725341,'emitido','546',10295976428,  13794,10173725341),
  ('44f9f430-2440-4d8f-83a5-06ddbc2fa53b','548','emitido','548',10295977232,  72613,10236903991,'emitido','548',10295977232,  72122,10236903991),
  ('b2b51bcb-dbf4-47be-8ee8-c6af698dba77','549','falha',  null, null,         14900,10173725341,'emitido','549',10295985288,  18900,10173725341),
  ('0a22c453-04da-4c76-b7df-51f12260da50','551','emitido','551',10296358651,1908699,10236903991,'emitido','551',10296358651, 153910,10236903991),
  ('fbe52966-5114-4385-b0f9-9a6297fb71b5','552','emitido','552',10296358692,  49589,10164890850,'emitido','552',10296358692,  50589,10164890850),
  ('97c273a9-8738-4f15-a018-d854e1ea272a','554','emitido','554',10296358750, 341000,10164890534,'emitido','554',10296358750,  31000,10164890534),
  ('b2d41b03-04fb-4070-9aba-90ca3f71083f','584','emitido','584',10299383861,  99836,10265503288,'emitido','584',10299383861, 102962,10265503288),
  ('8e1b3c47-3884-44a5-acea-9ee30b0730e4','585','emitido','585',10299383882, 141244,10236903991,'emitido','585',10299383882, 128584,10236903991),
  ('74cd3807-94c2-4c3d-8416-c634a8c713d6','586','falha',  null, null,        240000,10164890526,'emitido','586',10299409664, 240000,10164890534),
  ('db28cc21-fcef-4f98-8853-2fe1e613a9d8','587','emitido','588',10299413648,  22038,10173725341,'emitido','587',10299411174,  22038,10173725341),
  ('fb0adb2f-1fae-4cf2-8b0a-79e38846ef15','589','emitido','589',10299526186,  48446,10236903991,'emitido','589',10299526186,  48946,10236903991);

-- Seção 0: o banco tem que estar exatamente como lido em 02/12; senão aborta sem gravar nada.
do $$
declare n int;
begin
  select count(*) into n
    from _ajuste a join public.cmp_pedidos p on p.id = a.id
   where p.ambiente = 'producao'
     and p.situacao = a.situacao_antes
     and p.omie_numero is not distinct from a.numero_antes
     and p.omie_codigo_pedido is not distinct from a.codigo_antes
     and p.total_centavos = a.total_antes
     and p.fornecedor_codigo_omie is not distinct from a.fornecedor_antes;
  if n is distinct from 14 then
    raise exception 'AJUSTE: só % de 14 pedidos estão no estado lido em 02/12; nada gravado', n;
  end if;
  if exists (select 1 from public.cmp_pedidos p join _ajuste a
              on (p.omie_numero = a.numero_depois or p.omie_codigo_pedido = a.codigo_depois) and p.id <> a.id) then
    raise exception 'AJUSTE: número ou código do Omie já usado em outro pedido; nada gravado';
  end if;
end $$;

update public.cmp_pedidos p
   set situacao = a.situacao_depois,
       omie_numero = a.numero_depois,
       omie_codigo_pedido = a.codigo_depois,
       total_centavos = a.total_depois,
       fornecedor_codigo_omie = a.fornecedor_depois,
       ultimo_erro = case when a.situacao_antes = 'falha' then null else p.ultimo_erro end
  from _ajuste a
 where p.id = a.id;

commit;

-- ============================================================
-- VERIFICAÇÃO — rodar depois do commit. Qualquer *** FALHOU *** = parar.
-- ============================================================
select n, verificacao, esperado, encontrado,
       case when encontrado is not distinct from esperado then 'OK' else '*** FALHOU ***' end as resultado
from (values
  (1, '14 pedidos no estado novo', '14',
      (select count(*)::text from _ajuste a join public.cmp_pedidos p on p.id = a.id
        where p.situacao = a.situacao_depois and p.omie_numero = a.numero_depois
          and p.omie_codigo_pedido = a.codigo_depois and p.total_centavos = a.total_depois
          and p.fornecedor_codigo_omie = a.fornecedor_depois and p.ultimo_erro is null)),
  (2, 'nenhum pedido em falha nas SC 38 e 58', '0',
      (select count(*)::text from public.cmp_pedidos p join public.cmp_solicitacoes s on s.id = p.solicitacao_id
        where s.ambiente = 'producao' and s.numero in (38, 58) and p.situacao <> 'emitido')),
  (3, 'compras emitidas por SC (centavos): 38|40|45|46|58|62', '91022|442825|93023|146893|493584|48946',
      (select string_agg(t::text, '|' order by numero) from (
         select s.numero, sum(p.total_centavos) t from public.cmp_pedidos p join public.cmp_solicitacoes s on s.id = p.solicitacao_id
          where s.ambiente = 'producao' and p.ambiente = 'producao' and p.situacao = 'emitido' and s.numero in (38, 40, 45, 46, 58, 62)
          group by s.numero) x)),
  (4, 'número 588 sumiu do Compras', '0',
      (select count(*)::text from public.cmp_pedidos where omie_numero = '588'))
) v(n, verificacao, esperado, encontrado)
order by n;

-- ============================================================
-- ROLLBACK (não rodar sem decisão): volta os campos ao estado de antes.
-- ============================================================
-- begin;
-- update public.cmp_pedidos p set situacao = v.s, omie_numero = v.num, omie_codigo_pedido = v.cod,
--        total_centavos = v.tot, fornecedor_codigo_omie = v.forn,
--        ultimo_erro = case when v.s = 'falha' then 'O Omie não respondeu depois de 5 tentativas; tente de novo mais tarde.' else p.ultimo_erro end
--   from (values
--     ('417a3693-c38a-418c-99dd-f34ef1dacc0b'::uuid,'emitido','543',10295976333::bigint,  10866::bigint,10173725341::bigint),
--     ('f11c610a-5d88-44db-b84f-d6b0db27b980','emitido','544',10295976347, 112286,10295976337),
--     ('3e6ec66e-265b-4bd2-bb6c-f1bf1cb31795','emitido','545',10295976384,  54743,10281185213),
--     ('83044a93-5e45-4652-965a-4f1986c7f083','emitido','546',10295976428,  13649,10173725341),
--     ('44f9f430-2440-4d8f-83a5-06ddbc2fa53b','emitido','548',10295977232,  72613,10236903991),
--     ('b2b51bcb-dbf4-47be-8ee8-c6af698dba77','falha',  null, null,         14900,10173725341),
--     ('0a22c453-04da-4c76-b7df-51f12260da50','emitido','551',10296358651,1908699,10236903991),
--     ('fbe52966-5114-4385-b0f9-9a6297fb71b5','emitido','552',10296358692,  49589,10164890850),
--     ('97c273a9-8738-4f15-a018-d854e1ea272a','emitido','554',10296358750, 341000,10164890534),
--     ('b2d41b03-04fb-4070-9aba-90ca3f71083f','emitido','584',10299383861,  99836,10265503288),
--     ('8e1b3c47-3884-44a5-acea-9ee30b0730e4','emitido','585',10299383882, 141244,10236903991),
--     ('74cd3807-94c2-4c3d-8416-c634a8c713d6','falha',  null, null,        240000,10164890526),
--     ('db28cc21-fcef-4f98-8853-2fe1e613a9d8','emitido','588',10299413648,  22038,10173725341),
--     ('fb0adb2f-1fae-4cf2-8b0a-79e38846ef15','emitido','589',10299526186,  48446,10236903991)
--   ) v(id, s, num, cod, tot, forn)
--  where p.id = v.id;
-- commit;
