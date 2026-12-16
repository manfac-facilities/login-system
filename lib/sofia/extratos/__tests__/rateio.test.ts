import {
  conferirRateio,
  formatarPercentual,
  lotesDaEquipe,
  percentualDeTexto,
  rateioVigente,
  rotuloRateio,
  type ParteCentroCusto,
} from '../rateio'

describe('percentualDeTexto', () => {
  it.each([
    ['100', 10000],
    ['50', 5000],
    ['50,5', 5050],
    ['33,33', 3333],
    ['33.34', 3334],
    [' 25 % ', 2500],
    ['0,01', 1],
  ])('%p -> %p centésimos', (txt, esperado) => {
    expect(percentualDeTexto(txt)).toBe(esperado)
  })

  it.each(['', '0', '0,00', '100,01', '101', '33,333', '-10', 'abc', '1.000', '50,'])('%p é inválido', (txt) => {
    expect(percentualDeTexto(txt)).toBeNull()
  })
})

describe('formatarPercentual', () => {
  it.each([
    [10000, '100'],
    [5000, '50'],
    [3333, '33,33'],
    [3350, '33,5'],
    [3305, '33,05'],
    [9000, '90'],
  ])('%p -> %p', (c, txt) => {
    expect(formatarPercentual(c)).toBe(txt)
  })
})

describe('conferirRateio', () => {
  const p = (codigo: string, percentual: string, nome = `Nome ${codigo}`) => ({ codigo, nome, percentual })

  it('uma parte sem percentual (tela antiga) vale 100%', () => {
    expect(conferirRateio([p(' 10158110143 ', '', ' DPSP - SPOT MANUTENÇÃO ')])).toEqual({
      partes: [{ codigo: '10158110143', nome: 'DPSP - SPOT MANUTENÇÃO', centesimos: 10000 }],
    })
  })

  it('50/50 e 25 x 4 passam', () => {
    expect(conferirRateio([p('A', '50'), p('B', '50')])).toEqual({
      partes: [
        { codigo: 'A', nome: 'Nome A', centesimos: 5000 },
        { codigo: 'B', nome: 'Nome B', centesimos: 5000 },
      ],
    })
    const r = conferirRateio([p('A', '25'), p('B', '25'), p('C', '25'), p('D', '25')])
    expect('partes' in r && r.partes.map((x) => x.centesimos)).toEqual([2500, 2500, 2500, 2500])
  })

  it('33,33 + 33,33 + 33,34 passa (soma exata em centésimos)', () => {
    const r = conferirRateio([p('A', '33,33'), p('B', '33,33'), p('C', '33,34')])
    expect('partes' in r).toBe(true)
  })

  it('soma diferente de 100: recusa com a soma na mensagem', () => {
    expect(conferirRateio([p('A', '50'), p('B', '40')])).toEqual({
      erro: 'Os percentuais somam 90%; precisam somar 100%.',
    })
    expect(conferirRateio([p('A', '60'), p('B', '50')])).toEqual({
      erro: 'Os percentuais somam 110%; precisam somar 100%.',
    })
    expect(conferirRateio([p('A', '90')])).toEqual({ erro: 'Os percentuais somam 90%; precisam somar 100%.' })
  })

  it('o mesmo centro de custo duas vezes: recusa', () => {
    expect(conferirRateio([p('A', '50'), p('A', '50')])).toEqual({
      erro: 'O mesmo centro de custo aparece duas vezes. Junte os percentuais numa linha só.',
    })
  })

  it('campos vazios e percentual inválido apontam a linha', () => {
    expect(conferirRateio([p('A', '50'), p('', '50')])).toEqual({
      erro: 'Informe o código do centro de custo no Omie (linha 2).',
    })
    expect(conferirRateio([p('A', '50'), { codigo: 'B', nome: ' ', percentual: '50' }])).toEqual({
      erro: 'Informe o nome do centro de custo (linha 2).',
    })
    expect(conferirRateio([p('A', '50'), p('B', '')])).toEqual({
      erro: 'Percentual inválido (linha 2): use um número maior que 0 e até 100, com até 2 casas.',
    })
    expect(conferirRateio([])).toEqual({ erro: 'Informe o código do centro de custo no Omie.' })
  })

  it('no máximo 10 partes', () => {
    const onze = Array.from({ length: 11 }, (_, i) => p(`C${i}`, '1'))
    expect(conferirRateio(onze)).toEqual({ erro: 'No máximo 10 centros de custo por equipe.' })
  })
})

