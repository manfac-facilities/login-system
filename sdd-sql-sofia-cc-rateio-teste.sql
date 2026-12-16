-- ============================================================
-- *** NÃO APLICADO / NUNCA RODOU EM PRODUÇÃO *** (escrito em 16/12/2026, branch feat/frotas-cc-rateio)
-- Sofia — rateio de equipe em vários centros de custo: TESTE DE COMPORTAMENTO
-- Rodar DEPOIS de sdd-sql-sofia-cc-rateio.sql, como postgres (SQL Editor ou
-- Management API com o PAT), projeto iyytcavcgukfjnjjrerx.
-- O bloco TERMINA EM ERRO DE PROPÓSITO: o raise final é o relatório e a
-- garantia de rollback. Resultado esperado: "RESUMO: 23/23 OK".
-- Perfis: G gestor de frotas, U usuário comum do Sofia, F papel financeiro,
-- N ninguém, e postgres (sem JWT).
-- Se uma fixture falhar por coluna NOT NULL que não está nos arquivos,
-- é deriva de schema: ajustar a fixture, nunca o teste.
-- ============================================================

begin;

do $$
declare
  uid_g constant uuid := '00000000-0000-4000-a000-0000000000c1';
  uid_u constant uuid := '00000000-0000-4000-a000-0000000000c3';
  uid_f constant uuid := '00000000-0000-4000-a000-0000000000c4';
  uid_n constant uuid := '00000000-0000-4000-a000-0000000000c7';
  mail_g constant text := '__teste_rat_gestor@manfac.com.br';
  mail_u constant text := '__teste_rat_comum@manfac.com.br';
  mail_f constant text := '__teste_rat_financeiro@manfac.com.br';
  mail_n constant text := '__teste_rat_ninguem@manfac.com.br';
  e1 uuid := gen_random_uuid();   -- 100% CC1 desde 01/08; 50/50 CCA/CCB desde 01/11
  e2 uuid := gen_random_uuid();   -- 25% x 4 desde 01/11
  e3 uuid := gen_random_uuid();   -- 33,33 / 33,33 / 33,34 desde 01/11
  lote_a uuid := gen_random_uuid();
  -- R1 -> e1, R2 -> e2, R3 -> e3, R9 sem ligação
  extrato constant jsonb := '[
    {"codigo_transacao":"__RTX1","data_uso":"2026-10-10","identificador":"__CARTAO_R1","valor":"69.99"},
    {"codigo_transacao":"__RTX2","data_uso":"2026-11-05","identificador":"__CARTAO_R1","valor":"0.03"},
    {"codigo_transacao":"__RTX3","data_uso":"2026-11-06","identificador":"__CARTAO_R1","valor":"100.01"},
    {"codigo_transacao":"__RTX4","data_uso":"2026-11-06","identificador":"__CARTAO_R9","valor":"12.34"},
    {"codigo_transacao":"__RTX5","data_uso":"2026-11-07","identificador":"__CARTAO_R2","valor":"0.03"},
    {"codigo_transacao":"__RTX6","data_uso":"2026-11-07","identificador":"__CARTAO_R2","valor":"340.01"},
    {"codigo_transacao":"__RTX7","data_uso":"2026-11-08","identificador":"__CARTAO_R3","valor":"100.00"},
    {"codigo_transacao":"__RTX8","data_uso":"2026-11-08","identificador":"__CARTAO_R3","valor":"0.01"}
  ]';
  r   text[] := '{}';
  n_ok int := 0;
  n_total int := 0;
  v_j   jsonb;
  v_int int;
  v_txt text;
  v_num numeric;

