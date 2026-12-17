// __tests__/sql-obras-faturada-antes-da-etapa.test.ts
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const arquivo = join(process.cwd(), 'sdd-sql-obras-faturada-antes-da-etapa.sql')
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

describe('sdd-sql-obras-faturada-antes-da-etapa.sql (seções 0 a 4)', () => {
  it('o arquivo existe e é uma transação', () => {
    expect(existsSync(arquivo)).toBe(true)
    expect(sql).toMatch(/^begin;$/m)
    expect(sql).toMatch(/^commit;$/m)
    const secao0 = sql.slice(sql.indexOf('0. Pré-requisitos'), sql.indexOf('-- 1. obras_historico'))
    expect(secao0).toContain('Nada foi alterado')
  })

  it('seção 0 confere marcar e desmarcar antes de recriar', () => {
    expect(sql).toContain('7b5a3997818d6ced3408d7a4f318a2d3')
    expect(sql).toContain('fedd19ec239062da68f034dd15d9c2d2')
    expect(sql).toContain('faturada-antes-da-etapa')
    expect(sql).toMatch(/md5\(regexp_replace\(v_src, '\\s\+', '', 'g'\)\)/)
  })

  it('o check do histórico aceita os dois campos novos e mantém os 23', () => {
    const m = semComentarios.match(/add constraint obras_historico_campo_check[\s\S]*?\)\);/i)
    expect(m).not.toBeNull()
    const c = m![0]
    for (const campo of ['nota antes da etapa', 'faturado automático', 'faturamento parcial', 'fat_pedido', 'pcm',
      'equipe', 'diario_agendado_ate', 'modalidade', 'marco_faturou']) {
      expect(c).toContain(`'${campo}'`)
    }
    expect((c.match(/'[^']+'/g) ?? []).length).toBe(25)
  })

  it('obras_valor_pela_nota: colunas, checks e RLS só de leitura', () => {
    const t = tabela('obras_valor_pela_nota')
    expect(t).toMatch(/id uuid primary key default gen_random_uuid\(\)/i)
    expect(t).toMatch(/obra_id uuid not null references public\.obras_obra\(id\) on delete cascade/i)
    expect(t).toMatch(/nfse text not null/i)
    expect(t).toMatch(/valor_antes numeric not null/i)
    expect(t).toMatch(/valor_depois numeric not null/i)
    expect(t).toMatch(/ajustado_em timestamptz not null default now\(\)/i)
    expect(t).toMatch(/conferido_por text/i)
    expect(t).toMatch(/conferido_em timestamptz/i)
    expect(t).toMatch(/constraint obras_valor_pela_nota_sobe check \(valor_depois > valor_antes\)/i)
    expect(t).toMatch(/constraint obras_valor_pela_nota_conferencia check \(\(conferido_por is null\) = \(conferido_em is null\)\)/i)
    expect(semComentarios).toMatch(/create index if not exists \w+\s+on public\.obras_valor_pela_nota \(obra_id\)/i)
    expect(semComentarios).toMatch(/on public\.obras_valor_pela_nota \(\w+\) where conferido_em is null/i)
    expect(semComentarios).toMatch(/alter table public\.obras_valor_pela_nota enable row level security/i)
    expect(semComentarios).toMatch(/revoke all on public\.obras_valor_pela_nota from anon, authenticated/i)
    expect(semComentarios).toMatch(/grant select on public\.obras_valor_pela_nota to authenticated/i)
    expect(semComentarios).toMatch(/for select to authenticated\s+using \(\(select public\.obras_has_access\(\)\)\)/i)
    const policies = semComentarios.match(/create policy [^;]*on public\.obras_valor_pela_nota[^;]*;/gi) ?? []
    expect(policies.length).toBe(1)
    expect(policies.join(' ')).not.toMatch(/for (insert|update|delete|all)/i)
  })

  it('obras_conferir_valor_pela_nota: guarda, e-mail e uma vez só', () => {
    const f = corpo('obras_conferir_valor_pela_nota')
    expect(f).toMatch(/security definer/i)
    expect(f).toMatch(/set search_path = public/i)
    expect(f).toContain('obras_has_access() is not true')
    expect(f).toContain("auth.jwt() ->> 'email'")
    expect(f).toContain('conferido_em is null')
    expect(f).toContain('OBRAS_VALOR_NOTA: sem acesso ao Gestão de Obras')
    expect(f).toContain('OBRAS_VALOR_NOTA: sessão sem e-mail')
    expect(f).toContain('OBRAS_VALOR_NOTA: Este ajuste já foi conferido por')
    expect(f).toContain('OBRAS_VALOR_NOTA: ajuste não encontrado')
    expect(semComentarios).toMatch(/revoke execute on function public\.obras_conferir_valor_pela_nota\(uuid\) from public, anon/i)
    expect(semComentarios).toMatch(/grant execute on function public\.obras_conferir_valor_pela_nota\(uuid\) to authenticated/i)
  })

  it('funções internas só para service_role', () => {
    for (const [nome, assin] of [
      ['obras_spot_notas', 'uuid'],
      ['obras_registrar_valor_pela_nota', 'uuid, numeric, numeric, text, text, timestamptz'],
    ]) {
      const f = corpo(nome)
      expect(f).toMatch(/security definer/i)
      expect(f).toMatch(/set search_path = pg_catalog, public/i)
      expect(semComentarios).toContain(`revoke execute on function public.${nome}(${assin}) from public, anon, authenticated;`)
      expect(semComentarios).toContain(`grant execute on function public.${nome}(${assin}) to service_role;`)
    }
    const n = corpo('obras_spot_notas')
    expect(n).toContain("n.situacao in ('autorizada', 'enviada')")
    expect(n).toContain('n.obras_devolvidas_em is null')
    expect(n).toContain("n.ambiente = 'producao'")
    expect(n).toContain("'America/Sao_Paulo'")
    const r = corpo('obras_registrar_valor_pela_nota')
    expect(r).toContain("'Esteira'")
    expect(r).toContain('maior que o valor da OS: valor passa a ser o faturado')
    expect(r).not.toMatch(/update public\.obras_obra/i)
  })
})

