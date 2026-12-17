import {
  aprovacaoAConfirmar,
  comPendencia,
  numerosDaNota,
  precisaDaSoma,
  seloDaNota,
  textoDoSelo,
  textoNotaMaior,
  type EntradaNota,
} from '../_lib/nota-selo'

const os = (etapa: string, valor: number | null, fatNfse: string | null, aprovacao: string | null = null): EntradaNota => ({
  etapa,
  valor,
  fatNfse,
  aprovacao,
})

describe('numerosDaNota', () => {
  it('limpa a lista', () => {
    expect(numerosDaNota('0000000001831, ,1874 ')).toEqual(['1831', '1874'])
    expect(numerosDaNota(null)).toEqual([])
    expect(numerosDaNota('')).toEqual([])
    expect(numerosDaNota('000')).toEqual(['0'])
  })
})

describe('seloDaNota', () => {
  it('selo cheio, em parte, cancelado e nota maior', () => {
    const cheia = seloDaNota(os('andamento', 1000, '1831'), 100000)!
    expect(cheia.tipo).toBe('cheia')
    expect(textoDoSelo(cheia)).toBe('Faturada · NF 1831')
    expect(textoNotaMaior(cheia)).toBeNull()

    const parte = seloDaNota(os('andamento', 1000, '1831'), 88700)!
    expect(parte.tipo).toBe('parte')
    expect(parte.faltaCentavos).toBe(11300)
    expect(textoDoSelo(parte)).toBe('Faturada em parte · falta R$ 113,00')

    const canc = seloDaNota(os('cancelado', 1000, '1710'), 5000)!
    expect(canc.tipo).toBe('cancelada')
    expect(textoDoSelo(canc)).toBe('Cancelada com nota · NF 1710')

    const maior = seloDaNota(os('aprovarOS', 397.12, '1925'), 62415)!
    expect(maior.tipo).toBe('cheia')
    expect(textoNotaMaior(maior)).toBe('nota maior: R$ 624,15')
  })

  it('sem selo', () => {
    expect(seloDaNota(os('faturado', 1000, '1831'), 100000)).toBeNull()
    expect(seloDaNota(os('andamento', 1000, '1831'), 0)).toBeNull()
    expect(seloDaNota(os('andamento', 1000, null), null)).toBeNull()
  })

  it('soma não lida mostra a lista sem afirmar cobertura', () => {
    const s = seloDaNota(os('fecharOS', 500, '1831'), null)!
    expect(s.tipo).toBe('cheia')
    expect(s.somaLida).toBe(false)
    expect(s.faltaCentavos).toBeNull()
    expect(s.maiorCentavos).toBeNull()
    expect(textoDoSelo(s)).toBe('Faturada · NF 1831')
    expect(textoNotaMaior(s)).toBeNull()
    expect(seloDaNota(os('cancelado', 500, '1831'), null)!.tipo).toBe('cancelada')
  })

  it('valor nulo', () => {
    const s = seloDaNota(os('andamento', null, '1831'), 5000)!
    expect(s.tipo).toBe('cheia')
    expect(s.faltaCentavos).toBeNull()
  })
})

describe('aprovacaoAConfirmar', () => {
  it('aprovação a confirmar', () => {
    expect(aprovacaoAConfirmar(os('aprovarOS', 100, '1', null), 10000)).toBe(true)
    expect(aprovacaoAConfirmar(os('fecharOS', 100, '1', null), 10000)).toBe(true)
    expect(aprovacaoAConfirmar(os('pendFat', 100, '1', null), 10000)).toBe(true)
    // Faturado não mostra "data a confirmar" (decisão do Jose, 17/12/2026)
    expect(aprovacaoAConfirmar(os('faturado', 100, '1', null), 10000)).toBe(false)
    expect(aprovacaoAConfirmar(os('faturado', 100, '1', null), null)).toBe(false)
    expect(aprovacaoAConfirmar(os('aprovarOS', 100, '1', '2026-12-01'), 10000)).toBe(false)
    expect(aprovacaoAConfirmar(os('andamento', 100, '1', null), 10000)).toBe(false)
    expect(aprovacaoAConfirmar(os('aprovarOS', 100, '1', null), 0)).toBe(false)
    expect(aprovacaoAConfirmar(os('aprovarOS', 100, '1', null), null)).toBe(true)
  })
})

describe('precisaDaSoma e comPendencia', () => {
  it('precisaDaSoma', () => {
    expect(precisaDaSoma(os('andamento', 100, '1'))).toBe(true)
    expect(precisaDaSoma(os('andamento', 100, null))).toBe(false)
    expect(precisaDaSoma(os('faturado', 100, '1', '2026-12-01'))).toBe(false)
    expect(precisaDaSoma(os('faturado', 100, '1', null))).toBe(false)
  })

  it('comPendencia', () => {
    expect(comPendencia(null)).toBe(false)
    expect(comPendencia(seloDaNota(os('cancelado', 1, '1'), 100))).toBe(false)
    expect(comPendencia(seloDaNota(os('andamento', 1, '1'), 100))).toBe(true)
  })
})
