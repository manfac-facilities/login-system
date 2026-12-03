'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { ITENS_SPOT, posicaoDaRota } from './navegacao'

/**
 * Barra de dois níveis (mockup v3: .l1, .l2, .l3). Único pedaço cliente do
 * layout: `usePathname` marca o item atual. Os dois níveis rolam na horizontal
 * no celular. Subabas da Programação levam a query string atual (filtros).
 */

const BASE_ABA = 'whitespace-nowrap transition-colors flex-none '

export default function NavegacaoObras() {
  const pathname = usePathname()
  const router = useRouter()
  const pos = posicaoDaRota(pathname)
  const itemAtivo = ITENS_SPOT.find((i) => i.id === pos.item)

  return (
    <nav aria-label="Seções da Gestão de Obras" className="max-w-7xl mx-auto px-6">
      <div className="flex gap-1 pt-2 overflow-x-auto">
        {[
          { href: '/obras/base', rotulo: 'SPOT', ativo: pos.nivel1 === 'spot' },
          { href: '/obras/obras', rotulo: 'OBRAS', ativo: pos.nivel1 === 'obras' },
        ].map((n) => (
          <Link
            key={n.rotulo}
            href={n.href}
            aria-current={n.ativo ? 'page' : undefined}
            className={
              BASE_ABA +
              'text-sm font-bold tracking-wider px-4 py-2 rounded-t-lg ' +
              (n.ativo ? 'bg-[#0a1628] text-white' : 'text-[#94a3b8] hover:text-white')
            }
          >
            {n.rotulo}
          </Link>
        ))}
      </div>

      {pos.nivel1 === 'spot' && (
        <div className="flex gap-0.5 overflow-x-auto bg-[#0a1628] -mx-6 px-6 border-t border-[#1e3a5f]">
          {ITENS_SPOT.map((i) => {
            const ativo = pos.item === i.id
            return (
              <Link
                key={i.id}
                href={i.href}
                aria-current={ativo ? 'page' : undefined}
                className={
                  BASE_ABA +
                  'grid justify-items-start px-3.5 pt-2 pb-2 border-b-[3px] ' +
                  (ativo
                    ? 'text-white border-[#f05a28]'
                    : 'border-transparent text-[#94a3b8] hover:text-white')
                }
              >
                <b className="text-[15px] font-semibold">
                  {i.rotulo}
                  {i.selo && (
                    <span className="ml-2 text-[11px] font-semibold px-1.5 py-0.5 rounded border border-[#f05a28] text-[#f05a28]">
                      {i.selo}
                    </span>
                  )}
                </b>
                <small className={'text-[11.5px] ' + (ativo ? 'text-[#f05a28]' : 'text-[#64748b]')}>
                  {i.legenda}
                </small>
              </Link>
            )
          })}
        </div>
      )}

      {pos.nivel1 === 'spot' && itemAtivo?.subabas && (
        <div className="flex gap-1.5 pt-3 pb-3 overflow-x-auto">
          {itemAtivo.subabas.map((s) => {
            const ativa = pos.subaba === s.href
            return (
              <Link
                key={s.href}
                href={s.href}
                aria-current={ativa ? 'page' : undefined}
                onClick={(e) => {
                  if (!itemAtivo.levaFiltros) return
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
                  const busca = window.location.search
                  if (!busca) return
                  e.preventDefault()
                  router.push(s.href + busca)
                }}
                className={
                  BASE_ABA +
                  'text-sm font-semibold px-3.5 py-1.5 min-h-9 rounded-full border ' +
                  (ativa
                    ? 'border-[#f05a28] text-white bg-[#f05a28]/15'
                    : 'border-[#1e3a5f] text-[#94a3b8] hover:text-white')
                }
              >
                {s.rotulo}
              </Link>
            )
          })}
        </div>
      )}
      {/* respiro abaixo da barra quando não há subabas */}
      {!(pos.nivel1 === 'spot' && itemAtivo?.subabas) && <div className="pb-2" />}
    </nav>
  )
}
