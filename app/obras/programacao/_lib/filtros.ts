import { CICLO, somaDias, type Etapa } from '../../_lib/tipos'
import { compararEquipes, ehEquipeManfac, equipeCanonica } from './equipes'
import { ETAPAS_PROGRAMACAO, VALOR_OBRA_GRANDE, semValor, seloDaOs, type OsSpot } from './classificacao'
import { normalizarBusca } from './formato'
import { comPendencia } from '../../_lib/nota-selo'
import { fimDoMes, segundaDaSemana } from './semana'

export type Periodo = '' | 'hoje' | 'semana' | 'proxima' | 'mes' | 'intervalo'
export type FiltroValor = '' | '10mil' | 'sem-valor'
export type Atalho = 'sem-equipe' | 'sem-data' | 'vencidas' | 'remarcadas' | 'paralisadas' | 'faturadas'
export const SEM_EQUIPE_DEFINIDA = 'sem-equipe'
export type Filtros = {
  q: string; periodo: Periodo; de: string; ate: string; cliente: string; resp: string
  equipe: string; etapa: string; valor: FiltroValor; atalho: Atalho | ''
}
export const FILTROS_VAZIOS: Filtros = { q: '', periodo: '', de: '', ate: '', cliente: '', resp: '', equipe: '', etapa: '', valor: '', atalho: '' }

export const PERIODOS: { k: Exclude<Periodo, ''>; rotulo: string }[] = [
  { k: 'hoje', rotulo: 'Hoje' },
  { k: 'semana', rotulo: 'Esta semana' },
  { k: 'proxima', rotulo: 'Próxima semana' },
  { k: 'mes', rotulo: 'Este mês' },
  { k: 'intervalo', rotulo: 'Intervalo' },
]
export const ATALHOS: { k: Atalho; rotulo: string }[] = [
  { k: 'sem-equipe', rotulo: 'Sem equipe' },
  { k: 'sem-data', rotulo: 'Sem data' },
  { k: 'vencidas', rotulo: 'Vencidas' },
  { k: 'remarcadas', rotulo: 'Remarcadas 2×+' },
  { k: 'paralisadas', rotulo: 'Paralisadas' },
  { k: 'faturadas', rotulo: 'Faturadas sem execução' },
]
export type OpcoesFiltro = { clientes: string[]; responsaveis: string[]; equipes: string[]; prestadores: string[]; etapas: Etapa[] }

const CHAVES: (keyof Filtros)[] = ['q', 'periodo', 'de', 'ate', 'cliente', 'resp', 'equipe', 'etapa', 'valor', 'atalho']

