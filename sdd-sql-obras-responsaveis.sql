-- ============================================================
-- OBRAS — Responsáveis da obra: engenheiro, coordenador e controle
-- operacional (02/12/2026).
-- Spec: docs/superpowers/specs/2026-12-02-obras-responsaveis-da-obra-design.md §6.1–6.2.
-- Plano: Task 1 (.superpowers/sdd/2026-12-02-obras-responsaveis-da-obra/).
-- Teste de comportamento: docs/obras/2026-12-02-verificacao-obras-responsaveis.sql.
-- Retrato de antes / roteiro de volta: docs/obras/2026-12-02-responsaveis-funcoes-antes.sql.
-- ============================================================
-- ESTADO: NÃO APLICADO. Rodar à mão no SQL Editor do Supabase, projeto de
-- produção iyytcavcgukfjnjjrerx, SÓ com o ok do Jose. Confirme o ref antes
-- de colar (AGENTS.md).
--
-- TERRITÓRIO DE RLS E AUTORIZAÇÃO (AGENTS.md): toda dúvida falha FECHADA.
--
-- "Responsável" = engenheiro, coordenador ou controle operacional da obra.
-- "Validador"   = engenheiro da obra ou administrador.
--
-- O QUE FAZ
--   1. obras_obra.controle_operacional_email (text null, sem check; a
--      comparação é sempre lower(trim()), como engenheiro e coordenador).
--   2. obras_responsavel_ou_admin(p_obra uuid) boolean — security definer,
--      NUNCA NULL, fechada para public/anon/authenticated:
--      obras_engenheiro_ou_admin(obra) OU e-mail do JWT = coordenador_email OU
--      = controle_operacional_email (NULL/vazio de qualquer lado nunca passa).
--   3. obras_obra_parametros_guarda: controle_operacional_email entra na guarda
--      "só admin" (INSERT, UPDATE, mensagens) e na lista de colunas do trigger
--      (sem isso um UPDATE só dessa coluna não dispararia a guarda, e a policy
--      "obras access" deixa qualquer usuário do Obras atualizar obras_obra).
--   4. Cronograma e status — obras_versao_guarda, obras_atividade_guarda,
--      obras_atividade_exec_guarda, obras_atividade_status_hist_guarda:
--      obras_engenheiro_ou_admin -> obras_responsavel_ou_admin (`is not true`).
--   5. obras_rdo_estado: rascunho -> validado continua só do engenheiro da obra
--      ou administrador; validado -> enviado passa a aceitar responsável/admin.
--   6. obras_semanal_estado e obras_relatorio_estado: a escrita (INSERT,
--      UPDATE, DELETE com JWT) aceita responsável/admin; rascunho -> validado
--      exige obras_engenheiro_ou_admin. A policy de DELETE (só rascunho) segue.
--   7. obras_envio_guarda (sem JWT continua passando): faseamento =
--      obras_pode_fasear (como antes); validador = qualquer tipo (como antes);
--      responsável não validador = ata/imediata, ou diário/semanal/mensal/
--      fase/entrega com o documento (da mesma obra) em validado/enviado, e
--      só a coluna de documento do próprio tipo preenchida (rdo_id,
--      semanal_id, relatorio_id); o resto, recusa.
--   Todos os corpos partem do retrato de produção de 02/12/2026
--   (docs/obras/2026-12-02-responsaveis-funcoes-antes.sql); só mudam as linhas
--   descritas acima. GRANTs: create or replace mantém; o revoke é repetido.
--
-- PRÉ-REQUISITO: leva6b aplicada (coordenador_email, obras_pode_fasear) e os
-- 9 triggers no lugar — a seção 0 confere.
--
-- COMO RODAR — em DOIS passos (o SQL Editor só mostra o último resultado):
--   PASSO 1  do `begin;` até o `commit;`;
--   PASSO 2  a consulta de VERIFICAÇÃO no fim (sem JWT: SQL Editor ou PAT) —
--            qualquer *** FALHOU *** = parar e não deployar.
--   Depois, o teste de comportamento (rollback, não grava nada):
--   docs/obras/2026-12-02-verificacao-obras-responsaveis.sql.
--
-- IDEMPOTENTE: add column if not exists, create or replace, drop trigger if
-- exists antes de recriar.
--
-- ARMADILHAS DO .claude/rules/sql.md: guardas com `is not true`/`is true` (sem
-- NULL aberto); cada função de trigger é de UMA tabela (nenhum campo de outra).
--
-- ROLLBACK: rodar docs/obras/2026-12-02-responsaveis-funcoes-antes.sql (volta
-- os 9 corpos e o trigger, apaga a função nova; a coluna fica). Só depois de
-- reverter o app.
-- ============================================================

begin;

