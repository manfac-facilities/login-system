'use client'

/**
 * O corpo interativo da Base de obras: seletor Tabela/Kanban, filtros,
 * contador e a visão escolhida.
 *
 * Por que o filtro é no cliente e não na query: a base inteira são 187 linhas.
 * Trazer tudo uma vez e filtrar em memória dá troca de filtro instantânea, sem
 * ida ao servidor a cada `select` — e mantém a regra do mockup de os
 * indicadores olharem sempre a base inteira, porque quem os calcula é a página
 * (server), sobre `todas`, e nunca sobre o resultado de `filtrar()`.
 */

import { useMemo, useState } from 'react'
import { EstadoVazio } from '../_ui/primitivos'
import { hojeISO, type Obra } from '../_lib/tipos'
import type { MapaResp } from '../_lib/responsavel'
import FiltrosBase from './_filtros'
import TabelaBase from './_table'
import KanbanBase from './_kanban'
import { baixarExcelObras } from './_exportar'
import {
  FILTROS_PADRAO,
  ORDEM_PADRAO,
  alternarOrdem,
  canceladasFora,
  contarNotas,
  filtrar,
  ordenar,
  responsaveisDaBase,
  type Filtros,
  type Somas,
  type Ordem,
} from './_regras'

export default function VisaoBase({
  obras,
  pessoas,
  somas,
}: {
  obras: Obra[]
  pessoas?: MapaResp
  somas: Somas
}) {
  const [vis, setVis] = useState<'tabela' | 'kanban'>('tabela')
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_PADRAO)
  const [ordem, setOrdem] = useState<Ordem>(ORDEM_PADRAO)
  const [exportando, setExportando] = useState(false)

  const responsaveis = useMemo(() => responsaveisDaBase(obras), [obras])
  const lista = useMemo(() => filtrar(obras, filtros, somas), [obras, filtros, somas])
  const listaOrdenada = useMemo(() => ordenar(lista, ordem), [lista, ordem])
  const fora = useMemo(() => canceladasFora(obras, filtros, somas), [obras, filtros, somas])
  const contagemNotas = useMemo(() => contarNotas(obras, somas), [obras, somas])

  const botao = (v: 'tabela' | 'kanban', rotulo: string) => (
    <button
      type="button"
      aria-pressed={vis === v}
      onClick={() => setVis(v)}
      className={
        'rounded-md px-3 py-1.5 text-sm font-medium transition ' +
        (vis === v
          ? 'bg-[#f05a28] text-white'
          : 'text-[#94a3b8] hover:text-[#e8eef7]')
      }
    >
      {rotulo}
    </button>
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-lg border border-[#1e3a5f] bg-[#0d2050] p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Formato de visualização"
            className="inline-flex rounded-md border border-[#1e3a5f] p-0.5"
          >
            {botao('tabela', 'Tabela')}
            {botao('kanban', 'Kanban')}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-[#94a3b8]">
              <b className="text-[#e8eef7]">{lista.length}</b> obras nesta visão · base completa:{' '}
              <b className="text-[#e8eef7]">{obras.length}</b>
            </span>
            {/* Exporta a lista da tela: mesmos filtros, mesma ordem — em Tabela ou Kanban. */}
            <button
              type="button"
              disabled={lista.length === 0 || exportando}
              onClick={async () => {
                setExportando(true)
                try {
                  await baixarExcelObras(listaOrdenada, hojeISO())
                } finally {
                  setExportando(false)
                }
              }}
              className="rounded-md border border-[#1e3a5f] px-3 py-1.5 text-sm font-medium text-[#e8eef7] transition hover:border-[#f05a28] hover:text-[#f05a28] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[#1e3a5f] disabled:hover:text-[#e8eef7]"
            >
              {exportando ? 'Gerando…' : 'Exportar Excel'}
            </button>
          </div>
        </div>
        <FiltrosBase
          filtros={filtros}
          responsaveis={responsaveis}
          pessoas={pessoas}
          contagemNotas={contagemNotas}
          onChange={setFiltros}
        />
      </div>

      {lista.length === 0 && filtros.q.trim() !== '' ? (
        <EstadoVazio>
          Nenhuma obra com &quot;{filtros.q.trim()}&quot; na loja, no Nº da OS ou na descrição.
          <br />
          <button
            type="button"
            onClick={() => setFiltros((f) => ({ ...f, q: '' }))}
            className="font-medium text-[#f05a28] underline-offset-2 hover:underline"
          >
            Limpar busca
          </button>
        </EstadoVazio>
      ) : lista.length === 0 ? (
        <EstadoVazio>Nenhuma obra nesta visão. Troque os filtros acima.</EstadoVazio>
      ) : vis === 'tabela' ? (
        <TabelaBase
          obras={listaOrdenada}
          ordem={ordem}
          onOrdenar={(col) => setOrdem((a) => alternarOrdem(a, col))}
          pessoas={pessoas}
          somas={somas}
        />
      ) : (
        <KanbanBase obras={listaOrdenada} pessoas={pessoas} somas={somas} />
      )}

      {/* Canceladas (spec do cancelamento §7.3): fora de "Todas", com o caminho para vê-las. */}
      {filtros.etapa === 'todas' && fora > 0 ? (
        <p className="text-xs text-[#94a3b8]">
          <b className="text-[#e8eef7]">
            {fora} {fora === 1 ? 'obra cancelada' : 'obras canceladas'}
          </b>{' '}
          fora desta lista ·{' '}
          <button
            type="button"
            onClick={() => setFiltros((f) => ({ ...f, etapa: 'cancelado' }))}
            className="font-medium text-[#f05a28] underline-offset-2 hover:underline"
          >
            ver canceladas
          </button>
        </p>
      ) : filtros.etapa.startsWith('cancelado') ? (
        <p className="text-xs text-[#94a3b8]">
          Canceladas não contam dias, não aparecem no Kanban e não entram em nenhum indicador acima. Abrir a
          obra mostra quem cancelou, quando e por quê.
        </p>
      ) : null}
    </div>
  )
}
