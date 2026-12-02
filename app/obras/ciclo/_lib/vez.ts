import type { OsCiclo } from './tipos'

export type Vez = 'gabriel' | 'cop'

export function vezDaOS(o: OsCiclo): { vez: Vez; destrava: string; atrasada: boolean } {
  switch (o.etapa) {
    case 'aprovarOS':
      return o.aprovacao
        ? { vez: 'cop', destrava: 'fechar OS', atrasada: true }
        : { vez: 'gabriel', destrava: 'aprovação do cliente', atrasada: false }
    case 'fecharOS':
      return { vez: 'cop', destrava: 'fechar a OS no sistema do cliente', atrasada: false }
    case 'pendFat':
      return { vez: 'gabriel', destrava: 'liberação de faturamento', atrasada: false }
    case 'relatorio':
      return { vez: 'cop', destrava: 'relatório de entrega', atrasada: false }
  }
}

export function naoFaturadoCentavos(o: OsCiclo): number {
  const total = Math.round((o.valor ?? 0) * 100)
  return o.etapa === 'pendFat' ? Math.max(0, total - o.faturadoCentavos) : total
}

export function estaPulada(o: OsCiclo): boolean {
  return o.faturadoCentavos > 0 && o.etapa !== 'pendFat'
}
