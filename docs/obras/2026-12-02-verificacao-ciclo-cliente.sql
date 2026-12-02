-- ============================================================
-- Teste de comportamento de sdd-sql-obras-ciclo-cliente.sql (ciclo do cliente nos SPOTs, Frente 1)
--
-- NÃO EXECUTADO. Rodar só com o ok do Jose, no SQL Editor, projeto iyytcavcgukfjnjjrerx.
-- Pode rodar ANTES de aplicar a migration: ela vem copiada aqui, dentro da transação, entre as
-- linhas ">>> MIGRATION" e "<<< MIGRATION" (o teste __tests__/sql-obras-ciclo-cliente.test.ts
-- confere que a cópia é idêntica ao arquivo). Depois de aplicada também roda (a migration é idempotente).
--
-- Rodar o arquivo INTEIRO de uma vez. NÃO GRAVA NADA: tudo roda numa transação e o bloco final
-- termina em erro de propósito (desfaz tudo, inclusive as tabelas, o bucket e o check do histórico).
-- Enquanto roda, obras_historico fica travada pela troca do check: leva segundos, mas rodar fora do
-- horário de uso.
-- A mensagem de erro final é o relatório:
--   "RESUMO: N/N OK"               -> tudo certo
--   "RESUMO: x/N OK — FALHOU: ..." -> parar e não aplicar
-- Sem a linha "RESUMO" = algo quebrou antes (erro diferente do esperado).
--
-- Padrão de docs/obras/2026-11-01-verificacao-obras-spot-financeiro.sql: cada teste roda num bloco
-- do $$ ... $$ que termina em erro (o esperado, ou raise 'ok:...'), o que desfaz o que ele fez,
-- inclusive a troca de role. Booleanos como t/f.
--   * pg_temp.jwt(email): JWT simulado como postgres;
--   * pg_temp.como(role, email): troca a role (authenticated / anon) com o JWT daquele e-mail
--     (testa GRANT e RLS de verdade);
--   * pg_temp.rec(msg, tag): 'RECUSADO' quando a mensagem tem a tag OU é recusa de RLS;
--   * pg_temp.atualiza(obra, mudanca): item de atualização com o estado ATUAL da OS como esperado
--     (o que a rota grava no passo "Ler");
--   * datas relativas a hoje em São Paulo (pg_temp.hoje()); no texto, HOJE / HOJE-n.
--
-- Fixture (só dentro da transação; e-mails .invalid, nada pessoal):
--   D1 TESTE-CICLO-D1 (SPOT DPSP, aprovarOS, sem aprovação, R$ 1.000,00, relatório 20/11)
--   D2 TESTE-CICLO-D2 (SPOT DPSP, fecharOS, aprovada 10/11, R$ 500,00)
--   D3 TESTE-CICLO-D3 (SPOT DPSP, aprovarOS, sem aprovação, R$ 700,00, relatório 15/11)
--   D4 TESTE-CICLO-D4 (SPOT DPSP, relatorio, sem aprovação e sem marcos)
--   P1 TESTE-CICLO-P1 (SPOT D1000, aprovarOS, sem aprovação, sem marcos)
--   P2 TESTE-CICLO-P2 (SPOT D1000, pendFat, pedido 4500000001)
--   P3 TESTE-CICLO-P3 (SPOT D1000, pendFat, sem pedido)
--   P4 TESTE-CICLO-P4 (SPOT D1000, aprovarOS JÁ aprovada, como as 18 de 02/12)
--   O1 TESTE-CICLO-O1 (OBRA D1000, engenheiro eng.o)
--   nota externa de R$ 123,45 em D1 (para o faturado em lote)
--   acesso ao Obras: usuario.obras (sem.acesso não tem)
-- "Administrador" = o primeiro e-mail com nivel 'administrador' em hub_user_roles.
-- ============================================================

begin;

-- >>> MIGRATION (cópia literal de sdd-sql-obras-ciclo-cliente.sql entre "begin;" e "commit;"; não editar aqui)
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
-- <<< MIGRATION

create temp table _v (n int, teste text, esperado text, obtido text) on commit drop;

create function pg_temp.jwt(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
                    case when p_email is null then ''
                         else json_build_object('email', p_email, 'role', 'authenticated')::text end,
                    true);
$$;

create function pg_temp.como(p_role text, p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
                    case when p_email is null then ''
                         else json_build_object('email', p_email, 'role', p_role)::text end,
                    true);
  select set_config('role', p_role, true);
$$;

create function pg_temp.reg(p_n int, p_teste text, p_esperado text, p_obtido text) returns void language sql as $$
  insert into _v values (p_n, p_teste, p_esperado, p_obtido);
$$;

create function pg_temp.tf(p boolean) returns text language sql as $$
  select case when p then 't' when not p then 'f' else 'NULL' end;
$$;

create function pg_temp.rec(p_msg text, p_tag text) returns text language sql as $$
  select case when strpos(p_msg, p_tag) > 0 or strpos(p_msg, 'row-level security') > 0
              then 'RECUSADO' else p_msg end;
$$;

-- 'ok:...' e 'RECUSADO' têm de ser IGUAIS; mensagens de erro esperadas, por trecho.
create function pg_temp.passou(p_obtido text, p_esperado text) returns boolean language sql as $$
  select coalesce(case when p_esperado like 'ok:%' or p_esperado = 'RECUSADO' then p_obtido = p_esperado
                       else strpos(p_obtido, p_esperado) > 0 end, false);
$$;

create function pg_temp.admin_email() returns text language sql as $$
  select lower(trim(user_email)) from public.hub_user_roles where nivel = 'administrador' order by lower(trim(user_email)) limit 1;
