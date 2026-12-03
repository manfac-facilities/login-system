'use client'

import { useState } from 'react'
import { Responsavel } from '../../_ui/responsavel'
import { moeda } from '../../_lib/tipos'
import type { MapaResp } from '../../_lib/responsavel'
import { COLUNAS, somaValor, type OsSpot } from '../_lib/classificacao'
import { montarEquipesObras, type LinhaEquipe } from '../_lib/equipes-obras'
import type { AtividadeField } from '../_lib/field'
import { SEM_EQUIPE_DEFINIDA, filtroAtivo, type Filtros } from '../_lib/filtros'
import { ddmm, intervaloTxt, plural } from '../_lib/formato'
import BarraFiltros from '../_ui/barra-filtros'
import EquipeOs from '../_ui/equipe-os'
import PainelOs from '../_ui/painel-os'
import { useFiltros } from '../_ui/use-filtros'

const SELO = 'rounded border border-[#1e3a5f] bg-[#0a1628] px-1.5 py-px text-xs text-[#c3cfdf]'
const MUTED = 'text-sm text-[#94a3b8]'
const LINK = 'text-left text-sm text-[#e8eef7] underline decoration-[#1e3a5f] underline-offset-2'

function Linha({ o, data, onAbrir }: { o: OsSpot; data?: boolean; onAbrir: () => void }) {
  return (
    <button type="button" onClick={onAbrir} className={LINK}>
      {data ? `${ddmm(o.inicio)} · ` : ''}{o.loja} <span className="text-[#94a3b8]">{o.valor ? moeda(o.valor) : 'sem valor'}</span>
    </button>
  )
}

function Linhas({ r, onAbrir }: { r: LinhaEquipe; onAbrir: (o: OsSpot) => void }) {
  const exec = r.emExecucao.slice(0, 3)
  return (
    <div className="grid gap-3 border-t border-[#1e3a5f] p-3 md:grid-cols-[1.1fr_1.4fr_1.4fr_1fr_1.2fr]">
      <div className="grid content-start gap-1">
        <b className="text-[#e8eef7]">{r.nome}</b>
        <small className="text-xs text-[#94a3b8]">{plural(r.quantidade, 'OS aberta', 'OS abertas')}</small>
        <span className="flex flex-wrap gap-1">
          {r.inativa ? <span className={SELO}>cadastro: inativa</span> : null}
          {r.inativaComOsEmCampo ? <span className={SELO}>inativa com OS em campo</span> : null}
        </span>
      </div>
      <div className="grid content-start gap-1">
        <span className="text-xs text-[#94a3b8] md:hidden">Em execução agora</span>
        {exec.map((o) => <Linha key={o.id} o={o} onAbrir={() => onAbrir(o)} />)}
        {r.emExecucao.length > 3 ? <span className={MUTED}>+{r.emExecucao.length - 3} em execução</span> : null}
        {!r.emExecucao.length && r.emExecucaoForaDoFiltro > 0 ? <span className={MUTED}>{r.emExecucaoForaDoFiltro} em execução fora do filtro</span> : null}
        {!r.emExecucao.length && !r.emExecucaoForaDoFiltro ? (
          r.hojeFora ? (
            <span className="text-sm text-[#c3cfdf]">{r.hojeFora.rotulo}{r.hojeFora.mais ? ` +${r.hojeFora.mais}` : ''}</span>
          ) : r.ociosa ? (
            <span className="text-sm font-semibold text-[#ff8a5c]">ociosa hoje</span>
          ) : r.semDadoDoField ? (
            <span className={MUTED}>sem dado do Field hoje</span>
          ) : (
            <span className={MUTED}>nada em execução hoje</span>
          )
        ) : null}
      </div>
      <div className="grid content-start gap-1">
        <span className="text-xs text-[#94a3b8] md:hidden">Próximas programadas</span>
        {r.proximas.length ? r.proximas.map((o) => <Linha key={o.id} o={o} data onAbrir={() => onAbrir(o)} />) : <span className={MUTED}>nenhuma</span>}
        {r.maisProximas > 0 ? <span className={MUTED}>+{r.maisProximas} {r.maisProximas === 1 ? 'programada' : 'programadas'}</span> : null}
      </div>
      <div className="grid content-start gap-1">
        <span className="text-xs text-[#94a3b8] md:hidden">Programado + execução</span>
        <b className="text-[#e8eef7]">{moeda(r.total)}</b>
      </div>
      <div className="grid content-start gap-1">
        <span className="text-xs text-[#94a3b8] md:hidden">Reprogramar pendente</span>
        {r.reprogramar.quantidade ? (
          <>
            <b className={r.reprogramar.grandes.length ? 'text-[#ff8a5c]' : 'text-[#e8eef7]'}>
              {r.reprogramar.quantidade} OS · {moeda(r.reprogramar.valor)}
            </b>
            {r.reprogramar.grandes.length ? (
              <small className="text-xs text-[#ff8a5c]">
                inclui {r.reprogramar.grandes.map((o) => `${o.loja} ${moeda(o.valor)}`).join(', ')}
              </small>
            ) : null}
          </>
        ) : (
          <span className={MUTED}>nada</span>
        )}
      </div>
    </div>
  )
}

