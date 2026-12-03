'use client'

import { useState } from 'react'
import { Responsavel } from '../_ui/responsavel'
import { moeda } from '../_lib/tipos'
import type { MapaResp } from '../_lib/responsavel'
import { obraGrande, type OsSpot } from './_lib/classificacao'
import type { Filtros } from './_lib/filtros'
import { ddmm, intervaloTxt, plural } from './_lib/formato'
import { montarQuadro, obrasGrandesParadas, type ObraGrandeParada } from './_lib/quadro'
import BarraFiltros from './_ui/barra-filtros'
import EquipeOs from './_ui/equipe-os'
import PainelOs from './_ui/painel-os'
import { useFiltros } from './_ui/use-filtros'

const SELO = 'rounded border border-[#1e3a5f] bg-[#0a1628] px-1.5 py-px text-xs text-[#c3cfdf]'
const SITUACAO: Record<ObraGrandeParada['situacao'], string> = {
  'sem-execucao': 'sem OS em execução hoje',
  'obra-menor': 'equipe em obra menor',
  'obra-maior': 'equipe em obra maior',
}
const COR_COLUNA = { aprogramar: '#d9a48c', reprogramar: '#f05a28', programado: '#4f7fd1', execucao: '#22c55e' } as const

function Cartao({ o, pessoas, onAbrir }: { o: OsSpot; pessoas: MapaResp; onAbrir: () => void }) {
  const grande = obraGrande(o) && (o.coluna === 'reprogramar' || o.coluna === 'aprogramar')
  const reprog = o.coluna === 'reprogramar'
  const prazo = reprog ? (o.vencidaHa > 0 ? `venceu há ${plural(o.vencidaHa, 'dia')}` : o.fim ? `prazo até ${ddmm(o.fim)}` : '') : ''
  return (
    <button
      type="button"
      onClick={onAbrir}
      className={`grid w-full gap-0.5 rounded-[10px] border p-3 text-left ${grande ? 'border-[#7a3a24] border-l-4 border-l-[#f05a28] bg-[#2a2a3a]' : 'border-[#1e3a5f] bg-[#102a52]'}`}
    >
      <span className="text-lg font-bold text-[#e8eef7]">{o.valor ? moeda(o.valor) : 'sem valor'}</span>
      {grande ? <span className="text-xs font-semibold text-[#ff8a5c]">obra grande esperando</span> : null}
      <span className="text-sm text-[#e8eef7]"><b>{o.loja}</b> <i className="text-[#94a3b8]">{o.cliente}</i></span>
      <span className="font-mono text-xs text-[#94a3b8]">OS {o.os}</span>
      <span className="flex flex-wrap items-center gap-2 text-xs text-[#c3cfdf]">
        <span><EquipeOs os={o} /></span>
        {o.pcm ? <Responsavel chave={o.pcm} mapa={pessoas} /> : null}
      </span>
      <span className="text-xs text-[#94a3b8]">{intervaloTxt(o.inicio, o.fim)}</span>
      {reprog && (prazo || o.remarcacoes > 0) ? (
        <span className="flex flex-wrap gap-1.5">
          {prazo ? <span className={SELO}>{prazo}</span> : null}
          {o.remarcacoes > 0 ? <span className={SELO}>remarcada {o.remarcacoes}×</span> : null}
        </span>
      ) : null}
    </button>
  )
}

