import { diasDaAgenda, ehFimDeSemana, montarAgenda } from '../_lib/agenda'
import type { OsSpot } from '../_lib/classificacao'
import type { AtividadeField } from '../_lib/field'
import { HOJE, osDeTeste } from './fixtures/os'

const base = { passa: () => true, filtroAtivo: false, atividades: [] as AtividadeField[] | null, inativas: [] as string[], hoje: HOJE }
const linha = (r: ReturnType<typeof montarAgenda>, nome: string) => r.grupos.flatMap((g) => g.linhas).find((l) => l.nome === nome)
const cel = (r: ReturnType<typeof montarAgenda>, nome: string, dia: string) => linha(r, nome)?.celulas.find((c) => c.dia === dia)

it('14 dias corridos com fim de semana', () => {
  const d = diasDaAgenda(HOJE)
  expect(d).toHaveLength(14)
  expect([d[0], d[13]]).toEqual(['2026-12-03', '2026-12-16'])
  expect(d.filter(ehFimDeSemana)).toEqual(['2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13'])
})

it('OS pinta cada dia do início ao último dia (o fim da ficha, incluso; OS de 1 dia = 1 célula — decisão B8); Reprogramar não entra', () => {
  const um = osDeTeste({ equipe: 'MANFAC - 13', inicio_plan: '2026-12-05', duracao: 1, loja: 'UM' })
  const tres = osDeTeste({ equipe: 'MANFAC - 14', inicio_plan: '2026-12-07', duracao: 3, loja: 'TRES' })
  const vencida = osDeTeste({ equipe: 'MANFAC - 13', inicio_plan: '2026-11-20', duracao: 1, loja: 'VENCIDA' })
  expect(vencida.coluna).toBe('reprogramar')
  const r = montarAgenda({ ...base, todas: [um, tres, vencida] })
  const ocupados = (n: string) => linha(r, n)!.celulas.filter((c) => c.os).map((c) => c.dia)
  expect(ocupados('MANFAC - 13')).toEqual(['2026-12-05'])
  expect(ocupados('MANFAC - 14')).toEqual(['2026-12-07', '2026-12-08', '2026-12-09'])
  expect(r.grupos.flatMap((g) => g.linhas).flatMap((l) => l.celulas).some((c) => c.os?.loja === 'VENCIDA' || c.outras.some((o) => o.loja === 'VENCIDA'))).toBe(false)
})

it('várias OS no mesmo dia: a de maior valor e as outras em "outras"', () => {
  const oss = [884.94, 100, 500].map((valor) => osDeTeste({ equipe: 'MANFAC - 13', inicio_plan: '2026-12-05', valor }))
  const c = cel(montarAgenda({ ...base, todas: oss }), 'MANFAC - 13', '2026-12-05')!
  expect(c.os?.valor).toBe(884.94)
  expect(c.outras).toHaveLength(2)
  expect(c.apagada).toBe(false)
})

it('atividade do Field no dia, rotulada, e linha da equipe presente mesmo sem OS', () => {
  const atividades: AtividadeField[] = [{ equipe: 'MANFAC - 9', dia: '2026-12-04', tipo: 'manutencao', os: '555' }]
  const r = montarAgenda({ ...base, atividades, todas: [] })
  expect(cel(r, 'MANFAC - 9', '2026-12-04')).toMatchObject({ os: null, atividade: { rotulo: 'Manutenção – OS 555', mais: 0 } })
  expect(cel(r, 'MANFAC - 9', '2026-12-05')!.atividade).toBeNull()
})

it('Field nulo: linha sem OS não aparece e nenhuma célula tem atividade', () => {
  const r = montarAgenda({ ...base, atividades: null, todas: [osDeTeste({ equipe: 'MANFAC - 3', inicio_plan: '2026-12-05' })] })
  expect(r.grupos.flatMap((g) => g.linhas).map((l) => l.nome)).toEqual(['MANFAC - 3'])
  expect(linha(r, 'MANFAC - 3')!.celulas.every((c) => c.atividade === null)).toBe(true)
})

