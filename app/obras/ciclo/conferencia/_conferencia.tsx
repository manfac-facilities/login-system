'use client'

/**
 * Conferência com o cliente: dois passos. "Ler" grava a conferência e mostra o que vai mudar;
 * "Aplicar N atualizações" é que escreve nas OS. Divergência não muda nada: abre a OS ou ignora com motivo.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { EstadoVazio } from '../../_ui/primitivos'
import type { ClienteConferencia } from '../_lib/tipos'
import { aplicarConferenciaAction, ignorarItemAction, linkDoArquivoAction } from './_actions'

export type CartaoCliente = { cliente: ClienteConferencia; criadoEm: string | null; dias: number | null; vencida: boolean }
export type ConferenciaLinha = {
  id: string
  cliente: ClienteConferencia
  nomeArquivo: string
  enviadoPor: string
  criadoEm: string
  lidas: number
  cruzadas: number
  situacao: 'lida' | 'aplicada'
  paraAplicar: number
  aplicadas: number
  puladas: number
  divPendentes: number
  divIgnoradas: number
  semNumeroDeOs: number | null
}
export type ItemLinha = {
  id: string
  conferenciaId: string
  obraId: string | null
  os: string
  tipo: 'atualiza' | 'divergencia'
  texto: string
  resultado: 'pendente' | 'aplicado' | 'pulado' | 'ignorado'
  motivo: string | null
}

const SUGESTAO: Record<ClienteConferencia, string> = {
  DPSP: 'Relatório de Interações do desk · sugestão: toda semana',
  D1000: 'Consolidado financeiro da Profarma · sugestão: todo mês',
}
const NOME_RESULTADO = { aplicado: 'Aplicado', pulado: 'Pulado', ignorado: 'Ignorado' } as const

const botao =
  'min-h-11 rounded-lg border border-[#1e3a5f] px-3 text-sm font-medium text-[#e8eef7] transition-colors hover:border-[#f05a28] disabled:opacity-50'
const quando = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })

function Cartao({ c }: { c: CartaoCliente }) {
  const router = useRouter()
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [lendo, setLendo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [resumo, setResumo] = useState<string | null>(null)

  async function ler() {
    if (!arquivo) return
    setLendo(true)
    setErro(null)
    setResumo(null)
    try {
      const fd = new FormData()
      fd.set('cliente', c.cliente)
      fd.set('arquivo', arquivo)
      const r = await fetch('/api/obras/ciclo/conferencia', { method: 'POST', body: fd })
      const j = (await r.json().catch(() => ({}))) as {
        error?: string
        lidas?: number
        cruzadas?: number
        atualizacoes?: number
        divergencias?: number
        ignoradasAntes?: number
        semNumeroDeOs?: number
      }
      if (!r.ok) {
        setErro(j.error ?? 'Não foi possível ler o arquivo.')
        return
      }
      setResumo(
        `${j.lidas} linhas lidas, ${j.cruzadas} OS cruzadas: ${j.atualizacoes} atualizações e ${j.divergencias} divergências${j.ignoradasAntes ? ` (${j.ignoradasAntes} já ignoradas antes, não voltam)` : ''}.${j.semNumeroDeOs !== undefined ? ` Linhas sem número de OS: ${j.semNumeroDeOs}.` : ''}`,
      )
      setArquivo(null)
      router.refresh()
    } catch {
      setErro('Falha de conexão. Tente de novo.')
    } finally {
      setLendo(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-[#1e3a5f] bg-[#0d2050] p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-[#e8eef7]">{c.cliente}</h2>
        {c.vencida ? (
          <span className="rounded-full bg-[#f05a28]/20 px-2 py-0.5 text-[11px] font-semibold text-[#f05a28]">
            {c.dias === null ? 'Nunca conferida' : `Vencida: ${c.dias} dias`}
          </span>
        ) : null}
      </div>
      <p className="text-xs text-[#94a3b8]">{SUGESTAO[c.cliente]}</p>
      <p className="text-xs text-[#94a3b8]">
        Última conferência: {c.criadoEm ? `${quando(c.criadoEm)} (${c.dias} dias)` : 'nenhuma ainda'}
      </p>
      {c.cliente === 'D1000' ? (
        <p className="text-xs text-[#94a3b8]">
          Pedimos à D1000 o número da OS na liberação; quando vier, a nota liga sozinha.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="file"
          accept=".xlsx"
          aria-label={`Arquivo da ${c.cliente}`}
          onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
          className="min-w-0 flex-1 text-xs text-[#94a3b8]"
        />
        <button type="button" className={botao} disabled={!arquivo || lendo} onClick={ler}>
          {lendo ? 'Lendo…' : 'Ler'}
        </button>
      </div>
      {erro ? <p role="alert" className="text-xs text-[#f87171]">{erro}</p> : null}
      {resumo ? <p className="text-xs text-[#94a3b8]">{resumo}</p> : null}
    </div>
  )
}

function Divergencia({ i }: { i: ItemLinha }) {
  const router = useRouter()
  const [aberto, setAberto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function ignorar() {
    setSalvando(true)
    setErro(null)
    const r = await ignorarItemAction(i.id, motivo)
    setSalvando(false)
    if ('error' in r) return setErro(r.error)
    router.refresh()
  }

  return (
    <li className="flex flex-col gap-1.5 border-t border-[#1e3a5f] px-3 py-2 text-sm text-[#e8eef7] first:border-t-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <b>{i.os}</b> · {i.texto}
        </span>
        {i.resultado === 'pendente' ? (
          <span className="flex gap-2">
            {i.obraId ? (
              <Link href={`/obras/obra/${i.obraId}`} className="rounded-md border border-[#1e3a5f] px-2 py-1 text-xs hover:border-[#f05a28]">
                Abrir OS
              </Link>
            ) : null}
            <button type="button" onClick={() => setAberto((v) => !v)} className="rounded-md border border-[#1e3a5f] px-2 py-1 text-xs hover:border-[#f05a28]">
              Ignorar
            </button>
          </span>
        ) : (
          <span className="text-xs text-[#94a3b8]">
            {NOME_RESULTADO[i.resultado as keyof typeof NOME_RESULTADO]}
            {i.motivo ? `: ${i.motivo}` : ''}
          </span>
        )}
      </div>
      {aberto && i.resultado === 'pendente' ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Motivo (obrigatório)"
            aria-label={`Motivo para ignorar a OS ${i.os}`}
            className="min-w-0 flex-1 rounded border border-[#1e3a5f] bg-[#0a1628] px-2 py-1.5 text-[#e8eef7]"
          />
          <button type="button" className={botao} disabled={salvando || !motivo.trim()} onClick={ignorar}>
            Confirmar
          </button>
        </div>
      ) : null}
      {erro ? <p role="alert" className="text-xs text-[#f87171]">{erro}</p> : null}
    </li>
  )
}

function Resultado({ conf, itens }: { conf: ConferenciaLinha; itens: ItemLinha[] }) {
  const router = useRouter()
  const [aplicando, setAplicando] = useState(false)
  const [msg, setMsg] = useState<{ erro: boolean; texto: string } | null>(null)
  const atualiza = itens.filter((i) => i.tipo === 'atualiza')
  const diverge = itens.filter((i) => i.tipo === 'divergencia')

  async function aplicar() {
    setAplicando(true)
    setMsg(null)
    const r = await aplicarConferenciaAction(conf.id)
    setAplicando(false)
    if ('error' in r) return setMsg({ erro: true, texto: r.error })
    setMsg({ erro: false, texto: `${r.aplicados} aplicadas, ${r.pulados} puladas.` })
    router.refresh()
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold text-[#e8eef7]">
        {conf.cliente} · {conf.nomeArquivo}{' '}
        <span className="text-xs font-normal text-[#94a3b8]">
          lido em {quando(conf.criadoEm)} · {conf.situacao === 'aplicada' ? 'aplicada' : 'ainda não aplicada'}
        </span>
      </h2>
      {conf.semNumeroDeOs !== null ? (
        <p className="text-xs text-[#94a3b8]">Linhas sem número de OS: {conf.semNumeroDeOs}</p>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-[#1e3a5f]">
        <h3 className="bg-[#0d2050] px-3 py-2 text-sm font-semibold text-[#e8eef7]">Vai atualizar ({atualiza.length})</h3>
        {atualiza.length === 0 ? (
          <p className="px-3 py-2 text-sm text-[#94a3b8]">Nada a atualizar.</p>
        ) : (
          <ul>
            {atualiza.map((i) => (
              <li key={i.id} className="flex flex-wrap justify-between gap-2 border-t border-[#1e3a5f] px-3 py-2 text-sm text-[#e8eef7] first:border-t-0">
                <span>
                  <b>{i.os}</b> · {i.texto}
                </span>
                {i.resultado !== 'pendente' ? (
                  <span className="text-xs text-[#94a3b8]">
                    {NOME_RESULTADO[i.resultado]}
                    {i.motivo ? `: ${i.motivo}` : ''}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      {conf.situacao === 'lida' && atualiza.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={botao + ' bg-[#f05a28] hover:bg-[#f05a28]/90'} disabled={aplicando} onClick={aplicar}>
            {aplicando ? 'Aplicando…' : `Aplicar ${atualiza.length} atualizações`}
          </button>
          {msg ? (
            <span role={msg.erro ? 'alert' : 'status'} className={'text-sm ' + (msg.erro ? 'text-[#f87171]' : 'text-[#94a3b8]')}>
              {msg.texto}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-[#1e3a5f]">
        <h3 className="bg-[#0d2050] px-3 py-2 text-sm font-semibold text-[#e8eef7]">Divergências ({diverge.length})</h3>
        {diverge.length === 0 ? (
          <p className="px-3 py-2 text-sm text-[#94a3b8]">Nenhuma divergência.</p>
        ) : (
          <ul>
            {diverge.map((i) => (
              <Divergencia key={i.id} i={i} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function LinkArquivo({ id, nome }: { id: string; nome: string }) {
  const [erro, setErro] = useState<string | null>(null)
  async function abrir() {
    setErro(null)
    const r = await linkDoArquivoAction(id)
    if ('error' in r) return setErro(r.error)
    window.location.assign(r.url)
  }
  return (
    <span>
      <button type="button" onClick={abrir} className="text-left text-[#f05a28] hover:underline">
        {nome}
      </button>
      {erro ? <span role="alert" className="ml-2 text-xs text-[#f87171]">{erro}</span> : null}
    </span>
  )
}

export default function Conferencia({
  cartoes,
  historico,
  itens,
}: {
  cartoes: CartaoCliente[]
  historico: ConferenciaLinha[]
  itens: ItemLinha[]
}) {
  const maisRecentes = (['DPSP', 'D1000'] as const)
    .map((c) => historico.find((h) => h.cliente === c))
    .filter((x): x is ConferenciaLinha => !!x)

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-[#e8eef7]">Conferência com o cliente</h1>
        <p className="mt-0.5 text-xs text-[#94a3b8]">
          Sobe o relatório do cliente e o hub se atualiza. O que não bate vira divergência para olhar. Dois passos: Ler
          mostra o que vai mudar; Aplicar é que altera as OS.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {cartoes.map((c) => (
          <Cartao key={c.cliente} c={c} />
        ))}
      </div>

      {maisRecentes.map((conf) => (
        <Resultado key={conf.id} conf={conf} itens={itens.filter((i) => i.conferenciaId === conf.id)} />
      ))}

      <h2 className="text-base font-semibold text-[#e8eef7]">Histórico das conferências</h2>
      {historico.length === 0 ? (
        <EstadoVazio>Nenhuma conferência ainda.</EstadoVazio>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#1e3a5f]">
          <table className="w-full text-sm text-[#e8eef7]">
            <thead className="bg-[#0d2050] text-left text-[11px] uppercase text-[#94a3b8]">
              <tr>
                <th className="px-3 py-2">Data</th>
                <th className="px-3 py-2">Cliente</th>
                <th className="px-3 py-2">Quem subiu</th>
                <th className="px-3 py-2">Arquivo</th>
                <th className="px-3 py-2">O que mudou</th>
              </tr>
            </thead>
            <tbody>
              {historico.map((h) => (
                <tr key={h.id} className="border-t border-[#1e3a5f]">
                  <td className="px-3 py-2">{quando(h.criadoEm)}</td>
                  <td className="px-3 py-2">{h.cliente}</td>
                  <td className="px-3 py-2">{h.enviadoPor}</td>
                  <td className="px-3 py-2">
                    <LinkArquivo id={h.id} nome={h.nomeArquivo} />
                  </td>
                  <td className="px-3 py-2">
                    <div>
                      {h.lidas} linhas lidas, {h.cruzadas} OS cruzadas
                    </div>
                    <div>
                      {h.situacao === 'aplicada'
                        ? `${h.aplicadas} aplicadas, ${h.puladas} puladas`
                        : `${h.paraAplicar} para aplicar`}
                    </div>
                    <div>
                      Divergências: {h.divPendentes} pendentes, {h.divIgnoradas} ignoradas
                    </div>
                    {h.semNumeroDeOs !== null ? <div>Linhas sem número de OS: {h.semNumeroDeOs}</div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
