-- ============================================================
-- OBRAS — Diário: motivo escrito do "Outro" (10/12/2026).
-- Pedido: docs/cliente/2026-12-10-macae3-diario-ordem-e-outros.md
-- Spec:   docs/superpowers/specs/2026-12-10-obras-diario-outro-e-ordem-design.md
-- ============================================================
-- ESTADO: APLICADO em 10/12/2026 via MCP (ok do José), verificação 3/3 OK.
-- Rodar à mão no projeto de produção iyytcavcgukfjnjjrerx (confira o ref).
-- ORDEM: este SQL ANTES do deploy do app — o app novo grava causa_texto em
-- toda linha de obras_rdo_avanco (texto ou null); sem a coluna, salvar o
-- diário falha com 42703.
--
-- O QUE FAZ
--   obras_rdo_avanco.causa_texto text null — o motivo escrito quando a causa
--   de "não andou" é "outro". Até 300 caracteres (check). Sem default, sem
--   backfill: diários antigos ficam com null. RLS e policies da tabela valem
--   por linha e não mudam.
--
-- ROLLBACK (só depois de reverter o app):
--   alter table public.obras_rdo_avanco drop column if exists causa_texto;
-- ============================================================

begin;

-- 0. Pré-requisito: a tabela do avanço do diário existe.
do $$
begin
  if to_regclass('public.obras_rdo_avanco') is null then
    raise exception 'obras_rdo_avanco não existe — aplique sdd-sql-obras-modalidade-obra.sql antes';
  end if;
end $$;

-- 1. Coluna do motivo.
alter table public.obras_rdo_avanco add column if not exists causa_texto text;

-- 2. Limite de tamanho.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.obras_rdo_avanco'::regclass and conname = 'obras_rdo_avanco_causa_texto_tam'
  ) then
    alter table public.obras_rdo_avanco
      add constraint obras_rdo_avanco_causa_texto_tam check (causa_texto is null or char_length(causa_texto) <= 300);
  end if;
end $$;

commit;

-- ============================================================
-- VERIFICAÇÃO (depois do commit): toda linha tem que dar OK.
-- ============================================================
select 'coluna causa_texto text, anulável' as invariante,
       case when exists (
         select 1 from information_schema.columns
         where table_schema = 'public' and table_name = 'obras_rdo_avanco' and column_name = 'causa_texto'
           and data_type = 'text' and is_nullable = 'YES'
       ) then 'OK' else '*** FALHOU ***' end as resultado
union all
select 'check de até 300 caracteres',
       case when exists (
         select 1 from pg_constraint
         where conrelid = 'public.obras_rdo_avanco'::regclass and conname = 'obras_rdo_avanco_causa_texto_tam'
           and pg_get_constraintdef(oid) ilike '%char_length(causa_texto) <= 300%'
       ) then 'OK' else '*** FALHOU ***' end
union all
select 'RLS continua ligada em obras_rdo_avanco',
       case when (select relrowsecurity from pg_class where oid = 'public.obras_rdo_avanco'::regclass)
       then 'OK' else '*** FALHOU ***' end;
