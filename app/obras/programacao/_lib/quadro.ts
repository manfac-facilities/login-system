import { COLUNAS, obraGrande, ordemPorValor, semValor, somaValor, type Coluna, type OsSpot } from './classificacao'
import { emExecucaoHoje, proximasProgramadas } from './ocupacao'

export type ColunaQuadro = { coluna: Coluna; nome: string; oss: OsSpot[]; quantidade: number; valor: number; ocultas: number }
type Total = { valor: number; quantidade: number }

/** Colunas do Quadro. A soma e a quantidade contam todas as OS; `oss` tira as sem valor quando `ocultarSemValor` (nunca em A programar). */
export function montarQuadro(filtradas: OsSpot[], ocultarSemValor: boolean) {
  const colunas: ColunaQuadro[] = COLUNAS.map(({ k, nome }) => {
    const todas = filtradas.filter((o) => o.coluna === k).sort(ordemPorValor)
    const oss = ocultarSemValor && k !== 'aprogramar' ? todas.filter((o) => !semValor(o)) : todas
    return { coluna: k, nome, oss, quantidade: todas.length, valor: somaValor(todas), ocultas: todas.length - oss.length }
  })
  const total = (oss: OsSpot[]): Total => ({ valor: somaValor(oss), quantidade: oss.length })
  return {
    colunas,
    execucao: total(filtradas.filter((o) => o.coluna === 'execucao')),
    esperando: total(filtradas.filter((o) => o.coluna === 'reprogramar' || o.coluna === 'aprogramar')),
    semValorOcultaveis: filtradas.filter((o) => o.coluna !== null && o.coluna !== 'aprogramar' && semValor(o)).length,
  }
}

export function agendaDaEquipe(todas: OsSpot[], equipe: string, hoje: string) {
  return { emExecucao: emExecucaoHoje(todas, equipe, hoje), proximas: proximasProgramadas(todas, equipe, hoje, 3) }
}

export type ObraGrandeParada = {
  os: OsSpot
  emExecucao: OsSpot[]
  proxima: OsSpot | null
  situacao: 'sem-execucao' | 'obra-menor' | 'obra-maior'
}

/** Cada OS grande em Reprogramar (entre as filtradas) e o que a equipe dela tem em campo; a equipe é buscada em todas as OS. */
export function obrasGrandesParadas(todas: OsSpot[], filtradas: OsSpot[], hoje: string): ObraGrandeParada[] {
  return filtradas
    .filter((o) => o.coluna === 'reprogramar' && obraGrande(o))
    .sort(ordemPorValor)
    .map((os) => {
      const emExecucao = emExecucaoHoje(todas, os.equipe, hoje)
      const situacao = !emExecucao.length ? 'sem-execucao' : (emExecucao[0].valor ?? 0) < (os.valor ?? 0) ? 'obra-menor' : 'obra-maior'
      return { os, emExecucao, proxima: proximasProgramadas(todas, os.equipe, hoje, 1)[0] ?? null, situacao }
    })
}
