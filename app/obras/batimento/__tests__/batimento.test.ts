import { nomeEtapa } from '../../_lib/tipos'
import { montarBatimento, type Conferencia } from '../_lib/batimento'
import { osDeTeste } from '../../programacao/__tests__/fixtures/os'

const CONF: Conferencia = { por: 'g@manfac.com.br', em: '2026-12-01T12:00:00Z' }

describe('montarBatimento', () => {
  it('agrupa a carteira aberta por etapa na ordem do CICLO, com quantidade, valor e conferidas do grupo', () => {
    const rel = osDeTeste({ etapa: 'relatorio', valor: 300 })
    const and1 = osDeTeste({ etapa: 'andamento', valor: 1000 })
    const lev = osDeTeste({ etapa: 'levantamento', valor: 500 })
    const and2 = osDeTeste({ etapa: 'andamento', valor: 2000 })
    const and3 = osDeTeste({ etapa: 'andamento', valor: null })
    // Fora do universo (a leitura já tira; aqui não entram nem na conta).
    const fat = osDeTeste({ etapa: 'faturado', valor: 9000 })
    const canc = osDeTeste({ etapa: 'cancelado', valor: 9000 })

    const b = montarBatimento({ oss: [rel, and1, lev, and2, and3, fat, canc], conferencias: { [and2.id]: CONF }, ordem: 'valor', soNaoConferidas: false })

    expect(b.grupos.map((g) => g.etapa)).toEqual(['levantamento', 'andamento', 'relatorio'])
    expect(b.grupos.map((g) => g.nome)).toEqual([nomeEtapa('levantamento'), nomeEtapa('andamento'), nomeEtapa('relatorio')])
    const andamento = b.grupos[1]
    expect(andamento).toMatchObject({ quantidade: 3, valor: 3000, conferidas: 1 })
    expect(b.grupos[0]).toMatchObject({ quantidade: 1, valor: 500, conferidas: 0 })
    expect(b.grupos[2]).toMatchObject({ quantidade: 1, valor: 300, conferidas: 0 })
    expect(b.total).toBe(5)
    expect(b.conferidas).toBe(1)
  })

  it('ordena por valor (padrão), por início e por dias na etapa', () => {
    const hoje = '2026-12-03'
    const x = osDeTeste({ loja: 'X', valor: 500, inicio_plan: '2026-12-01', desde_etapa: '2026-11-20' }) // 13 dias
    const y = osDeTeste({ loja: 'Y', valor: 3000, inicio_plan: hoje, desde_etapa: '2026-11-01' }) // 32 dias
    const z = osDeTeste({ loja: 'Z', valor: 1000, inicio_plan: null, desde_etapa: null }) // sem dias
    const w = osDeTeste({ loja: 'W', valor: 2000, inicio_plan: '2026-11-25', desde_etapa: '2026-11-20' }) // 13 dias
    const oss = [x, y, z, w]
    const lojas = (ordem: 'valor' | 'inicio' | 'dias') =>
      montarBatimento({ oss, conferencias: {}, ordem, soNaoConferidas: false }).grupos[0].linhas.map((o) => o.loja)

    expect(lojas('valor')).toEqual(['Y', 'W', 'Z', 'X'])
    expect(lojas('inicio')).toEqual(['W', 'X', 'Y', 'Z']) // sem data por último
    expect(lojas('dias')).toEqual(['Y', 'W', 'X', 'Z']) // mais dias primeiro; empate em 13 dias decidido pelo valor; nulo por último
  })

  it('"só não conferidas" tira as conferidas das linhas, mas o topo e os grupos contam todas', () => {
    const a = osDeTeste({ loja: 'A', valor: 100 })
    const b = osDeTeste({ loja: 'B', valor: 200 })
    const c = osDeTeste({ loja: 'C', valor: 300 })
    // Conferência de OS que não está na lista (filtrada fora) não entra na conta.
    const r = montarBatimento({ oss: [a, b, c], conferencias: { [b.id]: CONF, 'fora-da-lista': CONF }, ordem: 'valor', soNaoConferidas: true })

    expect(r.total).toBe(3)
    expect(r.conferidas).toBe(1)
    expect(r.grupos[0]).toMatchObject({ quantidade: 3, conferidas: 1, valor: 600 })
    expect(r.grupos[0].linhas.map((o) => o.loja)).toEqual(['C', 'A'])
  })
})
