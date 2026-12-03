import { emExecucaoHoje, proximasProgramadas } from '../_lib/ocupacao'
import { HOJE, osDeTeste } from './fixtures/os'

const eq = 'MANFAC - 23'

it('em execução hoje: só a equipe pedida, em execução, do maior valor para o menor', () => {
  const a = osDeTeste({ equipe: eq, valor: 100 })
  const b = osDeTeste({ equipe: eq, valor: 900 })
  const outraEquipe = osDeTeste({ equipe: 'MANFAC - 5', valor: 5000 })
  const programada = osDeTeste({ equipe: eq, inicio_plan: '2026-12-10', valor: 7000 })
  expect(emExecucaoHoje([a, b, outraEquipe, programada], eq, HOJE)).toEqual([b, a])
})

it('equipe vazia ou genérica nunca casa com OS nenhuma', () => {
  const sem = osDeTeste({ equipe: 'DEFINIR', inicio_plan: '2026-12-10' })
  expect(emExecucaoHoje([sem], 'DEFINIR', HOJE)).toEqual([])
  expect(proximasProgramadas([sem], '', HOJE, 3)).toEqual([])
})

it('próximas programadas: início mais cedo primeiro, respeita o limite e ignora o que não é Programado', () => {
  const tarde = osDeTeste({ equipe: eq, inicio_plan: '2026-12-10', valor: 28234.55 })
  const cedo = osDeTeste({ equipe: eq, inicio_plan: '2026-12-07', valor: 500 })
  const meio = osDeTeste({ equipe: eq, inicio_plan: '2026-12-08', valor: 1 })
  const emExec = osDeTeste({ equipe: eq, valor: 9 })
  expect(proximasProgramadas([tarde, emExec, cedo, meio], eq, HOJE, 2)).toEqual([cedo, meio])
})