// Corpo com comentários, só o que fica entre "as $$" e o "$$;" (o prosrc que a seção 0 lê).
function prosrc(nome: string): string {
  const i = sql.search(new RegExp(`create or replace function public\\.${nome}\\(`, 'i'))
  expect(i).toBeGreaterThanOrEqual(0)
  const resto = sql.slice(i)
  const ini = resto.indexOf('$$') + 2
  return resto.slice(ini, resto.indexOf('$$;', ini))
}

// Separa por vírgula de nível zero (fora de parênteses e de aspas).
function separarNoTopo(s: string): string[] {
  const partes: string[] = []
  let nivel = 0
  let aspas = false
  let atual = ''
  for (const ch of s) {
    if (ch === "'") aspas = !aspas
    if (!aspas && ch === '(') nivel++
    if (!aspas && ch === ')') nivel--
    if (!aspas && nivel === 0 && ch === ',') {
      partes.push(atual)
      atual = ''
    } else {
      atual += ch
    }
  }
  partes.push(atual)
  return partes
}

const ETAPAS_ANTES = ['definir', 'levantamento', 'andamento', 'paralisado', 'relatorio', 'aprovarOS', 'fecharOS']

describe('sdd-sql-obras-faturada-antes-da-etapa.sql (seções 5 e 6)', () => {
  it('marcar devolve com_selo e mantém a assinatura', () => {
    const f = corpo('obras_marcar_faturada')
    expect(f).toMatch(/obras_marcar_faturada\(\s*p_obras uuid\[\], p_nfse text, p_pedido text, p_folhas text, p_data date, p_quem text\s*\)/)
    expect(f).toContain("'com_selo'")
    expect(f).toContain("'nota antes da etapa'")
    expect(f).toContain('etapa mantida')
    expect(f).toMatch(/security invoker/i)
    expect(f).toMatch(/set search_path = pg_catalog, public/i)
    for (const e of ETAPAS_ANTES) expect(f).toContain(`'${e}'`)
    expect(prosrc('obras_marcar_faturada')).toContain('faturada-antes-da-etapa')
    const assin = 'public.obras_marcar_faturada(uuid[], text, text, text, date, text)'
    expect(semComentarios).toContain(`revoke execute on function ${assin} from public, anon, authenticated;`)
    const grants = semComentarios.split(`grant execute on function ${assin} to `).slice(1).map((g) => g.slice(0, g.indexOf(';')))
    expect(grants).toEqual(['service_role'])
  })

  it('marcar ajusta o valor no caminho cheio', () => {
    const f = corpo('obras_marcar_faturada')
    expect(f).toContain('v_faturado > v_alvo')
    expect(f).toContain('obras_registrar_valor_pela_nota')
  })

  it('marcar não muda etapa fora de pendFat: o update do selo só grava a lista, pedido, folhas e atualização', () => {
    const f = corpo('obras_marcar_faturada')
    const linha = f.indexOf("'nota antes da etapa'")
    expect(linha).toBeGreaterThan(0)
    const ini = f.toLowerCase().lastIndexOf('update public.obras_obra', linha)
    expect(ini).toBeGreaterThan(0)
    const upd = f.slice(ini, f.indexOf(';', ini))
    const set = upd.match(/\bset\b([\s\S]*?)\bwhere\b/i)
    expect(set).not.toBeNull()
    const colunas = separarNoTopo(set![1]).map((a) => a.match(/^\s*(\w+)\s*=/)?.[1] ?? `?${a.trim()}`)
    expect(colunas.sort()).toEqual(['atualizacao', 'fat_folhas', 'fat_nfse', 'fat_pedido'])
    // Um update só no ramo do selo, até o continue.
    const ramo = f.slice(ini, f.indexOf('continue;', linha))
    expect((ramo.match(/update public\.obras_obra/gi) ?? []).length).toBe(1)
  })

  it('desmarcar aceita as etapas antes de pendFat e a cancelada, sem mexer no valor', () => {
    const f = corpo('obras_desmarcar_faturada')
    expect(f).toMatch(/obras_desmarcar_faturada\(p_obras uuid\[\], p_nfse text, p_quem text\)/)
    expect(f).toMatch(/security invoker/i)
    expect(f).toContain("'cancelado'")
    for (const e of ETAPAS_ANTES) expect(f).toContain(`'${e}'`)
    expect(f).toContain("'nota antes da etapa'")
    expect(f).not.toContain('valor =')
    expect(prosrc('obras_desmarcar_faturada')).toContain('faturada-antes-da-etapa')
    const assin = 'public.obras_desmarcar_faturada(uuid[], text, text)'
    expect(semComentarios).toContain(`revoke execute on function ${assin} from public, anon, authenticated;`)
    const grants = semComentarios.split(`grant execute on function ${assin} to `).slice(1).map((g) => g.slice(0, g.indexOf(';')))
    expect(grants).toEqual(['service_role'])
  })

  it('marcar grava o valor com 2 casas e só ajusta no SPOT com valor', () => {
    const f = corpo('obras_marcar_faturada')
    const comparacoes = f.match(/v_faturado > v_alvo/g) ?? []
    expect(comparacoes.length).toBe(2)
    expect((f.match(/v_spot and v_faturado > v_alvo/g) ?? []).length).toBe(2)
    expect(f).toContain('round(v_faturado / 100.0, 2)')
    // Nenhuma divisão por 100 sem o round de 2 casas.
    expect((f.match(/v_faturado \/ 100\.0/g) ?? []).length).toBe((f.match(/round\(v_faturado \/ 100\.0, 2\)/g) ?? []).length)
  })
})

