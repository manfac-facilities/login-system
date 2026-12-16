import type { Etapa } from '../../_lib/tipos'

export type ClienteConferencia = 'DPSP' | 'D1000'
export type EtapaDoCiclo = 'relatorio' | 'aprovarOS' | 'fecharOS' | 'pendFat'

export type OsCiclo = {
  id: string
  os: string | null
  loja: string | null
  cliente: string | null
  etapa: EtapaDoCiclo
  valor: number | null
  aprovacao: string | null
  desdeEtapa: string | null
  analistaCliente: string | null
  fatPedido: string | null
  fatNfse: string | null
  faturadoCentavos: number
}

/** OS SPOT com nota fora do ciclo (antes do Relatório ou cancelada), com a soma do faturado lida. */
export type OsComNota = {
  id: string
  os: string | null
  loja: string | null
  cliente: string | null
  etapa: Etapa
  valor: number | null
  aprovacao: string | null
  fatNfse: string | null
  faturadoCentavos: number
}
