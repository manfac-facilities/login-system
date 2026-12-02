// __tests__/sql-obras-ciclo-cliente-cron.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(process.cwd(), 'sdd-sql-obras-ciclo-cliente-cron.sql'), 'utf8').replace(/\r\n/g, '\n')
const semComentarios = sql.replace(/--[^\n]*/g, ' ')

// Do "select cron.schedule(" do job até o "$cron$\n);" que o fecha.
function job(nome: string): string {
  const i = semComentarios.indexOf(`select cron.schedule(\n  '${nome}'`)
  expect(i).toBeGreaterThanOrEqual(0)
  const resto = semComentarios.slice(i)
  return resto.slice(0, resto.indexOf('$cron$\n);') + 9)
}

describe('sdd-sql-obras-ciclo-cliente-cron.sql', () => {
  it('avisa que só se aplica depois do deploy e do ok do Jose', () => {
    expect(sql).toContain('aplicar depois do deploy e do ok do Jose')
  })

  it.each([
    ['obras-ciclo-resumo-gabriel', '33 10 * * 1-5', 'gabriel'],
    ['obras-ciclo-extrato', '13 11 * * 1', 'extrato'],
    ['obras-ciclo-diretoria', '3 19 * * 5', 'diretoria'],
  ])('%s: horário %s, tipo %s, segredo do Vault e timeout de 180 s', (nome, horario, tipo) => {
    const j = job(nome)
    expect(j).toContain(`'${horario}'`)
    expect(j).toContain("url := 'https://hub.manfac.com.br/api/obras/ciclo/cobrancas'")
    expect(j).toContain(`body := '{"tipo":"${tipo}"}'::jsonb`)
    expect(j).toContain("'Authorization', 'Bearer ' || decrypted_secret")
    expect(j).toMatch(/from vault\.decrypted_secrets\s+where name = 'OBRAS_CRON_SECRET'/)
    expect(j).toContain('timeout_milliseconds := 180000')
  })

  it('são só três jobs, dentro de uma transação, com verificação', () => {
    expect(semComentarios.match(/select cron\.schedule\(/g)).toHaveLength(3)
    expect(semComentarios).toMatch(/^\s*begin;/m)
    expect(semComentarios).toMatch(/^\s*commit;/m)
    expect(semComentarios).not.toMatch(/cron\.unschedule/)
    expect(semComentarios.match(/\*\*\* FALHOU \*\*\*/g)?.length).toBeGreaterThanOrEqual(3)
  })
})