describe('rateioVigente / lotesDaEquipe / rotuloRateio', () => {
  const E = 'e1'
  const linha = (o: Partial<ParteCentroCusto>): ParteCentroCusto => ({
    equipe_id: E,
    codigo: 'X',
    nome: 'X',
    vigente_desde: '2026-08-01',
    criado_em: '2026-12-14T10:00:00Z',
    lote: 'l0',
    ordem: 1,
    percentual: 100,
    ...o,
  })
  const centros = [
    linha({ codigo: '10158110143', nome: 'DPSP - SPOT MANUTENÇÃO', vigente_desde: '2026-09-22', lote: 'l1' }),
    // rateio a partir de 01/11, gravado depois (ordem embaralhada de propósito)
    linha({ codigo: '10159908536', nome: 'PROFARMA - SPOT MANUTENÇÃO', vigente_desde: '2026-11-01', criado_em: '2026-12-16T10:00:01Z', lote: 'l2', ordem: 2, percentual: '50.00' }),
    linha({ codigo: '10158110143', nome: 'DPSP - SPOT MANUTENÇÃO', vigente_desde: '2026-11-01', criado_em: '2026-12-16T10:00:00Z', lote: 'l2', ordem: 1, percentual: '50.00' }),
    linha({ equipe_id: 'outra', codigo: 'Z', lote: 'l9' }),
  ]

  it('antes do rateio: o lote antigo, uma parte', () => {
    expect(rateioVigente(centros, E, '2026-10-31')?.map((c) => c.codigo)).toEqual(['10158110143'])
  })

  it('depois: as duas partes do lote, na ordem', () => {
    expect(rateioVigente(centros, E, '2026-11-05')?.map((c) => [c.ordem, c.codigo])).toEqual([
      [1, '10158110143'],
      [2, '10159908536'],
    ])
  })

  it('antes de qualquer vigência ou outra equipe sem linha: null', () => {
    expect(rateioVigente(centros, E, '2026-09-01')).toBeNull()
    expect(rateioVigente(centros, 'nenhuma', '2026-12-01')).toBeNull()
  })

  it('correção na mesma data: o lote gravado por último vale', () => {
    const corrigido = [...centros, linha({ codigo: '10158110143', nome: 'DPSP - SPOT MANUTENÇÃO', vigente_desde: '2026-11-01', criado_em: '2026-12-17T09:00:00Z', lote: 'l3' })]
    expect(rateioVigente(corrigido, E, '2026-11-05')?.map((c) => c.lote)).toEqual(['l3'])
  })

  it('histórico agrupado por lote, do mais antigo ao mais novo', () => {
    expect(lotesDaEquipe(centros, E).map((l) => l.map((c) => `${c.lote}:${c.ordem}`))).toEqual([['l1:1'], ['l2:1', 'l2:2']])
  })

  it('rótulo: uma parte sem percentual; rateio com percentuais', () => {
    expect(rotuloRateio(rateioVigente(centros, E, '2026-10-01'))).toBe('10158110143 - DPSP - SPOT MANUTENÇÃO')
    expect(rotuloRateio(rateioVigente(centros, E, '2026-11-05'))).toBe(
      '50% 10158110143 - DPSP - SPOT MANUTENÇÃO + 50% 10159908536 - PROFARMA - SPOT MANUTENÇÃO'
    )
    expect(rotuloRateio(null)).toBeNull()
  })
})
