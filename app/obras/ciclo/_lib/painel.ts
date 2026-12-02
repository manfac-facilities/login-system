import type { ClienteConferencia, EtapaDoCiclo, OsCiclo } from './tipos'
import { naoFaturadoCentavos, estaPulada, vezDaOS, type Vez } from './vez'
import { diaSaoPaulo } from './hoje'

export type Soma = { qtd: number; centavos: number }
export type Faixa = 'ate7' | 'de8a30' | 'mais30' | 'semData'
type ClienteChave = 'DPSP' | 'D1000' | 'outros'

export type UltimaConferencia = { cliente: ClienteConferencia; criadoEm: string | null; diasAviso: number }

export type PainelCiclo = {
  total: Soma
  porEtapa: Record<EtapaDoCiclo, Soma & { porCliente: Record<ClienteChave, Soma>; esperaMedia: number | null }>
  porVez: Record<Vez, Soma>
  porCliente: Record<ClienteChave, Soma>
  faixasPendFat: Record<Faixa, number>
  conferencias: { cliente: ClienteConferencia; dias: number | null; vencida: boolean }[]
  puladas: OsCiclo[]
}

export type FiltrosFila = {
  cliente: 'todos' | 'DPSP' | 'D1000'
  vez: 'gabriel' | 'cop' | 'todas'
  etapa: 'todas' | EtapaDoCiclo
  espera: 'todas' | 'ate7' | 'de8a30' | 'mais30'
}

const ETAPAS: EtapaDoCiclo[] = ['relatorio', 'aprovarOS', 'fecharOS', 'pendFat']
const DIA_MS = 86_400_000

function diasEntre(desde: string, hoje: string): number {
  const a = Date.UTC(+desde.slice(0, 4), +desde.slice(5, 7) - 1, +desde.slice(8, 10))
  const b = Date.UTC(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1, +hoje.slice(8, 10))
  return Math.round((b - a) / DIA_MS)
}

export function diasNaEtapa(o: OsCiclo, hoje: string): number | null {
  return o.desdeEtapa ? diasEntre(o.desdeEtapa, hoje) : null
}

export function faixaDeEspera(dias: number | null): Faixa {
  if (dias === null) return 'semData'
  if (dias <= 7) return 'ate7'
  if (dias <= 30) return 'de8a30'
  return 'mais30'
}

function chaveCliente(c: string | null): ClienteChave {
  const u = (c ?? '').trim().toUpperCase()
  return u === 'DPSP' ? 'DPSP' : u === 'D1000' ? 'D1000' : 'outros'
}

const zero = (): Soma => ({ qtd: 0, centavos: 0 })
const porClienteVazio = (): Record<ClienteChave, Soma> => ({ DPSP: zero(), D1000: zero(), outros: zero() })
const somar = (s: Soma, c: number) => {
  s.qtd += 1
  s.centavos += c
}

export function montarPainelCiclo(oss: OsCiclo[], conferencias: UltimaConferencia[], hoje: string): PainelCiclo {
  const total = zero()
  const porCliente = porClienteVazio()
  const porVez: Record<Vez, Soma> = { gabriel: zero(), cop: zero() }
  const porEtapa = Object.fromEntries(
    ETAPAS.map((e) => [e, { ...zero(), porCliente: porClienteVazio(), esperaMedia: null as number | null }]),
  ) as PainelCiclo['porEtapa']
  const faixasPendFat: Record<Faixa, number> = { ate7: 0, de8a30: 0, mais30: 0, semData: 0 }
  const espera: Record<EtapaDoCiclo, number[]> = { relatorio: [], aprovarOS: [], fecharOS: [], pendFat: [] }
  const puladas: OsCiclo[] = []

  for (const o of oss) {
    const c = naoFaturadoCentavos(o)
    const k = chaveCliente(o.cliente)
    const dias = diasNaEtapa(o, hoje)
    somar(total, c)
    somar(porCliente[k], c)
    somar(porVez[vezDaOS(o).vez], c)
    somar(porEtapa[o.etapa], c)
    somar(porEtapa[o.etapa].porCliente[k], c)
    if (dias !== null) espera[o.etapa].push(dias)
    if (o.etapa === 'pendFat') faixasPendFat[faixaDeEspera(dias)] += 1
    if (estaPulada(o)) puladas.push(o)
  }
  for (const e of ETAPAS) {
    const d = espera[e]
    porEtapa[e].esperaMedia = d.length ? Math.round(d.reduce((a, b) => a + b, 0) / d.length) : null
  }

  return {
    total,
    porEtapa,
    porVez,
    porCliente,
    faixasPendFat,
    conferencias: conferencias.map((cf) => {
      // criado_em é timestamptz: a data que conta é a de São Paulo (a de hoje também é), não a de UTC
      const dias = cf.criadoEm ? diasEntre(diaSaoPaulo(cf.criadoEm), hoje) : null
      return { cliente: cf.cliente, dias, vencida: dias === null || dias > cf.diasAviso }
    }),
    puladas,
  }
}

export function filtrarFila(oss: OsCiclo[], f: FiltrosFila, hoje: string): OsCiclo[] {
  const vez = f.vez ?? 'gabriel'
  return oss
    .map((o) => ({ o, dias: diasNaEtapa(o, hoje) }))
    .filter(({ o, dias }) => {
      if (f.cliente !== 'todos' && chaveCliente(o.cliente) !== f.cliente) return false
      if (vez !== 'todas' && vezDaOS(o).vez !== vez) return false
      if (f.etapa !== 'todas' && o.etapa !== f.etapa) return false
      if (f.espera !== 'todas' && faixaDeEspera(dias) !== f.espera) return false
      return true
    })
    .sort((a, b) => (a.dias === b.dias ? 0 : a.dias === null ? 1 : b.dias === null ? -1 : b.dias - a.dias))
    .map(({ o }) => o)
}
