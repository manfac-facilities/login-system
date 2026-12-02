// __tests__/sql-obras-ciclo-cliente.test.ts
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const arquivo = join(process.cwd(), 'sdd-sql-obras-ciclo-cliente.sql')
const sql = existsSync(arquivo) ? readFileSync(arquivo, 'utf8') : ''
const semComentarios = sql.replace(/--[^\n]*/g, ' ')

// Corpo de uma função: do "create or replace function public.<nome>(" até o "$$;" que a fecha.
function corpo(nome: string): string {
  const i = semComentarios.search(new RegExp(`create or replace function public\\.${nome}\\(`, 'i'))
  expect(i).toBeGreaterThanOrEqual(0)
  const resto = semComentarios.slice(i)
  const fim = resto.indexOf('$$;', resto.indexOf('$$') + 2)
  return resto.slice(0, fim + 3)
}

// Bloco de "create table if not exists public.<nome> (" até o ");" que o fecha.
function tabela(nome: string): string {
  const m = semComentarios.match(new RegExp(`create table if not exists public\\.${nome} \\([\\s\\S]*?\\n\\);`, 'i'))
  return m ? m[0] : ''
}

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// As cinco RPCs e as assinaturas (contrato com as tarefas seguintes).
const RPCS: Record<string, string> = {
  obras_ciclo_gravar_conferencia: 'text, text, text, int, int, jsonb, jsonb',
  obras_ciclo_aplicar_conferencia: 'uuid',
  obras_ciclo_ignorar_item: 'uuid, text',
  obras_ciclo_registrar_aprovacao: 'uuid, date, text, text',
  obras_ciclo_faturado_lote: 'uuid[]',
}

// Colunas que as tarefas seguintes usam (nome + tipo).
const COLUNAS: Record<string, [string, string][]> = {
  obras_ciclo_conferencia: [
    ['id', 'uuid'], ['cliente', 'text'], ['arquivo', 'text'], ['nome_arquivo', 'text'], ['enviado_por', 'text'],
    ['criado_em', 'timestamptz'], ['lidas', 'int'], ['cruzadas', 'int'], ['situacao', 'text'],
    ['aplicada_em', 'timestamptz'], ['aplicada_por', 'text'], ['resumo', 'jsonb'],
  ],
  obras_ciclo_conferencia_item: [
    ['id', 'uuid'], ['conferencia_id', 'uuid'], ['obra_id', 'uuid'], ['os', 'text'], ['tipo', 'text'], ['regra', 'text'],
    ['estado_esperado', 'jsonb'], ['mudanca', 'jsonb'], ['texto', 'text'], ['resultado', 'text'],
    ['motivo_resultado', 'text'], ['resolvido_por', 'text'], ['resolvido_em', 'timestamptz'],
  ],
  obras_ciclo_operador: [['cliente', 'text'], ['nome', 'text'], ['ativo', 'boolean']],
  obras_ciclo_contato: [
    ['id', 'uuid'], ['cliente', 'text'], ['analista_cliente', 'text'], ['nome', 'text'], ['email', 'text'],
    ['papeis', 'text[]'], ['ativo', 'boolean'], ['criado_em', 'timestamptz'],
  ],
  obras_ciclo_envio: [
    ['id', 'uuid'], ['tipo', 'text'], ['cliente', 'text'], ['referencia', 'date'], ['modo', 'text'],
    ['destinatarios_previstos', 'text[]'], ['destinatarios_efetivos', 'text[]'], ['itens', 'jsonb'], ['totais', 'jsonb'],
    ['resultado', 'text'], ['detalhe', 'text'], ['enviado_em', 'timestamptz'],
  ],
  obras_ciclo_config: [['id', 'smallint'], ['email_gabriel', 'text'], ['emails_diretoria', 'text[]'], ['dias_parada_alerta', 'int']],
  obras_ciclo_cliente: [
    ['cliente', 'text'], ['extrato', 'text'], ['ensaio_ate', 'date'], ['inclui_liberacao', 'boolean'],
    ['responder_para', 'text'], ['dias_aviso_conferencia', 'int'],
  ],
  obras_ciclo_prova: [
    ['id', 'uuid'], ['obra_id', 'uuid'], ['marco', 'text'], ['caminho', 'text'], ['nome', 'text'],
    ['criado_por', 'text'], ['criado_em', 'timestamptz'],
  ],
}

