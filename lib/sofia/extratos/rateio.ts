/**
 * Rateio de uma equipe em vários centros de custo (sdd-sql-sofia-cc-rateio.sql).
 * Funções puras: conferir o que a pessoa digitou, achar o rateio vigente e
 * escrever o rótulo. A divisão do dinheiro por transação é do banco (view
 * sofia_extrato_consumo), não daqui.
 *
 * Percentual sempre em CENTÉSIMOS inteiros (5000 = 50%) para não somar float.
 */

export const MAX_PARTES = 10

/** "50", "50,5", "33,33", "33.33", "100" -> centésimos; null se inválido (vazio, >2 casas, <=0, >100). */
export function percentualDeTexto(texto: string): number | null {
  const s = texto.trim().replace(/\s|%/g, '')
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(s)
  if (!m) return null
  const centesimos = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'))
  return centesimos > 0 && centesimos <= 10000 ? centesimos : null
}

/** 5000 -> "50"; 3333 -> "33,33"; 3350 -> "33,5" */
export function formatarPercentual(centesimos: number): string {
  const inteiro = Math.floor(centesimos / 100)
  const resto = centesimos % 100
  if (resto === 0) return String(inteiro)
  return `${inteiro},${String(resto).padStart(2, '0').replace(/0$/, '')}`
}

export type ParteDigitada = { codigo: string; nome: string; percentual: string }
export type ParteConferida = { codigo: string; nome: string; centesimos: number }

/**
 * Confere as partes do formulário. Uma parte só vale 100% mesmo sem o campo
 * percentual (tela antiga). Soma tem que dar 100,00% exatos.
 */
export function conferirRateio(partes: ParteDigitada[]): { partes: ParteConferida[] } | { erro: string } {
  const limpas = partes.map((p) => ({ codigo: p.codigo.trim(), nome: p.nome.trim(), percentual: p.percentual.trim() }))
  if (limpas.length === 0) return { erro: 'Informe o código do centro de custo no Omie.' }
  if (limpas.length > MAX_PARTES) return { erro: `No máximo ${MAX_PARTES} centros de custo por equipe.` }
  const saida: ParteConferida[] = []
  for (const [i, p] of limpas.entries()) {
    const n = limpas.length > 1 ? ` (linha ${i + 1})` : ''
    if (!p.codigo) return { erro: `Informe o código do centro de custo no Omie${n}.` }
    if (!p.nome) return { erro: `Informe o nome do centro de custo${n}.` }
    const centesimos = limpas.length === 1 && p.percentual === '' ? 10000 : percentualDeTexto(p.percentual)
    if (centesimos === null) return { erro: `Percentual inválido${n}: use um número maior que 0 e até 100, com até 2 casas.` }
    saida.push({ codigo: p.codigo, nome: p.nome, centesimos })
  }
  if (new Set(saida.map((p) => p.codigo)).size !== saida.length) {
    return { erro: 'O mesmo centro de custo aparece duas vezes. Junte os percentuais numa linha só.' }
  }
  const soma = saida.reduce((a, p) => a + p.centesimos, 0)
  if (soma !== 10000) return { erro: `Os percentuais somam ${formatarPercentual(soma)}%; precisam somar 100%.` }
  return { partes: saida }
}

/** Linha de sofia_equipe_centro_custo como a tela lê. */
export type ParteCentroCusto = {
  equipe_id: string
  codigo: string
  nome: string
  vigente_desde: string
  criado_em: string
  lote: string
  ordem: number
  percentual: number | string
}

/**
 * Rateio vigente da equipe na data: mesma regra da view — a linha de maior
 * vigente_desde <= data (empate: criada por último) escolhe o lote, e o lote
 * dá todas as partes (na ordem). null = sem centro de custo.
 */
export function rateioVigente<T extends ParteCentroCusto>(centros: T[], equipeId: string, data: string): T[] | null {
  let topo: T | null = null
  for (const c of centros) {
    if (c.equipe_id !== equipeId || c.vigente_desde > data) continue
    if (!topo || c.vigente_desde > topo.vigente_desde || (c.vigente_desde === topo.vigente_desde && c.criado_em > topo.criado_em)) topo = c
  }
  if (!topo) return null
  const lote = topo.lote
  return centros.filter((c) => c.lote === lote).sort((a, b) => a.ordem - b.ordem)
}

/** Lotes de uma equipe, do mais antigo para o mais novo (histórico). */
export function lotesDaEquipe<T extends ParteCentroCusto>(centros: T[], equipeId: string): T[][] {
  const porLote = new Map<string, T[]>()
  for (const c of centros) {
    if (c.equipe_id !== equipeId) continue
    porLote.set(c.lote, [...(porLote.get(c.lote) ?? []), c])
  }
  const chave = (l: T[]) => l.reduce((m, c) => (c.criado_em > m ? c.criado_em : m), '')
  return [...porLote.values()]
    .map((l) => [...l].sort((a, b) => a.ordem - b.ordem))
    .sort((a, b) => (a[0].vigente_desde + chave(a)).localeCompare(b[0].vigente_desde + chave(b)))
}

const centesimosDe = (v: number | string) => Math.round(Number(v) * 100)

/** "10158110143 - DPSP - SPOT" ou "50% 10158110143 - DPSP - SPOT + 50% 10159908536 - PROFARMA - SPOT". */
export function rotuloRateio(partes: Pick<ParteCentroCusto, 'codigo' | 'nome' | 'percentual'>[] | null): string | null {
  if (!partes || partes.length === 0) return null
  if (partes.length === 1 && centesimosDe(partes[0].percentual) === 10000) return `${partes[0].codigo} - ${partes[0].nome}`
  return partes.map((p) => `${formatarPercentual(centesimosDe(p.percentual))}% ${p.codigo} - ${p.nome}`).join(' + ')
}
