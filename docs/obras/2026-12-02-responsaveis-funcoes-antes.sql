-- ============================================================
-- OBRAS — Responsáveis da obra: RETRATO DAS FUNÇÕES ANTES DA MIGRATION.
-- Estado em 02/12/2026, antes de sdd-sql-obras-responsaveis.sql; rodar
-- este arquivo desfaz as travas (a coluna fica).
--
-- Fonte: pg_get_functiondef / pg_get_triggerdef no projeto de produção
-- iyytcavcgukfjnjjrerx, por consulta só de leitura em 02/12/2026. Os corpos
-- vivos têm fim de linha CRLF; aqui estão com LF (mesmo texto, conferido por
-- md5 de replace(pg_get_functiondef(oid), E'\r', '') contra cada bloco).
-- sdd-sql-obras-responsaveis.sql parte DESTES corpos, não dos arquivos antigos
-- do repositório (várias funções foram redefinidas depois deles).
--
-- O QUE ESTE ARQUIVO DESFAZ (roteiro de volta; reverter o app ANTES):
--   - os 9 corpos de função voltam ao estado acima (create or replace mantém
--     os GRANTs: todas seguem fechadas para public/anon/authenticated);
--   - o trigger obras_obra_parametros_guarda volta à lista de colunas antiga
--     (sem controle_operacional_email);
--   - a função obras_responsavel_ou_admin(uuid) é apagada (depois dos corpos,
--     que deixam de chamá-la).
-- O QUE FICA: a coluna obras_obra.controle_operacional_email e o que estiver
-- gravado nela (sem trava nenhuma depois disto: ninguém mais a lê no banco).
-- Para apagar também a coluna, depois de reverter o app:
--   alter table public.obras_obra drop column if exists controle_operacional_email;
-- ============================================================

begin;

-- 1. obras_obra_parametros_guarda (security invoker; trigger obras_obra_parametros_guarda)
CREATE OR REPLACE FUNCTION public.obras_obra_parametros_guarda()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
            or new.data_base is not null
            or new.atividade_trava is not null
            or new.peso_avanco is not null
            or new.obra_pai_id is not null
            or new.modalidade is distinct from 'spot')
       and public.obras_is_admin() is not true then
      raise exception 'OBRAS_PARAMETROS: só administrador cria obra com modalidade, data base, engenheiro, coordenador, atividade-trava, critério de peso ou obra mãe'
        using errcode = '42501';
    end if;
    v_checar_pai := new.obra_pai_id is not null;
  else
    if v_email is not null
       and (new.modalidade is distinct from old.modalidade
            or new.data_base is distinct from old.data_base
            or new.engenheiro_email is distinct from old.engenheiro_email
            or new.coordenador_email is distinct from old.coordenador_email
            or new.atividade_trava is distinct from old.atividade_trava
            or new.peso_avanco is distinct from old.peso_avanco
            or new.obra_pai_id is distinct from old.obra_pai_id)
       and public.obras_is_admin() is not true then
      raise exception 'OBRAS_PARAMETROS: só administrador altera modalidade, data base, engenheiro, coordenador, atividade-trava, critério de peso e obra mãe'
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
$function$
;

-- Trigger como estava (pg_get_triggerdef; só o schema da função explicitado).
drop trigger if exists obras_obra_parametros_guarda on public.obras_obra;
CREATE TRIGGER obras_obra_parametros_guarda BEFORE INSERT OR UPDATE OF modalidade, data_base, engenheiro_email, coordenador_email, atividade_trava, peso_avanco, obra_pai_id ON public.obras_obra FOR EACH ROW EXECUTE FUNCTION public.obras_obra_parametros_guarda();

-- 2. obras_versao_guarda (trigger em obras_cronograma_versao)
CREATE OR REPLACE FUNCTION public.obras_versao_guarda()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
  v_prox  int;
begin
  if v_email is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if public.obras_engenheiro_ou_admin(old.obra_id) is not true then
      raise exception 'OBRAS_CRONOGRAMA: só o engenheiro da obra ou administrador altera o cronograma'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if public.obras_engenheiro_ou_admin(new.obra_id) is not true
     or (tg_op = 'UPDATE' and public.obras_engenheiro_ou_admin(old.obra_id) is not true) then
    raise exception 'OBRAS_CRONOGRAMA: só o engenheiro da obra ou administrador altera o cronograma'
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
$function$
;

