'use client'

import { useState } from 'react'
import { Responsavel } from '../_ui/responsavel'
import { moeda } from '../_lib/tipos'
import type { MapaResp } from '../_lib/responsavel'
import { nomeDeQuemAgendou } from '../_lib/agendamento'
import { diaSaoPaulo } from '../ciclo/_lib/hoje'
import type { OsSpot } from '../programacao/_lib/classificacao'
import type { Filtros } from '../programacao/_lib/filtros'
import { ddmm } from '../programacao/_lib/formato'
import BarraFiltros from '../programacao/_ui/barra-filtros'
import EquipeOs from '../programacao/_ui/equipe-os'
import PainelOs from '../programacao/_ui/painel-os'
import { useFiltros } from '../programacao/_ui/use-filtros'
import { conferirAction, desconferirAction, salvarNotaAction } from './_actions'
import { montarBatimento, type Conferencia, type Nota, type Ordem } from './_lib/batimento'

const MAX_NOTA = 200
const FALHA_CONEXAO = 'Falha de conexão. Recarregue antes de tentar de novo.'
const ORDENS: { k: Ordem; rotulo: string }[] = [
  { k: 'valor', rotulo: 'Valor' },
  { k: 'inicio', rotulo: 'Início' },
  { k: 'dias', rotulo: 'Dias na etapa' },
]
const COLUNAS = ['OS', 'Loja', 'Cliente', 'Equipe', 'Responsável', 'Início', 'Fim', 'Valor', 'Dias na etapa', 'Remarcações', 'Conferida', 'Observação']
const A_DIREITA = new Set(['Valor', 'Dias na etapa', 'Remarcações'])
const TD = 'whitespace-nowrap border-t border-[#142a47] px-2.5 py-2'
const SELO = 'ml-1.5 inline-block rounded-[3px] bg-[#f0b429] px-[5px] align-middle text-[10.5px] font-bold uppercase tracking-wide text-[#1a1300]'

/** "Jose · 03/12": primeiro nome do e-mail e o dia de São Paulo do instante gravado pelo banco. */
const quemQuando = (por: string, em: string) => `${nomeDeQuemAgendou(por, [])} · ${ddmm(diaSaoPaulo(em))}`

function Linha(p: {
  o: OsSpot
  pessoas: MapaResp
  conferencia: Conferencia | undefined
  nota: Nota | undefined
  onConferencia: (id: string, c: Conferencia | null) => void
  onNota: (id: string, n: Nota | null) => void
  onAbrir: () => void
}) {
  const { o } = p
  /** Estado pedido enquanto a gravação não volta; `null` = mostra o que está gravado. */
  const [pedido, setPedido] = useState<boolean | null>(null)
  const [erroConf, setErroConf] = useState('')
  const [rascunho, setRascunho] = useState(p.nota?.texto ?? '')
  const [erroNota, setErroNota] = useState('')
  const marcada = pedido ?? Boolean(p.conferencia)

  // A chamada da action pode rejeitar no navegador (rede caiu, deploy com a página aberta): a tela volta ao que está
  // gravado e avisa, como o `useAcao` de `ciclo/cobrancas/_cobrancas.tsx`.
  async function alternar(marcar: boolean) {
    setErroConf('')
    setPedido(marcar)
    try {
      if (marcar) {
        const r = await conferirAction(o.id)
        if ('error' in r) setErroConf(r.error)
        else p.onConferencia(o.id, r.conferencia)
      } else {
        const r = await desconferirAction(o.id)
        if ('error' in r) setErroConf(r.error)
        else p.onConferencia(o.id, null)
      }
    } catch {
      setErroConf(FALHA_CONEXAO)
    } finally {
      setPedido(null)
    }
  }

  async function salvarNota() {
    if (rascunho.trim() === (p.nota?.texto ?? '')) return
    setErroNota('')
    try {
      const r = await salvarNotaAction(o.id, rascunho)
      if ('error' in r) {
        setErroNota(r.error)
        return
      }
      p.onNota(o.id, r.nota)
      setRascunho(r.nota?.texto ?? '')
    } catch {
      setErroNota(FALHA_CONEXAO)
    }
  }

  return (
    <tr className={marcada ? 'bg-[#35c98a14]' : undefined}>
      <td className={TD}>
        <button
          type="button"
          onClick={p.onAbrir}
          className="max-w-[170px] truncate align-bottom font-mono text-[13px] text-[#bcd0f0] underline decoration-[#4f6789] underline-offset-[3px]"
        >
          {o.os}
        </button>
      </td>
      <td className={`${TD} min-w-[130px] whitespace-normal text-[#e8eef7]`}>{o.loja}</td>
      <td className={TD}>{o.cliente}</td>
      <td className={TD}><EquipeOs os={o} /></td>
      <td className={TD}>{o.pcm ? <Responsavel chave={o.pcm} mapa={p.pessoas} /> : '—'}</td>
      <td className={TD}>{ddmm(o.inicio)}</td>
      <td className={TD}>{ddmm(o.fim)}</td>
      <td className={`${TD} text-right text-[#e8eef7]`}>{o.valor ? moeda(o.valor) : 'sem valor'}</td>
      <td className={`${TD} text-right`}>{o.diasNaEtapa ?? '—'}</td>
      <td className={`${TD} text-right`}>{o.remarcacoes}</td>
      <td className={`${TD} text-center`}>
        <label className="grid cursor-pointer justify-items-center gap-0.5">
          <input
            type="checkbox"
            aria-label={`Conferida: OS ${o.os}`}
            checked={marcada}
            disabled={pedido !== null}
            onChange={(e) => alternar(e.target.checked)}
            className="h-[18px] w-[18px] cursor-pointer accent-[#35c98a]"
          />
          <span className="min-h-[15px] text-[11.5px] text-[#9af0c8]">
            {p.conferencia && pedido === null ? quemQuando(p.conferencia.por, p.conferencia.em) : ''}
          </span>
        </label>
        {erroConf ? <p role="alert" className="mt-1 max-w-[200px] whitespace-normal text-xs text-[#ff8a5c]">{erroConf}</p> : null}
      </td>
      <td className={TD}>
        <input
          type="text"
          aria-label={`Observação da OS ${o.os}`}
          placeholder="observação"
          maxLength={MAX_NOTA}
          value={rascunho}
          onChange={(e) => setRascunho(e.target.value)}
          onBlur={salvarNota}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          className="min-h-8 w-[220px] rounded-md border border-[#1e3a5f] bg-[#0a1628] px-2 py-1 text-[13px] text-[#e8eef7] outline-none focus:border-[#f05a28]"
        />
        {p.nota ? <p className="mt-0.5 text-[11.5px] text-[#94a3b8]">por {quemQuando(p.nota.por, p.nota.em)}</p> : null}
        {erroNota ? <p role="alert" className="mt-1 max-w-[220px] whitespace-normal text-xs text-[#ff8a5c]">{erroNota}</p> : null}
      </td>
    </tr>
  )
}

