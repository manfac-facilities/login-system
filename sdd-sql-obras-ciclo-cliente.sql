-- ============================================================
-- OBRAS — Ciclo do cliente nos SPOTs (Frente 1), 02/12/2026
-- Spec: docs/superpowers/specs/2026-12-02-spots-frente1-ciclo-cliente-design.md §5, §6.3-§6.5 e §7.
-- Plano: docs/superpowers/plans/2026-12-02-spots-frente1-ciclo-cliente.md, Task 1.
-- Mapa técnico: docs/obras/2026-12-02-mapa-tecnico-frente1-spots.md §1.3, §1.4, §2.1.
--
-- ESTADO: APLICADO em 02/12/2026 pelo Jose, antes do deploy do app; a verificação do fim deu
-- 16/16 OK, conferida no banco no mesmo dia. Como foi aplicado: à mão no SQL Editor, projeto
-- iyytcavcgukfjnjjrerx, ANTES do deploy do app. Antes de aplicar, rodar o roteiro
-- docs/obras/2026-12-02-verificacao-ciclo-cliente.sql (traz esta migration dentro da
-- transação e desfaz tudo no fim; tem de terminar em "RESUMO: N/N OK").
-- Os jobs do pg_cron ficam em outro arquivo (sdd-sql-obras-ciclo-cliente-cron.sql), depois do deploy.
--
-- TERRITÓRIO DE DINHEIRO + AUTORIZAÇÃO (AGENTS.md): toda dúvida falha FECHADA.
-- Nenhuma escrita, coluna, FK, trigger ou policy em cmp_*, fin_*, frn_*.
--
-- O QUE FAZ
--   1. Oito tabelas novas, todas com RLS:
--      obras_ciclo_conferencia / obras_ciclo_conferencia_item: cada leitura de relatório do cliente
--        (desk DPSP ou consolidado D1000) e os itens (atualiza | divergencia), com o resultado item a item;
--      obras_ciclo_operador: operadores "nossos" no desk (carga com os 8 da DPSP de 27/11);
--      obras_ciclo_contato: contatos do cliente para o extrato (papéis aprova, libera, copia);
--      obras_ciclo_envio: registro de cada cobrança por e-mail (extrato, gabriel, diretoria), com
--        índice único parcial para o mesmo envio não sair duas vezes no mesmo dia;
--      obras_ciclo_config: linha única (e-mail do Gabriel, e-mails da Diretoria, dias de parada);
--      obras_ciclo_cliente: configuração do extrato por cliente (carga DPSP e D1000, desligado);
--      obras_ciclo_prova: prova de um marco (caminho no bucket obras-ciclo).
--   2. Bucket privado obras-ciclo (25 MB), SEM policy para authenticated: só o servidor
--      (service role) grava e lê, depois de checar o acesso.
--   3. obras_historico_campo_check aceita 'fat_pedido' (a seção 0 aborta se o check não
--      estiver como o mapa §1.3 descreve).
--   4. Funções (security definer, search_path fixo, guarda obras_has_access() is not true,
--      "quem" = e-mail do JWT, histórico em obras_historico):
--      obras_ciclo_gravar_conferencia, obras_ciclo_aplicar_conferencia, obras_ciclo_ignorar_item,
--      obras_ciclo_registrar_aprovacao, obras_ciclo_faturado_lote.
--   5. Gatilhos de autoria: enviado_por da conferência e criado_por da prova = e-mail do JWT.
--
-- RLS: leitura das oito tabelas com obras_has_access(). Escrita direta só em contato (insert e
-- update, obras_has_access()) e em config/cliente (update, obras_is_admin()). O resto só pelas
-- funções acima ou pelo service role (o envio é gravado pela rota do cron).
--
-- DATAS: "hoje" = data de São Paulo (como hojeISO do app e obras_enviar_para_faturamento).
--
-- IDEMPOTENTE: create table if not exists, create or replace, drop ... if exists, on conflict do nothing
-- (reaplicar não apaga a configuração que o administrador já gravou).
--
-- ROLLBACK (só depois de reverter o app):
--   drop function public.obras_ciclo_gravar_conferencia(text, text, text, int, int, jsonb, jsonb),
--     public.obras_ciclo_aplicar_conferencia(uuid), public.obras_ciclo_ignorar_item(uuid, text),
--     public.obras_ciclo_registrar_aprovacao(uuid, date, text, text), public.obras_ciclo_faturado_lote(uuid[]);
--   drop table public.obras_ciclo_conferencia_item, public.obras_ciclo_conferencia, public.obras_ciclo_prova,
--     public.obras_ciclo_envio, public.obras_ciclo_contato, public.obras_ciclo_operador,
--     public.obras_ciclo_config, public.obras_ciclo_cliente;   -- apaga dados (exportar antes)
--   drop function public.obras_ciclo_conferencia_autor(), public.obras_ciclo_prova_autor();
--   bucket obras-ciclo: esvaziar e apagar pelo painel do Storage (o SQL não apaga: protect_delete).
--   O campo 'fat_pedido' só sai do check sem linha com ele no histórico: recriar
--   obras_historico_campo_check com a lista v_esperado da seção 0.
-- ============================================================

begin;

-- ============================================================
-- 0. Pré-requisitos (aborta se faltar; nada é alterado)
-- ============================================================
do $$
declare
  v_def text;
  v_campos text[];
  v_esperado text[] := array[
    'pcm','equipe','prioridade','inicio_plan','duracao',
    'liberado_por','liberado_em','os_aprovada_em',
    'tipo','valor','origem','analista_cliente','mau_uso',
    'etapa','marco_exec_fim','marco_relatorio','marco_fechou_os',
    'marco_liberou_fat','marco_faturou',
    'diario_agendado_ate',
    'modalidade',
    'faturamento parcial'];
