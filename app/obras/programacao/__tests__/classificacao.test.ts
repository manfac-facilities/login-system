import { ultimoDiaDoPrazo } from '../../_lib/tipos'
import { fimDaOs, obraGrande, ordemPorInicio, ordemPorValor, semValor, somaValor } from '../_lib/classificacao'
import { ddmm, intervaloTxt, normalizarBusca } from '../_lib/formato'
import { HOJE, osDeTeste } from './fixtures/os'

it('fim = último dia do prazo, início + duração − 1, com duração mínima 1 (decisão B8; a mesma conta do fimCalc da ficha)', () => {
  expect(fimDaOs('2026-12-05', 1)).toBe('2026-12-05')
  expect(fimDaOs('2026-12-07', 3)).toBe('2026-12-09')
  expect(fimDaOs('2026-11-26', 5)).toBe(ultimoDiaDoPrazo('2026-11-26', 5)); expect(fimDaOs('2026-11-26', 5)).toBe('2026-11-30')
  for (const d of [null, 0, -3]) expect(fimDaOs('2026-12-02', d)).toBe('2026-12-02')
  expect(fimDaOs(null, 5)).toBeNull()
})
it('OS de 1 dia que começa em 05/12: Em execução em 05/12, Reprogramar (vencida há 1 dia) em 06/12 — decisão B8', () => {
  const em05 = osDeTeste({ inicio_plan: '2026-12-05', duracao: 1 }, {}, '2026-12-05')
  expect([em05.coluna, em05.fim, em05.vencidaHa]).toEqual(['execucao', '2026-12-05', 0])
  const em06 = osDeTeste({ inicio_plan: '2026-12-05', duracao: 1 }, {}, '2026-12-06')
  expect([em06.coluna, em06.fim, em06.vencidaHa]).toEqual(['reprogramar', '2026-12-05', 1])
})
it('classifica na ordem da spec §6', () => {
  expect(osDeTeste({ equipe: '', inicio_plan: '2026-12-01' }).coluna).toBe('aprogramar')
  expect(osDeTeste({ equipe: 'DEFINIR' }).coluna).toBe('aprogramar')
  expect(osDeTeste({ inicio_plan: null }).coluna).toBe('aprogramar')
  const venc = osDeTeste({ inicio_plan: '2026-11-26', duracao: 5 }); expect([venc.coluna, venc.vencidaHa, venc.fim]).toEqual(['reprogramar', 3, '2026-11-30'])
  const par = osDeTeste({ etapa: 'paralisado', inicio_plan: '2026-12-08', duracao: 5 }); expect([par.coluna, par.vencidaHa, par.fim]).toEqual(['reprogramar', 0, '2026-12-12'])
  expect(osDeTeste({ inicio_plan: '2026-12-02', duracao: 2 }).coluna).toBe('execucao')  // fim = hoje (último dia): não vencida
  expect(osDeTeste({ inicio_plan: '2026-12-01', duracao: 2 }).coluna).toBe('reprogramar')  // último dia foi ontem
  expect(osDeTeste({ inicio_plan: '2026-12-03', duracao: null }).coluna).toBe('execucao')  // sem duração = 1 dia: termina hoje
  expect(osDeTeste({ inicio_plan: '2026-12-02', duracao: null }).coluna).toBe('reprogramar')
  expect(osDeTeste({ inicio_plan: '2026-12-04' }).coluna).toBe('programado')
  const rel = osDeTeste({ etapa: 'relatorio', inicio_plan: '2026-11-01' }); expect([rel.coluna, rel.vencidaHa]).toEqual([null, 0])
})
it('monta a OS com equipe canônica, selos, dias na etapa, remarcações e valor numérico', () => {
  const o = osDeTeste({ equipe: 'PRESTADOR', valor: '56818.76', desde_etapa: '2026-11-26', remarcacoes: 3 })
  expect(o).toMatchObject({ equipe: 'PRESTADOR', equipeOriginal: 'PRESTADOR', semEquipe: true, prestadorSemNome: true, valor: 56818.76, diasNaEtapa: 7, remarcacoes: 3 })
  expect(osDeTeste({ valor: null }).valor).toBeNull()
})
it('chave de busca por campo, sem casar através da fronteira de dois campos', () => {
  const o = osDeTeste({ loja: 'DP X', os: '12', equipe: 'MANFAC-23' }, { YURI: { nome: 'Yuri Moreira', iniciais: 'YM' } })
  for (const q of ['MANFAC23', 'DPX', 'YURIMOREIRA', 'MOREIRA']) expect(o.busca.includes(q)).toBe(true)
  expect(o.busca.includes('X12')).toBe(false)
})
it('sem valor, obra grande, soma e ordens', () => {
  expect(semValor({ valor: null }) && semValor({ valor: 0 })).toBe(true); expect(obraGrande({ valor: 10000 })).toBe(true); expect(obraGrande({ valor: 9999.99 })).toBe(false)
  expect(semValor({ valor: 1 })).toBe(false); expect(obraGrande({ valor: null })).toBe(false)
  expect(somaValor([osDeTeste({ valor: null }), osDeTeste({ valor: 10 })])).toBe(10)
  const a = osDeTeste({ valor: 100, inicio_plan: '2026-12-05' })
  const b = osDeTeste({ valor: 500, inicio_plan: '2026-12-09' })
  const c = osDeTeste({ valor: null, inicio_plan: '2026-12-02' })
  const d = osDeTeste({ valor: 100, inicio_plan: '2026-12-04' })
  expect([a, b, c, d].sort(ordemPorValor)).toEqual([b, d, a, c])
  const e = osDeTeste({ valor: 900, inicio_plan: null })
  expect([e, a, c, d].sort(ordemPorInicio)).toEqual([c, d, a, e])
  const f = osDeTeste({ valor: 700, inicio_plan: '2026-12-04' })
  expect([d, f].sort(ordemPorInicio)).toEqual([f, d])
})
it('formato', () => {
  expect(normalizarBusca('São Gonçalo - 2')).toBe('SAOGONCALO2'); expect(ddmm('2026-12-05')).toBe('05/12'); expect(ddmm(null)).toBe('—')
  expect(intervaloTxt('2026-12-01', '2026-12-03')).toBe('01/12 – 03/12'); expect(intervaloTxt(null, null)).toBe('sem data')
  expect(HOJE).toBe('2026-12-03')
})
