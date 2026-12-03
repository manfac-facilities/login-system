import { montarQuadro, obrasGrandesParadas, agendaDaEquipe, textoPrazo } from '../_lib/quadro'
import { HOJE, osDeTeste } from './fixtures/os'

it('textoPrazo: só em Reprogramar; "venceu há N dias" ou, paralisada no prazo, "prazo até dd/mm"', () => {
  // O fim é o último dia do prazo (início + duração − 1, decisão B8): 26/11 com 5 dias termina em 30/11.
  expect(textoPrazo(osDeTeste({ inicio_plan: '2026-11-26', duracao: 5 }))).toBe('venceu há 3 dias')
  expect(textoPrazo(osDeTeste({ inicio_plan: '2026-12-01', duracao: 2 }))).toBe('venceu há 1 dia')
  expect(textoPrazo(osDeTeste({ etapa: 'paralisado', inicio_plan: '2026-12-02', duracao: 5 }))).toBe('prazo até 06/12')
  expect(textoPrazo(osDeTeste({ inicio_plan: '2026-12-02', duracao: 5 }))).toBe('')
})

it('quatro colunas na ordem da tela, com quantidade e soma de todas (inclusive as ocultas)', () => {
  const q = montarQuadro(
    [osDeTeste({ equipe: '' }), osDeTeste({ inicio_plan: '2026-12-04', valor: 300 }), osDeTeste({ inicio_plan: '2026-12-04', valor: null })],
    true,
  )
  expect(q.colunas.map((c) => c.nome)).toEqual(['A programar', 'Reprogramar', 'Programado', 'Em execução'])
  expect(q.colunas[2]).toMatchObject({ quantidade: 2, valor: 300, ocultas: 1 })
  expect(q.colunas[2].oss).toHaveLength(1)
})

it('cartões do maior valor para o menor', () => {
  const q = montarQuadro(
    [100, 56818.76, 500].map((valor) => osDeTeste({ inicio_plan: '2026-12-04', valor })),
    false,
  )
  expect(q.colunas[2].oss.map((o) => o.valor)).toEqual([56818.76, 500, 100])
})

it('"ocultar sem valor" nunca esconde A programar; desligado não esconde nada; N conta as ocultáveis', () => {
  const semEquipeSemValor = osDeTeste({ equipe: '', valor: null })
  const programadaSemValor = osDeTeste({ inicio_plan: '2026-12-04', valor: null })
  const lista = [semEquipeSemValor, programadaSemValor]
  const ligado = montarQuadro(lista, true)
  expect(ligado.colunas[0].oss).toEqual([semEquipeSemValor])
  expect(ligado.colunas[2].oss).toEqual([])
  expect(ligado.semValorOcultaveis).toBe(1)
  const desligado = montarQuadro(lista, false)
  expect(desligado.colunas[2].oss).toEqual([programadaSemValor])
  expect(desligado.colunas.every((c) => c.ocultas === 0)).toBe(true)
})

it('faixa: em execução × esperando (reprogramar + a programar), valor nulo soma 0', () => {
  const q = montarQuadro(
    [
      osDeTeste({ valor: 1000 }),
      osDeTeste({ valor: null }),
      osDeTeste({ inicio_plan: '2026-11-20', duracao: 2, valor: 400 }), // reprogramar
      osDeTeste({ equipe: '', valor: 50 }), // a programar
      osDeTeste({ inicio_plan: '2026-12-09', valor: 9999 }), // programado: fora da faixa
    ],
    true,
  )
  expect(q.execucao).toEqual({ valor: 1000, quantidade: 2 })
  expect(q.esperando).toEqual({ valor: 450, quantidade: 2 })
})

describe('obras grandes paradas', () => {
  const penha = () => osDeTeste({ loja: 'DP PENHA 2', equipe: 'MANFAC - 23', valor: 56818.76, inicio_plan: '2026-11-26', duracao: 5 })

  it('equipe em obra menor: lista o que ela tem em execução e a próxima programada de início mais cedo', () => {
    const p = penha()
    const pequena = osDeTeste({ equipe: 'MANFAC - 23', valor: 0 })
    const dia10 = osDeTeste({ equipe: 'MANFAC - 23', inicio_plan: '2026-12-10', valor: 28234.55 })
    const dia07 = osDeTeste({ equipe: 'MANFAC - 23', inicio_plan: '2026-12-07', valor: 500 })
    const todas = [p, pequena, dia10, dia07]
    const r = obrasGrandesParadas(todas, todas, HOJE)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ os: p, emExecucao: [pequena], proxima: dia07, situacao: 'obra-menor' })
  })

  it('sem nada em execução: sem-execucao; equipe em obra de valor maior ou igual: obra-maior', () => {
    const p = penha()
    expect(obrasGrandesParadas([p], [p], HOJE)[0].situacao).toBe('sem-execucao')
    const grande = osDeTeste({ equipe: 'MANFAC - 23', valor: 60000 })
    expect(obrasGrandesParadas([p, grande], [p, grande], HOJE)[0].situacao).toBe('obra-maior')
  })

  it('OS de R$ 9.999 em Reprogramar não entra; a equipe é procurada em todas, não só nas filtradas', () => {
    const pequenaParada = osDeTeste({ equipe: 'MANFAC - 23', valor: 9999, inicio_plan: '2026-11-26', duracao: 1 })
    expect(obrasGrandesParadas([pequenaParada], [pequenaParada], HOJE)).toEqual([])
    const p = penha()
    const emCampo = osDeTeste({ equipe: 'MANFAC - 23', valor: 10 })
    expect(obrasGrandesParadas([p, emCampo], [p], HOJE)[0].emExecucao).toEqual([emCampo])
  })
})

it('agenda da equipe: execução por valor e até 3 programadas por início', () => {
  const a = osDeTeste({ equipe: 'MANFAC - 5', valor: 1 })
  const b = osDeTeste({ equipe: 'MANFAC - 5', valor: 2 })
  const ps = ['2026-12-12', '2026-12-05', '2026-12-08', '2026-12-06'].map((d) => osDeTeste({ equipe: 'MANFAC - 5', inicio_plan: d }))
  const r = agendaDaEquipe([a, b, ...ps], 'MANFAC - 5', HOJE)
  expect(r.emExecucao).toEqual([b, a])
  expect(r.proximas.map((o) => o.inicio)).toEqual(['2026-12-05', '2026-12-06', '2026-12-08'])
})
