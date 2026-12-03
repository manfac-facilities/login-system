/**
 * Navegação em dois níveis do Gestão de Obras: itens e lógica do item ativo.
 * Puro (sem React) para ser testado direto. Nível 1: SPOT | OBRAS. Nível 2 (só
 * no SPOT): ITENS_SPOT, com subabas em alguns.
 */

export type IdItemSpot = 'base' | 'programacao' | 'campo' | 'ciclo' | 'batimento' | 'painel'
export type Subaba = { href: string; rotulo: string; exata?: boolean }
export type ItemSpot = {
  id: IdItemSpot
  rotulo: string
  legenda: string
  href: string
  prefixos: string[]
  selo?: string
  subabas?: Subaba[]
  levaFiltros?: boolean
}

export const ITENS_SPOT: ItemSpot[] = [
  { id: 'base', rotulo: 'Base', legenda: 'consulta de todas as OS', href: '/obras/base', prefixos: ['/obras/base', '/obras/obra'] },
  {
    id: 'programacao',
    rotulo: 'Programação',
    legenda: '1 · antes de executar',
    href: '/obras/programacao',
    prefixos: ['/obras/programacao'],
    subabas: [
      { href: '/obras/programacao', rotulo: 'Quadro', exata: true },
      { href: '/obras/programacao/equipes', rotulo: 'Equipes × obras' },
      { href: '/obras/programacao/agenda', rotulo: 'Agenda' },
    ],
    levaFiltros: true,
  },
  {
    id: 'campo',
    rotulo: 'Campo',
    legenda: '2 · durante',
    href: '/obras/diario',
    prefixos: ['/obras/diario', '/obras/tarefas'],
    subabas: [
      { href: '/obras/diario', rotulo: 'Diário do dia' },
      { href: '/obras/tarefas', rotulo: 'Tarefas' },
    ],
  },
  { id: 'ciclo', rotulo: 'Ciclo do cliente', legenda: '3 · depois', href: '/obras/ciclo', prefixos: ['/obras/ciclo'] },
  { id: 'batimento', rotulo: 'Batimento de obras', legenda: 'obra a obra', href: '/obras/batimento', prefixos: ['/obras/batimento'], selo: 'em teste' },
  { id: 'painel', rotulo: 'Painel gerencial', legenda: 'gestão', href: '/obras/painel', prefixos: ['/obras/painel'] },
]

const casa = (pathname: string, prefixo: string) => pathname === prefixo || pathname.startsWith(prefixo + '/')

export function posicaoDaRota(pathname: string): {
  nivel1: 'spot' | 'obras'
  item: IdItemSpot | null
  subaba: string | null
} {
  if (casa(pathname, '/obras/obras')) return { nivel1: 'obras', item: null, subaba: null }
  const item = ITENS_SPOT.find((i) => i.prefixos.some((p) => casa(pathname, p)))
  if (!item) return { nivel1: 'spot', item: null, subaba: null }
  // Subaba mais específica vence (Quadro é exata; as outras casam por prefixo).
  const subaba =
    item.subabas?.find((s) => (s.exata ? pathname === s.href : casa(pathname, s.href)))?.href ?? null
  return { nivel1: 'spot', item: item.id, subaba }
}
