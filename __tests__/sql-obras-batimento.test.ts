// __tests__/sql-obras-batimento.test.ts
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const arquivo = join(process.cwd(), 'sdd-sql-obras-batimento.sql')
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

const TABELAS = ['obras_batimento_conferencia', 'obras_batimento_nota']

// [tabela, coluna do autor, coluna da hora]
const AUTORIA: [string, string, string][] = [
  ['obras_batimento_conferencia', 'conferido_por', 'conferido_em'],
  ['obras_batimento_nota', 'escrito_por', 'escrito_em'],
]

const ACESSO = '\\(\\(select public\\.obras_has_access\\(\\)\\)\\)'

describe('sdd-sql-obras-batimento.sql', () => {
  it('o arquivo existe', () => {
    expect(existsSync(arquivo)).toBe(true)
  })

  it('cria as duas tabelas com as colunas, chaves e checks da spec §10', () => {
    const c = tabela('obras_batimento_conferencia')
    const n = tabela('obras_batimento_nota')
    expect(c).toMatch(/obra_id uuid not null references public\.obras_obra\(id\) on delete cascade/i)
    expect(c).toMatch(/semana date not null/i)
    expect(c).toMatch(/conferido_por text not null/i)
    expect(c).toMatch(/conferido_em timestamptz not null default now\(\)/i)
    expect(c).toMatch(/primary key \(obra_id, semana\)/i)

    expect(n).toMatch(/obra_id uuid primary key references public\.obras_obra\(id\) on delete cascade/i)
    expect(n).toMatch(/texto text not null check \(char_length\(btrim\(texto\)\) between 1 and 200\)/i)
    expect(n).toMatch(/escrito_por text not null/i)
    expect(n).toMatch(/escrito_em timestamptz not null default now\(\)/i)

    // RLS ligada nas duas
    for (const t of TABELAS) {
      expect(semComentarios).toMatch(new RegExp(`alter table public\\.${t} enable row level security;`, 'i'))
    }
  })

  it('gatilhos before insert or update: autor = e-mail do JWT, recusa sem e-mail, hora = now()', () => {
    for (const [t, autor, hora] of AUTORIA) {
      const f = corpo(`${t}_autor`)
      expect(f).toMatch(/returns trigger/i)
      expect(f).toMatch(/language plpgsql set search_path = public/i)
      expect(f).not.toMatch(/security definer/i)
      expect(f).toMatch(/v_email text := nullif\(lower\(trim\(auth\.jwt\(\) ->> 'email'\)\), ''\)/i)
      expect(f).toMatch(/if v_email is null then\s+raise exception 'OBRAS_BATIMENTO: sem e-mail na sessão' using errcode = '42501';/i)
      expect(f).toMatch(new RegExp(`new\\.${autor} := v_email;`, 'i'))
      expect(f).toMatch(new RegExp(`new\\.${hora} := now\\(\\);`, 'i'))
      // o mesmo carimbo vale no insert e no update: nada de ramo por operação
      expect(f).not.toMatch(/tg_op/i)

      expect(semComentarios).toMatch(new RegExp(`drop trigger if exists ${t}_autor on public\\.${t};`, 'i'))
      expect(semComentarios).toMatch(
        new RegExp(`create trigger ${t}_autor before insert or update on public\\.${t}\\s+for each row execute function public\\.${t}_autor\\(\\);`, 'i')
      )
      expect(semComentarios).toMatch(new RegExp(`revoke execute on function public\\.${t}_autor\\(\\) from public, anon, authenticated;`, 'i'))
    }
  })

  it('RLS: select, insert, update e delete com obras_has_access() nas duas; anon sem nada', () => {
    for (const t of TABELAS) {
      expect(semComentarios).toMatch(
        new RegExp(`create policy "obras batimento leitura" on public\\.${t} for select to authenticated\\s+using ${ACESSO};`, 'i')
      )
      expect(semComentarios).toMatch(
        new RegExp(`create policy "obras batimento insert" on public\\.${t} for insert to authenticated\\s+with check ${ACESSO};`, 'i')
      )
      expect(semComentarios).toMatch(
        new RegExp(`create policy "obras batimento update" on public\\.${t} for update to authenticated\\s+using ${ACESSO}\\s+with check ${ACESSO};`, 'i')
      )
      expect(semComentarios).toMatch(
        new RegExp(`create policy "obras batimento delete" on public\\.${t} for delete to authenticated\\s+using ${ACESSO};`, 'i')
      )
      for (const p of ['leitura', 'insert', 'update', 'delete']) {
        expect(semComentarios).toMatch(new RegExp(`drop policy if exists "obras batimento ${p}" on public\\.${t};`, 'i'))
      }
    }

    // exatamente as 8 policies, todas só para authenticated
    const policies = [...semComentarios.matchAll(/create policy "[^"]+" on public\.(\w+) for (\w+) to ([^\n]+)/gi)]
      .map((m) => `${m[1]}:${m[2].toLowerCase()}:${m[3].trim().toLowerCase()}`)
      .sort()
    const esperadas = TABELAS.flatMap((t) => ['select', 'insert', 'update', 'delete'].map((c) => `${t}:${c}:authenticated`)).sort()
    expect(policies).toEqual(esperadas)

    expect(semComentarios).toMatch(/revoke all on public\.obras_batimento_conferencia, public\.obras_batimento_nota from anon;/i)
    expect(semComentarios).toMatch(/revoke truncate on public\.obras_batimento_conferencia, public\.obras_batimento_nota from authenticated;/i)
    expect(semComentarios).not.toMatch(/\bgrant\b/i)
    expect(semComentarios).not.toMatch(/security definer/i)
    expect(semComentarios).not.toMatch(/service_role/i)
  })

  it('não altera obras_obra nem outra tabela', () => {
    expect(semComentarios).not.toMatch(/alter table public\.obras_obra/i)
    expect(semComentarios).not.toMatch(/\b(update|insert into|drop table)\s+public\./i)

    // todo create table, alter table, policy e trigger mira só as duas tabelas novas
    const alvos = [
      ...semComentarios.matchAll(/create table if not exists public\.(\w+)/gi),
      ...semComentarios.matchAll(/alter table public\.(\w+)/gi),
      ...semComentarios.matchAll(/(?:create|drop) policy (?:if exists )?"[^"]+" on public\.(\w+)/gi),
      ...semComentarios.matchAll(/(?:drop trigger if exists \w+ on|before insert or update on) public\.(\w+)/gi),
    ].map((m) => m[1])
    expect(alvos.length).toBeGreaterThan(0)
    expect(new Set(alvos)).toEqual(new Set(TABELAS))
  })

  it('tem seção 0, transação e verificação N/N OK depois do commit', () => {
    const iBegin = sql.indexOf('\nbegin;')
    expect(iBegin).toBeGreaterThan(0)
    const cabecalho = sql.slice(0, iBegin)
    expect(cabecalho).toMatch(/ESTADO: (NÃO APLICADO|APLICADO em \d{2}\/\d{2}\/\d{4})/)
    expect(cabecalho).toMatch(/iyytcavcgukfjnjjrerx/)
    expect(cabecalho).toMatch(/RESUMO: 13\/13 OK/)
    expect(cabecalho).toMatch(/ROLLBACK \(só depois de reverter o app\)/)
    expect(cabecalho).toMatch(/drop table public\.obras_batimento_conferencia, public\.obras_batimento_nota;/)
    expect(cabecalho).toMatch(/drop function public\.obras_batimento_conferencia_autor\(\), public\.obras_batimento_nota_autor\(\);/)

    const secao0 = semComentarios.slice(0, semComentarios.search(/create table if not exists/i))
    expect(secao0).toMatch(/\bbegin;/i)
    expect(secao0).toMatch(/to_regprocedure\('public\.obras_has_access\(\)'\) is null/i)
    expect(secao0).toMatch(/to_regclass\('public\.obras_obra'\) is null/i)
    expect(secao0).toMatch(/Nada foi alterado\./)

    expect(semComentarios).toMatch(/\bcommit;/i)
    const iCommit = sql.indexOf('\ncommit;')
    expect(iCommit).toBeGreaterThan(0)
    const verif = sql.slice(iCommit).replace(/--[^\n]*/g, ' ')
    expect(verif).toMatch(/'\*\*\* FALHOU \*\*\*'/)
    expect(verif).toMatch(/'RESUMO: '/)
    expect(verif).toMatch(/' OK'/)
    // nove linhas de verificação, numeradas de 1 a 9
    const linhas = [...verif.matchAll(/^\s*(?:v\(n, verificacao, ok\) as \(values\s+)?\((\d+), '/gm)].map((m) => Number(m[1]))
    expect(linhas).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
  })
})

describe('docs/obras/2026-12-03-verificacao-batimento.sql (roteiro com rollback forçado)', () => {
  const caminho = join(process.cwd(), 'docs', 'obras', '2026-12-03-verificacao-batimento.sql')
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
  })

  it('cobre os casos pedidos com fixture TESTE-, e-mails .invalid e pg_temp.como', () => {
    for (const util of ['jwt(p_email text)', 'como(p_role text, p_email text)', 'reg(p_n int', 'tf(p boolean)',
      'rec(p_msg text, p_tag text)', 'passou(p_obtido text, p_esperado text)', 'hoje()']) {
      expect(roteiro).toContain(`create function pg_temp.${util}`)
    }
    expect(roteiro).toMatch(/'00000000-0000-4000-8000-0000000ba701', 'TESTE-BATIMENTO-1', 'spot'/)
    expect(roteiro).toMatch(/'00000000-0000-4000-8000-0000000ba702', 'TESTE-BATIMENTO-2', 'spot'/)
    // só o usuario.obras ganha acesso; sem.acesso não tem linha
    expect(roteiro).toMatch(
      /insert into public\.hub_system_access \(user_email, system_slug, has_access, granted_by\)\s+values \('usuario\.obras@teste\.invalid', 'obras', true, '[^']+'\);/
    )
    expect(roteiro).toContain("pg_temp.como('authenticated', 'sem.acesso@teste.invalid')")
    expect(roteiro).toContain("pg_temp.como('anon', null)")
    expect(roteiro).not.toMatch(/@manfac\.com\.br/i)

    const casos = [
      'fixture: 2 OS de teste e o acesso do usuário',
      'conferir grava o e-mail do JWT, não o enviado',
      'conferido_em é now(), não o enviado',
      'conferir duas vezes na mesma semana',
      'desconferir apaga só a semana atual',
      'usuário sem acesso não lê nem grava',
      'anon não grava',
      'sem e-mail no JWT é recusado',
      'nota grava o autor do JWT',
      'nota trocada fica com o último autor',
      'nota vazia ou só espaços recusada',
      'nota de 201 caracteres recusada e de 200 aceita',
      'apagar a obra apaga conferência e nota',
    ]
    casos.forEach((caso, i) => expect(roteiro).toContain(`pg_temp.reg(${i + 1}, '${caso}`))
    expect((roteiro.match(/perform pg_temp\.reg\(/g) ?? []).length).toBe(casos.length)

    expect(roteiro).toMatch(/if v_total <> 13 then/)
    expect(roteiro).toMatch(/raise exception 'RESUMO: %\/13 OK/)
  })
})