begin
  if to_regprocedure('public.obras_has_access()') is null
     or to_regprocedure('public.obras_is_admin()') is null
     or to_regprocedure('public.obras_spot_faturado_centavos(uuid)') is null
     or to_regprocedure('auth.role()') is null then
    raise exception 'Pré-requisito ausente: obras_has_access(), obras_is_admin(), obras_spot_faturado_centavos(uuid) (sdd-sql-obras-spot-financeiro.sql) ou auth.role(). Nada foi alterado.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'obras_obra'
         and column_name in ('etapa', 'desde_etapa', 'etapa_por', 'etapa_em', 'atualizacao',
                             'aprovacao', 'os_aprovada', 'marco_os_aprov',
                             'marco_exec_fim', 'marco_relatorio', 'marco_fechou_os', 'marco_liberou_fat', 'marco_faturou',
                             'fat_pedido', 'cliente', 'valor', 'modalidade')) <> 17 then
    raise exception 'Pré-requisito ausente: colunas de obras_obra (etapa, marcos, aprovação, fat_pedido, cliente, valor, modalidade). Nada foi alterado.';
  end if;
  if to_regclass('storage.buckets') is null then
    raise exception 'Pré-requisito ausente: storage.buckets. Nada foi alterado.';
  end if;

  -- O check de campo é recriado com a lista inteira: tem de estar como o mapa §1.3
  -- (ou já com 'fat_pedido', se reaplicado).
  select pg_get_constraintdef(oid) into v_def from pg_constraint
   where conrelid = 'public.obras_historico'::regclass and conname = 'obras_historico_campo_check';
  select array_agg(m[1] order by m[1]) into v_campos
    from regexp_matches(coalesce(v_def, ''), '''([^'']+)''', 'g') as m;
  if v_campos is distinct from (select array_agg(x order by x) from unnest(v_esperado) x)
     and v_campos is distinct from (select array_agg(x order by x) from unnest(v_esperado || 'fat_pedido'::text) x) then
    raise exception 'obras_historico_campo_check não está no estado esperado (%). Nada foi alterado.', v_def;
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.obras_historico'::regclass and conname = 'obras_historico_bloco_check'
                    and pg_get_constraintdef(oid) like '%''Esteira''%'
                    and pg_get_constraintdef(oid) like '%''Autorização''%') then
    raise exception 'obras_historico_bloco_check não aceita Esteira e Autorização. Nada foi alterado.';
  end if;
end $$;

-- ============================================================
-- 1. Tabelas
-- ============================================================
create table if not exists public.obras_ciclo_conferencia (
  id uuid primary key default gen_random_uuid(),
  cliente text not null check (cliente in ('DPSP', 'D1000')),
  arquivo text not null,
  nome_arquivo text not null,
  enviado_por text not null,
  criado_em timestamptz not null default now(),
  lidas int not null default 0,
  cruzadas int not null default 0,
  situacao text not null default 'lida' check (situacao in ('lida', 'aplicada')),
  aplicada_em timestamptz,
  aplicada_por text,
  resumo jsonb not null default '{}'::jsonb
);

-- obra_id nulo = divergência sem OS no hub ("aprovada no cliente e não está no hub").
create table if not exists public.obras_ciclo_conferencia_item (
  id uuid primary key default gen_random_uuid(),
  conferencia_id uuid not null references public.obras_ciclo_conferencia(id) on delete cascade,
  obra_id uuid,
  os text not null,
  tipo text not null check (tipo in ('atualiza', 'divergencia')),
  regra text not null,
  estado_esperado jsonb,
  mudanca jsonb,
  texto text not null,
  resultado text not null default 'pendente' check (resultado in ('pendente', 'aplicado', 'pulado', 'ignorado')),
  motivo_resultado text,
  resolvido_por text,
  resolvido_em timestamptz
);
create index if not exists obras_ciclo_conferencia_item_conferencia_idx
  on public.obras_ciclo_conferencia_item (conferencia_id);

create table if not exists public.obras_ciclo_operador (
  cliente text not null,
  nome text not null,
  ativo boolean not null default true,
  primary key (cliente, nome)
);

create table if not exists public.obras_ciclo_contato (
  id uuid primary key default gen_random_uuid(),
  cliente text not null,
  analista_cliente text,
  nome text not null,
  email text not null,
  papeis text[] not null default '{}' check (papeis <@ array['aprova', 'libera', 'copia']::text[]),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table if not exists public.obras_ciclo_envio (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('extrato', 'gabriel', 'diretoria')),
  cliente text,
  referencia date not null,
  modo text not null check (modo in ('ensaio', 'ativo', 'interno')),
  destinatarios_previstos text[] not null default '{}',
  destinatarios_efetivos text[] not null default '{}',
  itens jsonb not null default '[]'::jsonb,
  totais jsonb not null default '{}'::jsonb,
  resultado text not null check (resultado in ('ok', 'falha', 'parcial', 'nao_enviado')),
  detalhe text,
  enviado_em timestamptz not null default now()
);
-- O mesmo envio (tipo, cliente, dia) só sai uma vez: nova tentativa ou job duplicado barra aqui.
create unique index if not exists obras_ciclo_envio_uma_vez_por_dia
  on public.obras_ciclo_envio (tipo, coalesce(cliente, ''), referencia)
  where resultado in ('ok', 'parcial');

create table if not exists public.obras_ciclo_config (
  id smallint primary key default 1 check (id = 1),
  email_gabriel text,
  emails_diretoria text[] not null default '{}',
  dias_parada_alerta int not null default 30
);

create table if not exists public.obras_ciclo_cliente (
  cliente text primary key,
  extrato text not null default 'desligado' check (extrato in ('desligado', 'ensaio', 'ativo')),
  ensaio_ate date,
  inclui_liberacao boolean not null default false,
  responder_para text,
  dias_aviso_conferencia int not null default 30
);

create table if not exists public.obras_ciclo_prova (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references public.obras_obra(id) on delete cascade,
  marco text not null check (marco in ('aprovacao', 'fechou_os', 'faturou')),
  caminho text not null,
  nome text not null,
  criado_por text not null,
  criado_em timestamptz not null default now()
);
create index if not exists obras_ciclo_prova_obra_idx on public.obras_ciclo_prova (obra_id);