-- 3. obras_atividade_guarda (trigger em obras_atividade)
CREATE OR REPLACE FUNCTION public.obras_atividade_guarda()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  if nullif(lower(trim(auth.jwt() ->> 'email')), '') is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if public.obras_engenheiro_ou_admin(old.obra_id) is not true then
      raise exception 'OBRAS_CRONOGRAMA: só o engenheiro da obra ou administrador altera o cronograma'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if public.obras_engenheiro_ou_admin(new.obra_id) is not true
     or (tg_op = 'UPDATE' and public.obras_engenheiro_ou_admin(old.obra_id) is not true) then
    raise exception 'OBRAS_CRONOGRAMA: só o engenheiro da obra ou administrador altera o cronograma'
      using errcode = '42501';
  end if;
  return new;
end;
$function$
;

-- 4. obras_atividade_exec_guarda (trigger em obras_atividade_exec)
CREATE OR REPLACE FUNCTION public.obras_atividade_exec_guarda()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  if nullif(lower(trim(auth.jwt() ->> 'email')), '') is null then
    return new;
  end if;
  if public.obras_engenheiro_ou_admin(new.obra_id) is not true
     or (tg_op = 'UPDATE' and public.obras_engenheiro_ou_admin(old.obra_id) is not true) then
    raise exception 'OBRAS_EXECUCAO: só o engenheiro da obra ou administrador atualiza a execução'
      using errcode = '42501';
  end if;
  return new;
end;
$function$
;

-- 5. obras_atividade_status_hist_guarda (trigger em obras_atividade_status_hist)
CREATE OR REPLACE FUNCTION public.obras_atividade_status_hist_guarda()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
begin
  if v_email is null then
    return new;
  end if;
  if public.obras_engenheiro_ou_admin(new.obra_id) is not true then
    raise exception 'OBRAS_HISTORICO: só o engenheiro da obra ou administrador registra o histórico de status'
      using errcode = '42501';
  end if;
  new.registrado_por := v_email;
  return new;
end;
$function$
;

-- 6. obras_rdo_estado (trigger em obras_rdo)
CREATE OR REPLACE FUNCTION public.obras_rdo_estado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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

  -- Toda mudança de estado (validar e enviar), numa sessão de usuário, é do
  -- engenheiro da obra ou de administrador.
  if v_email is not null and new.estado is distinct from old.estado then
    select o.engenheiro_email into v_eng from public.obras_obra o where o.id = new.obra_id;
    if not (public.obras_is_admin()
            or (v_eng is not null and v_email = lower(trim(v_eng)))) then
      raise exception 'OBRAS_RDO_ESTADO: só o engenheiro da obra ou administrador muda o estado do RDO'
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
$function$
;

-- 7. obras_semanal_estado (trigger em obras_semanal)
CREATE OR REPLACE FUNCTION public.obras_semanal_estado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
begin
  if tg_op = 'DELETE' then
    -- Com JWT só engenheiro/admin (cascata da obra apagada passa). Só rascunho: policy.
    if v_email is not null
       and exists (select 1 from public.obras_obra o where o.id = old.obra_id)
       and public.obras_engenheiro_ou_admin(old.obra_id) is not true then
      raise exception 'OBRAS_SEMANAL: só o engenheiro da obra ou administrador altera o relatório semanal'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if v_email is not null
     and (public.obras_engenheiro_ou_admin(new.obra_id) is not true
          or (tg_op = 'UPDATE' and public.obras_engenheiro_ou_admin(old.obra_id) is not true)) then
    raise exception 'OBRAS_SEMANAL: só o engenheiro da obra ou administrador altera o relatório semanal'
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
$function$
;

-- 8. obras_relatorio_estado (trigger em obras_relatorio)
CREATE OR REPLACE FUNCTION public.obras_relatorio_estado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
begin
  if tg_op = 'DELETE' then
    -- Com JWT só engenheiro/admin (cascata da obra apagada passa). Só rascunho: policy.
    if v_email is not null
       and exists (select 1 from public.obras_obra o where o.id = old.obra_id)
       and public.obras_engenheiro_ou_admin(old.obra_id) is not true then
      raise exception 'OBRAS_RELATORIO: só o engenheiro da obra ou administrador altera o relatório'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if v_email is not null
     and (public.obras_engenheiro_ou_admin(new.obra_id) is not true
          or (tg_op = 'UPDATE' and public.obras_engenheiro_ou_admin(old.obra_id) is not true)) then
    raise exception 'OBRAS_RELATORIO: só o engenheiro da obra ou administrador altera o relatório'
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
$function$
;

-- 9. obras_envio_guarda (trigger em obras_envio, BEFORE INSERT)
CREATE OR REPLACE FUNCTION public.obras_envio_guarda()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
  if public.obras_engenheiro_ou_admin(new.obra_id) is not true then
    raise exception 'OBRAS_ENVIO: só o engenheiro da obra ou administrador registra envio'
      using errcode = '42501';
  end if;
  return new;
end;
$function$
;

-- 10. A função nova sai por último (nenhum corpo acima a chama).
drop function if exists public.obras_responsavel_ou_admin(uuid);

commit;
