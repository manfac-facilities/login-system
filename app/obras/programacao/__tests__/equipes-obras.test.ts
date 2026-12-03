import { montarEquipesObras } from '../_lib/equipes-obras'
import type { AtividadeField } from '../_lib/field'
import { HOJE, osDeTeste } from './fixtures/os'

const base = { passa: () => true, filtroAtivo: false, atividades: [] as AtividadeField[] | null, ativas: [] as string[], inativas: [] as string[], hoje: HOJE }

it('ociosa: equipe Manfac sem OS SPOT em execução e sem atividade do Field hoje', () => {
  const r = montarEquipesObras({ ...base, todas: [osDeTeste({ equipe: 'MANFAC - 9', inicio_plan: '2026-12-05' })] })
  expect(r.equipes[0]).toMatchObject({ nome: 'MANFAC - 9', ociosa: true, hojeFora: null })
  expect(r.ociosas).toEqual(['MANFAC - 9'])
})

it('atividade de hoje (inclusive concluída) tira de ociosa e mostra a primeira com "+N"', () => {
  const atividades: AtividadeField[] = [
    { equipe: 'MANFAC - 9', dia: HOJE, tipo: 'manutencao', os: '555' },
    { equipe: 'MANFAC - 9', dia: HOJE, tipo: 'obra', os: '556' },
    { equipe: 'MANFAC - 9', dia: '2026-12-04', tipo: 'manutencao', os: '557' },
  ]
  const r = montarEquipesObras({ ...base, atividades, todas: [osDeTeste({ equipe: 'MANFAC - 9', inicio_plan: '2026-12-05' })] })
  expect(r.equipes[0]).toMatchObject({ hojeFora: { rotulo: 'Manutenção – OS 555', mais: 1 }, ociosa: false })
  expect(r.ociosas).toEqual([])
})

it('só atividade ligada a OS SPOT do hub hoje (datas do hub diferentes): não é ociosa e mostra "SPOT – OS XXX no Field"', () => {
  const atividades: AtividadeField[] = [{ equipe: 'MANFAC - 9', dia: HOJE, tipo: 'spot', os: '3318426' }]
  const r = montarEquipesObras({ ...base, atividades, todas: [osDeTeste({ equipe: 'MANFAC - 9', inicio_plan: '2026-12-05' })] })
  expect(r.equipes[0]).toMatchObject({ nome: 'MANFAC - 9', ociosa: false, hojeFora: { rotulo: 'SPOT – OS 3318426 no Field', mais: 0 } })
  expect(r.ociosas).toEqual([])
})

it('sem dado do Field: nunca "ociosa"', () => {
  const r = montarEquipesObras({ ...base, atividades: null, todas: [osDeTeste({ equipe: 'MANFAC - 9', inicio_plan: '2026-12-05' })] })
  expect(r.equipes[0]).toMatchObject({ ociosa: false, semDadoDoField: true, hojeFora: null })
  expect(r.ociosas).toEqual([])
})

it('equipe com OS SPOT em execução não é ociosa nem mostra atividade do Field', () => {
  const atividades: AtividadeField[] = [{ equipe: 'MANFAC - 9', dia: HOJE, tipo: 'manutencao', os: '555' }]
  const r = montarEquipesObras({ ...base, atividades, todas: [osDeTeste({ equipe: 'MANFAC - 9' })] })
  expect(r.equipes[0]).toMatchObject({ ociosa: false, hojeFora: null, semDadoDoField: false })
})

it('prestador nunca é ocioso e vai para a lista de prestadores', () => {
  const r = montarEquipesObras({ ...base, todas: [osDeTeste({ equipe: 'ANDERSON CRUZ', inicio_plan: '2026-12-05' })] })
  expect(r.equipes).toEqual([])
  expect(r.prestadores[0]).toMatchObject({ nome: 'ANDERSON CRUZ', ociosa: false, semDadoDoField: false })
  expect(r.ociosas).toEqual([])
})

it('inativa: selo e "inativa com OS em campo" quando tem OS na Programação', () => {
  const r = montarEquipesObras({ ...base, inativas: ['MANFAC - 21'], todas: [osDeTeste({ equipe: 'MANFAC - 21' }), osDeTeste({ equipe: 'MANFAC - 22' })] })
  const por = (n: string) => r.equipes.find((e) => e.nome === n)
  expect(por('MANFAC - 21')).toMatchObject({ inativa: true, inativaComOsEmCampo: true })
  expect(por('MANFAC - 22')).toMatchObject({ inativa: false, inativaComOsEmCampo: false })
})

