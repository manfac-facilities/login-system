'use client'

import Link from 'next/link'
import Dialogo from '../../_ui/dialogo'
import { Responsavel } from '../../_ui/responsavel'
import { moeda, nomeEtapa } from '../../_lib/tipos'
import { SeloNotaPill } from '../../_ui/selo-nota'
import { seloDaOs } from '../_lib/classificacao'
import type { MapaResp } from '../../_lib/responsavel'
import { COLUNAS, obraGrande, type OsSpot } from '../_lib/classificacao'
import { ddmm, plural } from '../_lib/formato'
import { agendaDaEquipe, textoPrazo } from '../_lib/quadro'
import EquipeOs from './equipe-os'

const SELO = 'rounded border border-[#1e3a5f] bg-[#0a1628] px-1.5 py-px text-xs text-[#c3cfdf]'

/** Selos de situação da OS (mesma lógica do mockup). `venceu há` e `prazo até` só em Reprogramar. */
export function situacoes(o: OsSpot): string[] {
  const s: string[] = []
  if (o.etapa === 'paralisado') s.push('paralisada')
  s.push(textoPrazo(o))
  if (o.remarcacoes > 0) s.push(`remarcada ${o.remarcacoes}×`)
  return s.filter(Boolean)
}

function Linha({ o }: { o: OsSpot }) {
  return (
    <li className="flex justify-between gap-2 border-t border-[#1e3a5f] py-1.5 text-[#e8eef7]">
      <span>{o.inicio ? ddmm(o.inicio) : '—'} · {o.loja}</span>
      <span className="whitespace-nowrap">{o.valor ? moeda(o.valor) : 'sem valor'}</span>
    </li>
  )
}

export default function PainelOs(p: { os: OsSpot | null; todas: OsSpot[]; pessoas: MapaResp; hoje: string; inativas?: string[]; onFechar: () => void }) {
  const { os } = p
  let corpo = null
  if (os) {
    const agenda = os.semEquipe ? null : agendaDaEquipe(p.todas.filter((x) => x.id !== os.id), os.equipe, p.hoje)
    const nomeColuna = COLUNAS.find((c) => c.k === os.coluna)?.nome ?? '—'
    const linhas: [string, React.ReactNode][] = [
      ['Coluna', nomeColuna],
      ['Etapa', <>{nomeEtapa(os.etapa)} <SeloNotaPill selo={seloDaOs(os)} /></>],
      ['Equipe', <>
        <EquipeOs os={os} />
        {p.inativas?.includes(os.equipe) ? <span className={`ml-1.5 ${SELO}`}>cadastro: inativa</span> : null}
      </>],
      ['Responsável', os.pcm ? <Responsavel chave={os.pcm} mapa={p.pessoas} /> : '—'],
      ['Início', os.inicio ? ddmm(os.inicio) : 'sem data'],
      ['Fim', ddmm(os.fim)],
      ['Prazo', os.inicio ? plural(os.duracao, 'dia') : '—'],
      ['Dias na etapa', os.diasNaEtapa ?? '—'],
      ['Remarcações', os.remarcacoes],
    ]
    corpo = (
      <div className="grid gap-3">
        <div>
          <p className="font-mono text-xs">OS {os.os}</p>
          <p>{os.cliente}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <b className="text-2xl text-[#e8eef7]">{os.valor ? moeda(os.valor) : 'sem valor'}</b>
          {obraGrande(os) && (os.coluna === 'reprogramar' || os.coluna === 'aprogramar') ? (
            <span className="rounded border border-[#7a3a24] bg-[#f05a2829] px-1.5 py-px text-xs font-semibold text-[#ff8a5c]">obra grande esperando</span>
          ) : null}
          {situacoes(os).map((t) => <span key={t} className={SELO}>{t}</span>)}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          {linhas.map(([k, v]) => (
            <div key={k} className="contents">
              <dt>{k}</dt>
              <dd className="text-[#e8eef7]">{v}</dd>
            </div>
          ))}
        </dl>
        {agenda ? (
          <>
            <h3 className="font-semibold text-[#e8eef7]">{os.equipe} hoje — em execução</h3>
            {agenda.emExecucao.length ? <ul>{agenda.emExecucao.map((o) => <Linha key={o.id} o={o} />)}</ul> : <p>Nada em execução hoje.</p>}
            <h3 className="font-semibold text-[#e8eef7]">Próximas programadas da equipe</h3>
            {agenda.proximas.length ? <ul>{agenda.proximas.map((o) => <Linha key={o.id} o={o} />)}</ul> : <p>Nenhuma.</p>}
          </>
        ) : (
          <p>Sem equipe definida: falta escolher quem executa.</p>
        )}
        <Link href={`/obras/obra/${os.id}`} className="inline-flex min-h-11 items-center justify-self-start rounded-lg bg-[#f05a28] px-4 text-sm font-semibold text-white">
          Abrir ficha
        </Link>
      </div>
    )
  }
  return (
    <Dialogo lateral aberto={os !== null} titulo={os?.loja ?? ''} botoes={[{ id: 'fechar-painel-os', texto: 'Fechar', ghost: true }]} onFechar={p.onFechar}>
      {corpo}
    </Dialogo>
  )
}