export default function TelaQuadro(p: { oss: OsSpot[]; pessoas: MapaResp; hoje: string; filtrosIniciais: Filtros }) {
  const f = useFiltros(p.oss, p.filtrosIniciais, p.hoje)
  const [ocultar, setOcultar] = useState(true)
  const [aberta, setAberta] = useState<string | null>(null)
  const ocultarAgora = ocultar && !f.filtros.valor
  const q = montarQuadro(f.filtradas, ocultarAgora)
  const paradas = obrasGrandesParadas(p.oss, f.filtradas, p.hoje)
  const abrir = (o: OsSpot) => () => setAberta(o.id)

  const interruptor = !f.filtros.valor ? (
    <button
      type="button"
      role="switch"
      aria-checked={ocultar}
      onClick={() => setOcultar(!ocultar)}
      className="min-h-[38px] rounded-lg border border-[#1e3a5f] px-3 text-sm text-[#e8eef7]"
    >
      Ocultar OS sem valor ({q.semValorOcultaveis})
    </button>
  ) : null

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6">
      <header>
        <h1 className="text-xl font-semibold text-[#e8eef7]">Programação das equipes</h1>
        <p className="mt-0.5 text-xs text-[#94a3b8]">
          Onde o COP e os responsáveis estão colocando energia: o que está em execução, o que foi programado e o que espera, com o valor de cada obra.
        </p>
      </header>

      <BarraFiltros filtros={f.filtros} mudar={f.mudar} contagens={f.contagens} opcoes={f.opcoes} pessoas={p.pessoas} hoje={p.hoje} extra={interruptor} />

      <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-[#1e3a5f] bg-[#0d2050] sm:grid-cols-2">
        <div className="grid gap-0.5 p-4">
          <span className="text-sm text-[#94a3b8]">Em execução agora</span>
          <b className="text-3xl text-[#4ade80]">{moeda(q.execucao.valor)}</b>
          <span className="text-sm text-[#94a3b8]">em {q.execucao.quantidade} OS</span>
        </div>
        <div className="grid gap-0.5 border-t border-[#1e3a5f] p-4 sm:border-l sm:border-t-0">
          <span className="text-sm text-[#94a3b8]">Esperando</span>
          <b className="text-3xl text-[#ff8a5c]">{moeda(q.esperando.valor)}</b>
          <span className="text-sm text-[#94a3b8]">em {q.esperando.quantidade} OS (reprogramar + a programar)</span>
        </div>
      </div>

      <section className="rounded-xl border border-[#1e3a5f] bg-[#0d2050] p-4">
        <h2 className="text-base font-semibold text-[#e8eef7]">Obras grandes paradas × equipes em obras pequenas</h2>
        <p className="text-sm text-[#94a3b8]">Cada OS de R$ 10 mil ou mais em Reprogramar, e o que a equipe dela está fazendo agora.</p>
        {paradas.length ? (
          <ul className="mt-2 grid gap-2">
            {paradas.map((g) => (
              <li key={g.os.id} className="grid gap-1 border-t border-[#1e3a5f] pt-2 text-sm text-[#c3cfdf]">
                <button type="button" onClick={abrir(g.os)} className="flex flex-wrap justify-between gap-2 text-left text-[#e8eef7]">
                  <span><b>{g.os.loja}</b> · OS {g.os.os}</span>
                  <b>{moeda(g.os.valor)}</b>
                </button>
                <span>
                  <b>{g.os.equipe}</b>
                  {g.emExecucao.length ? (
                    <> está em {g.emExecucao.map((x, i) => (
                      <span key={x.id}>{i ? ', ' : ''}<button type="button" onClick={abrir(x)} className="underline">{x.loja} ({x.valor ? moeda(x.valor) : 'sem valor'})</button></span>
                    ))}</>
                  ) : null}
                  {' · '}<span className={g.situacao === 'obra-maior' ? 'text-[#4ade80]' : 'text-[#ff8a5c]'}>{SITUACAO[g.situacao]}</span>
                </span>
                {g.proxima ? (
                  <small className="text-[#94a3b8]">
                    Próxima programada da equipe: {g.proxima.loja} em {ddmm(g.proxima.inicio)}, {g.proxima.valor ? moeda(g.proxima.valor) : 'sem valor'}
                  </small>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-[#94a3b8]">Nenhuma OS de R$ 10 mil ou mais em Reprogramar com estes filtros.</p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        {q.colunas.map((c) => (
          <section key={c.coluna} aria-label={c.nome} className="flex flex-col rounded-xl border border-[#1e3a5f] bg-[#0d2050]">
            <header className="grid gap-0.5 rounded-t-xl border-t-[3px] px-3.5 py-3" style={{ borderTopColor: COR_COLUNA[c.coluna] }}>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-base font-semibold text-[#e8eef7]">{c.nome}</h3>
                <span className="text-sm text-[#94a3b8]">{c.quantidade} OS</span>
              </div>
              <span className="text-xl font-bold text-[#e8eef7]">{moeda(c.valor)}</span>
              {c.ocultas ? <span className="text-xs text-[#94a3b8]">{c.ocultas} sem valor {c.ocultas === 1 ? 'oculta' : 'ocultas'}</span> : null}
            </header>
            <div className="grid gap-2 p-2.5">
              {c.oss.length ? c.oss.map((o) => <Cartao key={o.id} o={o} pessoas={p.pessoas} onAbrir={abrir(o)} />) : <p className="text-sm text-[#94a3b8]">Nada aqui com estes filtros.</p>}
            </div>
          </section>
        ))}
      </div>

      <PainelOs os={p.oss.find((o) => o.id === aberta) ?? null} todas={p.oss} pessoas={p.pessoas} hoje={p.hoje} onFechar={() => setAberta(null)} />
    </div>
  )
}
