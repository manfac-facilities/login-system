import { somaDias } from '../../_lib/tipos'
import { ordemPorValor, type OsSpot } from './classificacao'
import { compararEquipes, ehEquipeManfac } from './equipes'
import { atividadesDoDia, rotuloAtividade, type AtividadeField } from './field'

export const DIAS_AGENDA = 14
export const LINHA_SEM_EQUIPE = 'a definir'

/** 14 dias corridos a partir de hoje. */
export const diasDaAgenda = (hoje: string): string[] =>
  Array.from({ length: DIAS_AGENDA }, (_, i) => somaDias(hoje, i) as string)

export const ehFimDeSemana = (dia: string): boolean => {
  const [a, m, d] = dia.split('-').map(Number)
  const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay()
  return dow === 0 || dow === 6
}

export type CelulaAgenda = { dia: string; os: OsSpot | null; outras: OsSpot[]; apagada: boolean; atividade: { rotulo: string; mais: number } | null }
export type LinhaAgenda = { nome: string; inativa: boolean; celulas: CelulaAgenda[] }
export type GrupoAgenda = { rotulo: 'Equipes' | 'Prestadores' | 'Sem equipe definida'; linhas: LinhaAgenda[] }

/**
 * Spec §8. Só Programado e Em execução; a OS pinta cada dia de [inicio, fim] (o mesmo `fim` dos cartões e da ficha),
 * dentro da janela. Na célula: a que passa no filtro primeiro, depois a de maior valor; as demais em `outras`.
 * Atividades `null` (Field fora): nenhuma célula de atividade, e a tela avisa. Atividade `'spot'` (ligada a OS SPOT do hub)
 * não entra: a OS já aparece pelas datas do hub (spec §9).
 */
export function montarAgenda(p: {
  todas: OsSpot[]
  passa: (o: OsSpot) => boolean
  filtroAtivo: boolean
  atividades: AtividadeField[] | null
  inativas: string[]
  hoje: string
}): { dias: string[]; grupos: GrupoAgenda[] } {
  const dias = diasDaAgenda(p.hoje)
  const ultimo = dias[dias.length - 1]
  const naGrade = p.todas.filter((o) => (o.coluna === 'programado' || o.coluna === 'execucao') && o.inicio && o.fim && o.inicio <= ultimo && o.fim >= p.hoje)
  const linhaDe = (o: OsSpot) => (o.semEquipe ? LINHA_SEM_EQUIPE : o.equipe)
  const atividades = p.atividades && p.atividades.filter((a) => a.tipo !== 'spot')

  const nomes = new Set<string>(naGrade.map(linhaDe))
  if (!p.filtroAtivo) for (const a of atividades ?? []) if (dias.includes(a.dia)) nomes.add(a.equipe)

  const linhas = new Map<string, LinhaAgenda>()
  for (const nome of nomes) {
    const dela = naGrade.filter((o) => linhaDe(o) === nome)
    if (p.filtroAtivo && !dela.some(p.passa)) continue
    const celulas = dias.map((dia): CelulaAgenda => {
      const doDia = dela
        .filter((o) => (o.inicio as string) <= dia && dia <= (o.fim as string))
        .sort((a, b) => Number(p.passa(b)) - Number(p.passa(a)) || ordemPorValor(a, b))
      const ativ = atividades && ehEquipeManfac(nome) ? atividadesDoDia(atividades, nome, dia) : []
      return {
        dia,
        os: doDia[0] ?? null,
        outras: doDia.slice(1),
        apagada: doDia.length > 0 && !p.passa(doDia[0]),
        atividade: ativ.length ? { rotulo: rotuloAtividade(ativ[0]), mais: ativ.length - 1 } : null,
      }
    })
    linhas.set(nome, { nome, inativa: p.inativas.includes(nome), celulas })
  }

  const todas = [...linhas.values()]
  const grupos: GrupoAgenda[] = [
    { rotulo: 'Equipes', linhas: todas.filter((l) => ehEquipeManfac(l.nome)).sort((a, b) => compararEquipes(a.nome, b.nome)) },
    { rotulo: 'Prestadores', linhas: todas.filter((l) => !ehEquipeManfac(l.nome) && l.nome !== LINHA_SEM_EQUIPE).sort((a, b) => compararEquipes(a.nome, b.nome)) },
    { rotulo: 'Sem equipe definida', linhas: todas.filter((l) => l.nome === LINHA_SEM_EQUIPE) },
  ]
  return { dias, grupos: grupos.filter((g) => g.linhas.length) }
}
