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
  faturadoCentavos: number
}