$$;

-- Como a rota do cron das cobranças: service role, JWT sem e-mail (auth.role() = 'service_role').
create function pg_temp.servico() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role": "service_role"}', true);
  select set_config('role', 'service_role', true);
$$;

create function pg_temp.hoje() returns date language sql as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

create function pg_temp.br(p date) returns text language sql as $$
  select to_char(p, 'DD/MM/YYYY');
$$;

-- Troca as datas de hoje por HOJE / HOJE-n no texto (o esperado não depende do dia em que roda).
create function pg_temp.rel(p text) returns text language sql as $$
  select replace(replace(replace(replace(p,
           pg_temp.br(pg_temp.hoje() - 5), 'HOJE-5'),
           pg_temp.br(pg_temp.hoje() - 2), 'HOJE-2'),
           pg_temp.br(pg_temp.hoje() - 1), 'HOJE-1'),
           pg_temp.br(pg_temp.hoje()), 'HOJE');
$$;

-- Item de atualização com o estado atual da OS como "estado esperado".
create function pg_temp.atualiza(p_obra uuid, p_mudanca jsonb) returns jsonb language sql as $$
  select jsonb_build_object('obra_id', o.id, 'os', o.os, 'tipo', 'atualiza', 'regra', 'teste',
                            'estado_esperado', jsonb_build_object('etapa', o.etapa, 'aprovacao', o.aprovacao,
                                                                  'valor', o.valor, 'fat_pedido', o.fat_pedido),
                            'mudanca', p_mudanca, 'texto', 'teste')
    from public.obras_obra o where o.id = p_obra;
$$;

create function pg_temp.divergencia(p_obra uuid, p_os text) returns jsonb language sql as $$
  select jsonb_build_object('obra_id', p_obra, 'os', p_os, 'tipo', 'divergencia', 'regra', 'div_valor',
                            'estado_esperado', null, 'mudanca', null, 'texto', 'valor diferente');
$$;

-- Grava a conferência com o usuário da sessão (o passo "Ler").
create function pg_temp.conf(p_cliente text, p_itens jsonb) returns uuid language sql as $$
  select public.obras_ciclo_gravar_conferencia(p_cliente, 'conferencias/teste-ciclo.xlsx', 'teste-ciclo.xlsx',
                                               10, jsonb_array_length(p_itens), '{}'::jsonb, p_itens);
$$;

-- resultado[:motivo] do item da OS nesta conferência
create function pg_temp.item(p_conf uuid, p_obra uuid) returns text language sql as $$
  select string_agg(resultado || coalesce(':' || motivo_resultado, ''), ',')
    from public.obras_ciclo_conferencia_item where conferencia_id = p_conf and obra_id = p_obra;
$$;

-- histórico da OS: bloco:campo:de>para, em ordem
create function pg_temp.hist(p_obra uuid) returns text language sql as $$
  select pg_temp.rel(string_agg(bloco || ':' || campo || ':' || coalesce(de, '-') || '>' || coalesce(para, '-'), ' ; '
                                order by bloco, campo))
    from public.obras_historico where obra_id = p_obra;
$$;

select pg_temp.jwt(null);

-- Fixture (sem JWT)
insert into public.obras_obra (id, os, modalidade, cliente, engenheiro_email, etapa, valor, aprovacao, os_aprovada,
                               marco_os_aprov, marco_exec_fim, marco_relatorio, fat_pedido, desde_etapa)
values
  ('00000000-0000-4000-8000-0000000c1c01', 'TESTE-CICLO-D1', 'spot', 'DPSP', null, 'aprovarOS', 1000.00, null, false,
   null, null, date '2026-11-20', null, date '2026-11-20'),
  ('00000000-0000-4000-8000-0000000c1c02', 'TESTE-CICLO-D2', 'spot', 'DPSP', null, 'fecharOS', 500.00, date '2026-11-10', true,
   date '2026-11-10', date '2026-11-05', date '2026-11-06', null, date '2026-11-10'),
  ('00000000-0000-4000-8000-0000000c1c03', 'TESTE-CICLO-D3', 'spot', 'DPSP', null, 'aprovarOS', 700.00, null, false,
   null, date '2026-11-15', date '2026-11-15', null, date '2026-11-15'),
  ('00000000-0000-4000-8000-0000000c1c04', 'TESTE-CICLO-D4', 'spot', 'DPSP', null, 'relatorio', 600.00, null, false,
   null, null, null, null, date '2026-11-25'),
  ('00000000-0000-4000-8000-0000000c1c11', 'TESTE-CICLO-P1', 'spot', 'D1000', null, 'aprovarOS', 300.00, null, false,
   null, null, null, null, date '2026-11-25'),
  ('00000000-0000-4000-8000-0000000c1c12', 'TESTE-CICLO-P2', 'spot', 'D1000', null, 'pendFat', 400.00, date '2026-10-01', true,
   date '2026-10-01', date '2026-09-20', date '2026-09-21', '4500000001', date '2026-10-20'),
  ('00000000-0000-4000-8000-0000000c1c13', 'TESTE-CICLO-P3', 'spot', 'D1000', null, 'pendFat', 450.00, date '2026-10-01', true,
   date '2026-10-01', date '2026-09-20', date '2026-09-21', null, date '2026-10-20'),
  ('00000000-0000-4000-8000-0000000c1c14', 'TESTE-CICLO-P4', 'spot', 'D1000', null, 'aprovarOS', 250.00, date '2026-11-01', true,
   date '2026-11-01', date '2026-10-25', date '2026-10-26', null, date '2026-11-01'),
  ('00000000-0000-4000-8000-0000000c1c21', 'TESTE-CICLO-O1', 'obra', 'D1000', 'eng.o@teste.invalid', 'andamento', 2000.00, null, false,
   null, null, null, null, null);