describe('sdd-sql-obras-faturada-antes-da-etapa.sql (seção 7)', () => {
  it('a regra é um gatilho de restrição adiado', () => {
    expect(semComentarios).toContain('create constraint trigger obras_obra_faturar_se_coberta')
    expect(semComentarios).toContain('deferrable initially deferred')
    expect(semComentarios).toContain('after update of etapa, valor')
    expect(semComentarios).toContain("new.etapa = 'pendFat'")
    expect(semComentarios).toContain("new.modalidade = 'spot'")
    // Reaplicável: o gatilho de restrição não aceita "or replace".
    const drop = semComentarios.indexOf('drop trigger if exists obras_obra_faturar_se_coberta on public.obras_obra;')
    expect(drop).toBeGreaterThan(0)
    expect(drop).toBeLessThan(semComentarios.indexOf('create constraint trigger obras_obra_faturar_se_coberta'))
    const g = corpo('obras_obra_faturar_se_coberta_gatilho')
    expect(g).toContain('obras_faturar_se_coberta(new.id)')
    expect(g).toContain('return null')
  })

  it('a regra nunca derruba quem chamou', () => {
    const f = corpo('obras_faturar_se_coberta')
    expect(f).toContain('exception when others')
    expect(f).toContain("'faturado automático'")
    expect(f).toContain('clock_timestamp()')
    for (const nome of ['obras_obra_faturar_se_coberta_gatilho', 'obras_nota_externa_reavaliar']) {
      expect(corpo(nome)).not.toMatch(/raise/i)
    }
  })

  it('a regra só age em SPOT coberta', () => {
    const f = corpo('obras_faturar_se_coberta')
    expect(f).toContain("'spot'")
    expect(f).toContain("'pendFat'")
    expect(f).toContain('v_soma < v_alvo')
    expect(f).toContain("'financeiro@hub'")
    expect(f).toMatch(/for update/i)
    expect(f).toContain('obras_registrar_valor_pela_nota')
    // Valor da nota em reais com 2 casas, nunca a divisão crua.
    expect(f).toContain('round(v_soma / 100.0, 2)')
    expect((f.match(/v_soma \/ 100\.0/g) ?? []).length).toBe((f.match(/round\(v_soma \/ 100\.0, 2\)/g) ?? []).length)
  })

  it('a regra lê as notas uma vez só e não fatura nota sem número', () => {
    const f = corpo('obras_faturar_se_coberta')
    // Soma, data e números saem da MESMA leitura (sem duas fotos do banco).
    expect((f.match(/obras_spot_notas\(/g) ?? []).length).toBe(1)
    expect(f).not.toContain('obras_spot_faturado_centavos')
    // Nota da soma sem número: a OS fica em pendFat (o caminho cheio de marcar faz quando o número vier).
    expect(f).toMatch(/if \(v_sem_numero = 0\) is not true then\s+return false;/)
    expect(f).not.toContain("'sem número'")
  })

  it('a regra grava a NFS-e na lista da OS sem repetir', () => {
    const f = corpo('obras_faturar_se_coberta')
    const ini = f.toLowerCase().indexOf('update public.obras_obra')
    expect(ini).toBeGreaterThan(0)
    const upd = f.slice(ini, f.indexOf(';', ini))
    expect(upd).toMatch(/\bfat_nfse = v_lista\b/)
    // Mesma normalização de marcar para não repetir: btrim de cada item da lista separada por vírgula.
    expect(f).toMatch(/<> all \(select btrim\(\w+\) from unnest\(string_to_array\(coalesce\(v_antes\.fat_nfse, ''\), ','\)\) \w+\)/)
    expect(f).toContain("'NFS-e ' || v_lista || ' já emitida (faturada antes da etapa)'")
    expect(f).toMatch(/obras_registrar_valor_pela_nota\(p_obra, v_antes\.valor, round\(v_soma \/ 100\.0, 2\),\s+v_lista,/)
  })

  it('nota externa reavalia', () => {
    expect(semComentarios).toContain('after insert on public.obras_nota_externa')
    expect(corpo('obras_nota_externa_reavaliar')).toContain('obras_faturar_se_coberta(new.obra_id)')
  })

  it('a regra é interna', () => {
    const f = corpo('obras_faturar_se_coberta')
    expect(f).toMatch(/returns boolean/i)
    expect(f).toMatch(/security definer/i)
    expect(f).toMatch(/set search_path = pg_catalog, public/i)
    const assin = 'public.obras_faturar_se_coberta(uuid)'
    expect(semComentarios).toContain(`revoke execute on function ${assin} from public, anon, authenticated;`)
    const grants = semComentarios.split(`grant execute on function ${assin} to `).slice(1).map((g) => g.slice(0, g.indexOf(';')))
    expect(grants).toEqual(['service_role'])
  })
})

describe('docs/obras/2026-12-16-verificacao-faturada-antes-da-etapa.sql (roteiro com rollback forçado)', () => {
  const caminho = join(process.cwd(), 'docs', 'obras', '2026-12-16-verificacao-faturada-antes-da-etapa.sql')
  const roteiro = existsSync(caminho) ? readFileSync(caminho, 'utf8').replace(/\r\n/g, '\n') : ''
  const migracao = sql.replace(/\r\n/g, '\n')

  it('o roteiro tem a migration idêntica', () => {
    const ini = roteiro.indexOf('-- >>> MIGRATION')
    const fim = roteiro.indexOf('-- <<< MIGRATION')
    expect(ini).toBeGreaterThan(0)
    expect(fim).toBeGreaterThan(ini)
    const copia = roteiro.slice(roteiro.indexOf('\n', ini) + 1, fim)
    const corpoMigracao = migracao.slice(migracao.indexOf('\nbegin;\n') + '\nbegin;\n'.length, migracao.indexOf('\ncommit;\n'))
    expect(corpoMigracao.length).toBeGreaterThan(1000)
    expect(copia.trim()).toBe(corpoMigracao.trim())

    // Dentro de uma transação que nunca é confirmada: begin antes da cópia, nenhum commit, rollback no fim.
    expect(roteiro.indexOf('\nbegin;\n')).toBeGreaterThan(0)
    expect(roteiro.indexOf('\nbegin;\n')).toBeLessThan(ini)
    expect(roteiro.replace(/--[^\n]*/g, ' ')).not.toMatch(/\bcommit;/i)
    expect(roteiro.trimEnd().endsWith('rollback;')).toBe(true)
  })

  it('o roteiro cobre os 32 casos', () => {
    for (const util of ['jwt(p_email text)', 'como(p_role text, p_email text)', 'reg(p_n int', 'rec(p_msg text, p_tag text)',
      'cancelar(p_nfse text)', 'marcar(p_obra uuid']) {
      expect(roteiro).toContain(`create function pg_temp.${util}`)
    }
    expect(roteiro).toMatch(/create function pg_temp\.nota\([^)]*p_autorizada timestamptz default null/)
    expect(roteiro).toContain("'TESTE-FATURADA-'")
    expect(roteiro).toContain('@teste.invalid')
    expect(roteiro).not.toMatch(/@manfac\.com\.br/i)

    // Um registro por caso, de 1 a 32, cada número uma vez só.
    const numeros = [...roteiro.matchAll(/perform pg_temp\.reg\((\d+),/g)].map((m) => Number(m[1]))
    expect(numeros).toEqual(Array.from({ length: 32 }, (_, i) => i + 1))

    expect(roteiro).toContain('RESUMO')
    expect(roteiro).toMatch(/if v_total <> 32 then/)
    expect(roteiro).toMatch(/raise exception 'RESUMO: %\/32 OK/)

    // O caminho principal (a ficha) numa sessão authenticated, pela RPC que a ficha chama.
    expect(roteiro).toMatch(/pg_temp\.como\('authenticated', 'usuario\.obras@teste\.invalid'\);\s*--[^\n]*\n\s*perform public\.obras_aplicar_alteracao\(/)
  })
})
