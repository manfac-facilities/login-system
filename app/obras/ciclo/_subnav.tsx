'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const ITENS = [
  { href: '/obras/ciclo', label: 'Produzido e não faturado' },
  { href: '/obras/ciclo/fila', label: 'Fila do Gabriel' },
  { href: '/obras/ciclo/conferencia', label: 'Conferência com o cliente' },
  { href: '/obras/ciclo/cobrancas', label: 'Cobranças' },
]

export default function SubnavCiclo() {
  const pathname = usePathname()
  return (
    <nav aria-label="Ciclo do cliente" className="flex gap-4 overflow-x-auto border-b border-[#1e3a5f]">
      {ITENS.map((i) => {
        const atual = pathname === i.href
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={atual ? 'page' : undefined}
            className={
              'whitespace-nowrap border-b-2 px-1 pb-2 text-sm transition-colors ' +
              (atual
                ? 'border-[#f05a28] font-semibold text-white'
                : 'border-transparent text-[#94a3b8] hover:text-white')
            }
          >
            {i.label}
          </Link>
        )
      })}
    </nav>
  )
}
