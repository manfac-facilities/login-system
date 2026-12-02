-- ============================================================
-- Ajuste 2 dos pedidos do Compras com o Omie (02/12/2026) — o que ficou de fora do ajuste 1
-- Ajuste 1: docs/obras/2026-12-02-ajuste-pedidos-compras-omie.sql
-- Autorizado pelo Jose no chat em 02/12/2026 ("faz os ajustes que ficaram de fora"):
--   1. 639 (DP Teresópolis 2, SC 111): valor = total atual do Omie (R$ 209,38 -> R$ 406,38).
--   2. SC 58 (DP Teresópolis 2) sai de "falha_no_omie": mesmo efeito de cmp_registrar_pedido
--      (etapa pedido_emitido, número, pedido_registrado_em, evento pedido_registrado), feito
--      direto porque a função exige autor com papel compras e ninguém clicou. Sem e-mail de aviso.
--   3. 549 (SC 38) e 586 (SC 58): entrega "pendente" com a previsão dos outros pedidos da mesma
--      SC, como o Compras grava ao emitir; sem isso a entrega não pode ser confirmada no Compras e a
--      SC nunca conclui. Consequência: entram no lembrete de entrega atrasada, como 584 e 585 já estão.
-- Projeto: iyytcavcgukfjnjjrerx. cmp_eventos é imutável: o rollback não tira o evento.
--
-- APLICADO em 02/12/2026 pelo Claude via MCP do Supabase, autorizado pelo Jose. Valor do 639 relido
-- no Omie logo antes (R$ 406,38). Seção 0 passou; verificação 5/5 OK; gravação conferida numa consulta separada.
-- ============================================================
begin;

do $$
begin
  if (select count(*) from public.cmp_pedidos
       where (id = '7327e84e-dcb3-4b02-a36a-b63540329e4a' and omie_numero = '639' and situacao = 'emitido' and total_centavos = 20938)
          or (id = 'b2b51bcb-dbf4-47be-8ee8-c6af698dba77' and omie_numero = '549' and situacao = 'emitido'
              and entrega_situacao is null and previsao_entrega is null)
          or (id = '74cd3807-94c2-4c3d-8416-c634a8c713d6' and omie_numero = '586' and situacao = 'emitido'
              and entrega_situacao is null and previsao_entrega is null)) is distinct from 3 then
    raise exception 'AJUSTE2: pedidos 639/549/586 fora do estado lido em 02/12; nada gravado';
  end if;
  if not exists (select 1 from public.cmp_solicitacoes
                  where id = '51571c54-7d49-4427-8921-f56cc8b71be8' and numero = 58 and ambiente = 'producao'
                    and etapa = 'falha_no_omie' and pedido_omie_numero is null
                    and atualizado_em = '2026-11-18 19:51:23.482972+00') then
    raise exception 'AJUSTE2: SC 58 fora do estado lido em 02/12; nada gravado';
  end if;
  if (select count(*) filter (where situacao = 'emitido') from public.cmp_pedidos
       where solicitacao_id = '51571c54-7d49-4427-8921-f56cc8b71be8') is distinct from 4
     or exists (select 1 from public.cmp_pedidos
                 where solicitacao_id = '51571c54-7d49-4427-8921-f56cc8b71be8' and situacao <> 'emitido') then
    raise exception 'AJUSTE2: SC 58 não tem os 4 pedidos emitidos; nada gravado';
  end if;
end $$;

update public.cmp_pedidos set total_centavos = 40638
 where id = '7327e84e-dcb3-4b02-a36a-b63540329e4a';

update public.cmp_pedidos set entrega_situacao = 'pendente', previsao_entrega = '2026-10-31'
 where id = 'b2b51bcb-dbf4-47be-8ee8-c6af698dba77';

update public.cmp_pedidos set entrega_situacao = 'pendente', previsao_entrega = '2026-11-08'
 where id = '74cd3807-94c2-4c3d-8416-c634a8c713d6';

update public.cmp_solicitacoes
   set etapa = 'pedido_emitido', pedido_omie_numero = '584, 585, 586, 587',
       pedido_registrado_em = now(), atualizado_em = now()
 where id = '51571c54-7d49-4427-8921-f56cc8b71be8';

insert into public.cmp_eventos (solicitacao_id, ambiente, tipo, etapa_de, etapa_para, autor_email, autor_nome, comentario, dados)
values ('51571c54-7d49-4427-8921-f56cc8b71be8', 'producao', 'pedido_registrado', 'falha_no_omie', 'pedido_emitido',
        'sistema', 'Hub (ajuste de 02/12, autorizado por Jose Guilherme)',
        'Pedidos 586 e 587 lançados à mão no Omie depois da falha; o 588 foi apagado lá. Registro: docs/obras/2026-12-02-ajuste-pedidos-compras-omie.sql e -2.sql',
        '{"numero_pedido": "584, 585, 586, 587"}'::jsonb);

commit;

-- ============================================================
-- VERIFICAÇÃO — rodar depois do commit. Qualquer *** FALHOU *** = parar.
-- ============================================================
select n, verificacao, esperado, encontrado,
       case when encontrado is not distinct from esperado then 'OK' else '*** FALHOU ***' end as resultado
from (values
  (1, '639 com o valor do Omie', '40638',
      (select total_centavos::text from public.cmp_pedidos where id = '7327e84e-dcb3-4b02-a36a-b63540329e4a')),
  (2, '549 e 586 com entrega pendente e previsão', 'pendente 2026-10-31|pendente 2026-11-08',
      (select string_agg(entrega_situacao || ' ' || previsao_entrega::text, '|' order by omie_numero) from public.cmp_pedidos
        where id in ('b2b51bcb-dbf4-47be-8ee8-c6af698dba77', '74cd3807-94c2-4c3d-8416-c634a8c713d6'))),
  (3, 'SC 58 em pedido_emitido com os 4 números', 'pedido_emitido|584, 585, 586, 587',
      (select etapa || '|' || pedido_omie_numero from public.cmp_solicitacoes where id = '51571c54-7d49-4427-8921-f56cc8b71be8')),
  (4, 'evento pedido_registrado da SC 58 gravado', '1',
      (select count(*)::text from public.cmp_eventos
        where solicitacao_id = '51571c54-7d49-4427-8921-f56cc8b71be8' and tipo = 'pedido_registrado')),
  (5, 'compras emitidas da SC 111 e da SC 58 (centavos)', '40638|493584',
      (select (select sum(total_centavos) from public.cmp_pedidos where solicitacao_id = 'ef3a8b33-ec7e-46f5-95ca-2e3f5fd71a3a' and situacao = 'emitido')::text
           || '|' ||
              (select sum(total_centavos) from public.cmp_pedidos where solicitacao_id = '51571c54-7d49-4427-8921-f56cc8b71be8' and situacao = 'emitido')::text))
) v(n, verificacao, esperado, encontrado)
order by n;

-- ============================================================
-- ROLLBACK (não rodar sem decisão). O evento fica (cmp_eventos é imutável).
-- ============================================================
-- begin;
-- update public.cmp_pedidos set total_centavos = 20938 where id = '7327e84e-dcb3-4b02-a36a-b63540329e4a';
-- update public.cmp_pedidos set entrega_situacao = null, previsao_entrega = null
--  where id in ('b2b51bcb-dbf4-47be-8ee8-c6af698dba77', '74cd3807-94c2-4c3d-8416-c634a8c713d6');
-- update public.cmp_solicitacoes set etapa = 'falha_no_omie', pedido_omie_numero = null, pedido_registrado_em = null
--  where id = '51571c54-7d49-4427-8921-f56cc8b71be8';
-- commit;
