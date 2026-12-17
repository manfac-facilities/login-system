import type { OsCiclo } from './tipos'

export type Vez = 'gabriel' | 'cop'

export function vezDaOS(o: OsCiclo): { vez: Vez; destrava: string; atrasada: boolean } {
  switch (o.etapa) {
    case 'aprovarOS':
      if (o.aprovacao) return { vez: 'cop', destrava: 'fechar OS', atrasada: true }
      // aprovada pela nota: a data da aprovação fica a confirmar, mas quem age agora é o COP
      if (o.faturadoCentavos > 0) return { vez: 'cop', destrava: 'fechar a OS (aprovada pela nota)', atrasada: false }
      return { vez: 'gabriel', destrava: 'aprovação do cliente', atrasada: false }
    case 'fecharOS':
      return { vez: 'cop', destrava: 'fechar a OS no sistema do cliente', atrasada: false }
    case 'pendFat':
      return { vez: 'gabriel', destrava: 'liberação de faturamento', atrasada: false }
    case 'relatorio':
      return { vez: 'cop', destrava: 'relatório de entrega', atrasada: false }
  }
}

/** O que ainda não tem nota: a soma do faturado sai em qualquer etapa (mínimo zero). */
export function naoFaturadoCentavos(o: OsCiclo): number {
  const total = Math.round((o.valor ?? 0) * 100)
  return Math.max(0, total - o.faturadoCentavos)
}

export function estaPulada(o: OsCiclo): boolean {
  return o.faturadoCentavos > 0 && o.etapa !== 'pendFat'
}

export function atualizaPor(o: OsCiclo): string {
  const c = (o.cliente ?? '').trim().toUpperCase()
  const dpsp = c === 'DPSP'
  if (o.etapa === 'pendFat') return 'Nota do Financeiro'
  if (o.etapa === 'relatorio') return 'COP'
  if (o.etapa === 'aprovarOS' && !o.aprovacao) return dpsp ? 'Relatório do desk' : c === 'D1000' ? 'E-mail da analista' : 'Manual'
  return dpsp ? 'COP ou relatório do desk' : 'COP'
}
