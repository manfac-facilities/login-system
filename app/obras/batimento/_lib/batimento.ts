/**
 * Batimento de obras (spec §8): carteira SPOT aberta agrupada por etapa na ordem do `CICLO`, com a conferência da
 * semana. Função pura: as contagens do topo e dos grupos valem para todas as OS recebidas (já filtradas pela barra);
 * "só não conferidas" tira linhas, nunca números.
 */
import { CICLO, nomeEtapa, type Etapa } from '../../_lib/tipos'
import { ordemPorInicio, ordemPorValor, somaValor, type OsSpot } from '../../programacao/_lib/classificacao'

export type Conferencia = { por: string; em: string }
export type Nota = { texto: string; por: string; em: string }
export type Ordem = 'valor' | 'inicio' | 'dias'

/** Carteira aberta: o ciclo sem `faturado` (`cancelado` não está no `CICLO`). */
const ETAPAS_BATIMENTO = CICLO.map((c) => c.k).filter((k) => k !== 'faturado')

/** Mais dias na etapa primeiro, sem data por último; empate pelo valor. */
function ordemPorDias(a: OsSpot, b: OsSpot): number {
  if (a.diasNaEtapa !== b.diasNaEtapa) {
    if (a.diasNaEtapa === null) return 1
    if (b.diasNaEtapa === null) return -1
    return b.diasNaEtapa - a.diasNaEtapa
  }
  return ordemPorValor(a, b)
}

const ORDENS: Record<Ordem, (a: OsSpot, b: OsSpot) => number> = { valor: ordemPorValor, inicio: ordemPorInicio, dias: ordemPorDias }

export function montarBatimento(p: { oss: OsSpot[]; conferencias: Record<string, Conferencia>; ordem: Ordem; soNaoConferidas: boolean }): {
  total: number
  conferidas: number
  grupos: { etapa: Etapa; nome: string; quantidade: number; valor: number; conferidas: number; linhas: OsSpot[] }[]
} {
  const conferida = (o: OsSpot) => Boolean(p.conferencias[o.id])
  const grupos = ETAPAS_BATIMENTO.flatMap((etapa) => {
    const doGrupo = p.oss.filter((o) => o.etapa === etapa)
    if (!doGrupo.length) return []
    return [
      {
        etapa,
        nome: nomeEtapa(etapa),
        quantidade: doGrupo.length,
        valor: somaValor(doGrupo),
        conferidas: doGrupo.filter(conferida).length,
        linhas: doGrupo.filter((o) => !p.soNaoConferidas || !conferida(o)).sort(ORDENS[p.ordem]),
      },
    ]
  })
  return {
    total: grupos.reduce((s, g) => s + g.quantidade, 0),
    conferidas: grupos.reduce((s, g) => s + g.conferidas, 0),
    grupos,
  }
}
