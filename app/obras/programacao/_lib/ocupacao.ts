import { colunaDa, ordemPorValor, type OsSpot } from './classificacao'
import { ehSemEquipe } from './equipes'

/** OS da equipe em execução hoje, do maior valor para o menor. Equipe vazia ou genérica nunca casa com nada. */
export function emExecucaoHoje(os: OsSpot[], equipe: string, hoje: string): OsSpot[] {
  if (ehSemEquipe(equipe)) return []
  return os.filter((o) => o.equipe === equipe && colunaDa(o, hoje) === 'execucao').sort(ordemPorValor)
}

/** OS Programadas da equipe, a de início mais cedo primeiro (empate: maior valor). */
export function proximasProgramadas(os: OsSpot[], equipe: string, hoje: string, limite: number): OsSpot[] {
  if (ehSemEquipe(equipe)) return []
  return os
    .filter((o) => o.equipe === equipe && colunaDa(o, hoje) === 'programado')
    .sort((a, b) => (a.inicio ?? '').localeCompare(b.inicio ?? '') || (b.valor ?? 0) - (a.valor ?? 0))
    .slice(0, limite)
}
