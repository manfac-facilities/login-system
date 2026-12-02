import { montarPainelCiclo, filtrarFila, diasNaEtapa, faixaDeEspera } from '../_lib/painel'
import type { OsCiclo } from '../_lib/tipos'

const hoje = '2026-12-02'
const mk = (p: Partial<OsCiclo>): OsCiclo => ({
  id: 'x', os: null, loja: null, cliente: 'DPSP', etapa: 'pendFat', valor: 100,
  aprovacao: null, desdeEtapa: '2026-11-30', analistaCliente: null, fatPedido: null, faturadoCentavos: 0, ...p,
})

describe('montarPainelCiclo', () => {
  const oss = [
    mk({ id: '1', etapa: 'pendFat', cliente: 'DPSP', valor: 100, desdeEtapa: '2026-11-25' }),
    mk({ id: '2', etapa: 'pendFat', cliente: 'D1000', valor: 200, desdeEtapa: '2026-10-01' }),
    mk({ id: '3', etapa: 'aprovarOS', cliente: 'Outro', valor: 50, desdeEtapa: null }),
    mk({ id: '4', etapa: 'fecharOS', cliente: 'DPSP', valor: 70, faturadoCentavos: 100, desdeEtapa: '2026-11-22' }),
    mk({ id: '5', etapa: 'relatorio', cliente: null, valor: null }),
  ]
  const p = montarPainelCiclo(oss, [], hoje)

  it('soma por etapa, cliente e vez bate com o total', () => {
    expect(p.total).toEqual({ qtd: 5, centavos: 10000 + 20000 + 5000 + 7000 })
    const soma = (rs: { qtd: number; centavos: number }[]) => rs.reduce((a, r) => ({ qtd: a.qtd + r.qtd, centavos: a.centavos + r.centavos }), { qtd: 0, centavos: 0 })
    expect(soma(Object.values(p.porEtapa))).toEqual(p.total)
    expect(soma(Object.values(p.porCliente))).toEqual(p.total)
    expect(soma(Object.values(p.porVez))).toEqual(p.total)
    expect(p.porCliente.outros.qtd).toBe(2)
    expect(p.porEtapa.pendFat.porCliente.D1000).toEqual({ qtd: 1, centavos: 20000 })
    expect(p.puladas.map((o) => o.id)).toEqual(['4'])
  })

  it('faixas 7/8-30/mais de 30/sem data', () => {
    const f = montarPainelCiclo(
      [7, 8, 30, 31].map((d, i) => mk({ id: String(i), desdeEtapa: new Date(Date.UTC(2026, 11, 2 - d)).toISOString().slice(0, 10) }))
        .concat(mk({ id: 's', desdeEtapa: null })),
      [], hoje,
    ).faixasPendFat
    expect(f).toEqual({ ate7: 1, de8a30: 2, mais30: 1, semData: 1 })
    expect(diasNaEtapa(mk({}), hoje)).toBe(2)
    expect(faixaDeEspera(null)).toBe('semData')
  })

  it('conferência DPSP de 8 dias atrás vencida com aviso 7; D1000 de 26 dias não vencida com aviso 30; sem conferência = vencida', () => {
    const c = montarPainelCiclo([], [
      { cliente: 'DPSP', criadoEm: '2026-11-24T10:00:00Z', diasAviso: 7 },
      { cliente: 'D1000', criadoEm: '2026-11-06T10:00:00Z', diasAviso: 30 },
    ], hoje).conferencias
    expect(c).toEqual([
      { cliente: 'DPSP', dias: 8, vencida: true },
      { cliente: 'D1000', dias: 26, vencida: false },
    ])
    const s = montarPainelCiclo([], [{ cliente: 'DPSP', criadoEm: null, diasAviso: 7 }], hoje).conferencias
    expect(s).toEqual([{ cliente: 'DPSP', dias: null, vencida: true }])
  })

  it('conferência às 23h de São Paulo conta como do próprio dia (não do dia seguinte em UTC)', () => {
    const c = montarPainelCiclo([], [
      // 01/12 23:00 em São Paulo = 02/12 02:00 em UTC
      { cliente: 'DPSP', criadoEm: '2026-12-02T02:00:00Z', diasAviso: 7 },
      // 24/11 23:00 em São Paulo: 8 dias até 02/12, vencida com aviso 7 (em UTC seriam 7 dias, em dia)
      { cliente: 'D1000', criadoEm: '2026-11-25T02:00:00.000+00:00', diasAviso: 7 },
    ], hoje).conferencias
    expect(c).toEqual([
      { cliente: 'DPSP', dias: 1, vencida: false },
      { cliente: 'D1000', dias: 8, vencida: true },
    ])
  })
})

describe('filtrarFila', () => {
  const f = { cliente: 'todos', vez: 'gabriel', etapa: 'todas', espera: 'todas' } as const
  const oss = [
    mk({ id: 'novo', etapa: 'pendFat', desdeEtapa: '2026-12-01' }),
    mk({ id: 'velho', etapa: 'aprovarOS', desdeEtapa: '2026-10-01' }),
    mk({ id: 'semdata', etapa: 'pendFat', desdeEtapa: null }),
    mk({ id: 'cop', etapa: 'fecharOS', desdeEtapa: '2026-09-01' }),
  ]
  it('filtrarFila padrão mostra só a vez do Gabriel, mais antigas primeiro', () => {
    expect(filtrarFila(oss, f, hoje).map((o) => o.id)).toEqual(['velho', 'novo', 'semdata'])
  })
  it('outros filtros', () => {
    expect(filtrarFila(oss, { ...f, vez: 'todas' }, hoje)).toHaveLength(4)
    expect(filtrarFila(oss, { ...f, espera: 'mais30' }, hoje).map((o) => o.id)).toEqual(['velho'])
    expect(filtrarFila(oss, { ...f, cliente: 'D1000' }, hoje)).toHaveLength(0)
  })
})
