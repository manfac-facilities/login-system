import { montarPainelCiclo, montarParaOlhar, filtrarFila, diasNaEtapa, faixaDeEspera } from '../_lib/painel'
import type { OsCiclo, OsComNota } from '../_lib/tipos'

const hoje = '2026-12-02'
const mk = (p: Partial<OsCiclo>): OsCiclo => ({
  id: 'x', os: null, loja: null, cliente: 'DPSP', etapa: 'pendFat', valor: 100,
  aprovacao: null, desdeEtapa: '2026-11-30', analistaCliente: null, fatPedido: null, fatNfse: null, faturadoCentavos: 0, ...p,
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
    // a OS 4 tem R$ 1,00 de nota em Fechar OS: a nota sai da soma em qualquer etapa
    expect(p.total).toEqual({ qtd: 5, centavos: 10000 + 20000 + 5000 + 6900 })
    const soma = (rs: { qtd: number; centavos: number }[]) => rs.reduce((a, r) => ({ qtd: a.qtd + r.qtd, centavos: a.centavos + r.centavos }), { qtd: 0, centavos: 0 })
    expect(soma(Object.values(p.porEtapa))).toEqual(p.total)
    expect(soma(Object.values(p.porCliente))).toEqual(p.total)
    expect(soma(Object.values(p.porVez))).toEqual(p.total)
    expect(p.porCliente.outros.qtd).toBe(2)
    expect(p.porEtapa.pendFat.porCliente.D1000).toEqual({ qtd: 1, centavos: 20000 })
    expect(p.paraOlhar.emParte.map((i) => i.id)).toEqual(['4'])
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

describe('montarParaOlhar separa os quadros', () => {
  const fora = (p: Partial<OsComNota>): OsComNota => ({
    id: 'f', os: null, loja: null, cliente: 'DPSP', etapa: 'andamento', valor: 100, aprovacao: null,
    fatNfse: '1900', faturadoCentavos: 10000, ...p,
  })
  const doCiclo = [
    mk({ id: 'rel', etapa: 'relatorio', valor: 100, fatNfse: '1831', faturadoCentavos: 10000 }),
    mk({ id: 'aprNota', etapa: 'aprovarOS', valor: 100, fatNfse: '1832', faturadoCentavos: 10000 }),
    mk({ id: 'aprData', etapa: 'aprovarOS', aprovacao: '2026-11-20', valor: 100, fatNfse: '1833', faturadoCentavos: 10000 }),
    mk({ id: 'fechar', etapa: 'fecharOS', valor: 100, fatNfse: '1834', faturadoCentavos: 12000 }),
    mk({ id: 'naoVirou', etapa: 'pendFat', valor: 100, fatNfse: '1835', faturadoCentavos: 10000 }),
    mk({ id: 'parteCiclo', etapa: 'pendFat', valor: 100, fatNfse: '1836', faturadoCentavos: 4000 }),
    mk({ id: 'semNota', etapa: 'fecharOS', valor: 100 }),
  ]
  const foraDoCiclo = [
    fora({ id: 'and', os: 'OS-AND', loja: 'L-AND', etapa: 'andamento', valor: 200, fatNfse: '0000001900', faturadoCentavos: 20000 }),
    fora({ id: 'def', etapa: 'definir', valor: 50, faturadoCentavos: 5000 }),
    fora({ id: 'lev', etapa: 'levantamento', valor: null, faturadoCentavos: 7000 }),
    fora({ id: 'par', etapa: 'paralisado', valor: 300, faturadoCentavos: 10000 }),
    fora({ id: 'canc', etapa: 'cancelado', valor: 100, faturadoCentavos: 10000 }),
  ]
  const p = montarParaOlhar(doCiclo, foraDoCiclo)
  const ids = (l: { id: string }[]) => l.map((i) => i.id)

  it('cada OS cai no grupo certo', () => {
    expect(ids(p.esperando.executar)).toEqual(['and', 'def', 'lev'])
    expect(ids(p.esperando.aprovadaPelaNota)).toEqual(['aprNota'])
    expect(ids(p.esperando.fechar)).toEqual(['rel', 'aprData', 'fechar'])
    expect(ids(p.emParte)).toEqual(['parteCiclo', 'par'])
    expect(ids(p.canceladas)).toEqual(['canc'])
    expect(ids(p.naoVirou)).toEqual(['naoVirou'])
  })

  it('o item leva os números da nota, a soma e o que falta', () => {
    expect(p.esperando.executar[0]).toEqual({
      id: 'and', os: 'OS-AND', loja: 'L-AND', etapa: 'andamento', nfs: ['1900'], faturadoCentavos: 20000, faltaCentavos: null,
      maiorCentavos: null, centavosNoQuadro: 20000,
    })
    expect(p.emParte.map((i) => i.faltaCentavos)).toEqual([6000, 20000])
  })

  it('esperando.centavos soma só os três grupos, pelo valor da OS limitado à nota', () => {
    // 'fechar' tem nota de R$ 120 numa OS de R$ 100: entra R$ 100 (o que saiu do "não faturado")
    expect(p.esperando.fechar.find((i) => i.id === 'fechar')).toMatchObject({ centavosNoQuadro: 10000, maiorCentavos: 12000 })
    expect(p.esperando.centavos).toBe(20000 + 5000 + 7000 + 10000 + 10000 + 10000 + 10000)
  })

  it('sem valor na OS, o quadro conta a nota', () => {
    expect(p.esperando.executar.find((i) => i.id === 'lev')).toMatchObject({ centavosNoQuadro: 7000, maiorCentavos: null })
  })

  it('1226-005600: aprovarOS de R$ 397,12 com nota de R$ 624,15 conta R$ 397,12 e leva a nota maior', () => {
    const r = montarParaOlhar([mk({ id: '005600', etapa: 'aprovarOS', valor: 397.12, fatNfse: '1925', faturadoCentavos: 62415 })], [])
    expect(r.esperando.aprovadaPelaNota).toEqual([
      expect.objectContaining({ id: '005600', faturadoCentavos: 62415, maiorCentavos: 62415, centavosNoQuadro: 39712 }),
    ])
    expect(r.esperando.centavos).toBe(39712)
  })

  it('montarPainelCiclo sem "fora" continua funcionando e usa as OS do ciclo', () => {
    const r = montarPainelCiclo(doCiclo, [], hoje)
    expect(r.total.qtd).toBe(7)
    expect(ids(r.paraOlhar.esperando.executar)).toEqual([])
    expect(ids(r.paraOlhar.esperando.fechar)).toEqual(['rel', 'aprData', 'fechar'])
    expect(ids(montarPainelCiclo(doCiclo, [], hoje, foraDoCiclo).paraOlhar.canceladas)).toEqual(['canc'])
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
