-- APLICADO em 02/12/2026, com o ok do Jose no chat (spec 2026-12-02, §6.8 e pergunta 4 da §10): 18/18 OS em fecharOS,
-- R$ 3.614,40, 18 linhas de histórico de etapa (os marcos já estavam preenchidos); conferido no banco em seguida.
-- Produção: iyytcavcgukfjnjjrerx. Confirme o ref antes de rodar.
--
-- Faxina: as 18 OS SPOT da D1000 que estão em "Aprovar OS" (aprovarOS) mas já têm data de aprovação
-- vão para "Fechar OS" (fecharOS). Lista fechada, lida do banco em 02/12/2026 (só SELECT):
--   select id, os, valor, aprovacao from obras_obra
--   where modalidade='spot' and upper(btrim(cliente))='D1000' and etapa='aprovarOS' and aprovacao is not null order by os;
-- Todas valem R$ 200,80; 17 aprovadas em 14/10/2026 e 1 (3257042) em 28/10/2026.
--
-- Padrão de 10/11/2026 (docs/obras/2026-11-10-aprovadas-dpsp-fechar-os.sql): guarda de estado por OS com for update,
-- marcos anteriores (execução e relatório) só se vazios, marcos de passo futuro precisam estar vazios, histórico em
-- obras_historico. Qualquer OS fora do estado esperado aborta tudo (bloco único = transação única).
-- Não mexe em aprovação, valor nem nos campos os_aprovada / marco_os_aprov.
do $$
<<faxina>> -- rótulo: na verificação final, faxina.motivo é a variável e h.motivo a coluna
declare
  qm text := 'faxina-02-12 (Claude, a pedido do Jose Guilherme)';
  motivo text := 'Faxina 02/12: já aprovada';
  hoje date := (now() at time zone 'America/Sao_Paulo')::date; -- não current_date (UTC no banco)
  r record;
  o record;
  n int;
  esperadas constant int := 18;
begin
  for r in select * from (values
    ('b4918cbb-1a39-4cd2-ac27-e1be88360c7b'::uuid, '3065960', 200.80, date '2026-10-14'),
    ('e1a9f4ac-1693-4652-b14a-a8c1eefb4cbb'::uuid, '3072695', 200.80, date '2026-10-14'),
    ('743ec6ac-1a32-4657-a383-7cdd64a6c2bd'::uuid, '3078140', 200.80, date '2026-10-14'),
    ('5b756713-a401-457c-a1f3-ca79447e2d81'::uuid, '3078259', 200.80, date '2026-10-14'),
    ('06ec5d86-87fa-48de-943e-df9fe9614fe3'::uuid, '3078536', 200.80, date '2026-10-14'),
    ('019647fe-ee4a-45f8-9a3d-e1a1c2cc9556'::uuid, '3080881', 200.80, date '2026-10-14'),
    ('fabf6743-20b3-4704-8107-82b39de6aa3f'::uuid, '3086866', 200.80, date '2026-10-14'),
    ('c4ba1cc1-5d03-4cf1-8b0c-2bad0258a605'::uuid, '3139237', 200.80, date '2026-10-14'),
    ('c8611175-6cff-4c10-8efe-e296933555a2'::uuid, '3153379', 200.80, date '2026-10-14'),
    ('cfe310f1-2c35-4b3e-b615-2daec935df07'::uuid, '3167733', 200.80, date '2026-10-14'),
    ('2902d195-6f77-4506-957a-31deaf19d6fb'::uuid, '3168624', 200.80, date '2026-10-14'),
    ('a0a9b0df-465f-49d3-b840-5bbcc1c2e49d'::uuid, '3170144', 200.80, date '2026-10-14'),
    ('39e032dc-bdaa-411d-b3c6-7326e2eac41d'::uuid, '3173935', 200.80, date '2026-10-14'),
    ('f6ba9e39-0bda-4d34-b6d5-74eecc6a82b8'::uuid, '3190127', 200.80, date '2026-10-14'),
    ('e91e5cfc-1c2e-4688-bc01-945f0dfb8953'::uuid, '3198889', 200.80, date '2026-10-14'),
    ('cba59e85-274a-4c1f-b46a-237620ea06b4'::uuid, '3216570', 200.80, date '2026-10-14'),
    ('1349df0d-1e38-43c1-bad0-4dd8691c4322'::uuid, '3226239', 200.80, date '2026-10-14'),
    ('dbaef30b-711e-4930-a8d2-0e59ec465f61'::uuid, '3257042', 200.80, date '2026-10-28')
  ) v(id, os, valor, aprov) loop
    select * into o from obras_obra
    where id = r.id and os = r.os and modalidade = 'spot' and upper(btrim(cliente)) = 'D1000'
      and etapa = 'aprovarOS' and aprovacao is not null and aprovacao = r.aprov and valor = r.valor
    for update;
    if not found then raise exception 'estado inesperado: OS % (%)', r.os, r.id; end if;

    if o.marco_fechou_os is not null or o.marco_liberou_fat is not null or o.marco_faturou is not null then
      raise exception 'marco de passo futuro preenchido: %', r.os;
    end if;

    update obras_obra set
      etapa = 'fecharOS', etapa_por = qm, etapa_em = now(), desde_etapa = hoje, atualizacao = hoje,
      marco_exec_fim = coalesce(marco_exec_fim, hoje),
      marco_relatorio = coalesce(marco_relatorio, hoje)
    where id = o.id and etapa = 'aprovarOS';
    get diagnostics n = row_count;
    if n <> 1 then raise exception 'update não afetou exatamente 1 linha: %', r.os; end if;

    insert into obras_historico (obra_id, bloco, campo, de, para, motivo, quem)
      values (o.id, 'Esteira', 'etapa', 'Executado - pendente aprovação OS', 'Fechar OS', motivo, qm);
    if o.marco_exec_fim is null then
      insert into obras_historico (obra_id, bloco, campo, de, para, motivo, quem)
        values (o.id, 'Esteira', 'marco_exec_fim', null, to_char(hoje, 'DD/MM/YYYY'), motivo, qm);
    end if;
    if o.marco_relatorio is null then
      insert into obras_historico (obra_id, bloco, campo, de, para, motivo, quem)
        values (o.id, 'Esteira', 'marco_relatorio', null, to_char(hoje, 'DD/MM/YYYY'), motivo, qm);
    end if;
  end loop;

  -- Verificação final: as 18 estão em fecharOS com a marca da faxina, e nenhuma D1000 aprovada sobrou em aprovarOS.
  select count(*) into n from obras_obra where etapa = 'fecharOS' and etapa_por = qm
    and modalidade = 'spot' and upper(btrim(cliente)) = 'D1000';
  if n <> esperadas then raise exception 'verificação: % OS em fecharOS com a marca da faxina, esperado %', n, esperadas; end if;

  select count(*) into n from obras_obra where modalidade = 'spot' and upper(btrim(cliente)) = 'D1000'
    and etapa = 'aprovarOS' and aprovacao is not null;
  if n <> 0 then raise exception 'verificação: % OS D1000 aprovadas ainda em aprovarOS', n; end if;

  select count(*) into n from obras_historico h where h.quem = qm and h.motivo = faxina.motivo and h.campo = 'etapa';
  if n <> esperadas then raise exception 'verificação: % linhas de histórico de etapa, esperado %', n, esperadas; end if;
end $$;
