import { diasDesde, ultimoDiaDoPrazo, type Etapa } from '../../_lib/tipos'
import { responsavelDe, type MapaResp } from '../../_lib/responsavel'
import { seloDaNota } from '../../_lib/nota-selo'
import { equipeCanonica, ehPrestadorSemNome, ehSemEquipe } from './equipes'
import { normalizarBusca } from './formato'

export const VALOR_OBRA_GRANDE = 10000
export const ETAPAS_PROGRAMACAO = ['definir', 'levantamento', 'andamento', 'paralisado'] as const
export type Coluna = 'aprogramar' | 'reprogramar' | 'programado' | 'execucao'
export const COLUNAS: { k: Coluna; nome: string }[] = [
  { k: 'aprogramar', nome: 'A programar' },
  { k: 'reprogramar', nome: 'Reprogramar' },
  { k: 'programado', nome: 'Programado' },
  { k: 'execucao', nome: 'Em execução' },
]

export type LinhaObraSpot = {
  id: string
  os: string | null
  loja: string | null
  cliente: string | null
  etapa: Etapa
  valor: number | string | null
  equipe: string | null
  pcm: string | null
  inicio_plan: string | null
  duracao: number | null
  desde_etapa: string | null
  modalidade: 'spot' | 'obra'
  fat_nfse: string | null
}

export type OsSpot = {
  id: string
  os: string
  loja: string
  cliente: string
  etapa: Etapa
  valor: number | null
  equipeOriginal: string
  equipe: string
  semEquipe: boolean
  prestadorSemNome: boolean
  pcm: string
  inicio: string | null
  duracao: number
  fim: string | null
  diasNaEtapa: number | null
  remarcacoes: number
  coluna: Coluna | null
  vencidaHa: number
  busca: string
  fatNfse: string | null
  /** Soma já faturada pela nota, em centavos; `null` = a leitura falhou (nunca vira zero). `montarOsSpot` põe 0, `lerBaseSpot` preenche. */
  faturadoCentavos: number | null
}

/**
 * Mesma conta do `fimCalc` de `derivar`: o último dia do prazo, inclusivo, início + duração − 1 (duração mínima 1;
 * decisão B8). OS de 1 dia termina no dia do início; vence no dia seguinte (`hoje > fim`).
 */
export function fimDaOs(inicio: string | null, duracao: number | null): string | null {
  return ultimoDiaDoPrazo(inicio, Math.max(1, duracao ?? 1))
}

/** Spec §6, na ordem de teste. Etapa fora da Programação: null. */
export function colunaDa(o: Pick<OsSpot, 'etapa' | 'semEquipe' | 'inicio' | 'fim'>, hoje: string): Coluna | null {
  if (!(ETAPAS_PROGRAMACAO as readonly string[]).includes(o.etapa)) return null
  if (o.semEquipe || !o.inicio) return 'aprogramar'
  if (o.etapa === 'paralisado' || (o.fim !== null && hoje > o.fim)) return 'reprogramar'
  return o.inicio <= hoje ? 'execucao' : 'programado'
}

export function montarOsSpot(l: LinhaObraSpot, remarcacoes: number, pessoas: MapaResp, hoje: string): OsSpot {
  const equipeOriginal = (l.equipe ?? '').trim()
  const equipe = equipeCanonica(l.equipe)
  const pcm = (l.pcm ?? '').trim().toUpperCase()
  const duracao = Math.max(1, l.duracao ?? 1)
  const fim = fimDaOs(l.inicio_plan, l.duracao)
  const base = {
    etapa: l.etapa,
    semEquipe: ehSemEquipe(equipe),
    inicio: l.inicio_plan,
    fim,
  }
  const coluna = colunaDa(base, hoje)
  const loja = l.loja ?? ''
  const os = l.os ?? ''
  return {
    id: l.id,
    os,
    loja,
    cliente: l.cliente ?? '',
    etapa: l.etapa,
    valor: l.valor === null || l.valor === undefined ? null : Number(l.valor),
    equipeOriginal,
    equipe,
    semEquipe: base.semEquipe,
    prestadorSemNome: ehPrestadorSemNome(equipe),
    pcm,
    inicio: l.inicio_plan,
    duracao,
    fim,
    diasNaEtapa: diasDesde(l.desde_etapa, hoje),
    remarcacoes,
    fatNfse: l.fat_nfse,
    faturadoCentavos: 0,
    coluna,
    vencidaHa: coluna !== null && fim && hoje > fim ? (diasDesde(fim, hoje) ?? 0) : 0,
    busca: [loja, os, equipe, equipeOriginal, pcm, responsavelDe(pcm, pessoas)?.nome]
      .map(normalizarBusca)
      .join('|'),
  }
}

export const semValor = (o: Pick<OsSpot, 'valor'>): boolean => !o.valor
export const obraGrande = (o: Pick<OsSpot, 'valor'>): boolean => (o.valor ?? 0) >= VALOR_OBRA_GRANDE
export const somaValor = (oss: OsSpot[]): number => oss.reduce((s, o) => s + (o.valor ?? 0), 0)

function porInicio(a: OsSpot, b: OsSpot): number {
  if (a.inicio === b.inicio) return 0
  if (a.inicio === null) return 1
  if (b.inicio === null) return -1
  return a.inicio < b.inicio ? -1 : 1
}

export function ordemPorValor(a: OsSpot, b: OsSpot): number {
  return (b.valor ?? 0) - (a.valor ?? 0) || porInicio(a, b) || a.loja.localeCompare(b.loja, 'pt-BR')
}

export function ordemPorInicio(a: OsSpot, b: OsSpot): number {
  return porInicio(a, b) || (b.valor ?? 0) - (a.valor ?? 0)
}

/** Selo da nota da OS (a Programação não lê a aprovação, e o selo não a usa). */
export const seloDaOs = (o: Pick<OsSpot, 'etapa' | 'valor' | 'fatNfse' | 'faturadoCentavos'>) =>
  seloDaNota({ etapa: o.etapa, valor: o.valor, fatNfse: o.fatNfse, aprovacao: null }, o.faturadoCentavos)