function dataValida(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [a, m, d] = s.split('-').map(Number)
  const dt = new Date(Date.UTC(a, m - 1, d))
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

export function lerFiltros(sp: URLSearchParams | Record<string, string | string[] | undefined>): Filtros {
  const pegar = (k: string): string => {
    const v = sp instanceof URLSearchParams ? sp.get(k) : sp[k]
    return (Array.isArray(v) ? v[0] : v)?.trim() ?? ''
  }
  const periodo = PERIODOS.some((p) => p.k === pegar('periodo')) ? (pegar('periodo') as Periodo) : ''
  const valor = pegar('valor')
  const atalho = pegar('atalho')
  const etapa = pegar('etapa')
  const de = periodo === 'intervalo' && dataValida(pegar('de')) ? pegar('de') : ''
  const ate = periodo === 'intervalo' && dataValida(pegar('ate')) ? pegar('ate') : ''
  return {
    q: pegar('q'),
    periodo,
    de,
    ate,
    cliente: pegar('cliente'),
    resp: pegar('resp'),
    equipe: pegar('equipe'),
    etapa: CICLO.some((c) => c.k === etapa) ? etapa : '',
    valor: valor === '10mil' || valor === 'sem-valor' ? valor : '',
    atalho: ATALHOS.some((a) => a.k === atalho) ? (atalho as Atalho) : '',
  }
}

export function filtrosParaQuery(f: Filtros): string {
  const p = new URLSearchParams()
  for (const k of CHAVES) if (f[k]) p.set(k, f[k])
  const s = p.toString()
  return s ? `?${s}` : ''
}

export function intervaloDoPeriodo(f: Filtros, hoje: string): [string, string] | null {
  switch (f.periodo) {
    case 'hoje': return [hoje, hoje]
    case 'semana': { const s = segundaDaSemana(hoje); return [s, somaDias(s, 6) as string] }
    case 'proxima': { const s = somaDias(segundaDaSemana(hoje), 7) as string; return [s, somaDias(s, 6) as string] }
    case 'mes': return [`${hoje.slice(0, 8)}01`, fimDoMes(hoje)]
    case 'intervalo': return [f.de || '0000-01-01', f.ate || '9999-12-31']
    default: return null
  }
}

function bateAtalho(o: OsSpot, a: Atalho, hoje: string): boolean {
  switch (a) {
    case 'sem-equipe': return o.semEquipe
    case 'sem-data': return !o.inicio
    case 'vencidas': return (ETAPAS_PROGRAMACAO as readonly string[]).includes(o.etapa) && o.fim !== null && hoje > o.fim
    case 'remarcadas': return o.remarcacoes >= 2
    case 'paralisadas': return o.etapa === 'paralisado'
    case 'faturadas': return comPendencia(seloDaOs(o))
  }
}

export function passaNoFiltro(o: OsSpot, f: Filtros, hoje: string, ignorarAtalho = false): boolean {
  const q = normalizarBusca(f.q)
  if (q && !o.busca.includes(q)) return false
  const iv = intervaloDoPeriodo(f, hoje)
  if (iv && (!o.inicio || o.inicio > iv[1] || (o.fim ?? o.inicio) < iv[0])) return false
  if (f.cliente && o.cliente !== f.cliente) return false
  if (f.resp && o.pcm !== f.resp.trim().toUpperCase()) return false
  if (f.equipe) {
    if (f.equipe === SEM_EQUIPE_DEFINIDA ? !o.semEquipe : o.equipe !== equipeCanonica(f.equipe)) return false
  }
  if (f.etapa && o.etapa !== f.etapa) return false
  if (f.valor === '10mil' && (o.valor ?? 0) < VALOR_OBRA_GRANDE) return false
  if (f.valor === 'sem-valor' && !semValor(o)) return false
  if (!ignorarAtalho && f.atalho && !bateAtalho(o, f.atalho, hoje)) return false
  return true
}

/** Contagem de cada atalho sobre os demais filtros (o atalho ativo não entra na conta). */
export function contarAtalhos(oss: OsSpot[], f: Filtros, hoje: string): Record<Atalho, number> {
  const base = oss.filter((o) => passaNoFiltro(o, f, hoje, true))
  const r = {} as Record<Atalho, number>
  for (const a of ATALHOS) r[a.k] = base.filter((o) => bateAtalho(o, a.k, hoje)).length
  return r
}

export const filtroAtivo = (f: Filtros): boolean => CHAVES.some((k) => f[k] !== FILTROS_VAZIOS[k])

export function opcoesDosFiltros(oss: OsSpot[]): OpcoesFiltro {
  const nomes = (xs: string[]) => [...new Set(xs.filter(Boolean))]
  const comEquipe = oss.filter((o) => !o.semEquipe)
  const porResp = new Map<string, number>()
  for (const o of oss) if (o.pcm) porResp.set(o.pcm, (porResp.get(o.pcm) ?? 0) + 1)
  return {
    clientes: nomes(oss.map((o) => o.cliente)).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    responsaveis: [...porResp.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR')).map(([k]) => k),
    equipes: nomes(comEquipe.filter((o) => ehEquipeManfac(o.equipe)).map((o) => o.equipe)).sort(compararEquipes),
    prestadores: nomes(comEquipe.filter((o) => !ehEquipeManfac(o.equipe)).map((o) => o.equipe)).sort(compararEquipes),
    etapas: CICLO.map((c) => c.k as Etapa).filter((k) => oss.some((o) => o.etapa === k)),
  }
}
