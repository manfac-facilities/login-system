'use client'

import { useState } from 'react'
import { nomeEtapa } from '../../_lib/tipos'
import { nomeDoResponsavel, type MapaResp } from '../../_lib/responsavel'
import { ATALHOS, FILTROS_VAZIOS, PERIODOS, SEM_EQUIPE_DEFINIDA, filtroAtivo, type Atalho, type Filtros, type FiltroValor, type OpcoesFiltro, type Periodo } from '../_lib/filtros'

const PLACEHOLDER = 'Buscar loja, OS, equipe, prestador ou responsável'
const CAMPO = 'min-h-[38px] rounded-lg border border-[#1e3a5f] bg-[#0a1628] px-2.5 py-1.5 text-[15px] text-[#e8eef7] max-w-full'
const VALORES: { k: FiltroValor; rotulo: string }[] = [
  { k: '', rotulo: 'Todos' },
  { k: '10mil', rotulo: '≥ R$ 10 mil' },
  { k: 'sem-valor', rotulo: 'Sem valor' },
]

function Segmento({ rotulo, itens, valor, onChange }: { rotulo: string; itens: { k: string; rotulo: string }[]; valor: string; onChange: (k: string) => void }) {
  return (
    <div role="group" aria-label={rotulo} className="inline-flex flex-wrap gap-0.5 rounded-[9px] border border-[#1e3a5f] bg-[#0a1628] p-[3px]">
      {itens.map((i) => (
        <button
          key={i.k}
          type="button"
          aria-pressed={valor === i.k}
          onClick={() => onChange(i.k)}
          className={`min-h-[34px] rounded-md px-3 py-1.5 text-sm ${valor === i.k ? 'bg-[#1a3563] text-[#e8eef7]' : 'text-[#94a3b8]'}`}
        >
          {i.rotulo}
        </button>
      ))}
    </div>
  )
}

export default function BarraFiltros(p: {
  filtros: Filtros
  mudar: (f: Filtros) => void
  contagens: Record<Atalho, number>
  opcoes: OpcoesFiltro
  pessoas: MapaResp
  hoje: string
  extra?: React.ReactNode
}) {
  const { filtros: f, mudar, contagens, opcoes, pessoas } = p
  const [mais, setMais] = useState(false)
  const set = (parte: Partial<Filtros>) => mudar({ ...f, ...parte })
  const outros = [f.cliente, f.resp, f.equipe, f.etapa, f.valor].filter(Boolean).length

  return (
    <div className="grid gap-2.5 rounded-xl border border-[#1e3a5f] bg-[#0d2050] p-2.5 sm:px-3.5 sm:py-3">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
        <label className="flex min-h-[42px] flex-[1_1_320px] items-center gap-2 rounded-[9px] border border-[#1e3a5f] bg-[#0a1628] px-2.5 focus-within:border-[#f05a28]">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="flex-none text-[#94a3b8]">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            placeholder={PLACEHOLDER}
            aria-label={PLACEHOLDER}
            autoComplete="off"
            value={f.q}
            onChange={(e) => set({ q: e.target.value })}
            className="min-h-10 w-full flex-1 bg-transparent text-base text-[#e8eef7] outline-none"
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-[#94a3b8]">
          Período
          <select
            className={CAMPO}
            value={f.periodo}
            onChange={(e) => {
              const periodo = e.target.value as Periodo
              set(periodo === 'intervalo' ? { periodo } : { periodo, de: '', ate: '' })
            }}
          >
            <option value="">Todo o período</option>
            {PERIODOS.map((o) => <option key={o.k} value={o.k}>{o.rotulo}</option>)}
          </select>
        </label>
        {f.periodo === 'intervalo' && (
          <span className="flex flex-wrap items-center gap-1.5 text-sm text-[#94a3b8]">
            <input type="date" aria-label="De" value={f.de} onChange={(e) => set({ de: e.target.value })} className={`${CAMPO} [color-scheme:dark]`} />
            a
            <input type="date" aria-label="Até" value={f.ate} onChange={(e) => set({ ate: e.target.value })} className={`${CAMPO} [color-scheme:dark]`} />
          </span>
        )}
        <button
          type="button"
          aria-expanded={mais}
          onClick={() => setMais(!mais)}
          className="min-h-[38px] rounded-lg border border-[#1e3a5f] bg-[#0a1628] px-3 py-1.5 text-sm text-[#c3cfdf] sm:hidden"
        >
          Mais filtros{outros ? ` (${outros})` : ''}
        </button>
      </div>

      <div className={`${mais ? 'flex' : 'hidden'} flex-wrap items-center gap-x-3.5 gap-y-2.5 sm:flex`}>
        <Segmento rotulo="Cliente" itens={[{ k: '', rotulo: 'Todos' }, ...opcoes.clientes.map((c) => ({ k: c, rotulo: c }))]} valor={f.cliente} onChange={(k) => set({ cliente: k })} />
        <label className="flex items-center gap-2 text-sm text-[#94a3b8]">
          Responsável
          <select className={CAMPO} value={f.resp} onChange={(e) => set({ resp: e.target.value })}>
            <option value="">Todos</option>
            {opcoes.responsaveis.map((k) => <option key={k} value={k}>{nomeDoResponsavel(k, pessoas)}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-[#94a3b8]">
          Equipe ou prestador
          <select className={CAMPO} value={f.equipe} onChange={(e) => set({ equipe: e.target.value })}>
            <option value="">Todos</option>
            <option value={SEM_EQUIPE_DEFINIDA}>sem equipe definida</option>
            {opcoes.equipes.length > 0 && <optgroup label="Equipes">{opcoes.equipes.map((e) => <option key={e} value={e}>{e}</option>)}</optgroup>}
            {opcoes.prestadores.length > 0 && <optgroup label="Prestadores">{opcoes.prestadores.map((e) => <option key={e} value={e}>{e}</option>)}</optgroup>}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-[#94a3b8]">
          Etapa
          <select className={CAMPO} value={f.etapa} onChange={(e) => set({ etapa: e.target.value })}>
            <option value="">Todas</option>
            {opcoes.etapas.map((k) => <option key={k} value={k}>{nomeEtapa(k)}</option>)}
          </select>
        </label>
        <Segmento rotulo="Valor" itens={VALORES} valor={f.valor} onChange={(k) => set({ valor: k as FiltroValor })} />
      </div>

      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        <div role="group" aria-label="Atalhos" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-[13px] text-[#94a3b8]">Atalhos</span>
          {ATALHOS.map((a) => {
            const ligado = f.atalho === a.k
            const n = contagens[a.k]
            const cor = ligado
              ? 'border-[#f05a28] bg-[#f05a28]/15 text-[#e8eef7]'
              : a.k === 'sem-equipe'
                ? 'border-[#a2492b] font-semibold text-[#ff8a5c]'
                : 'border-[#1e3a5f] text-[#94a3b8] hover:text-[#e8eef7]'
            return (
              <button
                key={a.k}
                type="button"
                aria-pressed={ligado}
                disabled={n === 0 && !ligado}
                onClick={() => set({ atalho: ligado ? '' : a.k })}
                className={`min-h-[34px] rounded-full border px-3 py-1 text-sm disabled:cursor-default disabled:opacity-45 ${cor}`}
              >
                {a.rotulo} <b className="font-semibold">({n})</b>
              </button>
            )
          })}
        </div>
        {p.extra}
        {filtroAtivo(f) && (
          <button type="button" onClick={() => mudar(FILTROS_VAZIOS)} className="text-[12.5px] font-semibold text-[#ff8a5c]">
            limpar filtros
          </button>
        )}
      </div>
    </div>
  )
}