it('grupos na ordem Equipes, Prestadores, Sem equipe definida; sem linha, o grupo some', () => {
  const todas = [
    osDeTeste({ equipe: 'ANDERSON CRUZ', inicio_plan: '2026-12-05' }),
    osDeTeste({ equipe: 'MANFAC - 3', inicio_plan: '2026-12-05' }),
    osDeTeste({ equipe: 'MANFAC - 12', inicio_plan: '2026-12-05' }),
  ]
  const r = montarAgenda({ ...base, todas })
  expect(r.grupos.map((g) => g.rotulo)).toEqual(['Equipes', 'Prestadores'])
  expect(r.grupos[0].linhas.map((l) => l.nome)).toEqual(['MANFAC - 3', 'MANFAC - 12'])
  const so = montarAgenda({ ...base, todas: [todas[0]] })
  expect(so.grupos.map((g) => g.rotulo)).toEqual(['Prestadores'])
})

it('só Programado e Em execução entram: OS sem equipe (A programar) não gera linha', () => {
  const r = montarAgenda({ ...base, todas: [osDeTeste({ equipe: 'DEFINIR', inicio_plan: '2026-12-05' })] })
  expect(r.grupos).toEqual([])
})

it('com filtro: só linhas com OS que batem; OS que não batem ficam apagadas', () => {
  const bate = osDeTeste({ equipe: 'MANFAC - 23', inicio_plan: '2026-12-05', loja: 'DP PENHA 2', valor: 100 })
  const nao = osDeTeste({ equipe: 'MANFAC - 23', inicio_plan: '2026-12-05', loja: 'OUTRA', valor: 9000 })
  const outraEquipe = osDeTeste({ equipe: 'MANFAC - 4', inicio_plan: '2026-12-05', loja: 'OUTRA' })
  const passa = (o: OsSpot) => o.loja === 'DP PENHA 2'
  const atividades: AtividadeField[] = [{ equipe: 'MANFAC - 9', dia: '2026-12-04', tipo: 'obra', os: '1' }]
  const r = montarAgenda({ ...base, passa, filtroAtivo: true, atividades, todas: [bate, nao, outraEquipe] })
  expect(r.grupos.flatMap((g) => g.linhas).map((l) => l.nome)).toEqual(['MANFAC - 23'])
  const c = cel(r, 'MANFAC - 23', '2026-12-05')!
  expect(c.os?.loja).toBe('DP PENHA 2')
  expect(c.outras.map((o) => o.loja)).toEqual(['OUTRA'])
  expect(c.apagada).toBe(false)
  // dia em que só a OS que não bate está presente: apagada
  const d = montarAgenda({ ...base, passa, filtroAtivo: true, todas: [bate, osDeTeste({ equipe: 'MANFAC - 23', inicio_plan: '2026-12-08', loja: 'OUTRA' }), osDeTeste({ equipe: 'MANFAC - 23', inicio_plan: '2026-12-05', loja: 'DP PENHA 2' })] })
  expect(cel(d, 'MANFAC - 23', '2026-12-08')).toMatchObject({ apagada: true })
})

it('atividade "spot" (ligada a OS SPOT do hub) não é pintada nem cria linha; manutenção e obra seguem', () => {
  const atividades: AtividadeField[] = [
    { equipe: 'MANFAC - 9', dia: '2026-12-04', tipo: 'spot', os: '3318426' },
    { equipe: 'MANFAC - 3', dia: '2026-12-05', tipo: 'spot', os: '1' },
    { equipe: 'MANFAC - 3', dia: '2026-12-06', tipo: 'obra', os: '2' },
  ]
  const r = montarAgenda({ ...base, atividades, todas: [osDeTeste({ equipe: 'MANFAC - 3', inicio_plan: '2026-12-08' })] })
  expect(linha(r, 'MANFAC - 9')).toBeUndefined()
  expect(cel(r, 'MANFAC - 3', '2026-12-05')!.atividade).toBeNull()
  expect(cel(r, 'MANFAC - 3', '2026-12-06')!.atividade).toEqual({ rotulo: 'Obra – OS 2', mais: 0 })
})

it('equipe inativa é marcada na linha', () => {
  const r = montarAgenda({ ...base, inativas: ['MANFAC - 21'], todas: [osDeTeste({ equipe: 'MANFAC - 21', inicio_plan: '2026-12-05' })] })
  expect(linha(r, 'MANFAC - 21')!.inativa).toBe(true)
})