-- ============================================================
-- 0. Pré-requisitos
-- ============================================================
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'obras_obra'
                    and column_name = 'coordenador_email') then
    raise exception 'Pré-requisito ausente: obras_obra.coordenador_email (sdd-sql-obras-leva6b.sql). Nada foi alterado.';
  end if;
  if to_regprocedure('public.obras_is_admin()') is null
     or to_regprocedure('public.obras_engenheiro_ou_admin(uuid)') is null
     or to_regprocedure('public.obras_pode_fasear(uuid)') is null then
    raise exception 'Pré-requisito ausente: obras_is_admin(), obras_engenheiro_ou_admin(uuid) ou obras_pode_fasear(uuid). Nada foi alterado.';
  end if;
  if (select count(*)
        from (values ('obras_obra',                  'obras_obra_parametros_guarda'),
                     ('obras_cronograma_versao',     'obras_versao_guarda'),
                     ('obras_atividade',             'obras_atividade_guarda'),
                     ('obras_atividade_exec',        'obras_atividade_exec_guarda'),
                     ('obras_atividade_status_hist', 'obras_atividade_status_hist_guarda'),
                     ('obras_rdo',                   'obras_rdo_estado'),
                     ('obras_semanal',               'obras_semanal_estado'),
                     ('obras_relatorio',             'obras_relatorio_estado'),
                     ('obras_envio',                 'obras_envio_guarda')) as e(tabela, gatilho)
        join pg_trigger t on t.tgname = e.gatilho
                         and t.tgrelid = to_regclass('public.' || e.tabela)
                         and not t.tgisinternal) <> 9 then
    raise exception 'Pré-requisito ausente: algum dos 9 triggers (obras_obra_parametros_guarda, obras_versao_guarda, obras_atividade_guarda, obras_atividade_exec_guarda, obras_atividade_status_hist_guarda, obras_rdo_estado, obras_semanal_estado, obras_relatorio_estado, obras_envio_guarda). Nada foi alterado.';
  end if;
end $$;

-- ============================================================
-- 1. obras_obra.controle_operacional_email
-- ============================================================
alter table public.obras_obra add column if not exists controle_operacional_email text;