export default function TelaBatimento(p: {
  oss: OsSpot[]
  pessoas: MapaResp
  hoje: string
  filtrosIniciais: Filtros
  conferencias: Record<string, Conferencia>
  notas: Record<string, Nota>
}) {
  const f = useFiltros(p.oss, p.filtrosIniciais, p.hoje)
  const [conferencias, setConferencias] = useState(p.conferencias)
  const [notas, setNotas] = useState(p.notas)
  const [ordem, setOrdem] = useState<Ordem>('valor')
  const [soNaoConferidas, setSoNaoConferidas] = useState(false)
  const [aberta, setAberta] = useState<string | null>(null)
  const b = montarBatimento({ oss: f.filtradas, conferencias, ordem, soNaoConferidas })
  const pct = b.total ? (b.conferidas / b.total) * 100 : 0

  const onConferencia = (id: string, c: Conferencia | null) =>
    setConferencias((atual) => {
      const novo = { ...atual }
      if (c) novo[id] = c
      else delete novo[id]
      return novo
    })
  const onNota = (id: string, n: Nota | null) =>
    setNotas((atual) => {
      const novo = { ...atual }
      if (n) novo[id] = n
      else delete novo[id]
      return novo
    })

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6">
      <header>
        <h1 className="text-xl font-semibold text-[#e8eef7]">
          Batimento de obras<span className={SELO}>em teste</span>
        </h1>
        <p className="mt-0.5 text-xs text-[#94a3b8]">Ir batendo obra a obra: início, fim, valor e quem conferiu.</p>
        <p className="mt-1 text-[13.5px] text-[#e8c77a]">em teste: se não ajudar, a tela sai.</p>
      </header>

      <BarraFiltros filtros={f.filtros} mudar={f.mudar} contagens={f.contagens} opcoes={f.opcoes} pessoas={p.pessoas} hoje={p.hoje} />

      <div className="grid grid-cols-1 items-center gap-x-5 gap-y-2.5 rounded-xl border border-[#1e3a5f] bg-[#0d2050] px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="text-sm text-[#c3cfdf]">
          <p>
            <b className="mr-1 text-[22px] text-[#9af0c8]">{b.conferidas}</b> de {b.total} conferidas esta semana
          </p>
          <div aria-hidden="true" className="mt-1.5 h-2 max-w-[520px] overflow-hidden rounded-full bg-[#142a47]">
            <i className="block h-full bg-[#35c98a] transition-[width]" style={{ width: `${pct.toFixed(1)}%` }} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-[#94a3b8] md:justify-end">
          <span>Ordenar por</span>
          <div role="group" aria-label="Ordenar por" className="inline-flex flex-wrap gap-0.5 rounded-[9px] border border-[#1e3a5f] bg-[#0a1628] p-[3px]">
            {ORDENS.map((o) => (
              <button
                key={o.k}
                type="button"
                aria-pressed={ordem === o.k}
                onClick={() => setOrdem(o.k)}
                className={`min-h-[34px] rounded-md px-3 py-1.5 text-sm ${ordem === o.k ? 'bg-[#1a3563] text-[#e8eef7]' : 'text-[#94a3b8]'}`}
              >
                {o.rotulo}
              </button>
            ))}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={soNaoConferidas}
            onClick={() => setSoNaoConferidas(!soNaoConferidas)}
            className="inline-flex min-h-[38px] items-center gap-2.5 rounded-full border border-[#1e3a5f] bg-[#0a1628] py-1 pl-1.5 pr-3.5 text-sm text-[#e8eef7]"
          >
            <i aria-hidden="true" className={`relative h-5 w-[34px] flex-none rounded-full ${soNaoConferidas ? 'bg-[#35c98a]' : 'bg-[#2a3f5e]'}`}>
              <i className={`absolute top-0.5 h-4 w-4 rounded-full bg-[#cfd9e6] transition-[left] ${soNaoConferidas ? 'left-4' : 'left-0.5'}`} />
            </i>
            Só não conferidas
          </button>
        </div>
      </div>

      {b.grupos.length ? (
        <div className="grid gap-2.5">
          <div aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)_70px_minmax(120px,auto)_24px] gap-3 px-4 text-[13px] text-[#94a3b8]">
            <span>Etapa</span>
            <span className="text-right">Qtd</span>
            <span className="text-right">Valor</span>
            <span />
          </div>
          {b.grupos.map((g) => (
            <details key={g.etapa} open={g.etapa === 'andamento'} className="group overflow-hidden rounded-xl border border-[#1e3a5f] bg-[#0d2050]">
              <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_70px_minmax(120px,auto)_24px] items-center gap-3 px-4 py-3.5 hover:bg-white/[.025] [&::-webkit-details-marker]:hidden">
                <h2 className="text-base font-semibold text-[#e8eef7]">
                  {g.nome}
                  <small className="ml-1.5 text-[13px] font-medium text-[#9af0c8]">
                    {g.conferidas} de {g.quantidade} conferidas
                  </small>
                </h2>
                <span className="text-right tabular-nums text-[#c3cfdf]">{g.quantidade}</span>
                <span className="text-right font-bold tabular-nums text-[#e8eef7]">{moeda(g.valor)}</span>
                <span aria-hidden="true" className="text-center text-xl text-[#94a3b8] transition-transform group-open:rotate-90">›</span>
              </summary>
              <div className="border-t border-[#1e3a5f] px-3 pb-3.5 pt-2.5">
                {g.linhas.length ? (
                  <div className="max-h-[70vh] overflow-x-auto overscroll-contain rounded-lg border border-[#142a47]">
                    <table className="w-full min-w-[1180px] border-collapse text-sm text-[#c3cfdf]">
                      <thead>
                        <tr>
                          {COLUNAS.map((c) => (
                            <th
                              key={c}
                              className={`sticky top-0 z-[1] bg-[#0d2050] px-2.5 py-2 align-bottom text-[13px] font-medium text-[#94a3b8] ${A_DIREITA.has(c) ? 'text-right' : c === 'Conferida' ? 'text-center' : 'text-left'}`}
                            >
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {g.linhas.map((o) => (
                          <Linha
                            key={o.id}
                            o={o}
                            pessoas={p.pessoas}
                            conferencia={conferencias[o.id]}
                            nota={notas[o.id]}
                            onConferencia={onConferencia}
                            onNota={onNota}
                            onAbrir={() => setAberta(o.id)}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-[#94a3b8]">Todas as obras desta etapa já foram conferidas.</p>
                )}
              </div>
            </details>
          ))}
        </div>
      ) : (
        <p className="text-sm text-[#94a3b8]">Nenhuma obra bate com estes filtros.</p>
      )}

      <PainelOs os={p.oss.find((o) => o.id === aberta) ?? null} todas={p.oss} pessoas={p.pessoas} hoje={p.hoje} onFechar={() => setAberta(null)} />
    </div>
  )
}
