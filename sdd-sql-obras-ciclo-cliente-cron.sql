-- Cobranças agendadas do Ciclo do cliente (Gestão de SPOTs, Frente 1).
-- ESTADO: APLICADO em 02/12/2026 (três jobs conferidos ativos); a regra era aplicar depois do deploy e do ok do Jose. Projeto iyytcavcgukfjnjjrerx — confirme o ref.
-- Spec: docs/superpowers/specs/2026-12-02-spots-frente1-ciclo-cliente-design.md (§6.5)
-- Plano: docs/superpowers/plans/2026-12-02-spots-frente1-ciclo-cliente.md (Task 10)
--
-- Três jobs → POST /api/obras/ciclo/cobrancas (pg_cron em UTC; Brasil sem horário de verão desde 2019):
--   obras-ciclo-resumo-gabriel  33 10 * * 1-5  = 07:33 BRT, segunda a sexta  {"tipo":"gabriel"}
--   obras-ciclo-extrato         13 11 * * 1    = 08:13 BRT, segunda          {"tipo":"extrato"}
--   obras-ciclo-diretoria        3 19 * * 5    = 16:03 BRT, sexta            {"tipo":"diretoria"}
-- Minutos fora dos múltiplos de 5 e longe dos outros jobs (.claude/rules/sql.md): a incremental do Field
-- roda a cada 5 min e o relatório diário às 08:01.
-- Timeout 180 s, como o relatório diário: envio sequencial + 1 nova tentativa após 60 s.
-- O registro de cada envio fica em obras_ciclo_envio (gravado pela rota com service role); o status HTTP
-- fica também em net._http_response.
--
-- PRÉ-REQUISITOS, nesta ordem:
--   1. sdd-sql-obras-ciclo-cliente.sql aplicado (obras_ciclo_envio, obras_ciclo_config, obras_ciclo_cliente).
--   2. Deploy do hub com a rota /api/obras/ciclo/cobrancas no ar (conferir o Last-Modified dos chunks).
--   3. OBRAS_CRON_SECRET no Vault (existe desde 16/09) e SMTP_* no EasyPanel (usadas pelo relatório diário).
--   4. E-mail do Gabriel e da Diretoria gravados em obras_ciclo_config (sem eles a rota grava 'nao_enviado').
-- Nada vai ao cliente enquanto obras_ciclo_cliente.extrato = 'desligado' (padrão dos dois clientes).

begin;

-- 0. Aborta se faltar pré-requisito.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise exception 'pg_cron não instalado';
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise exception 'pg_net não instalado';
  end if;
  if not exists (select 1 from vault.secrets where name = 'OBRAS_CRON_SECRET') then
    raise exception 'OBRAS_CRON_SECRET ausente do Vault';
  end if;
  if to_regclass('public.obras_ciclo_envio') is null then
    raise exception 'obras_ciclo_envio não existe: aplicar sdd-sql-obras-ciclo-cliente.sql antes';
  end if;
end $$;

select cron.schedule(
  'obras-ciclo-resumo-gabriel',
  '33 10 * * 1-5',
  $cron$
    select net.http_post(
      url := 'https://hub.manfac.com.br/api/obras/ciclo/cobrancas',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || decrypted_secret
      ),
      body := '{"tipo":"gabriel"}'::jsonb,
      timeout_milliseconds := 180000
    )
    from vault.decrypted_secrets
    where name = 'OBRAS_CRON_SECRET'
    limit 1;
  $cron$
);

select cron.schedule(
  'obras-ciclo-extrato',
  '13 11 * * 1',
  $cron$
    select net.http_post(
      url := 'https://hub.manfac.com.br/api/obras/ciclo/cobrancas',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || decrypted_secret
      ),
      body := '{"tipo":"extrato"}'::jsonb,
      timeout_milliseconds := 180000
    )
    from vault.decrypted_secrets
    where name = 'OBRAS_CRON_SECRET'
    limit 1;
  $cron$
);

select cron.schedule(
  'obras-ciclo-diretoria',
  '3 19 * * 5',
  $cron$
    select net.http_post(
      url := 'https://hub.manfac.com.br/api/obras/ciclo/cobrancas',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || decrypted_secret
      ),
      body := '{"tipo":"diretoria"}'::jsonb,
      timeout_milliseconds := 180000
    )
    from vault.decrypted_secrets
    where name = 'OBRAS_CRON_SECRET'
    limit 1;
  $cron$
);

commit;

-- VERIFICAÇÃO (uma linha por invariante, OK ou *** FALHOU ***)
select 'resumo do Gabriel: ativo, 33 10 * * 1-5 (07:33 BRT seg-sex), tipo gabriel' as invariante,
       case when exists (select 1 from cron.job where jobname = 'obras-ciclo-resumo-gabriel' and schedule = '33 10 * * 1-5'
                          and active and command like '%/api/obras/ciclo/cobrancas%' and command like '%"tipo":"gabriel"%')
            then 'OK' else '*** FALHOU ***' end
union all
select 'extrato: ativo, 13 11 * * 1 (08:13 BRT segunda), tipo extrato',
       case when exists (select 1 from cron.job where jobname = 'obras-ciclo-extrato' and schedule = '13 11 * * 1'
                          and active and command like '%/api/obras/ciclo/cobrancas%' and command like '%"tipo":"extrato"%')
            then 'OK' else '*** FALHOU ***' end
union all
select 'diretoria: ativo, 3 19 * * 5 (16:03 BRT sexta), tipo diretoria',
       case when exists (select 1 from cron.job where jobname = 'obras-ciclo-diretoria' and schedule = '3 19 * * 5'
                          and active and command like '%/api/obras/ciclo/cobrancas%' and command like '%"tipo":"diretoria"%')
            then 'OK' else '*** FALHOU ***' end
union all
select 'jobs do Obras intactos (field incremental, field completa, relatório diário)',
       case when (select count(*) from cron.job where jobname in ('obras-field-incremental', 'obras-field-completa', 'obras-relatorio-diario')
                   and active) = 3 then 'OK' else '*** FALHOU ***' end
union all
select 'segredo no Vault',
       case when exists (select 1 from vault.secrets where name = 'OBRAS_CRON_SECRET') then 'OK' else '*** FALHOU ***' end;

-- DEPOIS DO PRIMEIRO DISPARO — resultado de cada envio:
-- select tipo, cliente, referencia, modo, resultado, detalhe, destinatarios_efetivos, enviado_em
--   from public.obras_ciclo_envio order by enviado_em desc limit 10;
-- select created, status_code, timed_out, error_msg, content from net._http_response order by created desc limit 5;
-- COMO DESLIGAR (os três, ou só um):
-- select cron.unschedule('obras-ciclo-resumo-gabriel');
-- select cron.unschedule('obras-ciclo-extrato');
-- select cron.unschedule('obras-ciclo-diretoria');
