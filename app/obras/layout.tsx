import { Suspense } from 'react'
import Link from 'next/link'
import NavegacaoObras from './_ui/navegacao-obras'
import ForaDoShellObra, { MainForaDoShellObra } from './_ui/fora-do-shell-obra'
import FaixaComunicadosServidor from './_ui/faixa-comunicados-servidor'

/**
 * Esqueleto do módulo Controle de Obras.
 *
 * A navegação tem dois níveis (SPOT | OBRAS; no SPOT: Base, Programação,
 * Campo, Ciclo do cliente, Batimento, Painel), em `_ui/navegacao-obras.tsx`,
 * conforme o mockup v3 da Frente 2. A Ficha da obra NÃO é aba — abre a partir de qualquer
 * uma e volta para a origem. A Triagem também não: é o modo da Ficha quando a
 * etapa é "definir".
 *
 * O layout é Server Component: só a navegação é cliente (usePathname). A faixa de
 * comunicados é buscada aqui no servidor, dentro de um Suspense sem fallback,
 * para não atrasar a página.
 *
 * Dentro de uma obra (`/obras/obras/<id>/**`) o cabeçalho escuro e a faixa não
 * aparecem: o ShellObra tem a própria navegação (spec Leva 1 §8.1-6).
 *
 * Tema: hex literal em classe Tailwind arbitrária, como no resto do hub. Não
 * existe tailwind.config neste projeto (Tailwind v4 por @import em globals.css).
 */

export default function ObrasLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--background)' }}>
      <ForaDoShellObra>
        <header className="border-b border-[#1e3a5f] bg-[#0d2050]">
          <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
            <Link
              href="/dashboard"
              className="text-[#94a3b8] text-sm hover:text-white transition-colors whitespace-nowrap"
            >
              ← Voltar ao Hub
            </Link>
            <span className="text-white text-sm font-semibold">Gestão de Obras</span>
          </div>
          <NavegacaoObras />
        </header>
        <Suspense fallback={null}>
          <FaixaComunicadosServidor />
        </Suspense>
      </ForaDoShellObra>
      <MainForaDoShellObra>{children}</MainForaDoShellObra>
    </div>
  )
}
