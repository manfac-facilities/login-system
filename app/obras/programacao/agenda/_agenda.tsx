'use client'

import { useState } from 'react'
import Dialogo from '../../_ui/dialogo'
import { moeda } from '../../_lib/tipos'
import type { MapaResp } from '../../_lib/responsavel'
import { ehFimDeSemana, montarAgenda, type CelulaAgenda, type LinhaAgenda } from '../_lib/agenda'
import type { OsSpot } from '../_lib/classificacao'
import { ehEquipeManfac } from '../_lib/equipes'
import type { AtividadeField } from '../_lib/field'
import type { Filtros } from '../_lib/filtros'
import { ddmm, plural } from '../_lib/formato'
import BarraFiltros from '../_ui/barra-filtros'
import PainelOs from '../_ui/painel-os'
import { useFiltros } from '../_ui/use-filtros'

const MUTED = 'text-sm text-[#94a3b8]'
const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const diaDaSemana = (dia: string) => DIAS_SEMANA[new Date(`${dia}T00:00:00Z`).getUTCDay()]
const FDS = 'bg-[#071223]'
const FIELD = 'bg-[repeating-linear-gradient(135deg,#1b3a63_0_6px,#14305a_6px_12px)] text-[#c3cfdf]'

function Chip({ o, apagada, onAbrir }: { o: OsSpot; apagada: boolean; onAbrir: () => void }) {
  const exec = o.coluna === 'execucao'
  return (
    <button
      type="button"
      onClick={onAbrir}
      title={`${o.loja} · OS ${o.os} · ${o.valor ? moeda(o.valor) : 'sem valor'}`}
      className={`grid min-w-0 flex-1 gap-0 rounded-md border px-1.5 py-1 text-left text-xs ${o.valor ? 'border-[#2d5aa8] bg-[#1d4ea3] text-[#e8eef7]' : 'border-[#20406f] bg-[#13284d] text-[#c3cfdf]'} ${exec ? 'border-l-4 border-l-[#22c55e]' : ''} ${apagada ? 'opacity-30' : ''}`}
    >
      <b className="truncate">{o.loja}</b>
      <span className="truncate">{o.valor ? moeda(o.valor) : 'sem valor'}</span>
    </button>
  )
}

/** "livre" só com o dado do Field em mãos (`fieldOk`) e nunca em equipe inativa: falta de dado não é folga. */
function Celula({ c, nome, inativa, fieldOk, span, onAbrir, onMais }: { c: CelulaAgenda; nome: string; inativa: boolean; fieldOk: boolean; span: number; onAbrir: (o: OsSpot) => void; onMais: (c: CelulaAgenda) => void }) {
  const livre = fieldOk && !inativa && !c.os && !c.atividade && ehEquipeManfac(nome)
  const fds = span === 1 && ehFimDeSemana(c.dia)
  return (
    <td
      colSpan={span > 1 ? span : undefined}
      data-dia={c.dia}
      data-fim-de-semana={fds ? 'true' : undefined}
      className={`h-[52px] border-b border-r border-[#14284a] p-[3px] align-middle ${fds ? FDS : ''}`}
    >
      <div className="grid gap-0.5">
        {c.os ? (
          <div className="flex items-center gap-1">
            <Chip o={c.os} apagada={c.apagada} onAbrir={() => onAbrir(c.os as OsSpot)} />
            {c.outras.length ? (
              <button type="button" onClick={() => onMais(c)} className="shrink-0 rounded border border-[#1e3a5f] px-1.5 py-0.5 text-xs text-[#c3cfdf]">
                +{c.outras.length}
              </button>
            ) : null}
          </div>
        ) : null}
        {c.atividade ? (
          <span className={`truncate rounded px-1.5 py-0.5 text-xs ${FIELD}`}>
            {c.atividade.rotulo}{c.atividade.mais ? ` +${c.atividade.mais}` : ''}
          </span>
        ) : null}
        {livre ? <span className="rounded border border-dashed border-[#7a3a24] px-1.5 py-0.5 text-center text-xs text-[#ff8a5c]">livre</span> : null}
      </div>
    </td>
  )
}

/** Dias seguidos com a mesma OS sozinha viram uma célula só; nunca atravessa a fronteira do fim de semana. */
function agrupar(l: LinhaAgenda): { c: CelulaAgenda; span: number }[] {
  const out: { c: CelulaAgenda; span: number }[] = []
  for (const c of l.celulas) {
    const ult = out[out.length - 1]
    const sozinha = (x: CelulaAgenda) => !!x.os && !x.outras.length && !x.atividade
    const junta = ult && sozinha(c) && sozinha(ult.c) && ult.c.os?.id === c.os?.id && ult.c.apagada === c.apagada && ehFimDeSemana(ult.c.dia) === ehFimDeSemana(c.dia)
    if (junta) ult.span += 1
    else out.push({ c, span: 1 })
  }
  return out
}