insert into public.hub_system_access (user_email, system_slug, has_access, granted_by)
values ('usuario.obras@teste.invalid', 'obras', true, 'verificacao-ciclo');

insert into public.obras_nota_externa (obra_id, nfse, emitida_em, valor_centavos, criado_por)
values ('00000000-0000-4000-8000-0000000c1c01', 'TESTE-7001', date '2026-11-30', 12345, 'carga@teste.invalid'),
       ('00000000-0000-4000-8000-0000000c1c21', 'TESTE-7002', date '2026-11-30', 99999, 'carga@teste.invalid');

do $$ begin
  raise exception 'ok:%', (select count(*) from public.obras_obra where os like 'TESTE-CICLO-%')
                          || '|' || pg_temp.tf(pg_temp.admin_email() is not null)
                          || '|' || (select count(*) from public.obras_ciclo_cliente where cliente in ('DPSP', 'D1000'));
exception when others then
  perform pg_temp.reg(1, 'fixture: 9 OS de teste, há administrador, configuração da DPSP e da D1000', 'ok:9|t|2', sqlerrm);
end $$;

-- ============================================================
-- Conferência: aplicar
-- ============================================================
do $$
declare v_itens jsonb; v_conf uuid; r jsonb;
begin
  v_itens := jsonb_build_array(pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c01',
               jsonb_build_object('aprovacao', pg_temp.hoje() - 5, 'etapa', 'fecharOS')));
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  v_conf := pg_temp.conf('DPSP', v_itens);
  r := public.obras_ciclo_aplicar_conferencia(v_conf);
  raise exception 'ok:%|%/%|%|%',
    (select etapa from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c01'),
    r ->> 'aplicados', r ->> 'pulados',
    (select pg_temp.tf(aprovacao = pg_temp.hoje() - 5 and os_aprovada and marco_os_aprov = pg_temp.hoje() - 5
                       and marco_exec_fim = pg_temp.hoje() and marco_relatorio = date '2026-11-20'
                       and desde_etapa = pg_temp.hoje() and atualizacao = pg_temp.hoje()
                       and etapa_por = 'usuario.obras@teste.invalid' and etapa_em is not null
                       and marco_fechou_os is null)
       from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c01'),
    pg_temp.item(v_conf, '00000000-0000-4000-8000-0000000c1c01') || '/'
      || (select situacao || ':' || aplicada_por from public.obras_ciclo_conferencia where id = v_conf);
exception when others then
  perform pg_temp.reg(2, 'aprovação DPSP aplicada: aprovarOS -> fecharOS, trio da aprovação, marcos só se vazios, quem = JWT',
    'ok:fecharOS|1/0|t|aplicado/aplicada:usuario.obras@teste.invalid', sqlerrm);
end $$;

do $$
declare v_itens jsonb; v_conf uuid;
begin
  v_itens := jsonb_build_array(pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c01',
               jsonb_build_object('aprovacao', pg_temp.hoje() - 5, 'etapa', 'fecharOS')));
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  v_conf := pg_temp.conf('DPSP', v_itens);
  perform public.obras_ciclo_aplicar_conferencia(v_conf);
  raise exception 'ok:%|%', pg_temp.hist('00000000-0000-4000-8000-0000000c1c01'),
    (select pg_temp.tf(bool_and(motivo = 'Relatório do desk DPSP de ' || pg_temp.br(pg_temp.hoje())
                                and quem = 'usuario.obras@teste.invalid'))
       from public.obras_historico where obra_id = '00000000-0000-4000-8000-0000000c1c01');
exception when others then
  perform pg_temp.reg(3, 'histórico da aprovação DPSP: Autorização + Esteira, motivo "Relatório do desk DPSP de dd/mm/aaaa", quem = JWT',
    'ok:Autorização:os_aprovada_em:->HOJE-5 ; Esteira:etapa:Executado - pendente aprovação OS>Fechar OS ; Esteira:marco_exec_fim:->HOJE|t',
    sqlerrm);
end $$;

do $$
declare v_itens jsonb; v_conf uuid; r jsonb;
begin
  v_itens := jsonb_build_array(pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c02',
               jsonb_build_object('etapa', 'pendFat', 'fechou_os', pg_temp.hoje() - 2)));
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  v_conf := pg_temp.conf('DPSP', v_itens);
  r := public.obras_ciclo_aplicar_conferencia(v_conf);
  raise exception 'ok:%|%|%|%', r ->> 'aplicados',
    (select etapa from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c02'),
    (select pg_temp.tf(marco_fechou_os = pg_temp.hoje() - 2 and desde_etapa = pg_temp.hoje() - 2
                       and marco_exec_fim = date '2026-11-05' and marco_relatorio = date '2026-11-06'
                       and aprovacao = date '2026-11-10' and marco_liberou_fat is null)
       from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c02'),
    pg_temp.hist('00000000-0000-4000-8000-0000000c1c02');
exception when others then
  perform pg_temp.reg(4, 'Resolvido no desk: pendFat com a data de fechamento (marco_fechou_os e desde_etapa = data do cliente)',
    'ok:1|pendFat|t|Esteira:etapa:Fechar OS>Pendente faturamento ; Esteira:marco_fechou_os:->HOJE-2', sqlerrm);
end $$;

do $$
declare v_itens jsonb; v_conf uuid; r jsonb;
begin
  v_itens := jsonb_build_array(
    pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c01', jsonb_build_object('aprovacao', pg_temp.hoje() - 1, 'etapa', 'fecharOS')),
    pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c03', jsonb_build_object('aprovacao', pg_temp.hoje() - 1, 'etapa', 'fecharOS')));
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  v_conf := pg_temp.conf('DPSP', v_itens);
  -- alguém mexeu na OS entre "Ler" e "Aplicar"
  update public.obras_obra set valor = 701.00 where id = '00000000-0000-4000-8000-0000000c1c03';
  r := public.obras_ciclo_aplicar_conferencia(v_conf);
  raise exception 'ok:%/%|%|%|%', r ->> 'aplicados', r ->> 'pulados',
    pg_temp.item(v_conf, '00000000-0000-4000-8000-0000000c1c03'),
    (select etapa || ':' || coalesce(aprovacao::text, 'null') from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c03'),
    (select etapa from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c01');
exception when others then
  perform pg_temp.reg(5, 'item pulado por estado mudado (valor mexido entre Ler e Aplicar); o outro item aplica',
    'ok:1/1|pulado:estado mudou|aprovarOS:null|fecharOS', sqlerrm);
end $$;

do $$
declare v_itens jsonb; v_conf uuid;
begin
  v_itens := jsonb_build_array(pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c01',
               jsonb_build_object('aprovacao', pg_temp.hoje() - 1, 'etapa', 'fecharOS')));
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  v_conf := pg_temp.conf('DPSP', v_itens);
  perform public.obras_ciclo_aplicar_conferencia(v_conf);
  perform public.obras_ciclo_aplicar_conferencia(v_conf);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(6, 'conferência aplicada duas vezes é recusada na segunda', 'OBRAS_CICLO: conferência já aplicada', sqlerrm);
end $$;

do $$
declare v_itens jsonb; v_conf uuid; r jsonb;
begin
  v_itens := jsonb_build_array(
    pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c12', '{"pedido": "4500000999"}'::jsonb),
    pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c13', '{"pedido": "4500000777"}'::jsonb));
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  v_conf := pg_temp.conf('D1000', v_itens);
  r := public.obras_ciclo_aplicar_conferencia(v_conf);
  raise exception 'ok:%/%|%|%|%|%|%', r ->> 'aplicados', r ->> 'pulados',
    pg_temp.item(v_conf, '00000000-0000-4000-8000-0000000c1c12'),
    (select fat_pedido from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c12'),
    (select fat_pedido || ':' || etapa from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c13'),
    pg_temp.hist('00000000-0000-4000-8000-0000000c1c13'),
    (select pg_temp.tf(bool_and(motivo = 'Consolidado Profarma de ' || pg_temp.br(pg_temp.hoje())))
       from public.obras_historico where obra_id = '00000000-0000-4000-8000-0000000c1c13');
exception when others then
  perform pg_temp.reg(7, 'fat_pedido não sobrescreve: OS com outro pedido fica pulada; OS sem pedido grava, com histórico Esteira',
    'ok:1/1|pulado:pedido já gravado na OS|4500000001|4500000777:pendFat|Esteira:fat_pedido:->4500000777|t', sqlerrm);
end $$;

do $$
declare v_itens jsonb; v_conf uuid;
begin
  v_itens := jsonb_build_array(pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c11',
               jsonb_build_object('aprovacao', pg_temp.hoje() - 1, 'etapa', 'fecharOS')));
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  v_conf := pg_temp.conf('DPSP', v_itens);
  perform public.obras_ciclo_aplicar_conferencia(v_conf);
  raise exception 'ok:%|%', pg_temp.item(v_conf, '00000000-0000-4000-8000-0000000c1c11'),
    (select etapa from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c11');
exception when others then
  perform pg_temp.reg(8, 'OS da D1000 numa conferência da DPSP fica pulada e não muda',
    'ok:pulado:OS fora do SPOT do cliente da conferência|aprovarOS', sqlerrm);
end $$;

do $$
declare v_itens jsonb; v_conf uuid; r jsonb;
begin
  v_itens := jsonb_build_array(
    pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c01', '{"aprovacao": "data-ruim", "etapa": "fecharOS"}'::jsonb),
    pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c03', jsonb_build_object('aprovacao', pg_temp.hoje() - 1, 'etapa', 'fecharOS')));
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  v_conf := pg_temp.conf('DPSP', v_itens);
  r := public.obras_ciclo_aplicar_conferencia(v_conf);
  raise exception 'ok:%/%|%|%|%', r ->> 'aplicados', r ->> 'pulados',
    pg_temp.tf(pg_temp.item(v_conf, '00000000-0000-4000-8000-0000000c1c01') like 'pulado:erro: %'),
    (select etapa from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c01'),
    (select etapa from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c03');
exception when others then
  perform pg_temp.reg(9, 'erro num item (data ilegível) vira pulado com o erro e não desfaz o outro',
    'ok:1/1|t|aprovarOS|fecharOS', sqlerrm);
end $$;

-- ============================================================
-- Conferência: gravar e ignorar
-- ============================================================
do $$
declare v_itens jsonb; v_conf uuid;
begin
  v_itens := jsonb_build_array(
    pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c01', jsonb_build_object('aprovacao', pg_temp.hoje() - 1, 'etapa', 'fecharOS')),
    pg_temp.divergencia('00000000-0000-4000-8000-0000000c1c03', 'TESTE-CICLO-D3'),
    pg_temp.divergencia(null, 'TESTE-CICLO-FORA'));
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  v_conf := pg_temp.conf('DPSP', v_itens);
  raise exception 'ok:%|%',
    (select enviado_por || ':' || situacao || ':' || cruzadas from public.obras_ciclo_conferencia where id = v_conf),
    (select string_agg(tipo || ':' || resultado || ':' || coalesce(obra_id::text, 'sem OS'), ',' order by tipo, os)
       from public.obras_ciclo_conferencia_item where conferencia_id = v_conf);
exception when others then
  perform pg_temp.reg(10, 'gravar: enviado_por = e-mail do JWT; itens de atualização e divergência (inclusive sem OS) pendentes',
    'ok:usuario.obras@teste.invalid:lida:3|atualiza:pendente:00000000-0000-4000-8000-0000000c1c01,'
    || 'divergencia:pendente:00000000-0000-4000-8000-0000000c1c03,divergencia:pendente:sem OS', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  perform pg_temp.conf('DPSP', jsonb_build_array(jsonb_build_object(
    'obra_id', '00000000-0000-4000-8000-0000000c1c01', 'os', 'TESTE-CICLO-D1', 'tipo', 'atualiza', 'regra', 'teste',
    'mudanca', jsonb_build_object('etapa', 'fecharOS'), 'texto', 'sem estado esperado')));
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(11, 'gravar recusa item de atualização sem estado esperado',
    'OBRAS_CICLO: item de atualização sem OS, estado esperado ou mudança', sqlerrm);
end $$;

do $$
declare v_itens jsonb; v_conf uuid; v_div uuid; v_atu uuid; v text;
begin
  v_itens := jsonb_build_array(
    pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c01', jsonb_build_object('aprovacao', pg_temp.hoje() - 1, 'etapa', 'fecharOS')),
    pg_temp.divergencia('00000000-0000-4000-8000-0000000c1c03', 'TESTE-CICLO-D3'));
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  v_conf := pg_temp.conf('DPSP', v_itens);
  select id into v_div from public.obras_ciclo_conferencia_item where conferencia_id = v_conf and tipo = 'divergencia';
  select id into v_atu from public.obras_ciclo_conferencia_item where conferencia_id = v_conf and tipo = 'atualiza';
  begin
    perform public.obras_ciclo_ignorar_item(v_div, '   ');
    v := 'passou';
  exception when others then v := pg_temp.tf(strpos(sqlerrm, 'informe o motivo') > 0);
  end;
  perform public.obras_ciclo_ignorar_item(v_div, 'Conferido com o desk');
  v := v || '|' || (select resultado || ':' || motivo_resultado || ':' || resolvido_por
                      from public.obras_ciclo_conferencia_item where id = v_div);
  begin
    perform public.obras_ciclo_ignorar_item(v_atu, 'não é divergência');
    v := v || '|passou';
  exception when others then v := v || '|' || pg_temp.tf(strpos(sqlerrm, 'só divergência pendente') > 0);
  end;
  begin
    perform public.obras_ciclo_ignorar_item(v_div, 'de novo');
    v := v || '|passou';
  exception when others then v := v || '|' || pg_temp.tf(strpos(sqlerrm, 'só divergência pendente') > 0);
  end;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(12, 'ignorar: motivo obrigatório; só divergência pendente (não atualização, não duas vezes)',
    'ok:t|ignorado:Conferido com o desk:usuario.obras@teste.invalid|t|t', sqlerrm);
end $$;

-- ============================================================
-- Aprovação da D1000 pela fila do Gabriel
-- ============================================================
do $$ begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  perform public.obras_ciclo_registrar_aprovacao('00000000-0000-4000-8000-0000000c1c01', pg_temp.hoje(), null, null);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(13, 'aprovação D1000 recusada para OS da DPSP', 'OBRAS_CICLO: só OS SPOT da D1000', sqlerrm);
end $$;

do $$
declare r jsonb;
begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  r := public.obras_ciclo_registrar_aprovacao('00000000-0000-4000-8000-0000000c1c11', pg_temp.hoje() - 1,
         'provas/00000000-0000-4000-8000-0000000c1c11/teste-email.msg', 'email da analista.msg');
  raise exception 'ok:%|%|%|%|%', r ->> 'etapa',
    (select pg_temp.tf(etapa = 'fecharOS' and aprovacao = pg_temp.hoje() - 1 and os_aprovada
                       and marco_os_aprov = pg_temp.hoje() - 1 and marco_exec_fim = pg_temp.hoje()
                       and marco_relatorio = pg_temp.hoje() and desde_etapa = pg_temp.hoje()
                       and etapa_por = 'usuario.obras@teste.invalid')
       from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c11'),
    (select marco || ':' || nome || ':' || criado_por from public.obras_ciclo_prova
      where obra_id = '00000000-0000-4000-8000-0000000c1c11'),
    pg_temp.hist('00000000-0000-4000-8000-0000000c1c11'),
    (select pg_temp.tf(bool_and(motivo = 'E-mail da analista D1000' and quem = 'usuario.obras@teste.invalid'))
       from public.obras_historico where obra_id = '00000000-0000-4000-8000-0000000c1c11');
exception when others then
  perform pg_temp.reg(14, 'aprovação D1000 registrada: Fechar OS, trio, marcos, prova com criado_por = JWT, motivo "E-mail da analista D1000"',
    'ok:fecharOS|t|aprovacao:email da analista.msg:usuario.obras@teste.invalid|'
    || 'Autorização:os_aprovada_em:->HOJE-1 ; Esteira:etapa:Executado - pendente aprovação OS>Fechar OS ; '
    || 'Esteira:marco_exec_fim:->HOJE ; Esteira:marco_relatorio:->HOJE|t', sqlerrm);
end $$;

do $$
declare v text := '';
begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  begin
    perform public.obras_ciclo_registrar_aprovacao('00000000-0000-4000-8000-0000000c1c11', pg_temp.hoje() + 1, null, null);
    v := 'passou';
  exception when others then v := pg_temp.tf(strpos(sqlerrm, 'vazia ou futura') > 0);
  end;
  begin
    perform public.obras_ciclo_registrar_aprovacao('00000000-0000-4000-8000-0000000c1c11', null, null, null);
    v := v || '|passou';
  exception when others then v := v || '|' || pg_temp.tf(strpos(sqlerrm, 'vazia ou futura') > 0);
  end;
  raise exception 'ok:%|%', v,
    (select etapa || ':' || coalesce(aprovacao::text, 'null') from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c11');
exception when others then
  perform pg_temp.reg(15, 'aprovação D1000 com data futura ou vazia recusada; a OS não muda', 'ok:t|t|aprovarOS:null', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  perform public.obras_ciclo_registrar_aprovacao('00000000-0000-4000-8000-0000000c1c14', pg_temp.hoje(), null, null);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(16, 'aprovação D1000 recusada quando a OS já tem aprovação', 'OBRAS_CICLO: a OS já tem aprovação', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  perform public.obras_ciclo_registrar_aprovacao('00000000-0000-4000-8000-0000000c1c13', pg_temp.hoje(), null, null);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(17, 'aprovação D1000 recusada fora de Executado - pendente aprovação OS',
    'OBRAS_CICLO: a OS não está em Executado - pendente aprovação OS', sqlerrm);
end $$;

-- ============================================================
-- Faturado em lote
-- ============================================================
do $$ begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  raise exception 'ok:%', (select string_agg(obra_id::text || '=' || faturado_centavos, ',')
                             from public.obras_ciclo_faturado_lote(array['00000000-0000-4000-8000-0000000c1c01',
                                                                         '00000000-0000-4000-8000-0000000c1c21']::uuid[]));
exception when others then
  perform pg_temp.reg(18, 'faturado em lote: só SPOT (a OBRA fica de fora), com a nota externa',
    'ok:00000000-0000-4000-8000-0000000c1c01=12345', sqlerrm);
end $$;

-- ============================================================
-- Acesso
-- ============================================================
do $$
declare v text := '';
begin
  perform pg_temp.como('authenticated', 'sem.acesso@teste.invalid');
  begin perform pg_temp.conf('DPSP', '[]'::jsonb); v := v || 'passou';
  exception when others then v := v || sqlstate; end;
  begin perform public.obras_ciclo_aplicar_conferencia(gen_random_uuid()); v := v || '|passou';
  exception when others then v := v || '|' || sqlstate; end;
  begin perform public.obras_ciclo_ignorar_item(gen_random_uuid(), 'x'); v := v || '|passou';
  exception when others then v := v || '|' || sqlstate; end;
  begin perform public.obras_ciclo_registrar_aprovacao('00000000-0000-4000-8000-0000000c1c11', pg_temp.hoje(), null, null);
        v := v || '|passou';
  exception when others then v := v || '|' || sqlstate; end;
  begin perform count(*) from public.obras_ciclo_faturado_lote(array['00000000-0000-4000-8000-0000000c1c01']::uuid[]);
        v := v || '|passou';
  exception when others then v := v || '|' || sqlstate; end;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(19, 'usuário sem acesso ao Obras recusado nas cinco funções (42501)', 'ok:42501|42501|42501|42501|42501', sqlerrm);
end $$;

do $$ begin
  perform pg_temp.como('anon', null);
  perform count(*) from public.obras_ciclo_faturado_lote(array['00000000-0000-4000-8000-0000000c1c01']::uuid[]);
  raise exception 'NAO_FALHOU';
exception when others then
  perform pg_temp.reg(20, 'anon não executa as funções do ciclo', 'permission denied', sqlerrm);
end $$;

do $$
declare v text := '';
begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  begin
    insert into public.obras_ciclo_envio (tipo, cliente, referencia, modo, resultado)
    values ('extrato', 'DPSP', date '2000-01-03', 'ativo', 'ok');
    v := 'passou';
  exception when others then v := pg_temp.rec(sqlerrm, 'permission denied');
  end;
  begin
    insert into public.obras_ciclo_conferencia (cliente, arquivo, nome_arquivo, enviado_por)
    values ('DPSP', 'x', 'x', 'usuario.obras@teste.invalid');
    v := v || '|passou';
  exception when others then v := v || '|' || pg_temp.rec(sqlerrm, 'permission denied');
  end;
  begin
    update public.obras_ciclo_conferencia_item set resultado = 'aplicado';
    v := v || '|passou';
  exception when others then v := v || '|' || pg_temp.rec(sqlerrm, 'permission denied');
  end;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(21, 'authenticated não grava envio, conferência nem item direto (só funções e service role)',
    'ok:RECUSADO|RECUSADO|RECUSADO', sqlerrm);
end $$;

do $$
declare v text := ''; v_id uuid; v_n int;
begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  insert into public.obras_ciclo_contato (cliente, nome, email, papeis)
  values ('DPSP', 'Contato Teste', 'contato@cliente.invalid', array['aprova'])
  returning id into v_id;
  update public.obras_ciclo_contato set ativo = false where id = v_id;
  get diagnostics v_n = row_count;
  v := v_n::text;
  begin
    insert into public.obras_ciclo_contato (cliente, nome, email, papeis)
    values ('DPSP', 'Contato Teste 2', 'contato2@cliente.invalid', array['manda']);
    v := v || '|passou';
  exception when others then v := v || '|' || sqlstate;
  end;
  begin
    delete from public.obras_ciclo_contato where id = v_id;
    v := v || '|passou';
  exception when others then v := v || '|' || pg_temp.rec(sqlerrm, 'permission denied');
  end;
  perform pg_temp.como('authenticated', 'sem.acesso@teste.invalid');
  begin
    insert into public.obras_ciclo_contato (cliente, nome, email, papeis)
    values ('DPSP', 'Contato Teste 3', 'contato3@cliente.invalid', array['libera']);
    v := v || '|passou';
  exception when others then v := v || '|' || pg_temp.rec(sqlerrm, 'row-level security');
  end;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(22, 'contato: usuário do Obras cadastra e desativa; papel fora da lista recusado; ninguém apaga; sem acesso não cadastra',
    'ok:1|23514|RECUSADO|RECUSADO', sqlerrm);
end $$;

do $$
declare v text := ''; v_n int; v_admin text := pg_temp.admin_email();
begin
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  update public.obras_ciclo_cliente set extrato = 'ativo' where cliente = 'DPSP';
  get diagnostics v_n = row_count;
  v := v_n::text;
  update public.obras_ciclo_config set email_gabriel = 'forjado@teste.invalid' where id = 1;
  get diagnostics v_n = row_count;
  v := v || '|' || v_n;
  perform pg_temp.como('authenticated', v_admin);
  update public.obras_ciclo_cliente set extrato = 'ensaio', ensaio_ate = pg_temp.hoje() + 14 where cliente = 'DPSP';
  get diagnostics v_n = row_count;
  v := v || '|' || v_n;
  update public.obras_ciclo_config set email_gabriel = 'gabriel@teste.invalid' where id = 1;
  get diagnostics v_n = row_count;
  v := v || '|' || v_n;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(23, 'config e configuração por cliente: só administrador altera (usuário do Obras: 0 linhas)', 'ok:0|0|1|1', sqlerrm);
end $$;

-- ============================================================
-- Envio: o mesmo envio não sai duas vezes no mesmo dia (como a rota do cron, sem JWT)
-- ============================================================
do $$
declare v text;
begin
  insert into public.obras_ciclo_envio (tipo, cliente, referencia, modo, resultado, detalhe)
  values ('extrato', 'DPSP', date '2000-01-03', 'ensaio', 'falha', 'TESTE-CICLO'),
         ('extrato', 'DPSP', date '2000-01-03', 'ensaio', 'falha', 'TESTE-CICLO'),
         ('extrato', 'DPSP', date '2000-01-03', 'ensaio', 'ok', 'TESTE-CICLO'),
         ('extrato', 'D1000', date '2000-01-03', 'ensaio', 'ok', 'TESTE-CICLO'),
         ('gabriel', null, date '2000-01-03', 'interno', 'ok', 'TESTE-CICLO');
  begin
    insert into public.obras_ciclo_envio (tipo, cliente, referencia, modo, resultado, detalhe)
    values ('extrato', 'DPSP', date '2000-01-03', 'ativo', 'parcial', 'TESTE-CICLO');
    v := 'NAO_BARROU';
  exception when unique_violation then v := 'barrado';
  end;
  begin
    insert into public.obras_ciclo_envio (tipo, cliente, referencia, modo, resultado, detalhe)
    values ('gabriel', null, date '2000-01-03', 'interno', 'ok', 'TESTE-CICLO');
    v := v || '|NAO_BARROU';
  exception when unique_violation then v := v || '|barrado';
  end;
  raise exception 'ok:%|%', v, (select count(*) from public.obras_ciclo_envio where detalhe = 'TESTE-CICLO');
exception when others then
  perform pg_temp.reg(24, 'envio duplicado barrado pelo índice (mesmo tipo, cliente e dia com ok/parcial; falha não conta; cliente nulo também)',
    'ok:barrado|barrado|5', sqlerrm);
end $$;

-- ============================================================
-- Rodada 1 da revisão: data de fechamento (validarDataFechamentoOS) e lote pelo service role
-- ============================================================
do $$
declare v_itens jsonb; v_conf uuid; r jsonb;
begin
  v_itens := jsonb_build_array(pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c04',
               jsonb_build_object('etapa', 'pendFat', 'fechou_os', pg_temp.hoje() - 5)));
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  v_conf := pg_temp.conf('DPSP', v_itens);
  r := public.obras_ciclo_aplicar_conferencia(v_conf);
  raise exception 'ok:%|%|%|%', r ->> 'aplicados',
    (select etapa from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c04'),
    (select pg_temp.tf(marco_exec_fim = pg_temp.hoje() - 5 and marco_relatorio = pg_temp.hoje() - 5
                       and marco_fechou_os = pg_temp.hoje() - 5 and desde_etapa = pg_temp.hoje() - 5)
       from public.obras_obra where id = '00000000-0000-4000-8000-0000000c1c04'),
    pg_temp.hist('00000000-0000-4000-8000-0000000c1c04');
exception when others then
  perform pg_temp.reg(25, 'Resolvido no desk com a OS em relatorio -> pendFat: marcos anteriores vazios recebem a data de fechamento, não hoje',
    'ok:1|pendFat|t|Esteira:etapa:Relatório de entrega>Pendente faturamento ; Esteira:marco_exec_fim:->HOJE-5 ; '
    || 'Esteira:marco_fechou_os:->HOJE-5 ; Esteira:marco_relatorio:->HOJE-5', sqlerrm);
end $$;

do $$
declare v_itens jsonb; v_conf uuid; r jsonb;
begin
  v_itens := jsonb_build_array(
    -- D2: aprovada em 10/11 no hub; fechamento 09/11
    pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c02', '{"etapa": "pendFat", "fechou_os": "2026-11-09"}'::jsonb),
    -- D1: a aprovação do próprio item (HOJE-1) é depois do fechamento (HOJE-2)
    pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c01',
      jsonb_build_object('aprovacao', pg_temp.hoje() - 1, 'etapa', 'pendFat', 'fechou_os', pg_temp.hoje() - 2)),
    -- D3: relatório de entrega em 15/11; fechamento 14/11
    pg_temp.atualiza('00000000-0000-4000-8000-0000000c1c03', '{"etapa": "pendFat", "fechou_os": "2026-11-14"}'::jsonb));
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  v_conf := pg_temp.conf('DPSP', v_itens);
  r := public.obras_ciclo_aplicar_conferencia(v_conf);
  raise exception 'ok:%/%|%|%|%|%', r ->> 'aplicados', r ->> 'pulados',
    pg_temp.item(v_conf, '00000000-0000-4000-8000-0000000c1c02'),
    pg_temp.item(v_conf, '00000000-0000-4000-8000-0000000c1c01'),
    pg_temp.item(v_conf, '00000000-0000-4000-8000-0000000c1c03'),
    (select string_agg(etapa || ':' || coalesce(aprovacao::text, 'null'), ',' order by os)
       from public.obras_obra where id in ('00000000-0000-4000-8000-0000000c1c01', '00000000-0000-4000-8000-0000000c1c02',
                                           '00000000-0000-4000-8000-0000000c1c03'));
exception when others then
  perform pg_temp.reg(26, 'pulado por data de fechamento anterior à aprovação (da OS ou do próprio item) ou ao relatório de entrega; nada muda',
    'ok:0/3|pulado:data de fechamento anterior à aprovação|pulado:data de fechamento anterior à aprovação|'
    || 'pulado:data de fechamento anterior ao relatório de entrega|aprovarOS:null,fecharOS:2026-11-10,aprovarOS:null', sqlerrm);
end $$;

do $$
declare v text;
begin
  perform pg_temp.servico();
  v := (select string_agg(obra_id::text || '=' || faturado_centavos, ',')
          from public.obras_ciclo_faturado_lote(array['00000000-0000-4000-8000-0000000c1c01',
                                                      '00000000-0000-4000-8000-0000000c1c21']::uuid[]));
  -- papel nulo (JWT sem role e sem e-mail) não abre a guarda
  perform pg_temp.como('authenticated', null);
  begin
    perform count(*) from public.obras_ciclo_faturado_lote(array['00000000-0000-4000-8000-0000000c1c01']::uuid[]);
    v := v || '|passou';
  exception when others then v := v || '|' || sqlstate;
  end;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(27, 'faturado em lote pelo service role (rota do cron, sem e-mail); papel nulo continua recusado',
    'ok:00000000-0000-4000-8000-0000000c1c01=12345|42501', sqlerrm);
end $$;

-- ============================================================
-- Bucket obras-ciclo: sem policy em storage.objects, só o servidor (service role) lê e grava.
-- Uma prova é posta no bucket como postgres; o usuário do Obras não a vê nem grava outra.
-- ============================================================
do $$
declare v text; v_n int;
begin
  insert into storage.objects (bucket_id, name)
  values ('obras-ciclo', 'provas/00000000-0000-4000-8000-0000000c1c11/11111111-1111-4111-8111-111111111111-teste-ciclo.pdf');
  perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');
  select count(*) into v_n from storage.objects where bucket_id = 'obras-ciclo';
  v := v_n::text;
  begin
    insert into storage.objects (bucket_id, name)
    values ('obras-ciclo', 'provas/00000000-0000-4000-8000-0000000c1c11/22222222-2222-4222-8222-222222222222-forjada.pdf');
    v := v || '|passou';
  exception when others then v := v || '|' || pg_temp.rec(sqlerrm, 'permission denied');
  end;
  raise exception 'ok:%', v;
exception when others then
  perform pg_temp.reg(28, 'bucket obras-ciclo: authenticated não lê (0 linhas) nem grava direto em storage.objects',
    'ok:0|RECUSADO', sqlerrm);
end $$;

-- ============================================================
-- Relatório (a tabela abaixo; no SQL Editor vale a mensagem do bloco final)
-- ============================================================
select n, teste, esperado, obtido,
       case when pg_temp.passou(obtido, esperado) then 'OK' else '*** FALHOU ***' end as resultado
  from _v order by n;

do $$
declare
  v_total int;
  v_ok    int;
  v_falhas text;
begin
  select count(*), count(*) filter (where pg_temp.passou(obtido, esperado)),
         string_agg(n::text || ' (' || coalesce(obtido, 'NULL') || ')', '; ' order by n)
           filter (where not pg_temp.passou(obtido, esperado))
    into v_total, v_ok, v_falhas
    from _v;
  if v_total <> 28 then
    v_falhas := coalesce(v_falhas || '; ', '') || 'só ' || v_total || ' de 28 testes rodaram';
  end if;
  raise exception 'RESUMO: %/28 OK%  (rollback: nada foi gravado)', v_ok,
    case when v_falhas is null then '' else ' — FALHOU: ' || v_falhas end
    using errcode = 'P0001';
end $$;

rollback;
