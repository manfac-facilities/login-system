import { somaDias } from '../../_lib/tipos'
import { fimDaOs, obraGrande, ordemPorInicio, ordemPorValor, semValor, somaValor } from '../_lib/classificacao'
import { ddmm, intervaloTxt, normalizarBusca } from '../_lib/formato'
import { HOJE, osDeTeste } from './fixtures/os'

it('fim = início + duração, com duração mínima 1 (mesma soma do fimCalc da ficha)', () => {
  expect(fimDaOs('2026-11-26', 5)).toBe(somaDias('2026-11-26', 5)); expect(fimDaOs('2026-11-26', 5)).toBe('2026-12-01')
  for (const d of [null, 0, -3]) expect(fimDaOs('2026-12-02', d)).toBe('2026-12-03')
  expect(fimDaOs(null, 5)).toBeNull()
})
it('classifica na ordem da spec §6', () => {
  expect(osDeTeste({ equipe: '', inicio_plan: '2026-12-01' }).coluna).toBe('aprogramar')
  expect(osDeTeste({ equipe: 'DEFINIR' }).coluna).toBe('aprogramar')
  expect(osDeTeste({ inicio_plan: null }).coluna).toBe('aprogramar')
  const venc = osDeTeste({ inicio_plan: '2026-11-26', duracao: 5 }); expect([venc.coluna, venc.vencidaHa]).toEqual(['reprogramar', 2])
  const par = osDeTeste({ etapa: 'paralisado', inicio_plan: '2026-12-08', duracao: 5 }); expect([par.coluna, par.vencidaHa, par.fim]).toEqual(['reprogramar', 0, '2026-12-13'])
  expect(osDeTeste({ inicio_plan: '2026-12-01', duracao: 2 }).coluna).toBe('execucao')  // fim = hoje: não vencida
  expect(osDeTeste({ inicio_plan: '2026-12-02', duracao: null }).coluna).toBe('execucao')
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