begin
  -- ---------- FIXTURES (postgres, acima da RLS) ----------
  insert into auth.users (id, email, aud, role) values
    (uid_g, mail_g, 'authenticated', 'authenticated'), (uid_u, mail_u, 'authenticated', 'authenticated'),
    (uid_f, mail_f, 'authenticated', 'authenticated'), (uid_n, mail_n, 'authenticated', 'authenticated');
  insert into public.hub_user_roles (user_email, nivel, granted_by) values
    (mail_g, 'analista', 'teste-rat'), (mail_u, 'analista', 'teste-rat'), (mail_f, 'analista', 'teste-rat');
  insert into public.hub_system_access (user_email, system_slug, has_access, granted_by) values
    (mail_g, 'sofia', true, 'teste-rat'), (mail_u, 'sofia', true, 'teste-rat');
  insert into public.sofia_gestores (user_email, granted_by) values (mail_g, 'teste-rat');
  insert into public.fin_papeis (user_email, papel) values (mail_f, 'financeiro');
  insert into public.equipes (id, codigo, ativo) values
    (e1, '__teste_rat_e1', true), (e2, '__teste_rat_e2', true), (e3, '__teste_rat_e3', true);

  -- (p1) postgres, sem JWT: a conferência do lote vale para qualquer role
  n_total := n_total + 1;
  begin
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, criado_por, lote, ordem, percentual)
    values (e1, '__CCX', 'Parcial', date '2026-11-01', 'postgres', gen_random_uuid(), 1, 40);
    r := r || '(p1) postgres grava lote de 40%: *** FALHOU *** (passou)'::text;
  exception when sqlstate 'SOF01' then n_ok := n_ok + 1; r := r || '(p1) lote de 40% recusado também para postgres: OK'::text;
  end;

  perform set_config('role', 'authenticated', true);

  -- ================= GESTOR (G) =================
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid_g, 'email', mail_g, 'role', 'authenticated')::text, true);

  -- (g1) gravação do app antigo (sem lote/ordem/percentual): uma parte, 100%
  n_total := n_total + 1;
  begin
    insert into public.sofia_extrato_ligacoes (plataforma, identificador, equipe_id, vigente_desde) values
      ('ticketlog', '__CARTAO_R1', e1, date '2026-08-01'), ('ticketlog', '__CARTAO_R2', e2, date '2026-08-01'),
      ('ticketlog', '__CARTAO_R3', e3, date '2026-08-01');
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde)
    values (e1, '__CC1', 'Obra Um', date '2026-08-01');
    select count(*) into v_int from public.sofia_equipe_centro_custo
    where equipe_id = e1 and codigo = '__CC1' and ordem = 1 and percentual = 100 and lote is not null and criado_por = mail_g;
    if v_int = 1 then n_ok := n_ok + 1; r := r || '(g1) gravação sem as colunas novas: 1 parte, 100%, lote próprio: OK'::text;
    else r := r || format('(g1) gravação antiga: *** FALHOU *** (%s)', v_int); end if;
  exception when others then r := r || ('(g1) gravação antiga: *** FALHOU *** (' || sqlerrm || ')')::text;
  end;

  -- (g2) rateio 50/50 num INSERT só
  n_total := n_total + 1;
  begin
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, lote, ordem, percentual) values
      (e1, '__CCA', 'Spot A', date '2026-11-01', lote_a, 1, 50),
      (e1, '__CCB', 'Spot B', date '2026-11-01', lote_a, 2, 50);
    select count(*) into v_int from public.sofia_equipe_centro_custo where lote = lote_a;
    if v_int = 2 then n_ok := n_ok + 1; r := r || '(g2) G grava rateio 50/50 (mesmo lote, um INSERT): OK'::text;
    else r := r || format('(g2) rateio 50/50: *** FALHOU *** (%s partes)', v_int); end if;
  exception when others then r := r || ('(g2) rateio 50/50: *** FALHOU *** (' || sqlerrm || ')')::text;
  end;

  -- (g3) lote que soma 90%: recusado, nada gravado
  n_total := n_total + 1;
  begin
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, lote, ordem, percentual) values
      (e2, '__CCA', 'Spot A', date '2026-11-01', '00000000-0000-4000-a000-00000000ee03', 1, 50),
      (e2, '__CCB', 'Spot B', date '2026-11-01', '00000000-0000-4000-a000-00000000ee03', 2, 40);
    r := r || '(g3) lote de 90%: *** FALHOU *** (passou)'::text;
  exception when sqlstate 'SOF01' then
    if sqlerrm like '%somam 90,00%%' then n_ok := n_ok + 1; r := r || '(g3) lote de 90% recusado com a soma na mensagem: OK'::text;
    else r := r || ('(g3) lote de 90%: *** FALHOU *** mensagem: ' || sqlerrm)::text; end if;
  end;

  -- (g4) lote que soma 110%: recusado
  n_total := n_total + 1;
  begin
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, lote, ordem, percentual) values
      (e2, '__CCA', 'Spot A', date '2026-11-01', '00000000-0000-4000-a000-00000000ee04', 1, 60),
      (e2, '__CCB', 'Spot B', date '2026-11-01', '00000000-0000-4000-a000-00000000ee04', 2, 50);
    r := r || '(g4) lote de 110%: *** FALHOU *** (passou)'::text;
  exception when sqlstate 'SOF01' then n_ok := n_ok + 1; r := r || '(g4) lote de 110% recusado: OK'::text;
  end;

  -- (g5) o mesmo centro de custo duas vezes no lote: recusado
  n_total := n_total + 1;
  begin
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, lote, ordem, percentual) values
      (e2, '__CCA', 'Spot A', date '2026-11-01', '00000000-0000-4000-a000-00000000ee05', 1, 50),
      (e2, '__CCA', 'Spot A', date '2026-11-01', '00000000-0000-4000-a000-00000000ee05', 2, 50);
    r := r || '(g5) CC repetido no lote: *** FALHOU *** (passou)'::text;
  exception when unique_violation then n_ok := n_ok + 1; r := r || '(g5) CC repetido no lote recusado (unique): OK'::text;
  end;

  -- (g6) lote em dois comandos: o primeiro já é recusado (não fica parte solta)
  n_total := n_total + 1;
  begin
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, lote, ordem, percentual)
    values (e2, '__CCA', 'Spot A', date '2026-11-01', '00000000-0000-4000-a000-00000000ee06', 1, 50);
    r := r || '(g6) metade do lote num comando: *** FALHOU *** (passou)'::text;
  exception when sqlstate 'SOF01' then n_ok := n_ok + 1; r := r || '(g6) metade do lote num comando recusada: OK'::text;
  end;

  -- (g7) partes de equipes ou datas diferentes no mesmo lote: recusado (2 casos)
  n_total := n_total + 1;
  v_int := 0;
  begin
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, lote, ordem, percentual) values
      (e2, '__CCA', 'Spot A', date '2026-11-01', '00000000-0000-4000-a000-00000000ee07', 1, 50),
      (e3, '__CCB', 'Spot B', date '2026-11-01', '00000000-0000-4000-a000-00000000ee07', 2, 50);
  exception when sqlstate 'SOF01' then v_int := v_int + 1;
  end;
  begin
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, lote, ordem, percentual) values
      (e2, '__CCA', 'Spot A', date '2026-11-01', '00000000-0000-4000-a000-00000000ee08', 1, 50),
      (e2, '__CCB', 'Spot B', date '2026-11-02', '00000000-0000-4000-a000-00000000ee08', 2, 50);
  exception when sqlstate 'SOF01' then v_int := v_int + 1;
  end;
  if v_int = 2 then n_ok := n_ok + 1; r := r || '(g7) lote com 2 equipes / 2 datas recusado: OK (2/2)'::text;
  else r := r || format('(g7) equipes/datas misturadas: *** FALHOU *** (%s/2 recusados)', v_int); end if;

  -- (g8) ordem com buraco (1 e 3) e percentual zero: recusados
  n_total := n_total + 1;
  v_int := 0;
  begin
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, lote, ordem, percentual) values
      (e2, '__CCA', 'Spot A', date '2026-11-01', '00000000-0000-4000-a000-00000000ee09', 1, 50),
      (e2, '__CCB', 'Spot B', date '2026-11-01', '00000000-0000-4000-a000-00000000ee09', 3, 50);
  exception when sqlstate 'SOF01' then v_int := v_int + 1;
  end;
  begin
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, lote, ordem, percentual) values
      (e2, '__CCA', 'Spot A', date '2026-11-01', '00000000-0000-4000-a000-00000000ee10', 1, 100),
      (e2, '__CCB', 'Spot B', date '2026-11-01', '00000000-0000-4000-a000-00000000ee10', 2, 0);
  exception when check_violation then v_int := v_int + 1;
  end;
  if v_int = 2 then n_ok := n_ok + 1; r := r || '(g8) ordem com buraco e percentual 0 recusados: OK (2/2)'::text;
  else r := r || format('(g8) ordem/percentual: *** FALHOU *** (%s/2 recusados)', v_int); end if;

  -- (g9) nenhuma tentativa recusada deixou linha
  n_total := n_total + 1;
  select count(*) into v_int from public.sofia_equipe_centro_custo
  where lote::text like '00000000-0000-4000-a000-00000000ee%' or codigo = '__CCX';
  if v_int = 0 then n_ok := n_ok + 1; r := r || '(g9) nada das tentativas recusadas ficou gravado: OK'::text;
  else r := r || format('(g9) sobras: *** FALHOU *** (%s linhas)', v_int); end if;

  -- rateios de e2 (25% x 4) e e3 (33,33 / 33,33 / 33,34)
  insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, lote, ordem, percentual) values
    (e2, '__CC_D1', 'D1', date '2026-11-01', '00000000-0000-4000-a000-0000000000d2', 1, 25),
    (e2, '__CC_D2', 'D2', date '2026-11-01', '00000000-0000-4000-a000-0000000000d2', 2, 25),
    (e2, '__CC_D3', 'D3', date '2026-11-01', '00000000-0000-4000-a000-0000000000d2', 3, 25),
    (e2, '__CC_D4', 'D4', date '2026-11-01', '00000000-0000-4000-a000-0000000000d2', 4, 25);
  insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, lote, ordem, percentual) values
    (e3, '__CC_T1', 'T1', date '2026-11-01', '00000000-0000-4000-a000-0000000000d3', 1, 33.33),
    (e3, '__CC_T2', 'T2', date '2026-11-01', '00000000-0000-4000-a000-0000000000d3', 2, 33.33),
    (e3, '__CC_T3', 'T3', date '2026-11-01', '00000000-0000-4000-a000-0000000000d3', 3, 33.34);

  -- (g10) envio: "sem centro de custo" conta transação, não parte (só __RTX4)
  n_total := n_total + 1;
  begin
    v_j := public.sofia_registrar_extrato('ticketlog', 'RFCV_262780_teste.xlsx', 100, extrato);
    if (v_j->>'novas')::int = 8 and (v_j->>'sem_centro_custo')::int = 1 then
      n_ok := n_ok + 1; r := r || '(g10) envio: 8 novas, 1 sem CC (rateio não infla a conta): OK'::text;
    else r := r || ('(g10) envio: *** FALHOU *** ' || v_j::text)::text; end if;
  exception when others then r := r || ('(g10) envio: *** FALHOU *** (' || sqlerrm || ')')::text;
  end;

  -- (g11) antes da vigência do rateio: uma linha, CC antigo, valor cheio
  n_total := n_total + 1;
  select string_agg(coalesce(centro_custo_codigo, '-') || '=' || valor || '|' || rateio_parte || '/' || rateio_partes || '|' || rateio_percentual, ',')
    into v_txt from public.sofia_extrato_consumo where codigo_transacao = '__RTX1';
  if v_txt = '__CC1=69.99|1/1|100.00' then n_ok := n_ok + 1; r := r || '(g11) uso antes do rateio: 1 linha, CC1, 69,99: OK'::text;
  else r := r || ('(g11) antes da vigência: *** FALHOU *** ' || coalesce(v_txt, '(nada)'))::text; end if;

  -- (g12) 50/50 de R$ 0,03 e de R$ 100,01: centavo que sobra vai para a parte 1
  n_total := n_total + 1;
  select string_agg(codigo_transacao || ':' || centro_custo_codigo || '=' || valor, ',' order by codigo_transacao, rateio_parte)
    into v_txt from public.sofia_extrato_consumo where codigo_transacao in ('__RTX2', '__RTX3');
  if v_txt = '__RTX2:__CCA=0.02,__RTX2:__CCB=0.01,__RTX3:__CCA=50.01,__RTX3:__CCB=50.00' then
    n_ok := n_ok + 1; r := r || '(g12) 50/50: 0,03 -> 0,02+0,01; 100,01 -> 50,01+50,00: OK'::text;
  else r := r || ('(g12) 50/50: *** FALHOU *** ' || coalesce(v_txt, '(nada)'))::text; end if;

  -- (g13) 25% x 4 de R$ 0,03 e de R$ 340,01
  n_total := n_total + 1;
  select string_agg(codigo_transacao || ':' || valor, ',' order by codigo_transacao, rateio_parte)
    into v_txt from public.sofia_extrato_consumo where codigo_transacao in ('__RTX5', '__RTX6');
  if v_txt = '__RTX5:0.01,__RTX5:0.01,__RTX5:0.01,__RTX5:0.00,__RTX6:85.01,__RTX6:85.00,__RTX6:85.00,__RTX6:85.00' then
    n_ok := n_ok + 1; r := r || '(g13) 25% x 4: 0,03 -> 0,01x3+0; 340,01 -> 85,01+85,00x3: OK'::text;
  else r := r || ('(g13) 25% x 4: *** FALHOU *** ' || coalesce(v_txt, '(nada)'))::text; end if;

  -- (g14) 33,33/33,33/33,34: R$ 100,00 exato; R$ 0,01 vai para a parte de maior resto (a 3ª)
  n_total := n_total + 1;
  select string_agg(codigo_transacao || ':' || valor, ',' order by codigo_transacao, rateio_parte)
    into v_txt from public.sofia_extrato_consumo where codigo_transacao in ('__RTX7', '__RTX8');
  if v_txt = '__RTX7:33.33,__RTX7:33.33,__RTX7:33.34,__RTX8:0.00,__RTX8:0.00,__RTX8:0.01' then
    n_ok := n_ok + 1; r := r || '(g14) 33,33/33,33/33,34: 100,00 exato; 0,01 na parte de maior resto: OK'::text;
  else r := r || ('(g14) terços: *** FALHOU *** ' || coalesce(v_txt, '(nada)'))::text; end if;

  -- (g15) toda transação: soma das partes = valor_transacao; partes = rateio_partes; sem equipe = 1 linha cheia
  n_total := n_total + 1;
  select count(*) into v_int from (
    select codigo_transacao from public.sofia_extrato_consumo where codigo_transacao like '\_\_RTX%'
    group by codigo_transacao having sum(valor) <> min(valor_transacao) or count(*) <> min(rateio_partes)) x;
  select string_agg(coalesce(motivo_sem_centro_custo, '-') || '=' || valor, ',') into v_txt
  from public.sofia_extrato_consumo where codigo_transacao = '__RTX4';
  if v_int = 0 and v_txt = 'sem_equipe=12.34' then
    n_ok := n_ok + 1; r := r || '(g15) soma das partes = valor em todas; sem equipe = 1 linha cheia: OK'::text;
  else r := r || format('(g15) soma por transação: *** FALHOU *** (%s divergentes; RTX4 %s)', v_int, coalesce(v_txt, '(nada)')); end if;

  -- (g16) correção na mesma data: o lote registrado por último vale (volta a 1 CC)
  n_total := n_total + 1;
  begin
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde)
    values (e1, '__CC1', 'Obra Um', date '2026-11-01');
    select string_agg(centro_custo_codigo || '=' || valor, ',') into v_txt
    from public.sofia_extrato_consumo where codigo_transacao = '__RTX3';
    if v_txt = '__CC1=100.01' then n_ok := n_ok + 1; r := r || '(g16) correção na mesma data desfaz o rateio (1 linha, CC1): OK'::text;
    else r := r || ('(g16) correção: *** FALHOU *** ' || coalesce(v_txt, '(nada)'))::text; end if;
  exception when others then r := r || ('(g16) correção: *** FALHOU *** (' || sqlerrm || ')')::text;
  end;

  -- (g17) UPDATE e DELETE em sofia_equipe_centro_custo: barrados
  n_total := n_total + 1;
  v_int := 0;
  begin update public.sofia_equipe_centro_custo set percentual = 100 where lote = lote_a;
  exception when insufficient_privilege then v_int := v_int + 1; end;
  begin delete from public.sofia_equipe_centro_custo where lote = lote_a;
  exception when insufficient_privilege then v_int := v_int + 1; end;
  if v_int = 2 then n_ok := n_ok + 1; r := r || '(g17) G altera/apaga rateio: OK (2 barrados)'::text;
  else r := r || format('(g17) só inserção: *** FALHOU *** (%s/2 barrados)', v_int); end if;

  -- ================= USUÁRIO COMUM (U) =================
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid_u, 'email', mail_u, 'role', 'authenticated')::text, true);

  -- (u1) lê a view do Frotas com as partes; não grava rateio
  n_total := n_total + 1;
  v_int := 0;
  select count(*) into v_num from public.sofia_extrato_consumo where codigo_transacao = '__RTX6';
  begin
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, criado_por) values
      (e3, '__CC_U', 'U', date '2026-12-01', mail_u);
  exception when insufficient_privilege then v_int := 1;
  end;
  if v_num = 4 and v_int = 1 then n_ok := n_ok + 1; r := r || '(u1) U lê as 4 partes e não grava rateio: OK'::text;
  else r := r || format('(u1) usuário comum: *** FALHOU *** (%s partes lidas, barrado=%s)', v_num, v_int); end if;

  -- ================= FINANCEIRO (F) =================
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid_f, 'email', mail_f, 'role', 'authenticated')::text, true);

  -- (f1) view do financeiro: uma linha por parte, soma = valor, nome do arquivo
  n_total := n_total + 1;
  select string_agg(centro_custo_codigo || '=' || valor || '|' || rateio_percentual || '|' || valor_transacao || '|' || arquivo_nome, ',' order by rateio_parte)
    into v_txt from public.sofia_extrato_consumo_financeiro where codigo_transacao = '__RTX5';
  if v_txt = '__CC_D1=0.01|25.00|0.03|RFCV_262780_teste.xlsx,__CC_D2=0.01|25.00|0.03|RFCV_262780_teste.xlsx,'
             || '__CC_D3=0.01|25.00|0.03|RFCV_262780_teste.xlsx,__CC_D4=0.00|25.00|0.03|RFCV_262780_teste.xlsx' then
    n_ok := n_ok + 1; r := r || '(f1) financeiro lê uma linha por parte (valor, %, total, arquivo): OK'::text;
  else r := r || ('(f1) financeiro: *** FALHOU *** ' || coalesce(v_txt, '(nada)'))::text; end if;

  -- (f2) financeiro: soma por centro de custo de tudo = soma das transações
  n_total := n_total + 1;
  select sum(valor) into v_num from public.sofia_extrato_consumo_financeiro where codigo_transacao like '\_\_RTX%';
  if v_num = 69.99 + 0.03 + 100.01 + 12.34 + 0.03 + 340.01 + 100.00 + 0.01 then
    n_ok := n_ok + 1; r := r || '(f2) financeiro: soma das partes = soma das transações (622,42): OK'::text;
  else r := r || format('(f2) soma geral: *** FALHOU *** (%s)', v_num); end if;

  -- (f3) financeiro não grava rateio
  n_total := n_total + 1;
  begin
    insert into public.sofia_equipe_centro_custo (equipe_id, codigo, nome, vigente_desde, criado_por) values
      (e3, '__CC_F', 'F', date '2026-12-01', mail_f);
    r := r || '(f3) financeiro grava rateio: *** FALHOU *** (passou)'::text;
  exception when insufficient_privilege then n_ok := n_ok + 1; r := r || '(f3) financeiro não grava rateio: OK'::text;
  end;

  -- ================= NINGUÉM (N) =================
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid_n, 'email', mail_n, 'role', 'authenticated')::text, true);
  n_total := n_total + 1;
  select count(*) into v_int from public.sofia_extrato_consumo_financeiro;
  if v_int = 0 then n_ok := n_ok + 1; r := r || '(n1) sem papel: 0 linhas na view do financeiro: OK'::text;
  else r := r || format('(n1) sem papel: *** FALHOU *** (%s linhas)', v_int); end if;

  perform set_config('role', 'postgres', true);

  raise exception E'TESTE rateio de centro de custo (rollback forçado — nada foi gravado)\n%\nRESUMO: %/% %',
    array_to_string(r, E'\n'), n_ok, n_total,
    case when n_ok = n_total then 'OK' else '*** FALHOU ***' end;
end;
$$;

rollback;

-- Depois, como postgres, confirmar que nada ficou (todas = 0):
--   select count(*) from public.sofia_extrato_linhas      where codigo_transacao like '\_\_RTX%';
--   select count(*) from public.sofia_equipe_centro_custo where codigo like '\_\_CC%';
--   select count(*) from public.equipes                   where codigo like '\_\_teste\_rat\_%';
--   select count(*) from auth.users                       where email like '\_\_teste\_rat\_%';