// Checks de valor fechado (contrato).
const CHECKS: [string, RegExp][] = [
  ['obras_ciclo_conferencia', /cliente text not null check \(cliente in \('DPSP', 'D1000'\)\)/i],
  ['obras_ciclo_conferencia', /situacao text not null default 'lida' check \(situacao in \('lida', 'aplicada'\)\)/i],
  ['obras_ciclo_conferencia_item', /references public\.obras_ciclo_conferencia\(id\) on delete cascade/i],
  ['obras_ciclo_conferencia_item', /tipo text not null check \(tipo in \('atualiza', 'divergencia'\)\)/i],
  ['obras_ciclo_conferencia_item', /resultado text not null default 'pendente' check \(resultado in \('pendente', 'aplicado', 'pulado', 'ignorado'\)\)/i],
  ['obras_ciclo_contato', /check \(papeis <@ array\['aprova', 'libera', 'copia'\]::text\[\]\)/i],
  ['obras_ciclo_contato', /ativo boolean not null default true/i],
  ['obras_ciclo_envio', /tipo text not null check \(tipo in \('extrato', 'gabriel', 'diretoria'\)\)/i],
  ['obras_ciclo_envio', /modo text not null check \(modo in \('ensaio', 'ativo', 'interno'\)\)/i],
  ['obras_ciclo_envio', /resultado text not null check \(resultado in \('ok', 'falha', 'parcial', 'nao_enviado'\)\)/i],
  ['obras_ciclo_envio', /enviado_em timestamptz not null default now\(\)/i],
  ['obras_ciclo_config', /id smallint primary key default 1 check \(id = 1\)/i],
  ['obras_ciclo_config', /emails_diretoria text\[\] not null default '\{\}'/i],
  ['obras_ciclo_config', /dias_parada_alerta int not null default 30/i],
  ['obras_ciclo_cliente', /cliente text primary key/i],
  ['obras_ciclo_cliente', /extrato text not null default 'desligado' check \(extrato in \('desligado', 'ensaio', 'ativo'\)\)/i],
  ['obras_ciclo_prova', /obra_id uuid not null references public\.obras_obra\(id\) on delete cascade/i],
  ['obras_ciclo_prova', /marco text not null check \(marco in \('aprovacao', 'fechou_os', 'faturou'\)\)/i],
  ['obras_ciclo_operador', /primary key \(cliente, nome\)/i],
]

// obras_historico_campo_check em produção (mapa técnico §1.3, conferido em 02/12/2026).
const CAMPOS_ATUAIS = [
  'pcm', 'equipe', 'prioridade', 'inicio_plan', 'duracao', 'liberado_por', 'liberado_em', 'os_aprovada_em',
  'tipo', 'valor', 'origem', 'analista_cliente', 'mau_uso', 'etapa', 'marco_exec_fim', 'marco_relatorio',
  'marco_fechou_os', 'marco_liberou_fat', 'marco_faturou', 'diario_agendado_ate', 'modalidade', 'faturamento parcial',
]

const OPERADORES_DPSP = [
  'EFM', 'EFM OBRAS', 'EFM TEC 2', 'EFM TEC BARRA', 'EFM TEC CENTRO', 'EFM TEC CORRETIVA', 'EFM TEC SERRALHERIA', 'MANFAC - 8',
]

const aspas = (texto: string) => [...texto.matchAll(/'([^']+)'/g)].map((m) => m[1])

