import { lerMarcacoesBatimento } from '../_lib/leitura'

type R = { data: unknown; error: { message: string } | null }

/**
 * Cliente falso encadeável (o de `app/obras/programacao/__tests__/leitura.test.ts`): qualquer método devolve a própria
 * consulta e fica registrado em `chamadas[tabela]`; `await` resolve na resposta da tabela, com os `.eq()` aplicados
 * sobre as linhas que têm o campo, como o banco faria.
 */
function fake(tabelas: Record<string, R>) {
  const chamadas: Record<string, unknown[][]> = {}
  const sb = {
    from(t: string) {
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'order', 'range']) {
        q[m] = (...a: unknown[]) => {
          ;(chamadas[t] ??= []).push([m, ...a])
          return q
        }
      }
      q.then = (ok: (r: R) => unknown, ko: (e: unknown) => unknown) => {
        let r = tabelas[t] ?? { data: [], error: null }
        if (Array.isArray(r.data)) {
          const eqs = (chamadas[t] ?? []).filter((f) => f[0] === 'eq')
          r = { ...r, data: r.data.filter((l: Record<string, unknown>) => eqs.every(([, c, v]) => !(String(c) in l) || l[String(c)] === v)) }
        }
        return Promise.resolve(r).then(ok, ko)
      }
      return q
    },
  }
  return { sb: sb as never, chamadas }
}

const ok = (data: unknown): R => ({ data, error: null })
const falha: R = { data: null, error: { message: 'boom' } }

const CONFERENCIAS = [
  { obra_id: 'a', semana: '2026-11-30', conferido_por: 'g@manfac.com.br', conferido_em: '2026-12-01T12:00:00Z' },
  { obra_id: 'b', semana: '2026-11-23', conferido_por: 'x@manfac.com.br', conferido_em: '2026-11-24T12:00:00Z' },
]
const NOTAS = [{ obra_id: 'b', texto: 'aguardando material', escrito_por: 'j@manfac.com.br', escrito_em: '2026-11-20T15:00:00Z' }]

describe('lerMarcacoesBatimento', () => {
  it('leitura: conferências só da semana pedida e notas; erro em qualquer uma devolve erro', async () => {
    const { sb, chamadas } = fake({ obras_batimento_conferencia: ok(CONFERENCIAS), obras_batimento_nota: ok(NOTAS) })
    const r = await lerMarcacoesBatimento(sb, '2026-11-30')

    expect(chamadas.obras_batimento_conferencia).toContainEqual(['eq', 'semana', '2026-11-30'])
    expect(chamadas.obras_batimento_conferencia).toContainEqual(['select', 'obra_id, conferido_por, conferido_em'])
    expect(chamadas.obras_batimento_nota).toContainEqual(['select', 'obra_id, texto, escrito_por, escrito_em'])
    // A observação é da obra, não da semana: nenhum filtro de semana nas notas.
    expect(chamadas.obras_batimento_nota.filter((f) => f[0] === 'eq')).toEqual([])
    expect(r).toEqual({
      data: {
        conferencias: { a: { por: 'g@manfac.com.br', em: '2026-12-01T12:00:00Z' } },
        notas: { b: { texto: 'aguardando material', por: 'j@manfac.com.br', em: '2026-11-20T15:00:00Z' } },
      },
    })

    const semConferencias = await lerMarcacoesBatimento(fake({ obras_batimento_conferencia: falha, obras_batimento_nota: ok(NOTAS) }).sb, '2026-11-30')
    expect('error' in semConferencias).toBe(true)
    const semNotas = await lerMarcacoesBatimento(fake({ obras_batimento_conferencia: ok(CONFERENCIAS), obras_batimento_nota: falha }).sb, '2026-11-30')
    expect('error' in semNotas).toBe(true)
  })
})
