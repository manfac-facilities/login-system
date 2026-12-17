import type { Etapa } from '../../_lib/tipos'
import { seloDaNota } from '../../_lib/nota-selo'
import type { ClienteConferencia, EtapaDoCiclo, OsCiclo, OsComNota } from './tipos'
import { naoFaturadoCentavos, vezDaOS, type Vez } from './vez'
import { diaSaoPaulo } from './hoje'

export type Soma = { qtd: number; centavos: number }
export type Faixa = 'ate7' | 'de8a30' | 'mais30' | 'semData'
type ClienteChave = 'DPSP' | 'D1000' | 'outros'

export type UltimaConferencia = { cliente: ClienteConferencia; criadoEm: string | null; diasAviso: number }

export type ItemNota = {
  id: string
  os: string | null
  loja: string | null
  etapa: Etapa
  nfs: string[]
  faturadoCentavos: number
  faltaCentavos: number | null
  maiorCentavos: number | null
  /** O que saiu de "produzido e não faturado": o valor da OS, limitado à nota (sem valor, a nota). */
  centavosNoQuadro: number
}

/** OS que já têm nota, separadas por quem precisa agir. Nenhuma delas é cobrada do cliente. */
export type ParaOlhar = {
  esperando: { executar: ItemNota[]; aprovadaPelaNota: ItemNota[]; fechar: ItemNota[]; centavos: number }
  emParte: ItemNota[]
  canceladas: ItemNota[]
  naoVirou: ItemNota[]
}

export type PainelCiclo = {
  total: Soma
  porEtapa: Record<EtapaDoCiclo, Soma & { porCliente: Record<ClienteChave, Soma>; esperaMedia: number | null }>
  porVez: Record<Vez, Soma>
  porCliente: Record<ClienteChave, Soma>
  faixasPendFat: Record<Faixa, number>
  conferencias: { cliente: ClienteConferencia; dias: number | null; vencida: boolean }[]
  paraOlhar: ParaOlhar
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

/**
 * Classifica pelo selo da nota (`seloDaNota`): cancelada, em parte, cheia em Pendente faturamento (a regra que
 * deveria ter virado Faturado falhou) e cheia esperando a etapa, agrupada por quem age.
 */
export function montarParaOlhar(doCiclo: OsCiclo[], fora: OsComNota[]): ParaOlhar {
  const r: ParaOlhar = {
    esperando: { executar: [], aprovadaPelaNota: [], fechar: [], centavos: 0 },
    emParte: [],
    canceladas: [],
    naoVirou: [],
  }
  const esperando = (lista: ItemNota[], item: ItemNota) => {
    lista.push(item)
    r.esperando.centavos += item.centavosNoQuadro
  }

  for (const o of [...doCiclo, ...fora]) {
    const selo = seloDaNota(o, o.faturadoCentavos)
    if (!selo) continue
    const item: ItemNota = {
      id: o.id,
      os: o.os,
      loja: o.loja,
      etapa: o.etapa,
      nfs: selo.nfs,
      faturadoCentavos: o.faturadoCentavos,
      faltaCentavos: selo.faltaCentavos,
      maiorCentavos: selo.maiorCentavos,
      centavosNoQuadro:
        o.valor === null ? o.faturadoCentavos : Math.min(Math.round(o.valor * 100), o.faturadoCentavos),
    }
    if (selo.tipo === 'cancelada') r.canceladas.push(item)
    else if (selo.tipo === 'parte') r.emParte.push(item)
    else {
      switch (o.etapa) {
        case 'pendFat':
          r.naoVirou.push(item)
          break
        case 'definir':
        case 'levantamento':
        case 'andamento':
        case 'paralisado':
          esperando(r.esperando.executar, item)
          break
        case 'aprovarOS':
          esperando(o.aprovacao ? r.esperando.fechar : r.esperando.aprovadaPelaNota, item)
          break
        case 'relatorio':
        case 'fecharOS':
          esperando(r.esperando.fechar, item)
          break
      }
    }
  }
  return r
}

export function montarPainelCiclo(
  oss: OsCiclo[],
  conferencias: UltimaConferencia[],
  hoje: string,
  fora: OsComNota[] = [],
): PainelCiclo {
  const total = zero()
  const porCliente = porClienteVazio()
  const porVez: Record<Vez, Soma> = { gabriel: zero(), cop: zero() }
  const porEtapa = Object.fromEntries(
    ETAPAS.map((e) => [e, { ...zero(), porCliente: porClienteVazio(), esperaMedia: null as number | null }]),
  ) as PainelCiclo['porEtapa']
  const faixasPendFat: Record<Faixa, number> = { ate7: 0, de8a30: 0, mais30: 0, semData: 0 }
  const espera: Record<EtapaDoCiclo, number[]> = { relatorio: [], aprovarOS: [], fecharOS: [], pendFat: [] }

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
    paraOlhar: montarParaOlhar(oss, fora),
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
