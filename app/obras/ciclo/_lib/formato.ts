import type { EtapaDoCiclo } from './tipos'
import type { Faixa } from './painel'

export const brl = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export const NOME_ETAPA: Record<EtapaDoCiclo, string> = {
  relatorio: 'Relatório de entrega',
  aprovarOS: 'Aprovar OS',
  fecharOS: 'Fechar OS no cliente',
  pendFat: 'Pendente faturamento',
}

export const NOME_FAIXA: Record<Faixa, string> = {
  ate7: 'até 7 dias',
  de8a30: '8 a 30 dias',
  mais30: 'mais de 30 dias',
  semData: 'sem data',
}

export const COR_FAIXA: Record<Faixa, string> = {
  ate7: '#94a3b8',
  de8a30: '#f5a524',
  mais30: '#ef4444',
  semData: '#64748b',
}

/** "dd/mm/aaaa" a partir de um ISO, sem depender do fuso. */
export const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