-- ============================================================
-- 2. obras_responsavel_ou_admin — true/false, nunca NULL (falha fechada)
-- ============================================================
create or replace function public.obras_responsavel_ou_admin(p_obra uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public
as $$
  select coalesce(public.obras_engenheiro_ou_admin(p_obra), false)
      or coalesce((select nullif(lower(trim(o.coordenador_email)), '') from public.obras_obra o where o.id = p_obra)
                  = nullif(lower(trim(auth.jwt() ->> 'email')), ''), false)
      or coalesce((select nullif(lower(trim(o.controle_operacional_email)), '') from public.obras_obra o where o.id = p_obra)
                  = nullif(lower(trim(auth.jwt() ->> 'email')), ''), false);
$$;
revoke execute on function public.obras_responsavel_ou_admin(uuid) from public, anon, authenticated;

-- ============================================================
-- 3. obras_obra_parametros_guarda: + controle_operacional_email (só admin)
-- ============================================================
-- Corpo de produção (retrato de 02/12/2026) + controle_operacional_email no
-- INSERT, no UPDATE e nas mensagens.
create or replace function public.obras_obra_parametros_guarda() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
  v_checar_pai boolean;
  v_pai_modalidade text;
  v_pai_pai uuid;
begin
  -- INSERT com JWT de usuário comum: nasce como SPOT, sem os parâmetros.
  if tg_op = 'INSERT' then
    if v_email is not null
       and (new.engenheiro_email is not null
            or new.coordenador_email is not null
            or new.controle_operacional_email is not null
            or new.data_base is not null
            or new.atividade_trava is not null
            or new.peso_avanco is not null
            or new.obra_pai_id is not null
            or new.modalidade is distinct from 'spot')
       and public.obras_is_admin() is not true then
      raise exception 'OBRAS_PARAMETROS: só administrador cria obra com modalidade, data base, engenheiro, coordenador, controle operacional, atividade-trava, critério de peso ou obra mãe'
        using errcode = '42501';
    end if;
    v_checar_pai := new.obra_pai_id is not null;
  else
    if v_email is not null
       and (new.modalidade is distinct from old.modalidade
            or new.data_base is distinct from old.data_base
            or new.engenheiro_email is distinct from old.engenheiro_email
            or new.coordenador_email is distinct from old.coordenador_email
            or new.controle_operacional_email is distinct from old.controle_operacional_email
            or new.atividade_trava is distinct from old.atividade_trava
            or new.peso_avanco is distinct from old.peso_avanco
            or new.obra_pai_id is distinct from old.obra_pai_id)
       and public.obras_is_admin() is not true then
      raise exception 'OBRAS_PARAMETROS: só administrador altera modalidade, data base, engenheiro, coordenador, controle operacional, atividade-trava, critério de peso e obra mãe'
        using errcode = '42501';
    end if;
    v_checar_pai := new.obra_pai_id is distinct from old.obra_pai_id
                    or new.modalidade is distinct from old.modalidade;
  end if;

  -- Estrutura mãe/filha: vale com ou sem JWT (inclusive service role).
  if v_checar_pai then
    if new.obra_pai_id is not null then
      if new.obra_pai_id = new.id then
        raise exception 'OBRAS_OBRA_PAI: a obra não pode ser aditivo de si mesma' using errcode = '23514';
      end if;
      if new.modalidade is distinct from 'obra' then
        raise exception 'OBRAS_OBRA_PAI: só obra da modalidade OBRA pode ser aditivo' using errcode = '23514';
      end if;
      -- Trava a mãe: duas gravações simultâneas não montam dois níveis.
      select o.modalidade, o.obra_pai_id into v_pai_modalidade, v_pai_pai
        from public.obras_obra o where o.id = new.obra_pai_id
        for update;
      if not found then
        raise exception 'OBRAS_OBRA_PAI: a obra mãe não existe' using errcode = '23503';
      end if;
      if v_pai_modalidade is distinct from 'obra' then
        raise exception 'OBRAS_OBRA_PAI: a obra mãe tem de ser da modalidade OBRA' using errcode = '23514';
      end if;
      if v_pai_pai is not null then
        raise exception 'OBRAS_OBRA_PAI: a obra mãe já é aditivo de outra (um nível só)' using errcode = '23514';
      end if;
    end if;
    if tg_op = 'UPDATE' then
      if exists (select 1 from public.obras_obra f where f.obra_pai_id = new.id) then
        if new.obra_pai_id is not null then
          raise exception 'OBRAS_OBRA_PAI: esta obra tem aditivos e não pode virar aditivo (um nível só)' using errcode = '23514';
        end if;
        if new.modalidade is distinct from 'obra' then
          raise exception 'OBRAS_OBRA_PAI: esta obra tem aditivos e não pode deixar de ser OBRA' using errcode = '23514';
        end if;
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.obras_obra_parametros_guarda() from public, anon, authenticated;

-- A lista de colunas do trigger ganha controle_operacional_email (o resto
-- igual ao de produção).
drop trigger if exists obras_obra_parametros_guarda on public.obras_obra;
create trigger obras_obra_parametros_guarda
  before insert or update of modalidade, data_base, engenheiro_email, coordenador_email,
                             controle_operacional_email, atividade_trava, peso_avanco, obra_pai_id
  on public.obras_obra
  for each row execute function public.obras_obra_parametros_guarda();

-- ============================================================
-- 4. Cronograma e status: responsável ou admin
-- ============================================================
-- Corpo de produção (retrato de 02/12/2026); só a função de autorização e as
-- mensagens mudam.
create or replace function public.obras_versao_guarda() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
  v_prox  int;
begin
  if v_email is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if public.obras_responsavel_ou_admin(old.obra_id) is not true then
      raise exception 'OBRAS_CRONOGRAMA: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o cronograma'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if public.obras_responsavel_ou_admin(new.obra_id) is not true
     or (tg_op = 'UPDATE' and public.obras_responsavel_ou_admin(old.obra_id) is not true) then
    raise exception 'OBRAS_CRONOGRAMA: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o cronograma'
      using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if new.salva_em is not null then
      raise exception 'OBRAS_VERSAO: versão nova nasce como rascunho (salva_em vazio)'
        using errcode = 'P0001';
    end if;
    select coalesce(max(v.numero), 0) + 1 into v_prox
      from public.obras_cronograma_versao v where v.obra_id = new.obra_id;
    if new.numero is distinct from v_prox then
      raise exception 'OBRAS_VERSAO: a versão nova desta obra tem de ser a v%', v_prox
        using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- UPDATE: salvar (salva_em vazio -> preenchido).
  if old.salva_em is null and new.salva_em is not null then
    if not exists (select 1 from public.obras_atividade a where a.versao_id = new.id) then
      raise exception 'OBRAS_VERSAO: versão sem atividades não pode ser salva'
        using errcode = 'P0001';
    end if;
    if new.numero = 1
       and (select o.data_base from public.obras_obra o where o.id = new.obra_id) is null then
      raise exception 'OBRAS_VERSAO: defina a data-base da obra antes de salvar a base'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.obras_versao_guarda() from public, anon, authenticated;

create or replace function public.obras_atividade_guarda() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if nullif(lower(trim(auth.jwt() ->> 'email')), '') is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if public.obras_responsavel_ou_admin(old.obra_id) is not true then
      raise exception 'OBRAS_CRONOGRAMA: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o cronograma'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if public.obras_responsavel_ou_admin(new.obra_id) is not true
     or (tg_op = 'UPDATE' and public.obras_responsavel_ou_admin(old.obra_id) is not true) then
    raise exception 'OBRAS_CRONOGRAMA: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o cronograma'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.obras_atividade_guarda() from public, anon, authenticated;

create or replace function public.obras_atividade_exec_guarda() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if nullif(lower(trim(auth.jwt() ->> 'email')), '') is null then
    return new;
  end if;
  if public.obras_responsavel_ou_admin(new.obra_id) is not true
     or (tg_op = 'UPDATE' and public.obras_responsavel_ou_admin(old.obra_id) is not true) then
    raise exception 'OBRAS_EXECUCAO: só o engenheiro, o coordenador, o controle operacional da obra ou administrador atualiza a execução'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.obras_atividade_exec_guarda() from public, anon, authenticated;

create or replace function public.obras_atividade_status_hist_guarda() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
begin
  if v_email is null then
    return new;
  end if;
  if public.obras_responsavel_ou_admin(new.obra_id) is not true then
    raise exception 'OBRAS_HISTORICO: só o engenheiro, o coordenador, o controle operacional da obra ou administrador registra o histórico de status'
      using errcode = '42501';
  end if;
  new.registrado_por := v_email;
  return new;
end;
$$;
revoke execute on function public.obras_atividade_status_hist_guarda() from public, anon, authenticated;

-- ============================================================
-- 5. Diário — obras_rdo_estado: validar = validador; enviar = responsável
-- ============================================================
-- Corpo de produção (retrato de 02/12/2026); só o bloco "toda mudança de
-- estado" vira uma checagem por transição.
create or replace function public.obras_rdo_estado() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
  v_eng   text;
begin
  if tg_op = 'INSERT' then
    if v_email is not null and (new.estado is distinct from 'rascunho'
        or new.validado_por is not null or new.validado_em is not null) then
      raise exception 'OBRAS_RDO_ESTADO: RDO novo nasce como rascunho' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if new.obra_id is distinct from old.obra_id or new.data is distinct from old.data then
    raise exception 'OBRAS_RDO_ESTADO: obra_id e data do RDO são imutáveis' using errcode = 'P0001';
  end if;

  if new.estado is distinct from old.estado
     and not ((old.estado = 'rascunho' and new.estado = 'validado')
           or (old.estado = 'validado' and new.estado = 'enviado')) then
    raise exception 'OBRAS_RDO_ESTADO: transição % -> % não permitida', old.estado, new.estado
      using errcode = 'P0001';
  end if;

  -- Mudança de estado numa sessão de usuário (as duas únicas transições que
  -- passam acima): validar (rascunho -> validado) é do engenheiro da obra ou
  -- de administrador; enviar (validado -> enviado) é de qualquer responsável
  -- da obra (engenheiro, coordenador, controle operacional) ou administrador.
  if v_email is not null and old.estado = 'rascunho' and new.estado = 'validado' then
    select o.engenheiro_email into v_eng from public.obras_obra o where o.id = new.obra_id;
    if (public.obras_is_admin()
        or (v_eng is not null and v_email = lower(trim(v_eng)))) is not true then
      raise exception 'OBRAS_RDO_ESTADO: só o engenheiro da obra ou administrador valida o RDO'
        using errcode = '42501';
    end if;
  end if;
  if v_email is not null and old.estado = 'validado' and new.estado = 'enviado' then
    if public.obras_responsavel_ou_admin(new.obra_id) is not true then
      raise exception 'OBRAS_RDO_ESTADO: só os responsáveis da obra ou administrador marcam o RDO como enviado'
        using errcode = '42501';
    end if;
  end if;

  if old.estado is distinct from 'rascunho' then
    if row(new.id, new.obra_id, new.data, new.sem_execucao, new.motivo_sem_execucao,
           new.efetivo, new.equipe_texto, new.clima, new.clima_manha, new.clima_tarde,
           new.programacao_amanha, new.sem_impedimento, new.registrado_por, new.validado_por, new.validado_em)
       is distinct from
       row(old.id, old.obra_id, old.data, old.sem_execucao, old.motivo_sem_execucao,
           old.efetivo, old.equipe_texto, old.clima, old.clima_manha, old.clima_tarde,
           old.programacao_amanha, old.sem_impedimento, old.registrado_por, old.validado_por, old.validado_em) then
      raise exception 'OBRAS_RDO_ESTADO: RDO % não pode ter o conteúdo alterado', old.estado
        using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- old.estado = 'rascunho'
  if new.estado = 'validado' then
    if v_email is not null then
      new.validado_por := v_email;
    end if;
    new.validado_em := now();
  elsif new.validado_por is distinct from old.validado_por
     or new.validado_em is distinct from old.validado_em then
    raise exception 'OBRAS_RDO_ESTADO: validado_por/validado_em só mudam na validação'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.obras_rdo_estado() from public, anon, authenticated;

-- ============================================================
-- 6. Semanal e relatórios de período: escrita = responsável;
--    validar = validador
-- ============================================================
-- Corpos de produção (retrato de 02/12/2026); as três checagens de escrita
-- passam a obras_responsavel_ou_admin e entra a checagem da validação antes
-- do bloco "old.estado = 'rascunho'".
create or replace function public.obras_semanal_estado() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
begin
  if tg_op = 'DELETE' then
    -- Com JWT só responsável/admin (cascata da obra apagada passa). Só rascunho: policy.
    if v_email is not null
       and exists (select 1 from public.obras_obra o where o.id = old.obra_id)
       and public.obras_responsavel_ou_admin(old.obra_id) is not true then
      raise exception 'OBRAS_SEMANAL: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o relatório semanal'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if v_email is not null
     and (public.obras_responsavel_ou_admin(new.obra_id) is not true
          or (tg_op = 'UPDATE' and public.obras_responsavel_ou_admin(old.obra_id) is not true)) then
    raise exception 'OBRAS_SEMANAL: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o relatório semanal'
      using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if v_email is not null and (new.estado is distinct from 'rascunho'
        or new.validado_por is not null or new.validado_em is not null) then
      raise exception 'OBRAS_SEMANAL: relatório novo nasce como rascunho' using errcode = 'P0001';
    end if;
    -- Estrutural (vale sem JWT): conteúdo congelado só existe fora do rascunho, e lá é obrigatório.
    if (new.estado = 'rascunho') is distinct from (new.conteudo is null) then
      raise exception 'OBRAS_SEMANAL: conteudo é nulo em rascunho e obrigatório quando validado'
        using errcode = 'P0001';
    end if;
    return new;
  end if;

  if new.obra_id is distinct from old.obra_id or new.semana_inicio is distinct from old.semana_inicio then
    raise exception 'OBRAS_SEMANAL: obra_id e semana_inicio são imutáveis' using errcode = 'P0001';
  end if;

  if new.estado is distinct from old.estado
     and not ((old.estado = 'rascunho' and new.estado = 'validado')
           or (old.estado = 'validado' and new.estado = 'enviado')) then
    raise exception 'OBRAS_SEMANAL: transição % -> % não permitida', old.estado, new.estado
      using errcode = 'P0001';
  end if;

  if old.estado is distinct from 'rascunho' then
    if row(new.id, new.obra_id, new.semana_inicio, new.observacoes, new.conteudo, new.validado_por, new.validado_em)
       is distinct from
       row(old.id, old.obra_id, old.semana_inicio, old.observacoes, old.conteudo, old.validado_por, old.validado_em) then
      raise exception 'OBRAS_SEMANAL: relatório % não pode ter o conteúdo alterado', old.estado
        using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- Validar (rascunho -> validado), numa sessão de usuário, é só do engenheiro
  -- da obra ou de administrador; os demais responsáveis preparam e enviam.
  if v_email is not null and old.estado = 'rascunho' and new.estado = 'validado'
     and public.obras_engenheiro_ou_admin(new.obra_id) is not true then
    raise exception 'OBRAS_SEMANAL: só o engenheiro da obra ou administrador valida o relatório semanal'
      using errcode = '42501';
  end if;

  -- old.estado = 'rascunho'
  if new.estado = 'validado' then
    if new.conteudo is null or jsonb_typeof(new.conteudo) is distinct from 'object' then
      raise exception 'OBRAS_SEMANAL: validar exige o conteudo congelado (objeto json)'
        using errcode = 'P0001';
    end if;
    if v_email is not null then
      new.validado_por := v_email;
    end if;
    new.validado_em := now();
  elsif new.validado_por is distinct from old.validado_por
     or new.validado_em is distinct from old.validado_em then
    raise exception 'OBRAS_SEMANAL: validado_por/validado_em só mudam na validação'
      using errcode = 'P0001';
  elsif new.conteudo is not null then
    raise exception 'OBRAS_SEMANAL: conteudo é nulo em rascunho e obrigatório quando validado'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.obras_semanal_estado() from public, anon, authenticated;

create or replace function public.obras_relatorio_estado() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
begin
  if tg_op = 'DELETE' then
    -- Com JWT só responsável/admin (cascata da obra apagada passa). Só rascunho: policy.
    if v_email is not null
       and exists (select 1 from public.obras_obra o where o.id = old.obra_id)
       and public.obras_responsavel_ou_admin(old.obra_id) is not true then
      raise exception 'OBRAS_RELATORIO: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o relatório'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if v_email is not null
     and (public.obras_responsavel_ou_admin(new.obra_id) is not true
          or (tg_op = 'UPDATE' and public.obras_responsavel_ou_admin(old.obra_id) is not true)) then
    raise exception 'OBRAS_RELATORIO: só o engenheiro, o coordenador, o controle operacional da obra ou administrador altera o relatório'
      using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if v_email is not null and (new.estado is distinct from 'rascunho'
        or new.validado_por is not null or new.validado_em is not null) then
      raise exception 'OBRAS_RELATORIO: relatório novo nasce como rascunho' using errcode = 'P0001';
    end if;
    -- Estrutural (vale sem JWT): conteúdo congelado só existe fora do rascunho, e lá é obrigatório.
    if (new.estado = 'rascunho') is distinct from (new.conteudo is null) then
      raise exception 'OBRAS_RELATORIO: conteudo é nulo em rascunho e obrigatório quando validado'
        using errcode = 'P0001';
    end if;
    return new;
  end if;

  if new.obra_id is distinct from old.obra_id or new.tipo is distinct from old.tipo
     or new.referencia is distinct from old.referencia then
    raise exception 'OBRAS_RELATORIO: obra_id, tipo e referencia são imutáveis' using errcode = 'P0001';
  end if;

  if new.estado is distinct from old.estado
     and not ((old.estado = 'rascunho' and new.estado = 'validado')
           or (old.estado = 'validado' and new.estado = 'enviado')) then
    raise exception 'OBRAS_RELATORIO: transição % -> % não permitida', old.estado, new.estado
      using errcode = 'P0001';
  end if;

  if old.estado is distinct from 'rascunho' then
    if row(new.id, new.obra_id, new.tipo, new.referencia, new.periodo_inicio, new.periodo_fim,
           new.observacoes, new.highlights, new.conteudo, new.validado_por, new.validado_em)
       is distinct from
       row(old.id, old.obra_id, old.tipo, old.referencia, old.periodo_inicio, old.periodo_fim,
           old.observacoes, old.highlights, old.conteudo, old.validado_por, old.validado_em) then
      raise exception 'OBRAS_RELATORIO: relatório % não pode ter o conteúdo alterado', old.estado
        using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- Validar (rascunho -> validado), numa sessão de usuário, é só do engenheiro
  -- da obra ou de administrador; os demais responsáveis preparam e enviam.
  if v_email is not null and old.estado = 'rascunho' and new.estado = 'validado'
     and public.obras_engenheiro_ou_admin(new.obra_id) is not true then
    raise exception 'OBRAS_RELATORIO: só o engenheiro da obra ou administrador valida o relatório'
      using errcode = '42501';
  end if;

  -- old.estado = 'rascunho'
  if new.estado = 'validado' then
    if new.conteudo is null or jsonb_typeof(new.conteudo) is distinct from 'object' then
      raise exception 'OBRAS_RELATORIO: validar exige o conteudo congelado (objeto json)'
        using errcode = 'P0001';
    end if;
    if v_email is not null then
      new.validado_por := v_email;
    end if;
    new.validado_em := now();
  elsif new.validado_por is distinct from old.validado_por
     or new.validado_em is distinct from old.validado_em then
    raise exception 'OBRAS_RELATORIO: validado_por/validado_em só mudam na validação'
      using errcode = 'P0001';
  elsif new.conteudo is not null then
    raise exception 'OBRAS_RELATORIO: conteudo é nulo em rascunho e obrigatório quando validado'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.obras_relatorio_estado() from public, anon, authenticated;

-- ============================================================
-- 7. Envio — obras_envio_guarda
-- ============================================================
-- Corpo de produção (retrato de 02/12/2026): sem JWT e faseamento iguais;
-- validador passa como antes; responsável não validador só envia ata,
-- comunicação imediata ou documento já validado da mesma obra.
create or replace function public.obras_envio_guarda() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_estado text;
begin
  if nullif(lower(trim(auth.jwt() ->> 'email')), '') is null then
    return new;
  end if;
  if new.tipo = 'faseamento' then
    if public.obras_pode_fasear(new.obra_id) is not true then
      raise exception 'OBRAS_ENVIO: só o engenheiro da obra, o coordenador ou administrador registra envio do faseamento'
        using errcode = '42501';
    end if;
    return new;
  end if;
  -- Validador (engenheiro da obra ou administrador): qualquer tipo, como antes.
  if public.obras_engenheiro_ou_admin(new.obra_id) is true then
    return new;
  end if;
  if public.obras_responsavel_ou_admin(new.obra_id) is not true then
    raise exception 'OBRAS_ENVIO: só os responsáveis da obra ou administrador registram envio'
      using errcode = '42501';
  end if;
  -- Responsável que não valida: só a coluna de documento do próprio tipo pode
  -- vir preenchida (diario: rdo_id; semanal: semanal_id; mensal/fase/entrega:
  -- relatorio_id; ata/imediata e tipo nulo: nenhuma das três). As leituras de
  -- "quem já recebeu" filtram só pelo id do documento; sem isto um envio de
  -- outro tipo apontando o documento suprimiria o envio de verdade.
  -- registro_id segue livre; fase_revisao_id já é amarrado ao faseamento.
  if (new.rdo_id is not null and new.tipo is distinct from 'diario')
     or (new.semanal_id is not null and new.tipo is distinct from 'semanal')
     or (new.relatorio_id is not null and (new.tipo in ('mensal', 'fase', 'entrega')) is not true) then
    raise exception 'OBRAS_ENVIO: o envio dos demais responsáveis só aponta o documento do próprio tipo'
      using errcode = '42501';
  end if;
  -- Responsável que não valida (coordenador, controle operacional): ata e
  -- comunicação imediata direto; diário, semanal e relatórios de período só
  -- com o documento da mesma obra já validado (ou enviado). Tipo nulo ou
  -- documento ausente (v_estado NULL) e documento em rascunho: recusa.
  if new.tipo in ('ata', 'imediata') then
    return new;
  end if;
  if new.tipo = 'diario' then
    select r.estado into v_estado from public.obras_rdo r
     where r.id = new.rdo_id and r.obra_id = new.obra_id;
  elsif new.tipo = 'semanal' then
    select s.estado into v_estado from public.obras_semanal s
     where s.id = new.semanal_id and s.obra_id = new.obra_id;
  elsif new.tipo in ('mensal', 'fase', 'entrega') then
    select r.estado into v_estado from public.obras_relatorio r
     where r.id = new.relatorio_id and r.obra_id = new.obra_id;
  end if;
  if v_estado is null or v_estado not in ('validado', 'enviado') then
    raise exception 'OBRAS_ENVIO: só documento validado pelo engenheiro pode ser enviado pelos demais responsáveis'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.obras_envio_guarda() from public, anon, authenticated;

commit;

-- ============================================================
-- VERIFICAÇÃO (rodar depois do commit, SEM JWT — SQL Editor ou PAT;
-- qualquer FALHOU = parar e não deployar)
-- ============================================================
select n, verificacao, esperado, encontrado,
       case when encontrado is not distinct from esperado then 'OK' else '*** FALHOU ***' end as resultado
from (values
  (1, 'obras_obra.controle_operacional_email existe (text, nullable)', 'text|YES',
      (select data_type || '|' || is_nullable from information_schema.columns
        where table_schema = 'public' and table_name = 'obras_obra' and column_name = 'controle_operacional_email')),
  (2, 'obras_responsavel_ou_admin(uuid) existe e é security definer', 'true',
      (select prosecdef::text from pg_proc where oid = to_regprocedure('public.obras_responsavel_ou_admin(uuid)'))),
  (3, 'obras_responsavel_ou_admin: sem EXECUTE para anon e authenticated', 'false|false',
      (select has_function_privilege('anon', p.oid, 'EXECUTE')::text || '|'
              || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
         from pg_proc p where p.oid = to_regprocedure('public.obras_responsavel_ou_admin(uuid)'))),
  (4, 'obras_responsavel_ou_admin sem JWT devolve false, não NULL (uma obra qualquer | uuid inexistente)', 'false|false',
      (select coalesce(public.obras_responsavel_ou_admin((select o.id from public.obras_obra o order by o.id limit 1))::text, 'NULL')
              || '|' || coalesce(public.obras_responsavel_ou_admin('00000000-0000-0000-0000-000000000000')::text, 'NULL'))),
  (5, '4 guardas do cronograma: chamam obras_responsavel_ou_admin (4) e não mais obras_engenheiro_ou_admin (0)', '4|0',
      (select count(*) filter (where d like '%obras_responsavel_ou_admin(new.obra_id) is not true%')::text || '|'
              || count(*) filter (where d like '%obras_engenheiro_ou_admin%')::text
         from (select pg_get_functiondef(p.oid) as d from pg_proc p
                where p.oid in (to_regprocedure('public.obras_versao_guarda()'),
                                to_regprocedure('public.obras_atividade_guarda()'),
                                to_regprocedure('public.obras_atividade_exec_guarda()'),
                                to_regprocedure('public.obras_atividade_status_hist_guarda()'))) x)),
  (6, 'obras_rdo_estado: enviar com obras_responsavel_ou_admin; validar segue engenheiro_email ou obras_is_admin', 'true|true',
      (select (d like '%obras_responsavel_ou_admin(new.obra_id) is not true%')::text || '|'
              || (d like '%v_email = lower(trim(v_eng))%' and d like '%obras_is_admin()%'
                  and d like '%valida o RDO%')::text
         from (select pg_get_functiondef(to_regprocedure('public.obras_rdo_estado()')) as d) x)),
  (7, 'obras_semanal_estado: escrita com obras_responsavel_ou_admin; validação com obras_engenheiro_ou_admin; sem engenheiro na escrita', 'true|true|true',
      (select (d like '%obras_responsavel_ou_admin(new.obra_id) is not true%'
               and d like '%obras_responsavel_ou_admin(old.obra_id) is not true%')::text || '|'
              || (d like '%obras_engenheiro_ou_admin(new.obra_id) is not true%' and d like '%valida o relatório semanal%')::text || '|'
              || (d not like '%obras_engenheiro_ou_admin(old.obra_id)%')::text
         from (select pg_get_functiondef(to_regprocedure('public.obras_semanal_estado()')) as d) x)),
  (8, 'obras_relatorio_estado: escrita com obras_responsavel_ou_admin; validação com obras_engenheiro_ou_admin; sem engenheiro na escrita', 'true|true|true',
      (select (d like '%obras_responsavel_ou_admin(new.obra_id) is not true%'
               and d like '%obras_responsavel_ou_admin(old.obra_id) is not true%')::text || '|'
              || (d like '%obras_engenheiro_ou_admin(new.obra_id) is not true%' and d like '%administrador valida o relatório%')::text || '|'
              || (d not like '%obras_engenheiro_ou_admin(old.obra_id)%')::text
         from (select pg_get_functiondef(to_regprocedure('public.obras_relatorio_estado()')) as d) x)),
  (9, 'obras_envio_guarda: faseamento = obras_pode_fasear; validador = obras_engenheiro_ou_admin; demais = obras_responsavel_ou_admin + só o documento do tipo + documento validado', 'true',
      (select (d like '%obras_pode_fasear(new.obra_id) is not true%'
               and d like '%obras_engenheiro_ou_admin(new.obra_id) is true%'
               and d like '%obras_responsavel_ou_admin(new.obra_id) is not true%'
               and d like '%só aponta o documento do próprio tipo%'
               and d like '%v_estado not in (''validado'', ''enviado'')%')::text
         from (select pg_get_functiondef(to_regprocedure('public.obras_envio_guarda()')) as d) x)),
  (10, 'obras_obra_parametros_guarda cobre controle_operacional_email (função nos 2 ramos | lista do trigger)', 'true|true',
      (select (d like '%new.controle_operacional_email is not null%'
               and d like '%new.controle_operacional_email is distinct from old.controle_operacional_email%'
               and d like '%new.coordenador_email is distinct from old.coordenador_email%')::text
         from (select pg_get_functiondef(to_regprocedure('public.obras_obra_parametros_guarda()')) as d) x)
      || '|' ||
      (select (pg_get_triggerdef(t.oid) like '%controle_operacional_email%'
               and pg_get_triggerdef(t.oid) like '%coordenador_email%'
               and pg_get_triggerdef(t.oid) like '%obra_pai_id%')::text
         from pg_trigger t where t.tgname = 'obras_obra_parametros_guarda' and t.tgrelid = 'public.obras_obra'::regclass)),
  (11, 'os 9 triggers ligados', '9',
      (select count(*)::text from pg_trigger t
        where not t.tgisinternal and t.tgenabled = 'O'
          and t.tgname in ('obras_obra_parametros_guarda','obras_versao_guarda','obras_atividade_guarda',
                           'obras_atividade_exec_guarda','obras_atividade_status_hist_guarda','obras_rdo_estado',
                           'obras_semanal_estado','obras_relatorio_estado','obras_envio_guarda'))),
  (12, 'as 9 funções de trigger: definer como antes (8; parametros_guarda é invoker) e fechadas para anon/authenticated', '8|false',
      (select count(*) filter (where p.prosecdef)::text || '|'
              || bool_or(has_function_privilege('anon', p.oid, 'EXECUTE')
                         or has_function_privilege('authenticated', p.oid, 'EXECUTE'))::text
         from pg_proc p where p.pronamespace = 'public'::regnamespace
          and p.proname in ('obras_obra_parametros_guarda','obras_versao_guarda','obras_atividade_guarda',
                            'obras_atividade_exec_guarda','obras_atividade_status_hist_guarda','obras_rdo_estado',
                            'obras_semanal_estado','obras_relatorio_estado','obras_envio_guarda')))
) as t(n, verificacao, esperado, encontrado)
order by n;