-- ============================================================
-- 2. Cargas iniciais (não sobrescrevem o que o administrador já gravou)
-- ============================================================
insert into public.obras_ciclo_operador (cliente, nome)
values ('DPSP', 'EFM'), ('DPSP', 'EFM OBRAS'), ('DPSP', 'EFM TEC 2'), ('DPSP', 'EFM TEC BARRA'),
       ('DPSP', 'EFM TEC CENTRO'), ('DPSP', 'EFM TEC CORRETIVA'), ('DPSP', 'EFM TEC SERRALHERIA'), ('DPSP', 'MANFAC - 8')
on conflict (cliente, nome) do nothing;

insert into public.obras_ciclo_config (id) values (1) on conflict (id) do nothing;

-- D1000 começa sem cobrar liberação: há notas já emitidas sem OS ligada (spec §6.5, mapa §2.3).
insert into public.obras_ciclo_cliente (cliente, extrato, inclui_liberacao, dias_aviso_conferencia)
values ('DPSP', 'desligado', true, 7),
       ('D1000', 'desligado', false, 30)
on conflict (cliente) do nothing;

-- ============================================================
-- 3. Bucket privado (sem policy em storage.objects: só service role)
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('obras-ciclo', 'obras-ciclo', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = 26214400;

-- ============================================================
-- 4. Gatilhos de autoria (uma função por tabela: .claude/rules/sql.md, armadilha 2)
-- ============================================================
create or replace function public.obras_ciclo_conferencia_autor() returns trigger
language plpgsql set search_path = public as $$
declare v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
begin
  if tg_op = 'INSERT' then
    if v_email is not null then new.enviado_por := v_email; end if;
  else
    new.enviado_por := old.enviado_por;
  end if;
  return new;
end;
$$;
revoke execute on function public.obras_ciclo_conferencia_autor() from public, anon, authenticated;
drop trigger if exists obras_ciclo_conferencia_autor on public.obras_ciclo_conferencia;
create trigger obras_ciclo_conferencia_autor before insert or update on public.obras_ciclo_conferencia
  for each row execute function public.obras_ciclo_conferencia_autor();

create or replace function public.obras_ciclo_prova_autor() returns trigger
language plpgsql set search_path = public as $$
declare v_email text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
begin
  if tg_op = 'INSERT' then
    if v_email is not null then new.criado_por := v_email; end if;
  else
    new.criado_por := old.criado_por;
  end if;
  return new;
end;
$$;
revoke execute on function public.obras_ciclo_prova_autor() from public, anon, authenticated;
drop trigger if exists obras_ciclo_prova_autor on public.obras_ciclo_prova;
create trigger obras_ciclo_prova_autor before insert or update on public.obras_ciclo_prova
  for each row execute function public.obras_ciclo_prova_autor();

-- ============================================================
-- 5. RLS e privilégios
-- ============================================================
alter table public.obras_ciclo_conferencia enable row level security;
alter table public.obras_ciclo_conferencia_item enable row level security;
alter table public.obras_ciclo_operador enable row level security;
alter table public.obras_ciclo_contato enable row level security;
alter table public.obras_ciclo_envio enable row level security;
alter table public.obras_ciclo_config enable row level security;
alter table public.obras_ciclo_cliente enable row level security;
alter table public.obras_ciclo_prova enable row level security;

drop policy if exists "obras ciclo leitura" on public.obras_ciclo_conferencia;
create policy "obras ciclo leitura" on public.obras_ciclo_conferencia for select to authenticated
  using ((select public.obras_has_access()));
drop policy if exists "obras ciclo leitura" on public.obras_ciclo_conferencia_item;
create policy "obras ciclo leitura" on public.obras_ciclo_conferencia_item for select to authenticated
  using ((select public.obras_has_access()));
drop policy if exists "obras ciclo leitura" on public.obras_ciclo_operador;
create policy "obras ciclo leitura" on public.obras_ciclo_operador for select to authenticated
  using ((select public.obras_has_access()));
drop policy if exists "obras ciclo leitura" on public.obras_ciclo_contato;
create policy "obras ciclo leitura" on public.obras_ciclo_contato for select to authenticated
  using ((select public.obras_has_access()));
drop policy if exists "obras ciclo leitura" on public.obras_ciclo_envio;
create policy "obras ciclo leitura" on public.obras_ciclo_envio for select to authenticated
  using ((select public.obras_has_access()));
drop policy if exists "obras ciclo leitura" on public.obras_ciclo_config;
create policy "obras ciclo leitura" on public.obras_ciclo_config for select to authenticated
  using ((select public.obras_has_access()));
drop policy if exists "obras ciclo leitura" on public.obras_ciclo_cliente;
create policy "obras ciclo leitura" on public.obras_ciclo_cliente for select to authenticated
  using ((select public.obras_has_access()));
drop policy if exists "obras ciclo leitura" on public.obras_ciclo_prova;
create policy "obras ciclo leitura" on public.obras_ciclo_prova for select to authenticated
  using ((select public.obras_has_access()));

-- Contatos: qualquer usuário do Obras cadastra e edita (o Gabriel não é administrador). Sem delete:
-- contato sai com ativo = false.
drop policy if exists "obras ciclo contato insert" on public.obras_ciclo_contato;
create policy "obras ciclo contato insert" on public.obras_ciclo_contato for insert to authenticated
  with check ((select public.obras_has_access()));
drop policy if exists "obras ciclo contato update" on public.obras_ciclo_contato;
create policy "obras ciclo contato update" on public.obras_ciclo_contato for update to authenticated
  using ((select public.obras_has_access()))
  with check ((select public.obras_has_access()));

-- Configuração geral e por cliente: só administrador (liga o envio ao cliente).
drop policy if exists "obras ciclo admin update" on public.obras_ciclo_config;
create policy "obras ciclo admin update" on public.obras_ciclo_config for update to authenticated
  using ((select public.obras_is_admin()))
  with check ((select public.obras_is_admin()));
drop policy if exists "obras ciclo admin update" on public.obras_ciclo_cliente;
create policy "obras ciclo admin update" on public.obras_ciclo_cliente for update to authenticated
  using ((select public.obras_is_admin()))
  with check ((select public.obras_is_admin()));

-- O Supabase dá todos os privilégios a anon e authenticated em tabela nova: tira o que não tem policy.
revoke all on public.obras_ciclo_conferencia, public.obras_ciclo_conferencia_item, public.obras_ciclo_operador,
  public.obras_ciclo_contato, public.obras_ciclo_envio, public.obras_ciclo_config, public.obras_ciclo_cliente,
  public.obras_ciclo_prova from anon;
revoke insert, update, delete, truncate on public.obras_ciclo_conferencia, public.obras_ciclo_conferencia_item,
  public.obras_ciclo_operador, public.obras_ciclo_envio, public.obras_ciclo_prova from authenticated;
revoke delete, truncate on public.obras_ciclo_contato from authenticated;
revoke insert, delete, truncate on public.obras_ciclo_config, public.obras_ciclo_cliente from authenticated;

-- ============================================================
-- 6. obras_historico aceita o campo 'fat_pedido' (lista da seção 0 + o campo novo)
-- ============================================================
alter table public.obras_historico drop constraint if exists obras_historico_campo_check;
alter table public.obras_historico add constraint obras_historico_campo_check
  check (campo in (
    'pcm','equipe','prioridade','inicio_plan','duracao',
    'liberado_por','liberado_em','os_aprovada_em',
    'tipo','valor','origem','analista_cliente','mau_uso',
    'etapa','marco_exec_fim','marco_relatorio','marco_fechou_os',
    'marco_liberou_fat','marco_faturou',
    'diario_agendado_ate',
    'modalidade',
    'faturamento parcial',
    'fat_pedido'
  ));

-- ============================================================
-- 7. Gravar a conferência lida (chamada pela rota, com o JWT de quem subiu o arquivo)
--    p_itens: array de {obra_id, os, tipo, regra, estado_esperado, mudanca, texto}.
-- ============================================================
create or replace function public.obras_ciclo_gravar_conferencia(
  p_cliente text, p_arquivo text, p_nome text, p_lidas int, p_cruzadas int, p_resumo jsonb, p_itens jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quem  text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
  v_itens jsonb := coalesce(p_itens, '[]'::jsonb);
  v_id    uuid;
begin
  if public.obras_has_access() is not true then
    raise exception 'OBRAS_CICLO: sem acesso ao Gestão de Obras' using errcode = '42501';
  end if;
  if v_quem is null then
    raise exception 'OBRAS_CICLO: sessão sem e-mail' using errcode = '28000';
  end if;
  if jsonb_typeof(v_itens) is distinct from 'array' then
    raise exception 'OBRAS_CICLO: os itens têm de ser uma lista' using errcode = '22023';
  end if;
  -- Item de atualização sem OS, estado esperado ou mudança não teria como ser conferido ao aplicar.
  if exists (select 1 from jsonb_array_elements(v_itens) i
              where i ->> 'tipo' = 'atualiza'
                and (nullif(i ->> 'obra_id', '') is null
                     or jsonb_typeof(i -> 'estado_esperado') is distinct from 'object'
                     or jsonb_typeof(i -> 'mudanca') is distinct from 'object')) then
    raise exception 'OBRAS_CICLO: item de atualização sem OS, estado esperado ou mudança' using errcode = '22023';
  end if;

  insert into public.obras_ciclo_conferencia (cliente, arquivo, nome_arquivo, enviado_por, lidas, cruzadas, resumo)
  values (p_cliente, p_arquivo, p_nome, v_quem, coalesce(p_lidas, 0), coalesce(p_cruzadas, 0),
          coalesce(p_resumo, '{}'::jsonb))
  returning id into v_id;

  insert into public.obras_ciclo_conferencia_item (conferencia_id, obra_id, os, tipo, regra, estado_esperado, mudanca, texto)
  select v_id, nullif(i ->> 'obra_id', '')::uuid, i ->> 'os', i ->> 'tipo', i ->> 'regra',
         nullif(i -> 'estado_esperado', 'null'::jsonb), nullif(i -> 'mudanca', 'null'::jsonb), i ->> 'texto'
    from jsonb_array_elements(v_itens) i;

  return v_id;
end;
$$;
revoke execute on function public.obras_ciclo_gravar_conferencia(text, text, text, int, int, jsonb, jsonb) from public, anon;
grant execute on function public.obras_ciclo_gravar_conferencia(text, text, text, int, int, jsonb, jsonb) to authenticated;

-- ============================================================
-- 8. Aplicar a conferência, item a item
--    Cada OS é travada (for update) e só muda se ainda está no estado lido (etapa, aprovação,
--    valor, pedido). O que não puder ser aplicado fica 'pulado' com o motivo; uma OS que falha
--    não desfaz as outras. Mudanças aceitas (mudanca):
--      aprovacao (data)          -> aprovacao, os_aprovada, marco_os_aprov (só OS sem aprovação);
--      etapa 'fecharOS'          -> só a partir de aprovarOS; marcos de calcularMarcosDaEsteira;
--      etapa 'pendFat' + fechou_os -> a partir de relatorio/aprovarOS/fecharOS; marco_fechou_os se vazio;
--                                  marcos anteriores vazios recebem least(hoje, fechou_os); data de
--                                  fechamento anterior à aprovação ou ao relatório pula (validarDataFechamentoOS);
--      pedido (texto)            -> fat_pedido só se vazio.
--    Marco de etapa futura já preenchido: pula (não apaga dado; quem resolve abre a OS).
-- ============================================================
create or replace function public.obras_ciclo_aplicar_conferencia(p_conferencia uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quem      text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
  v_hoje      date := (now() at time zone 'America/Sao_Paulo')::date;
  v_quando    timestamptz := now();
  v_conf      public.obras_ciclo_conferencia;
  v_item      public.obras_ciclo_conferencia_item;
  v_antes     public.obras_obra;
  v_depois    public.obras_obra;
  v_esperado  jsonb;
  v_aprov     date;
  v_etapa     text;
  v_fechou    date;
  v_pedido    text;
  v_invalido  text;
  v_motivo    text;
  v_aplicados int := 0;
  v_pulados   int := 0;
begin
  if public.obras_has_access() is not true then
    raise exception 'OBRAS_CICLO: sem acesso ao Gestão de Obras' using errcode = '42501';
  end if;
  if v_quem is null then
    raise exception 'OBRAS_CICLO: sessão sem e-mail' using errcode = '28000';
  end if;

  select * into v_conf from public.obras_ciclo_conferencia c where c.id = p_conferencia for update;
  if not found then
    raise exception 'OBRAS_CICLO: conferência não encontrada' using errcode = 'P0002';
  end if;
  if v_conf.situacao = 'aplicada' then
    raise exception 'OBRAS_CICLO: conferência já aplicada' using errcode = '22023';
  end if;

  v_motivo := case v_conf.cliente when 'DPSP' then 'Relatório do desk DPSP de ' else 'Consolidado Profarma de ' end
              || to_char((v_conf.criado_em at time zone 'America/Sao_Paulo')::date, 'DD/MM/YYYY');

  for v_item in
    select * from public.obras_ciclo_conferencia_item i
     where i.conferencia_id = p_conferencia and i.tipo = 'atualiza' and i.resultado = 'pendente'
     order by i.os, i.id
  loop
    begin
      v_invalido := null;
      select * into v_antes from public.obras_obra o where o.id = v_item.obra_id for update;
      if not found then
        v_invalido := 'OS não encontrada';
      else
        v_esperado := v_item.estado_esperado;
        v_aprov := (v_item.mudanca ->> 'aprovacao')::date;
        v_etapa := v_item.mudanca ->> 'etapa';
        v_fechou := (v_item.mudanca ->> 'fechou_os')::date;
        v_pedido := nullif(btrim(v_item.mudanca ->> 'pedido'), '');

        if v_antes.modalidade is distinct from 'spot' or v_antes.cliente is distinct from v_conf.cliente then
          v_invalido := 'OS fora do SPOT do cliente da conferência';
        elsif v_antes.etapa is distinct from (v_esperado ->> 'etapa')
           or v_antes.aprovacao is distinct from (v_esperado ->> 'aprovacao')::date
           or v_antes.valor is distinct from (v_esperado ->> 'valor')::numeric
           or v_antes.fat_pedido is distinct from (v_esperado ->> 'fat_pedido') then
          v_invalido := 'estado mudou';
        elsif v_antes.etapa = 'cancelado' then
          v_invalido := 'OS cancelada';
        elsif v_aprov is null and v_etapa is null and v_pedido is null then
          v_invalido := 'mudança vazia';
        elsif v_antes.etapa = 'faturado' and (v_aprov is not null or v_etapa is not null) then
          v_invalido := 'OS faturada: só o pedido pode ser gravado';
        elsif v_aprov is not null and (v_antes.aprovacao is not null or v_aprov > v_hoje) then
          v_invalido := 'aprovação já registrada ou com data futura';
        elsif v_pedido is not null and v_antes.fat_pedido is not null then
          v_invalido := 'pedido já gravado na OS';
        elsif v_etapa is not null and v_etapa not in ('fecharOS', 'pendFat') then
          v_invalido := 'etapa inválida';
        elsif v_etapa = 'fecharOS' and v_antes.etapa is distinct from 'aprovarOS' then
          v_invalido := 'Fechar OS só a partir de Executado - pendente aprovação OS';
        elsif v_etapa = 'pendFat'
              and (v_antes.etapa not in ('relatorio', 'aprovarOS', 'fecharOS') or v_fechou is null or v_fechou > v_hoje) then
          v_invalido := 'Pendente faturamento só a partir de Relatório de entrega, Executado ou Fechar OS, com data de fechamento até hoje';
        -- Mesma referência de validarDataFechamentoOS (app/obras/_lib/ficha-campos.ts): nem antes da
        -- aprovação (a da OS ou a deste item) nem antes do relatório de entrega já gravado.
        elsif v_etapa = 'pendFat' and v_fechou < coalesce(v_aprov, v_antes.aprovacao) then
          v_invalido := 'data de fechamento anterior à aprovação';
        elsif v_etapa = 'pendFat' and v_fechou < v_antes.marco_relatorio then
          v_invalido := 'data de fechamento anterior ao relatório de entrega';
        elsif v_etapa is not null
              and (v_antes.marco_liberou_fat is not null or v_antes.marco_faturou is not null
                   or (v_etapa = 'fecharOS' and v_antes.marco_fechou_os is not null)) then
          v_invalido := 'marco de etapa futura preenchido';
        end if;
      end if;

      if v_invalido is not null then
        update public.obras_ciclo_conferencia_item
           set resultado = 'pulado', motivo_resultado = v_invalido, resolvido_por = v_quem, resolvido_em = v_quando
         where id = v_item.id;
        v_pulados := v_pulados + 1;
        continue;
      end if;

      -- Marcos como calcularMarcosDaEsteira (app/obras/obra/[id]/_actions.ts): passo anterior à nova
      -- etapa recebe hoje só se vazio; marco_fechou_os recebe a data de fechamento do cliente. Na ida
      -- para pendFat, os anteriores vazios recebem least(hoje, fechamento): nunca depois do fechamento.
      update public.obras_obra o set
        aprovacao = coalesce(v_aprov, o.aprovacao),
        os_aprovada = case when v_aprov is not null then true else o.os_aprovada end,
        marco_os_aprov = case when v_aprov is not null then v_aprov else o.marco_os_aprov end,
        etapa = coalesce(v_etapa, o.etapa),
        desde_etapa = case v_etapa when 'fecharOS' then v_hoje when 'pendFat' then v_fechou else o.desde_etapa end,
        etapa_por = case when v_etapa is not null then v_quem else o.etapa_por end,
        etapa_em = case when v_etapa is not null then v_quando else o.etapa_em end,
        marco_exec_fim = case when v_etapa = 'pendFat' then coalesce(o.marco_exec_fim, least(v_hoje, v_fechou))
                              when v_etapa = 'fecharOS' then coalesce(o.marco_exec_fim, v_hoje)
                              else o.marco_exec_fim end,
        marco_relatorio = case when v_etapa = 'pendFat' then coalesce(o.marco_relatorio, least(v_hoje, v_fechou))
                               when v_etapa = 'fecharOS' then coalesce(o.marco_relatorio, v_hoje)
                               else o.marco_relatorio end,
        marco_fechou_os = case when v_etapa = 'pendFat' then coalesce(o.marco_fechou_os, v_fechou) else o.marco_fechou_os end,
        fat_pedido = coalesce(o.fat_pedido, v_pedido),
        atualizacao = v_hoje
      where o.id = v_antes.id
      returning * into v_depois;

      -- Histórico no formato de app/obras/_lib/historico.ts: etapa pelo nome de tela, datas dd/mm/aaaa,
      -- uma linha por campo que mudou. A aprovação vem antes da etapa.
      if v_aprov is not null then
        insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
        values (v_antes.id, 'Autorização', 'os_aprovada_em', to_char(v_antes.aprovacao, 'DD/MM/YYYY'),
                to_char(v_aprov, 'DD/MM/YYYY'), v_motivo, v_quem, v_quando);
      end if;

      insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
      select v_antes.id, 'Esteira', x.campo, x.de, x.para, v_motivo, v_quem, v_quando
        from (values
          ('etapa',
            case v_antes.etapa
              when 'relatorio' then 'Relatório de entrega'
              when 'aprovarOS' then 'Executado - pendente aprovação OS'
              when 'fecharOS' then 'Fechar OS'
              when 'pendFat' then 'Pendente faturamento'
              else v_antes.etapa
            end,
            case v_depois.etapa
              when 'relatorio' then 'Relatório de entrega'
              when 'aprovarOS' then 'Executado - pendente aprovação OS'
              when 'fecharOS' then 'Fechar OS'
              when 'pendFat' then 'Pendente faturamento'
              else v_depois.etapa
            end),
          ('marco_exec_fim', to_char(v_antes.marco_exec_fim, 'DD/MM/YYYY'), to_char(v_depois.marco_exec_fim, 'DD/MM/YYYY')),
          ('marco_relatorio', to_char(v_antes.marco_relatorio, 'DD/MM/YYYY'), to_char(v_depois.marco_relatorio, 'DD/MM/YYYY')),
          ('marco_fechou_os', to_char(v_antes.marco_fechou_os, 'DD/MM/YYYY'), to_char(v_depois.marco_fechou_os, 'DD/MM/YYYY')),
          ('fat_pedido', v_antes.fat_pedido, v_depois.fat_pedido)
        ) as x(campo, de, para)
       where x.de is distinct from x.para;

      update public.obras_ciclo_conferencia_item
         set resultado = 'aplicado', motivo_resultado = null, resolvido_por = v_quem, resolvido_em = v_quando
       where id = v_item.id;
      v_aplicados := v_aplicados + 1;
    exception when others then
      -- A escrita deste item foi desfeita (subtransação); as outras OS seguem.
      update public.obras_ciclo_conferencia_item
         set resultado = 'pulado', motivo_resultado = left('erro: ' || sqlerrm, 500),
             resolvido_por = v_quem, resolvido_em = v_quando
       where id = v_item.id;
      v_pulados := v_pulados + 1;
    end;
  end loop;

  update public.obras_ciclo_conferencia
     set situacao = 'aplicada', aplicada_em = v_quando, aplicada_por = v_quem
   where id = p_conferencia;

  return jsonb_build_object('aplicados', v_aplicados, 'pulados', v_pulados);
end;
$$;
revoke execute on function public.obras_ciclo_aplicar_conferencia(uuid) from public, anon;
grant execute on function public.obras_ciclo_aplicar_conferencia(uuid) to authenticated;

-- ============================================================
-- 9. Ignorar uma divergência (motivo obrigatório; a OS não muda)
-- ============================================================
create or replace function public.obras_ciclo_ignorar_item(p_item uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quem   text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
  v_motivo text := left(nullif(btrim(p_motivo), ''), 500);
  v_n      int;
begin
  if public.obras_has_access() is not true then
    raise exception 'OBRAS_CICLO: sem acesso ao Gestão de Obras' using errcode = '42501';
  end if;
  if v_quem is null then
    raise exception 'OBRAS_CICLO: sessão sem e-mail' using errcode = '28000';
  end if;
  if v_motivo is null then
    raise exception 'OBRAS_CICLO: informe o motivo' using errcode = '22023';
  end if;

  update public.obras_ciclo_conferencia_item i
     set resultado = 'ignorado', motivo_resultado = v_motivo, resolvido_por = v_quem, resolvido_em = now()
   where i.id = p_item and i.tipo = 'divergencia' and i.resultado = 'pendente';
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'OBRAS_CICLO: só divergência pendente pode ser ignorada' using errcode = '22023';
  end if;
end;
$$;
revoke execute on function public.obras_ciclo_ignorar_item(uuid, text) from public, anon;
grant execute on function public.obras_ciclo_ignorar_item(uuid, text) to authenticated;

-- ============================================================
-- 10. Registrar a aprovação da D1000 que chegou por e-mail da analista (fila do Gabriel)
--     Mesmo efeito de salvarAutorizacaoAction com o avanço para Fechar OS.
-- ============================================================
create or replace function public.obras_ciclo_registrar_aprovacao(
  p_obra uuid, p_data date, p_prova_caminho text, p_prova_nome text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quem    text := nullif(lower(trim(auth.jwt() ->> 'email')), '');
  v_hoje    date := (now() at time zone 'America/Sao_Paulo')::date;
  v_quando  timestamptz := now();
  v_motivo  text := 'E-mail da analista D1000';
  v_caminho text := nullif(btrim(p_prova_caminho), '');
  v_antes   public.obras_obra;
  v_depois  public.obras_obra;
begin
  if public.obras_has_access() is not true then
    raise exception 'OBRAS_CICLO: sem acesso ao Gestão de Obras' using errcode = '42501';
  end if;
  if v_quem is null then
    raise exception 'OBRAS_CICLO: sessão sem e-mail' using errcode = '28000';
  end if;
  if p_data is null or p_data > v_hoje then
    raise exception 'OBRAS_CICLO: data da aprovação vazia ou futura' using errcode = '22023';
  end if;

  select * into v_antes from public.obras_obra o where o.id = p_obra for update;
  if not found then
    raise exception 'OBRAS_CICLO: OS não encontrada' using errcode = 'P0002';
  end if;
  if v_antes.cliente is distinct from 'D1000' or v_antes.modalidade is distinct from 'spot' then
    raise exception 'OBRAS_CICLO: só OS SPOT da D1000 tem a aprovação registrada pela fila' using errcode = '22023';
  end if;
  if v_antes.etapa is distinct from 'aprovarOS' then
    raise exception 'OBRAS_CICLO: a OS não está em Executado - pendente aprovação OS' using errcode = '22023';
  end if;
  if v_antes.aprovacao is not null then
    raise exception 'OBRAS_CICLO: a OS já tem aprovação' using errcode = '22023';
  end if;
  if v_antes.marco_fechou_os is not null or v_antes.marco_liberou_fat is not null or v_antes.marco_faturou is not null then
    raise exception 'OBRAS_CICLO: a OS tem marco de etapa futura preenchido; abra a OS' using errcode = '22023';
  end if;

  update public.obras_obra o set
    aprovacao = p_data, os_aprovada = true, marco_os_aprov = p_data,
    etapa = 'fecharOS', desde_etapa = v_hoje, etapa_por = v_quem, etapa_em = v_quando, atualizacao = v_hoje,
    marco_exec_fim = coalesce(o.marco_exec_fim, v_hoje),
    marco_relatorio = coalesce(o.marco_relatorio, v_hoje)
  where o.id = p_obra
  returning * into v_depois;

  insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
  values (p_obra, 'Autorização', 'os_aprovada_em', null, to_char(p_data, 'DD/MM/YYYY'), v_motivo, v_quem, v_quando);

  insert into public.obras_historico (obra_id, bloco, campo, de, para, motivo, quem, created_at)
  select p_obra, 'Esteira', x.campo, x.de, x.para, v_motivo, v_quem, v_quando
    from (values
      ('etapa', 'Executado - pendente aprovação OS', 'Fechar OS'),
      ('marco_exec_fim', to_char(v_antes.marco_exec_fim, 'DD/MM/YYYY'), to_char(v_depois.marco_exec_fim, 'DD/MM/YYYY')),
      ('marco_relatorio', to_char(v_antes.marco_relatorio, 'DD/MM/YYYY'), to_char(v_depois.marco_relatorio, 'DD/MM/YYYY'))
    ) as x(campo, de, para)
   where x.de is distinct from x.para;

  if v_caminho is not null then
    insert into public.obras_ciclo_prova (obra_id, marco, caminho, nome, criado_por)
    values (p_obra, 'aprovacao', v_caminho, coalesce(nullif(btrim(p_prova_nome), ''), v_caminho), v_quem);
  end if;

  return jsonb_build_object('ok', true, 'etapa', 'fecharOS');
end;
$$;
revoke execute on function public.obras_ciclo_registrar_aprovacao(uuid, date, text, text) from public, anon;
grant execute on function public.obras_ciclo_registrar_aprovacao(uuid, date, text, text) to authenticated;

-- ============================================================
-- 11. Já faturado de várias OS numa chamada (painel e fila)
--     Só SPOT: na OBRA o valor é restrito (obras_pode_ver_valores).
--     Também o service role (rota do cron das cobranças, sem e-mail no JWT). auth.role() nulo
--     não passa ("is distinct from").
-- ============================================================
create or replace function public.obras_ciclo_faturado_lote(p_obras uuid[])
returns table(obra_id uuid, faturado_centavos bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.role() is distinct from 'service_role' and public.obras_has_access() is not true then
    raise exception 'OBRAS_CICLO: sem acesso ao Gestão de Obras' using errcode = '42501';
  end if;

  return query
    select o.id, public.obras_spot_faturado_centavos(o.id)
      from public.obras_obra o
     where o.id = any (coalesce(p_obras, '{}'::uuid[]))
       and o.modalidade = 'spot';
end;
$$;
revoke execute on function public.obras_ciclo_faturado_lote(uuid[]) from public, anon;
grant execute on function public.obras_ciclo_faturado_lote(uuid[]) to authenticated;
grant execute on function public.obras_ciclo_faturado_lote(uuid[]) to service_role;

commit;

-- ============================================================
-- VERIFICAÇÃO — rodar depois do commit. A última linha é "RESUMO: N/N OK".
-- Qualquer *** FALHOU *** = parar e não deployar.
-- (A linha 11 confere a carga inicial: depois que o administrador mudar a configuração, ela deixa de valer.)
-- (A linha 7 lista, no próprio texto, cada policy de storage reprovada e o motivo.)
-- ============================================================
with storage_reprovadas(policyname, cmd, motivo) as (
  -- Policy que cita obras-ciclo, ou policy de storage.objects para public/anon/authenticated cuja
  -- expressão (qual ou with_check) não filtra por bucket_id: as duas abririam o bucket obras-ciclo.
  select policyname, cmd,
         case when coalesce(qual, '') like '%obras-ciclo%' or coalesce(with_check, '') like '%obras-ciclo%'
              then 'cita obras-ciclo' else 'sem bucket_id' end
    from pg_policies
   where schemaname = 'storage'
     and (coalesce(qual, '') like '%obras-ciclo%' or coalesce(with_check, '') like '%obras-ciclo%'
          or (tablename = 'objects'
              and roles && array['public', 'anon', 'authenticated']::name[]
              and ((qual is not null and qual not like '%bucket_id%')
                   or (with_check is not null and with_check not like '%bucket_id%')
                   or (qual is null and with_check is null))))
),
v(n, verificacao, ok) as (values
  (1, 'as oito tabelas obras_ciclo_* existem com RLS ligada',
      (select count(*) from pg_class
        where relnamespace = 'public'::regnamespace and relrowsecurity
          and relname in ('obras_ciclo_conferencia', 'obras_ciclo_conferencia_item', 'obras_ciclo_operador',
                          'obras_ciclo_contato', 'obras_ciclo_envio', 'obras_ciclo_config', 'obras_ciclo_cliente',
                          'obras_ciclo_prova')) = 8),
  (2, 'leitura com obras_has_access() nas oito',
      (select count(*) from pg_policies
        where schemaname = 'public' and tablename like 'obras\_ciclo\_%' and cmd = 'SELECT'
          and qual like '%obras_has_access()%') = 8),
  (3, 'escrita direta só em contato (insert, update), config e cliente (update)',
      (select string_agg(tablename || ':' || cmd, ',' order by tablename, cmd) from pg_policies
        where schemaname = 'public' and tablename like 'obras\_ciclo\_%' and cmd <> 'SELECT')
      = 'obras_ciclo_cliente:UPDATE,obras_ciclo_config:UPDATE,obras_ciclo_contato:INSERT,obras_ciclo_contato:UPDATE'),
  (4, 'config e cliente: update só administrador',
      (select count(*) from pg_policies
        where schemaname = 'public' and tablename in ('obras_ciclo_config', 'obras_ciclo_cliente') and cmd = 'UPDATE'
          and qual like '%obras_is_admin()%' and with_check like '%obras_is_admin()%') = 2),
  (5, 'anon não lê; authenticated não escreve em envio, conferência, item, prova e operador',
      not has_table_privilege('anon', 'public.obras_ciclo_contato', 'select')
      and not has_table_privilege('anon', 'public.obras_ciclo_envio', 'select')
      and not has_table_privilege('authenticated', 'public.obras_ciclo_envio', 'insert')
      and not has_table_privilege('authenticated', 'public.obras_ciclo_conferencia', 'insert')
      and not has_table_privilege('authenticated', 'public.obras_ciclo_conferencia_item', 'update')
      and not has_table_privilege('authenticated', 'public.obras_ciclo_prova', 'insert')
      and not has_table_privilege('authenticated', 'public.obras_ciclo_operador', 'insert')
      and not has_table_privilege('authenticated', 'public.obras_ciclo_contato', 'delete')),
  (6, 'bucket obras-ciclo privado, 25 MB',
      exists (select 1 from storage.buckets where id = 'obras-ciclo' and not public and file_size_limit = 26214400)),
  (7, 'storage: nenhuma policy cita obras-ciclo e nenhuma policy de objects para public/anon/authenticated fica sem bucket_id'
      || coalesce(' — reprovadas: ' || (select string_agg(policyname || ' (' || cmd || ', ' || motivo || ')', '; '
                                                          order by policyname)
                                          from storage_reprovadas), ''),
      not exists (select 1 from storage_reprovadas)),
  (8, 'as cinco funções: security definer com search_path = public',
      (select count(*) from pg_proc
        where oid in ('public.obras_ciclo_gravar_conferencia(text, text, text, int, int, jsonb, jsonb)'::regprocedure,
                      'public.obras_ciclo_aplicar_conferencia(uuid)'::regprocedure,
                      'public.obras_ciclo_ignorar_item(uuid, text)'::regprocedure,
                      'public.obras_ciclo_registrar_aprovacao(uuid, date, text, text)'::regprocedure,
                      'public.obras_ciclo_faturado_lote(uuid[])'::regprocedure)
          and prosecdef and proconfig @> array['search_path=public']
          and prosrc like '%obras_has_access() is not true%') = 5),
  (9, 'authenticated executa as cinco; anon nenhuma; service_role lê o faturado em lote',
      has_function_privilege('service_role', 'public.obras_ciclo_faturado_lote(uuid[])', 'execute')
      and (select bool_and(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'))
         from unnest(array['public.obras_ciclo_gravar_conferencia(text, text, text, int, int, jsonb, jsonb)',
                           'public.obras_ciclo_aplicar_conferencia(uuid)',
                           'public.obras_ciclo_ignorar_item(uuid, text)',
                           'public.obras_ciclo_registrar_aprovacao(uuid, date, text, text)',
                           'public.obras_ciclo_faturado_lote(uuid[])']) f)),
  (10, 'histórico aceita fat_pedido e mantém os 22 campos atuais',
      (select array_agg(m[1] order by m[1])
         from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''', 'g') as m
        where c.conrelid = 'public.obras_historico'::regclass and c.conname = 'obras_historico_campo_check')
      = (select array_agg(x order by x) from unnest(array[
          'pcm','equipe','prioridade','inicio_plan','duracao','liberado_por','liberado_em','os_aprovada_em',
          'tipo','valor','origem','analista_cliente','mau_uso','etapa','marco_exec_fim','marco_relatorio',
          'marco_fechou_os','marco_liberou_fat','marco_faturou','diario_agendado_ate','modalidade',
          'faturamento parcial','fat_pedido']) x)),
  (11, 'carga de obras_ciclo_cliente: DPSP liberação 7 dias, D1000 sem liberação 30 dias, desligados',
      (select string_agg(cliente || ':' || extrato || ':' || inclui_liberacao::text || ':' || dias_aviso_conferencia, ','
                         order by cliente) from public.obras_ciclo_cliente)
      = 'D1000:desligado:false:30,DPSP:desligado:true:7'),
  (12, 'oito operadores DPSP ativos',
      (select count(*) from public.obras_ciclo_operador where cliente = 'DPSP' and ativo) = 8),
  (13, 'config com uma linha só',
      (select count(*) from public.obras_ciclo_config) = 1),
  (14, 'índice único parcial de envio (tipo, cliente, referência) para ok/parcial',
      exists (select 1 from pg_indexes
               where schemaname = 'public' and indexname = 'obras_ciclo_envio_uma_vez_por_dia'
                 and indexdef like 'CREATE UNIQUE INDEX%' and indexdef like '%WHERE%')),
  (15, 'gatilhos de autoria na conferência e na prova',
      (select count(*) from pg_trigger
        where not tgisinternal
          and ((tgname = 'obras_ciclo_conferencia_autor' and tgrelid = 'public.obras_ciclo_conferencia'::regclass)
            or (tgname = 'obras_ciclo_prova_autor' and tgrelid = 'public.obras_ciclo_prova'::regclass))) = 2),
  (16, 'authenticated não executa as funções de gatilho',
      not has_function_privilege('authenticated', 'public.obras_ciclo_conferencia_autor()', 'execute')
      and not has_function_privilege('authenticated', 'public.obras_ciclo_prova_autor()', 'execute'))
)
select n, verificacao, case when ok then 'OK' else '*** FALHOU ***' end as resultado from v
union all
select 99, 'RESUMO: ' || count(*) filter (where ok) || '/' || count(*) || ' OK', null from v
order by n;