export default function TelaAgenda(p: { oss: OsSpot[]; pessoas: MapaResp; hoje: string; filtrosIniciais: Filtros; atividades: AtividadeField[] | null; inativas: string[] }) {
  const f = useFiltros(p.oss, p.filtrosIniciais, p.hoje)
  const [aberta, setAberta] = useState<string | null>(null)
  const [maisDe, setMaisDe] = useState<{ nome: string; c: CelulaAgenda } | null>(null)
  const m = montarAgenda({ todas: p.oss, passa: f.passa, filtroAtivo: f.ativo, atividades: p.atividades, inativas: p.inativas, hoje: p.hoje })
  const reprogramar = p.oss.filter((o) => o.coluna === 'reprogramar' && f.passa(o)).length
  const lista = maisDe ? [maisDe.c.os as OsSpot, ...maisDe.c.outras] : []

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6">
      <header>
        <h1 className="text-xl font-semibold text-[#e8eef7]">Programação das equipes</h1>
        <p className="mt-0.5 text-xs text-[#94a3b8]">Equipes nos próximos 14 dias corridos, a partir do que está programado e em execução.</p>
      </header>

      <BarraFiltros filtros={f.filtros} mudar={f.mudar} contagens={f.contagens} opcoes={f.opcoes} pessoas={p.pessoas} hoje={p.hoje} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#94a3b8]">
        <span className="flex items-center gap-1"><i className="inline-block h-3 w-[18px] rounded-sm bg-[#1d4ea3]" />OS com valor</span>
        <span className="flex items-center gap-1"><i className="inline-block h-3 w-[18px] rounded-sm border border-[#20406f] bg-[#13284d]" />OS sem valor</span>
        <span className="flex items-center gap-1"><i className="inline-block h-3 w-1 bg-[#22c55e]" />em execução</span>
        <span className="flex items-center gap-1"><i className={`inline-block h-3 w-[18px] rounded-sm ${FIELD}`} />Manutenção ou obra no Field</span>
        {p.atividades !== null ? <span className="flex items-center gap-1"><i className="inline-block h-3 w-[18px] rounded-sm border border-dashed border-[#f05a28]" />livre</span> : null}
        <span>Com filtro ligado, só aparecem as equipes com OS que batem; as outras OS delas ficam apagadas.</span>
      </div>

      {p.atividades === null ? <p className={MUTED}>sem dado do Field hoje</p> : null}

      {m.grupos.length ? (
        <div className="overflow-x-auto rounded-xl border border-[#1e3a5f] bg-[#0d2050]" role="region" aria-label="Agenda das equipes, 14 dias corridos" tabIndex={0}>
          <table className="table-fixed border-separate border-spacing-0" style={{ width: 150 + m.dias.length * 116 }}>
            <colgroup>
              <col style={{ width: 150 }} />
              {m.dias.map((d) => <col key={d} style={{ width: 116 }} />)}
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-[5] border-b border-r border-[#1e3a5f] bg-[#0d2050] px-2.5 py-2 text-left text-sm font-medium text-[#94a3b8]">Equipe</th>
                {m.dias.map((d, i) => (
                  <th
                    key={d}
                    scope="col"
                    data-dia={d}
                    data-fim-de-semana={ehFimDeSemana(d) ? 'true' : undefined}
                    className={`border-b border-[#1e3a5f] px-2 py-2 text-left text-sm font-medium text-[#94a3b8] ${ehFimDeSemana(d) ? FDS : 'bg-[#0d2050]'} ${i === 0 ? 'shadow-[inset_0_-3px_0_#f05a28]' : ''}`}
                  >
                    <span className="font-semibold text-[#e8eef7]">{i === 0 ? 'hoje' : diaDaSemana(d)}</span> {ddmm(d)}
                  </th>
                ))}
              </tr>
            </thead>
            {m.grupos.map((g) => (
              <tbody key={g.rotulo}>
                <tr>
                  <th colSpan={m.dias.length + 1} scope="rowgroup" className={`border-b border-[#1e3a5f] bg-[#0a1a33] px-2.5 py-1.5 text-left text-xs font-semibold uppercase tracking-wider ${g.rotulo === 'Sem equipe definida' ? 'text-[#ff8a5c]' : 'text-[#94a3b8]'}`}>
                    {g.rotulo}
                  </th>
                </tr>
                {g.linhas.map((l) => (
                  <tr key={l.nome}>
                    <th scope="row" className="sticky left-0 z-[2] border-b border-r border-[#1e3a5f] bg-[#0d2050] px-2.5 py-1.5 text-left text-sm font-semibold text-[#e8eef7]">
                      {l.nome}
                      {l.inativa ? <small className="block text-xs font-normal text-[#94a3b8]">cadastro: inativa</small> : null}
                    </th>
                    {agrupar(l).map(({ c, span }) => (
                      <Celula key={c.dia} c={c} nome={l.nome} inativa={l.inativa} fieldOk={p.atividades !== null} span={span} onAbrir={(o) => setAberta(o.id)} onMais={(cel) => setMaisDe({ nome: l.nome, c: cel })} />
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      ) : (
        <p className={MUTED}>Nenhuma OS programada ou em execução bate com estes filtros.</p>
      )}

      <p className={MUTED}>
        Programado e Em execução, do início ao fim, em dias corridos. {plural(reprogramar, 'OS')} de Reprogramar não {reprogramar === 1 ? 'entra' : 'entram'} na grade: {reprogramar === 1 ? 'está' : 'estão'} no Quadro.
      </p>

      <Dialogo
        lateral
        aberto={maisDe !== null}
        titulo={maisDe ? `${maisDe.nome} · ${ddmm(maisDe.c.dia)}` : ''}
        botoes={[{ id: 'fechar-dia-agenda', texto: 'Fechar', ghost: true }]}
        onFechar={() => setMaisDe(null)}
      >
        <ul className="grid gap-1">
          {lista.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => { setMaisDe(null); setAberta(o.id) }}
                className="flex w-full justify-between gap-2 border-t border-[#1e3a5f] py-1.5 text-left text-sm text-[#e8eef7]"
              >
                <span>{o.loja} <span className="text-[#94a3b8]">OS {o.os}</span></span>
                <span className="whitespace-nowrap">{o.valor ? moeda(o.valor) : 'sem valor'}</span>
              </button>
            </li>
          ))}
        </ul>
      </Dialogo>

      <PainelOs os={p.oss.find((o) => o.id === aberta) ?? null} todas={p.oss} pessoas={p.pessoas} hoje={p.hoje} inativas={p.inativas} onFechar={() => setAberta(null)} />
    </div>
  )
}