it('bloco sem equipe por valor; listas por R$ programado + execução', () => {
  const r = montarEquipesObras({
    ...base,
    todas: [
      osDeTeste({ equipe: '', valor: 100 }),
      osDeTeste({ equipe: 'PRESTADOR', valor: 30148.15 }),
      osDeTeste({ equipe: 'MANFAC - 3', valor: 500 }),
      osDeTeste({ equipe: 'MANFAC - 23', valor: 28234.55, inicio_plan: '2026-12-08' }),
    ],
  })
  expect(r.semEquipe.map((o) => o.valor)).toEqual([30148.15, 100])
  expect(r.equipes.map((e) => e.nome)).toEqual(['MANFAC - 23', 'MANFAC - 3'])
  expect(r.equipes[0].total).toBe(28234.55)
})

it('em execução e próximas (até 3) saem das filtradas; reprogramar soma e lista as grandes', () => {
  const todas = [
    osDeTeste({ equipe: 'MANFAC - 5', valor: 1000 }),
    ...['2026-12-10', '2026-12-08', '2026-12-09', '2026-12-11'].map((d) => osDeTeste({ equipe: 'MANFAC - 5', inicio_plan: d, valor: 10 })),
    osDeTeste({ equipe: 'MANFAC - 5', inicio_plan: '2026-11-20', duracao: 2, valor: 20000 }),
  ]
  const e = montarEquipesObras({ ...base, todas }).equipes[0]
  expect(e.emExecucao).toHaveLength(1)
  expect(e.proximas.map((o) => o.inicio)).toEqual(['2026-12-08', '2026-12-09', '2026-12-10'])
  expect(e.maisProximas).toBe(1)
  expect(e.total).toBe(1040)
  expect(e.reprogramar).toMatchObject({ quantidade: 1, valor: 20000 })
  expect(e.reprogramar.grandes).toHaveLength(1)
})

it('com filtro ativo, só equipes com OS que batem; execução fora do filtro é contada', () => {
  const a = osDeTeste({ equipe: 'MANFAC - 23', inicio_plan: '2026-12-08', loja: 'A' })
  const execFora = osDeTeste({ equipe: 'MANFAC - 23', loja: 'B' })
  const outra = osDeTeste({ equipe: 'MANFAC - 4', loja: 'C' })
  const r = montarEquipesObras({ ...base, todas: [a, execFora, outra], filtroAtivo: true, passa: (o) => o.id === a.id })
  expect(r.equipes.map((e) => e.nome)).toEqual(['MANFAC - 23'])
  expect(r.equipes[0]).toMatchObject({ emExecucaoForaDoFiltro: 1, ociosa: false })
  expect(r.equipes[0].emExecucao).toEqual([])
})

describe('universo: equipes sem OS na Programação', () => {
  const comOs = osDeTeste({ equipe: 'MANFAC - 9', inicio_plan: '2026-12-05' })
  it('equipe ativa do cadastro sem OS e sem atividade é "ociosa" com R$ 0', () => {
    const r = montarEquipesObras({ ...base, ativas: ['MANFAC - 12'], todas: [comOs] })
    expect(r.equipes.find((e) => e.nome === 'MANFAC - 12')).toMatchObject({ ociosa: true, total: 0, quantidade: 0, emExecucao: [] })
    expect(r.ociosas).toContain('MANFAC - 12')
  })
  it('equipe sem OS com atividade de hoje no Field entra e mostra "Manutenção – OS 777"', () => {
    const atividades: AtividadeField[] = [{ equipe: 'MANFAC - 15', dia: HOJE, tipo: 'manutencao', os: '777' }]
    const r = montarEquipesObras({ ...base, atividades, todas: [comOs] })
    expect(r.equipes.find((e) => e.nome === 'MANFAC - 15')).toMatchObject({ hojeFora: { rotulo: 'Manutenção – OS 777', mais: 0 }, ociosa: false, total: 0 })
  })
  it('equipe inativa sem execução nunca é "ociosa"; inativa sem OS e sem atividade não é listada', () => {
    const r = montarEquipesObras({ ...base, inativas: ['MANFAC - 9', 'MANFAC - 30'], todas: [comOs] })
    expect(r.equipes.map((e) => e.nome)).toEqual(['MANFAC - 9'])
    expect(r.equipes[0]).toMatchObject({ inativa: true, ociosa: false })
    expect(r.ociosas).toEqual([])
  })
  it('cadastro vazio (null na leitura) não quebra e não inventa equipes; prestador do cadastro não entra', () => {
    const r = montarEquipesObras({ ...base, ativas: ['ANDERSON CRUZ'], todas: [comOs] })
    expect(r.equipes.map((e) => e.nome)).toEqual(['MANFAC - 9'])
    expect(r.prestadores).toEqual([])
  })
  it('com filtro ativo, equipe sem OS não aparece', () => {
    const r = montarEquipesObras({ ...base, ativas: ['MANFAC - 12'], filtroAtivo: true, passa: (o) => o.id === comOs.id, todas: [comOs] })
    expect(r.equipes.map((e) => e.nome)).toEqual(['MANFAC - 9'])
  })
})
