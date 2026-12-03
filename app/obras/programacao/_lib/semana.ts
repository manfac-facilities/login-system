import { somaDias } from '../../_lib/tipos'

/** Segunda-feira da semana (segunda a domingo) de um dia `AAAA-MM-DD`. Só UTC: nunca o fuso da máquina. */
export function segundaDaSemana(dia: string): string {
  const [a, m, d] = dia.split('-').map(Number)
  const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay() // 0 = domingo
  return somaDias(dia, -((dow + 6) % 7)) as string
}

/** Último dia do mês de `AAAA-MM-DD`. */
export function fimDoMes(dia: string): string {
  const [a, m] = dia.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return `${a}-${String(m).padStart(2, '0')}-${String(ultimo).padStart(2, '0')}`
}