function Secao({ titulo, linhas, descricao, onAbrir }: { titulo: string; linhas: LinhaEquipe[]; descricao: string; onAbrir: (o: OsSpot) => void }) {
  if (!linhas.length) return null
  return (
    <section className="overflow-hidden rounded-xl border border-[#1e3a5f] bg-[#0d2050]">
      <div className="p-3">
        <h2 className="text-base font-semibold text-[#e8eef7]">{titulo} <small className="text-[#94a3b8]">{linhas.length}</small></h2>
        <p className={MUTED}>{descricao}</p>
      </div>
      <div className="hidden gap-3 border-t border-[#1e3a5f] px-3 py-2 text-xs text-[#94a3b8] md:grid md:grid-cols-[1.1fr_1.4fr_1.4fr_1fr_1.2fr]" aria-hidden="true">
        <span>{titulo === 'Equipes' ? 'Equipe' : 'Prestador'}</span>
        <span>Em execução agora</span>
        <span>Próximas programadas</span>
        <span>Programado + execução</span>
        <span>Reprogramar pendente</span>
      </div>
      {linhas.map((r) => <Linhas key={r.nome} r={r} onAbrir={onAbrir} />)}
    </section>
  )
}

export default function TelaEquipes(p: { oss: OsSpot[]; pessoas: MapaResp; hoje: string; filtrosIniciais: Filtros; atividades: AtividadeField[] | null; ativas: string[]; inativas: string[] }) {
  const f = useFiltros(p.oss, p.filtrosIniciais, p.hoje)
  const [aberta, setAberta] = useState<string | null>(null)
  // O Período não esconde equipe sem OS (spec §8); os demais filtros escondem.
  const alemDoPeriodo = filtroAtivo({ ...f.filtros, periodo: '', de: '', ate: '' })
  const m = montarEquipesObras({ todas: p.oss, passa: f.passa, filtroAtivo: alemDoPeriodo, atividades: p.atividades, ativas: p.ativas, inativas: p.inativas, hoje: p.hoje })
  const abrir = (o: OsSpot) => setAberta(o.id)
  const soSemEquipe = f.filtros.equipe === SEM_EQUIPE_DEFINIDA
  const equipeEscolhida = f.filtros.equipe !== '' && !soSemEquipe
  const nada = !m.equipes.length && !m.prestadores.length

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6">
      <header>
        <h1 className="text-xl font-semibold text-[#e8eef7]">Programação das equipes</h1>
        <p className="mt-0.5 text-xs text-[#94a3b8]">Onde cada equipe e cada prestador estão hoje, o que vem a seguir e quais obras ainda não têm equipe.</p>
      </header>

      <BarraFiltros filtros={f.filtros} mudar={f.mudar} contagens={f.contagens} opcoes={f.opcoes} pessoas={p.pessoas} hoje={p.hoje} />

      {equipeEscolhida ? null : (
        <section className="rounded-xl border border-[#7a3a24] bg-[#0d2050] p-3">
          <h2 className="text-base font-semibold text-[#e8eef7]">
            Sem equipe definida <small className="text-[#94a3b8]">{plural(m.semEquipe.length, 'OS', 'OS')} · {moeda(somaValor(m.semEquipe))}</small>
          </h2>
          <p className={MUTED}>Equipe vazia, DEFINIR, MANFAC sem número, PRESTADOR A CONTRATAR, OUTRO, ou prestador genérico sem nome (PRESTADOR, PARCEIRO).</p>
          {m.semEquipe.length ? (
            <ul className="mt-2 grid gap-2 md:grid-cols-2">
              {m.semEquipe.map((o) => (
                <li key={o.id}>
                  <button type="button" onClick={() => abrir(o)} className="grid w-full gap-0.5 rounded-lg border border-[#1e3a5f] bg-[#102a52] p-2.5 text-left">
                    <span className="font-bold text-[#e8eef7]">{o.valor ? moeda(o.valor) : 'sem valor'}</span>
                    <span className="text-sm text-[#e8eef7]"><b>{o.loja}</b> <i className="text-[#94a3b8]">{o.cliente} · OS {o.os}</i></span>
                    <span className="text-xs text-[#94a3b8]">{COLUNAS.find((c) => c.k === o.coluna)?.nome ?? '—'} · {intervaloTxt(o.inicio, o.fim)}</span>
                    <span className="flex flex-wrap items-center gap-2 text-xs text-[#c3cfdf]">
                      <EquipeOs os={o} />
                      {o.pcm ? <Responsavel chave={o.pcm} mapa={p.pessoas} /> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`mt-2 ${MUTED}`}>Nenhuma OS sem equipe com estes filtros.</p>
          )}
        </section>
      )}

      {soSemEquipe ? null : (
        <>
          {m.ociosas.length ? (
            <p className="text-sm text-[#c3cfdf]">
              <b>{plural(m.ociosas.length, 'equipe', 'equipes')} sem OS de SPOT em execução e sem atividade do Field hoje</b>: {m.ociosas.join(', ')}.
            </p>
          ) : null}
          <Secao titulo="Equipes" linhas={m.equipes} onAbrir={abrir} descricao={'"Ociosa hoje" = sem OS de SPOT em execução hoje e sem atividade do Field hoje. Ordem: maior valor programado + em execução primeiro.'} />
          <Secao titulo="Prestadores" linhas={m.prestadores} onAbrir={abrir} descricao="Só prestadores com nome. Prestador sem OS em execução não conta como ocioso." />
          {nada ? <p className={MUTED}>Nenhuma equipe com estes filtros.</p> : null}
        </>
      )}

      <PainelOs os={p.oss.find((o) => o.id === aberta) ?? null} todas={p.oss} pessoas={p.pessoas} hoje={p.hoje} inativas={p.inativas} onFechar={() => setAberta(null)} />
    </div>
  )
}