describe('sdd-sql-obras-ciclo-cliente.sql', () => {
  it('o arquivo existe', () => {
    expect(existsSync(arquivo)).toBe(true)
  })

  it('cria as oito tabelas obras_ciclo_* e o bucket obras-ciclo privado', () => {
    for (const [nome, colunas] of Object.entries(COLUNAS)) {
      const t = tabela(nome)
      expect(t).not.toBe('')
      for (const [col, tipo] of colunas) {
        expect(t).toMatch(new RegExp(`\\b${col} ${escapar(tipo)}(\\s|,)`, 'i'))
      }
      expect(semComentarios).toMatch(new RegExp(`alter table public\\.${nome} enable row level security`, 'i'))
    }
    for (const [nome, re] of CHECKS) expect(tabela(nome)).toMatch(re)

    expect(semComentarios).toMatch(
      /insert into storage\.buckets \(id, name, public, file_size_limit\)\s+values \('obras-ciclo', 'obras-ciclo', false, 26214400\)\s+on conflict \(id\) do update set public = false, file_size_limit = 26214400;/i
    )
    // Sem policy no storage: só o servidor (service role) grava e lê.
    expect(semComentarios).not.toMatch(/create policy[^;]*on storage\.objects/i)
  })

  it('toda função obras_ciclo_* é security definer com search_path e guarda "obras_has_access() is not true"', () => {
    const declaradas = [...semComentarios.matchAll(/create or replace function public\.(obras_ciclo_\w+)\(/gi)].map((m) => m[1])
    const rpcs = declaradas.filter((n) => !/returns trigger/i.test(corpo(n)))
    expect(new Set(rpcs)).toEqual(new Set(Object.keys(RPCS)))

    for (const nome of Object.keys(RPCS)) {
      const f = corpo(nome)
      expect(f).toMatch(/security definer/i)
      expect(f).toMatch(/set search_path = public/i)
      if (nome === 'obras_ciclo_faturado_lote') {
        // leitura: também o service role (rota do cron, sem e-mail); papel nulo não passa
        expect(f).toMatch(/if auth\.role\(\) is distinct from 'service_role' and public\.obras_has_access\(\) is not true then\s+raise exception/i)
      } else {
        expect(f).toMatch(/if public\.obras_has_access\(\) is not true then\s+raise exception/i)
        expect(f).not.toMatch(/service_role/i)
      }
      expect(f).not.toMatch(/if not public\.obras_has_access\(\)/i)
      // a guarda vem antes de qualquer leitura de dado ou escrita
      const iGuarda = f.search(/obras_has_access\(\) is not true/i)
      const iDado = f.search(/\b(update|insert into|from public\.obras_\w+|return query)\b/i)
      expect(iGuarda).toBeGreaterThan(0)
      expect(iDado).toBeGreaterThan(iGuarda)
    }

    // quem escreve exige e-mail no JWT (o "quem" do histórico)
    for (const nome of ['obras_ciclo_gravar_conferencia', 'obras_ciclo_aplicar_conferencia', 'obras_ciclo_ignorar_item', 'obras_ciclo_registrar_aprovacao']) {
      const f = corpo(nome)
      expect(f).toMatch(/v_quem\s+text := nullif\(lower\(trim\(auth\.jwt\(\) ->> 'email'\)\), ''\)/i)
      expect(f).toMatch(/if v_quem is null then\s+raise exception/i)
    }
  })

  it('aplicar_conferencia usa for update, recusa conferência aplicada e marca "estado mudou"', () => {
    const f = corpo('obras_ciclo_aplicar_conferencia')
    expect(f).toMatch(/returns jsonb/i)
    expect(f).toMatch(/from public\.obras_ciclo_conferencia c where c\.id = p_conferencia for update/i)
    expect(f).toMatch(/if v_conf\.situacao = 'aplicada' then\s+raise exception/i)
    expect(f).toMatch(/i\.tipo = 'atualiza' and i\.resultado = 'pendente'/i)
    expect(f).toMatch(/from public\.obras_obra o where o\.id = v_item\.obra_id for update/i)

    // compara os quatro campos do estado esperado
    expect(f).toMatch(/v_antes\.etapa is distinct from \(v_esperado ->> 'etapa'\)/i)
    expect(f).toMatch(/v_antes\.aprovacao is distinct from \(v_esperado ->> 'aprovacao'\)::date/i)
    expect(f).toMatch(/v_antes\.valor is distinct from \(v_esperado ->> 'valor'\)::numeric/i)
    expect(f).toMatch(/v_antes\.fat_pedido is distinct from \(v_esperado ->> 'fat_pedido'\)/i)
    expect(f).toMatch(/v_invalido := 'estado mudou'/i)
    expect(f).toMatch(/resultado = 'pulado', motivo_resultado = v_invalido/i)

    // não sobrescreve: aprovação existente nem pedido existente; Fechar OS só a partir de aprovarOS
    expect(f).toMatch(/v_aprov is not null and \(v_antes\.aprovacao is not null or v_aprov > v_hoje\)/i)
    expect(f).toMatch(/v_pedido is not null and v_antes\.fat_pedido is not null/i)
    expect(f).toMatch(/v_etapa = 'fecharOS' and v_antes\.etapa is distinct from 'aprovarOS'/i)
    expect(f).toMatch(/v_antes\.etapa = 'cancelado'/i)

    // efeitos
    expect(f).toMatch(/os_aprovada = case when v_aprov is not null then true else o\.os_aprovada end/i)
    expect(f).toMatch(/marco_os_aprov = case when v_aprov is not null then v_aprov else o\.marco_os_aprov end/i)
    expect(f).toMatch(/desde_etapa = case v_etapa when 'fecharOS' then v_hoje when 'pendFat' then v_fechou else o\.desde_etapa end/i)
    expect(f).toMatch(/marco_fechou_os = case when v_etapa = 'pendFat' then coalesce\(o\.marco_fechou_os, v_fechou\)/i)
    // ida para pendFat: marcos anteriores vazios nunca depois do fechamento; data de fechamento
    // nem antes da aprovação (da OS ou do item) nem antes do relatório (validarDataFechamentoOS)
    expect(f).toMatch(/marco_exec_fim = case when v_etapa = 'pendFat' then coalesce\(o\.marco_exec_fim, least\(v_hoje, v_fechou\)\)/i)
    expect(f).toMatch(/marco_relatorio = case when v_etapa = 'pendFat' then coalesce\(o\.marco_relatorio, least\(v_hoje, v_fechou\)\)/i)
    expect(f).toMatch(/v_etapa = 'pendFat' and v_fechou < coalesce\(v_aprov, v_antes\.aprovacao\) then\s+v_invalido := 'data de fechamento anterior à aprovação'/i)
    expect(f).toMatch(/v_etapa = 'pendFat' and v_fechou < v_antes\.marco_relatorio then\s+v_invalido := 'data de fechamento anterior ao relatório de entrega'/i)
    expect(f).toMatch(/fat_pedido = coalesce\(o\.fat_pedido, v_pedido\)/i)
    expect(f).toMatch(/etapa_por = case when v_etapa is not null then v_quem/i)
    expect(f).toMatch(/etapa_em = case when v_etapa is not null then v_quando/i)
    expect(f).toMatch(/atualizacao = v_hoje/i)
    expect(f).toMatch(/\(now\(\) at time zone 'America\/Sao_Paulo'\)::date/i)

    // histórico: Autorização para a aprovação, Esteira para etapa, marcos e pedido; motivo pela fonte
    expect(f).toMatch(/'Autorização', 'os_aprovada_em'/)
    expect(f).toMatch(/'Esteira'/)
    for (const c of ['etapa', 'marco_exec_fim', 'marco_relatorio', 'marco_fechou_os', 'fat_pedido']) {
      expect(f).toMatch(new RegExp(`\\('${c}',`))
    }
    expect(f).toMatch(/'Relatório do desk DPSP de '/)
    expect(f).toMatch(/'Consolidado Profarma de '/)
    expect(f).toMatch(/to_char\(\(v_conf\.criado_em at time zone 'America\/Sao_Paulo'\)::date, 'DD\/MM\/YYYY'\)/i)
    expect(f).toMatch(/where x\.de is distinct from x\.para/i)

    // uma OS que falha não desfaz as outras; a conferência fica aplicada; devolve aplicados e pulados
    expect(f).toMatch(/exception when others then/i)
    expect(f).toMatch(/set situacao = 'aplicada', aplicada_em = v_quando, aplicada_por = v_quem/i)
    expect(f).toMatch(/jsonb_build_object\('aplicados', v_aplicados, 'pulados', v_pulados\)/i)
  })

  it('registrar_aprovacao recusa cliente diferente de D1000, etapa diferente de aprovarOS, aprovação existente e data futura', () => {
    const f = corpo('obras_ciclo_registrar_aprovacao')
    expect(f).toMatch(/returns jsonb/i)
    expect(f).toMatch(/if p_data is null or p_data > v_hoje then\s+raise exception/i)
    expect(f).toMatch(/from public\.obras_obra o where o\.id = p_obra for update/i)
    expect(f).toMatch(/if v_antes\.cliente is distinct from 'D1000' or v_antes\.modalidade is distinct from 'spot' then\s+raise exception/i)
    expect(f).toMatch(/if v_antes\.etapa is distinct from 'aprovarOS' then\s+raise exception/i)
    expect(f).toMatch(/if v_antes\.aprovacao is not null then\s+raise exception/i)

    // mesmo efeito da aprovação + Fechar OS
    expect(f).toMatch(/aprovacao = p_data, os_aprovada = true, marco_os_aprov = p_data/i)
    expect(f).toMatch(/etapa = 'fecharOS', desde_etapa = v_hoje, etapa_por = v_quem, etapa_em = v_quando, atualizacao = v_hoje/i)
    expect(f).toMatch(/marco_exec_fim = coalesce\(o\.marco_exec_fim, v_hoje\)/i)
    expect(f).toMatch(/marco_relatorio = coalesce\(o\.marco_relatorio, v_hoje\)/i)
    expect(f).toMatch(/'E-mail da analista D1000'/)
    expect(f).toMatch(/'Autorização', 'os_aprovada_em'/)
    expect(f).toMatch(/\('etapa', 'Executado - pendente aprovação OS', 'Fechar OS'\)/)

    // prova só quando há caminho
    expect(f).toMatch(/if v_caminho is not null then\s+insert into public\.obras_ciclo_prova \(obra_id, marco, caminho, nome, criado_por\)/i)
    expect(f).toMatch(/'aprovacao'/)
  })

  it('ignorar_item: só divergência pendente, motivo obrigatório', () => {
    const f = corpo('obras_ciclo_ignorar_item')
    expect(f).toMatch(/returns void/i)
    expect(f).toMatch(/if v_motivo is null then\s+raise exception/i)
    expect(f).toMatch(/set resultado = 'ignorado', motivo_resultado = v_motivo/i)
    expect(f).toMatch(/where i\.id = p_item and i\.tipo = 'divergencia' and i\.resultado = 'pendente'/i)
    expect(f).toMatch(/if v_n = 0 then\s+raise exception/i)
  })

  it('gravar_conferencia grava a conferência e os itens do array; faturado_lote só lê SPOT', () => {
    const g = corpo('obras_ciclo_gravar_conferencia')
    expect(g).toMatch(/returns uuid/i)
    expect(g).toMatch(/jsonb_typeof\(v_itens\) is distinct from 'array'/i)
    expect(g).toMatch(/insert into public\.obras_ciclo_conferencia \(/i)
    expect(g).toMatch(/insert into public\.obras_ciclo_conferencia_item \(conferencia_id, obra_id, os, tipo, regra, estado_esperado, mudanca, texto\)/i)
    expect(g).toMatch(/from jsonb_array_elements\(v_itens\) i/i)

    const l = corpo('obras_ciclo_faturado_lote')
    expect(l).toMatch(/returns table\(obra_id uuid, faturado_centavos bigint\)/i)
    expect(l).toMatch(/public\.obras_spot_faturado_centavos\(o\.id\)/i)
    expect(l).toMatch(/o\.modalidade = 'spot'/i)
  })

  it('gatilhos de autoria: enviado_por da conferência e criado_por da prova = e-mail do JWT', () => {
    for (const [t, col] of [['obras_ciclo_conferencia', 'enviado_por'], ['obras_ciclo_prova', 'criado_por']]) {
      const f = corpo(`${t}_autor`)
      expect(f).toMatch(/returns trigger/i)
      expect(f).toMatch(new RegExp(`new\\.${col} := v_email`, 'i'))
      expect(f).toMatch(new RegExp(`new\\.${col} := old\\.${col}`, 'i'))
      expect(semComentarios).toMatch(
        new RegExp(`create trigger ${t}_autor before insert or update on public\\.${t}\\s+for each row execute function public\\.${t}_autor\\(\\)`, 'i')
      )
      expect(semComentarios).toMatch(new RegExp(`revoke execute on function public\\.${t}_autor\\(\\) from public, anon, authenticated;`, 'i'))
    }
  })

  it('amplia obras_historico_campo_check com fat_pedido mantendo os campos atuais', () => {
    const add = semComentarios.match(/add constraint obras_historico_campo_check\s+check \(campo in \(([\s\S]*?)\)\);/i)
    expect(add).not.toBeNull()
    expect(aspas(add![1]).sort()).toEqual([...CAMPOS_ATUAIS, 'fat_pedido'].sort())

    // guarda de estado na seção 0: aborta se o check não estiver como o mapa descreve (ou já ampliado)
    const iDrop = semComentarios.search(/drop constraint if exists obras_historico_campo_check/i)
    const secao0 = semComentarios.slice(0, semComentarios.search(/create table if not exists/i))
    expect(iDrop).toBeGreaterThan(secao0.length)
    expect(secao0).toMatch(/do \$\$/i)
    const esperado = secao0.match(/v_esperado text\[\] := array\[([\s\S]*?)\];/i)
    expect(esperado).not.toBeNull()
    expect(aspas(esperado![1]).sort()).toEqual([...CAMPOS_ATUAIS].sort())
    expect(secao0).toMatch(/v_esperado \|\| 'fat_pedido'::text/i)
    expect(secao0).toMatch(/obras_historico_campo_check não está no estado esperado/)
    expect(secao0).toMatch(/'%''Autorização''%'/)
    expect(secao0).toMatch(/'%''Esteira''%'/)
  })

  it('índice único de envio por tipo, cliente e referência para resultados ok/parcial', () => {
    expect(semComentarios).toMatch(
      /create unique index if not exists \w+\s+on public\.obras_ciclo_envio \(tipo, coalesce\(cliente, ''\), referencia\)\s+where resultado in \('ok', 'parcial'\);/i
    )
  })

  it('carga de obras_ciclo_cliente: DPSP inclui_liberacao true 7 dias, D1000 false 30 dias, ambos desligado', () => {
    expect(semComentarios).toMatch(
      /insert into public\.obras_ciclo_cliente \(cliente, extrato, inclui_liberacao, dias_aviso_conferencia\)\s+values \('DPSP', 'desligado', true, 7\),\s+\('D1000', 'desligado', false, 30\)\s+on conflict \(cliente\) do nothing;/i
    )
  })

  it('carga dos 8 operadores DPSP e da linha única de config', () => {
    const ins = semComentarios.match(/insert into public\.obras_ciclo_operador \(cliente, nome\)\s+values([\s\S]*?)on conflict \(cliente, nome\) do nothing;/i)
    expect(ins).not.toBeNull()
    const pares = [...ins![1].matchAll(/\('DPSP', '([^']+)'\)/g)].map((m) => m[1])
    expect(pares.sort()).toEqual([...OPERADORES_DPSP].sort())
    expect(semComentarios).toMatch(/insert into public\.obras_ciclo_config \(id\) values \(1\) on conflict \(id\) do nothing;/i)
  })

  it('grants: execute para authenticated, revoke de public, nenhuma policy de insert para authenticated em envio', () => {
    for (const [nome, args] of Object.entries(RPCS)) {
      const a = escapar(args)
      expect(semComentarios).toMatch(new RegExp(`revoke execute on function public\\.${nome}\\(${a}\\) from public, anon;`, 'i'))
      expect(semComentarios).toMatch(new RegExp(`grant execute on function public\\.${nome}\\(${a}\\) to authenticated;`, 'i'))
    }
    // só a leitura em lote vai ao service role (rota do cron)
    expect(semComentarios).toMatch(/grant execute on function public\.obras_ciclo_faturado_lote\(uuid\[\]\) to service_role;/i)
    expect((semComentarios.match(/grant execute on function public\.obras_ciclo_\w+\([^)]*\) to [^;]*service_role/gi) ?? []).length).toBe(1)

    // policies: leitura nas oito; escrita só contato (insert/update), config e cliente (update, admin)
    const policies = [...semComentarios.matchAll(/create policy "[^"]+" on public\.(obras_ciclo_\w+) for (\w+) to authenticated/gi)]
      .map((m) => `${m[1]}:${m[2].toLowerCase()}`)
      .sort()
    const esperadas = [
      ...Object.keys(COLUNAS).map((t) => `${t}:select`),
      'obras_ciclo_contato:insert', 'obras_ciclo_contato:update',
      'obras_ciclo_config:update', 'obras_ciclo_cliente:update',
    ].sort()
    expect(policies).toEqual(esperadas)
    expect(semComentarios).not.toMatch(/create policy[^;]*on public\.obras_ciclo_envio for (insert|all)/i)

    for (const t of Object.keys(COLUNAS)) {
      expect(semComentarios).toMatch(new RegExp(`create policy "obras ciclo leitura" on public\\.${t} for select to authenticated\\s+using \\(\\(select public\\.obras_has_access\\(\\)\\)\\);`, 'i'))
    }
    for (const t of ['obras_ciclo_config', 'obras_ciclo_cliente']) {
      expect(semComentarios).toMatch(new RegExp(`on public\\.${t} for update to authenticated\\s+using \\(\\(select public\\.obras_is_admin\\(\\)\\)\\)\\s+with check \\(\\(select public\\.obras_is_admin\\(\\)\\)\\);`, 'i'))
    }

    // privilégios de tabela: anon nada; authenticated sem escrita onde não há policy
    expect(semComentarios).toMatch(/revoke all on public\.obras_ciclo_conferencia, public\.obras_ciclo_conferencia_item,[\s\S]*?from anon;/i)
    expect(semComentarios).toMatch(/revoke insert, update, delete, truncate on public\.obras_ciclo_conferencia,[^;]*public\.obras_ciclo_envio[^;]*from authenticated;/i)
  })

  it('tem seção 0, transação e verificação N/N OK depois do commit', () => {
    const secao0 = semComentarios.slice(0, semComentarios.search(/create table if not exists/i))
    expect(secao0).toMatch(/\bbegin;/i)
    expect(secao0).toMatch(/to_regprocedure\('public\.obras_spot_faturado_centavos\(uuid\)'\)/i)
    expect(secao0).toMatch(/to_regprocedure\('auth\.role\(\)'\)/i)
    expect(secao0).toMatch(/Nada foi alterado/)
    expect(semComentarios).toMatch(/\bcommit;/i)
    const iCommit = sql.indexOf('commit;')
    expect(iCommit).toBeGreaterThan(0)
    expect(sql.indexOf('*** FALHOU ***')).toBeGreaterThan(iCommit)
    expect(sql.slice(iCommit)).toMatch(/' OK'/)
    expect(sql).toMatch(/ROLLBACK/)
  })

  it('verificação 7 lista e reprova policy de storage que cita obras-ciclo ou que, em objects, não filtra por bucket_id', () => {
    const verif = sql.slice(sql.indexOf('commit;')).replace(/--[^\n]*/g, ' ')
    expect(verif).toMatch(/with storage_reprovadas\(policyname, cmd, motivo\) as \(/i)
    expect(verif).toMatch(/schemaname = 'storage'/)
    expect(verif).toMatch(/coalesce\(qual, ''\) like '%obras-ciclo%' or coalesce\(with_check, ''\) like '%obras-ciclo%'/)
    expect(verif).toMatch(/tablename = 'objects'\s+and roles && array\['public', 'anon', 'authenticated'\]::name\[\]/)
    expect(verif).toMatch(/\(qual is not null and qual not like '%bucket_id%'\)/)
    expect(verif).toMatch(/\(with_check is not null and with_check not like '%bucket_id%'\)/)
    expect(verif).toMatch(/\(qual is null and with_check is null\)/)
    // a linha 7 traz os nomes das reprovadas e só passa sem nenhuma
    expect(verif).toMatch(/\(7, '[^']+'\s+\|\| coalesce\(' — reprovadas: ' \|\| \(select string_agg\(policyname/)
    expect(verif).toMatch(/not exists \(select 1 from storage_reprovadas\)\)/)
  })
})

describe('docs/obras/2026-12-02-verificacao-ciclo-cliente.sql (roteiro com rollback forçado)', () => {
  const caminho = join(process.cwd(), 'docs', 'obras', '2026-12-02-verificacao-ciclo-cliente.sql')
  const roteiro = existsSync(caminho) ? readFileSync(caminho, 'utf8').replace(/\r\n/g, '\n') : ''
  const migracao = sql.replace(/\r\n/g, '\n')

  it('traz a migration idêntica dentro da transação, sem commit, e desfaz tudo no fim', () => {
    const ini = roteiro.indexOf('-- >>> MIGRATION')
    const fim = roteiro.indexOf('-- <<< MIGRATION')
    expect(ini).toBeGreaterThan(0)
    expect(fim).toBeGreaterThan(ini)
    const copia = roteiro.slice(roteiro.indexOf('\n', ini) + 1, fim)
    const corpoMigracao = migracao.slice(migracao.indexOf('\nbegin;\n') + '\nbegin;\n'.length, migracao.indexOf('\ncommit;\n'))
    expect(corpoMigracao.length).toBeGreaterThan(1000)
    expect(copia.trim()).toBe(corpoMigracao.trim())

    expect(roteiro.indexOf('\nbegin;\n')).toBeGreaterThan(0)
    expect(roteiro.indexOf('\nbegin;\n')).toBeLessThan(ini)
    expect(roteiro.replace(/--[^\n]*/g, ' ')).not.toMatch(/\bcommit;/i)
    expect(roteiro.trimEnd().endsWith('rollback;')).toBe(true)
    expect(roteiro).toMatch(/raise exception 'RESUMO: %\/\d+ OK/)
  })

  it('cobre os casos pedidos com fixture TESTE-, e-mails .invalid e pg_temp.como', () => {
    expect(roteiro).toMatch(/create function pg_temp\.como\(p_role text, p_email text\)/)
    expect(roteiro).toMatch(/'TESTE-CICLO-/)
    expect(roteiro).toMatch(/@teste\.invalid/)
    expect(roteiro).not.toMatch(/@manfac\.com\.br/i)
    for (const caso of [
      'aprovação DPSP aplicada',
      'pendFat com a data de fechamento',
      'pulado por estado mudado',
      'conferência aplicada duas vezes',
      'aprovação D1000 recusada para OS da DPSP',
      'usuário sem acesso',
      'fat_pedido não sobrescreve',
      'envio duplicado barrado pelo índice',
      'relatorio -> pendFat',
      'data de fechamento anterior à aprovação',
      'faturado em lote pelo service role',
      'bucket obras-ciclo: authenticated não lê (0 linhas) nem grava direto em storage.objects',
    ]) {
      expect(roteiro).toContain(caso)
    }
  })

  it('caso do bucket: prova posta como postgres, authenticated conta 0 e o insert é recusado', () => {
    const i = roteiro.indexOf('-- Bucket obras-ciclo: sem policy em storage.objects')
    expect(i).toBeGreaterThan(roteiro.indexOf('-- <<< MIGRATION'))
    const bloco = roteiro.slice(i, roteiro.indexOf('end $$;', i))
    const iComo = bloco.indexOf("perform pg_temp.como('authenticated', 'usuario.obras@teste.invalid');")
    expect(iComo).toBeGreaterThan(0)
    // a prova entra antes da troca de papel (como postgres); depois, o select e o insert como authenticated
    expect(bloco.indexOf("insert into storage.objects (bucket_id, name)\n  values ('obras-ciclo'")).toBeLessThan(iComo)
    expect(bloco.slice(iComo)).toMatch(/select count\(\*\) into v_n from storage\.objects where bucket_id = 'obras-ciclo';/)
    expect(bloco.slice(iComo)).toMatch(/insert into storage\.objects \(bucket_id, name\)\s+values \('obras-ciclo'/)
    expect(bloco).toMatch(/'ok:0\|RECUSADO'/)
    expect(roteiro).toMatch(/if v_total <> 28 then/)
    expect(roteiro).toMatch(/raise exception 'RESUMO: %\/28 OK/)
  })
})
