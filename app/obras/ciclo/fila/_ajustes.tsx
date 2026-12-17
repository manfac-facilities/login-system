'use client'

/**
 * Seção "Valor ajustado pela nota — conferir": OS cujo valor subiu para o faturado porque a nota
 * veio maior. O botão só marca a conferência; quem valida o valor é o banco.
 * Cada linha mostra a situação de HOJE da OS (spec §5.2 f): se a nota foi cancelada depois do
 * ajuste, a OS sai de Faturado e o valor não volta sozinho; o aviso diz isso antes do "Conferido".
 */
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { numerosDaNota } from '../../_lib/nota-selo'
import { nomeEtapa, type Etapa } from '../../_lib/tipos'
import { diaBr } from '../../obras/_lib/restricao-pedido'
import { brl } from '../_lib/formato'
import type { AjusteValor } from '../_lib/leitura'
import { conferirValorPelaNotaAction } from './_actions'

const reais = (v: number) => brl(Math.round(v * 100))

/** O que mudou na OS desde o ajuste. Sem a situação de hoje, avisa em vez de calar. */
function avisosDoAjuste(a: AjusteValor): string[] {
  if (a.etapa === null) return ['não foi possível ler a situação de hoje da OS']
  const avisos: string[] = []
  if (a.etapa !== 'faturado') avisos.push('a OS não está mais em Faturado')
  if (a.valorHoje === null || Math.round(a.valorHoje * 100) !== Math.round(a.valorDepois * 100)) {
    avisos.push(`o valor de hoje (${a.valorHoje === null ? 'sem valor' : reais(a.valorHoje)}) não é o do ajuste`)
  }
  return avisos
}

export default function AjustesValor({ ajustes }: { ajustes: AjusteValor[] | { erro: string } }) {
  if (!Array.isArray(ajustes)) {
    return (
      <p role="alert" className="rounded-lg border border-[#1e3a5f] bg-[#0d2050] p-3 text-sm text-[#f5a524]">
        Não foi possível ler os ajustes de valor.
      </p>
    )
  }
  if (ajustes.length === 0) return null
  return (
    <section className="rounded-lg border border-[#f4b73f] bg-[#0d2050] p-3">
      <h2 className="text-sm font-semibold text-[#f4b73f]">Valor ajustado pela nota — conferir</h2>
      <ul className="mt-2 flex flex-col gap-2">
        {ajustes.map((a) => (
          <Linha key={a.id} a={a} />
        ))}
      </ul>
    </section>
  )
}

function Linha({ a }: { a: AjusteValor }) {
  const router = useRouter()
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const nf = numerosDaNota(a.nfse).join(', ') || a.nfse
  const avisos = avisosDoAjuste(a)

  async function conferir() {
    setEnviando(true)
    setErro(null)
    try {
      const r = await conferirValorPelaNotaAction(a.id)
      // Só relê quando deu certo: a releitura tira a linha e levaria junto a mensagem de erro
      // (ex.: "Este ajuste já foi conferido por X em …").
      if (r.ok) router.refresh()
      else setErro(r.erro)
    } catch {
      setErro('Não deu para conferir. Recarregue a página.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#e8eef7]">
      <Link href={`/obras/obra/${a.obraId}`} className="font-mono text-xs underline">
        {a.os ?? '—'}
      </Link>
      <span>{a.loja ?? '—'}</span>
      <span>
        {reais(a.valorAntes)} → {reais(a.valorDepois)} pela NF {nf}
      </span>
      <span className="text-xs text-[#94a3b8]">{diaBr(a.ajustadoEm).slice(0, 5)}</span>
      {a.etapa !== null ? <span className="text-xs text-[#94a3b8]">hoje: {nomeEtapa(a.etapa as Etapa)}</span> : null}
      <button
        type="button"
        disabled={enviando}
        onClick={conferir}
        className="ml-auto min-h-11 rounded-md border border-[#1e3a5f] px-3 text-xs text-[#e8eef7] hover:border-[#f05a28] disabled:opacity-50"
      >
        Conferido
      </button>
      {avisos.length > 0 ? (
        <p className="basis-full text-xs font-semibold text-[#ff4d6d]">Atenção: {avisos.join(' · ')}</p>
      ) : null}
      {erro ? <p role="alert" className="basis-full text-xs text-[#f5a524]">{erro}</p> : null}
    </li>
  )
}
