/**
 * Bloco "Nota já emitida" da ficha do SPOT e as contas que o cabeçalho, o passo Faturado e a
 * Autorização compartilham. A nota nunca muda a etapa; aqui ela só informa.
 * Leitura que falha nunca vira zero: sem a soma, o selo sai só pela lista de notas.
 *
 * A SOMA vem de `obras_ciclo_faturado_lote` (a page lê), a mesma porta da Base, da Programação e do
 * Ciclo (acesso ao Obras), e não de `obras_pode_ver_valores`: sem isso, quem não vê os valores via
 * "Faturada · NF" cheia numa OS em parte (spec §9). O `FinanceiroSpot` só dá as linhas por nota.
 */

import type { ObraRow } from '../../_lib/tipos'
import {
  aprovacaoAConfirmar,
  numerosDaNota,
  precisaDaSoma,
  seloDaNota,
  type EntradaNota,
  type SeloNota,
} from '../../_lib/nota-selo'
import { brl } from '../../ciclo/_lib/formato'
import { diaBr } from '../../obras/_lib/restricao-pedido'
import type { FinanceiroSpot } from './_financeiro/dados'

export type AjusteValorFicha = {
  valorAntes: number
  valorDepois: number
  ajustadoEm: string
  conferidoPor: string | null
  conferidoEm: string | null
}

/** "dd/mm" na data de São Paulo, de uma data ISO ou de um timestamp. */
export const ddmmSP = (v: string) => diaBr(v).slice(0, 5)

type ObraNota = Pick<ObraRow, 'etapa' | 'valor' | 'aprovacao' | 'modalidade'> & { fat_nfse?: string | null }

export function entradaDaFicha(o: ObraNota): EntradaNota {
  return { etapa: o.etapa, valor: o.valor, fatNfse: o.fat_nfse ?? null, aprovacao: o.aprovacao }
}

/**
 * Selo e "aprovação a confirmar" da OS. Só SPOT; OBRA fica como sempre foi.
 * `somaLote`: centavos do lote; `null` = a leitura falhou; ausente = não foi lida (também cai na lista).
 */
export function notaDaFicha(o: ObraNota, somaLote: number | null | undefined): { selo: SeloNota | null; aConfirmar: boolean } {
  if ((o.modalidade ?? 'spot') !== 'spot') return { selo: null, aConfirmar: false }
  const e = entradaDaFicha(o)
  const soma = !precisaDaSoma(e) ? 0 : (somaLote ?? null)
  return { selo: seloDaNota(e, soma), aConfirmar: aprovacaoAConfirmar(e, soma) }
}

/** Texto do cabeçalho depois do valor; `null` quando não há o que dizer. */
export function textoDoAjuste(obra: ObraNota, ajuste: AjusteValorFicha | null | 'erro' | undefined): string | null {
  if ((obra.modalidade ?? 'spot') !== 'spot' || ajuste === undefined || ajuste === null) return null
  if (ajuste === 'erro') {
    return numerosDaNota(obra.fat_nfse ?? null).length > 0 ? '· não foi possível ler o ajuste de valor' : null
  }
  const base = `· valor ajustado pela nota em ${ddmmSP(ajuste.ajustadoEm)}`
  if (ajuste.conferidoPor) {
    return `${base} · conferido por ${ajuste.conferidoPor}${ajuste.conferidoEm ? ` em ${ddmmSP(ajuste.conferidoEm)}` : ''}`
  }
  return `${base} · a conferir`
}

const sem0 = (n: string) => n.replace(/^0+(?=\d)/, '')

/** "Total R$ … · 81,9% do valor · falta R$ …" a partir da soma do lote (mesma conta de `resumoSpot`). */
function textoDoTotal(soma: number, valor: number | null): string {
  const alvo = valor != null && valor > 0 ? Math.round(valor * 100) : null
  if (alvo === null) return `Total ${brl(soma)}`
  const pct = Math.round((soma / alvo) * 1000) / 10
  return `Total ${brl(soma)} · ${String(pct).replace('.', ',')}% do valor · falta ${brl(Math.max(0, alvo - soma))}`
}

export function NotaEmitida({
  obra,
  financeiro,
  somaLote,
}: {
  obra: ObraNota & { fat_nfse?: string | null }
  financeiro?: FinanceiroSpot
  somaLote?: number | null
}) {
  const { selo } = notaDaFicha(obra, somaLote)
  if (!selo) return null
  const lista = selo.nfs.join(', ')
  // As linhas por nota continuam atrás de `obras_pode_ver_valores`; o total e a falta, não.
  const fat = financeiro && financeiro.ok && financeiro.fin.faturamento.ok ? { f: financeiro, notas: financeiro.fin.faturamento.dados } : null
  const soma = selo.somaLida ? (somaLote ?? null) : null

  return (
    <section aria-label="Nota já emitida" className="rounded-lg border border-[#1e3a5f] bg-[#0d2050] p-3">
      <h2 className="text-sm font-semibold text-[#e8eef7]">Nota já emitida</h2>
      {fat ? (
        <ul className="mt-1 flex flex-col gap-0.5 text-sm text-[#e8eef7]">
          {fat.notas
            .filter((n) => n.contaNaReceita)
            .map((n) => (
              <li key={n.chave}>
                NFS-e {n.numero ? sem0(n.numero) : 'sem número'} · {n.emitidaEm ? ddmmSP(n.emitidaEm) : '—'} ·{' '}
                {brl(n.parcelaCentavos ?? n.totalCentavos ?? 0)}
              </li>
            ))}
          {fat.f.externas.map((n, i) => (
            <li key={`ext-${i}-${n.nfse}`}>
              NFS-e {sem0(n.nfse)} · {ddmmSP(n.emitidaEm)} · {brl(n.valorCentavos)}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-1 text-sm text-[#94a3b8]">
        {fat ? '' : `NF ${lista} · `}
        {soma === null ? (fat ? 'soma indisponível' : 'valores indisponíveis') : textoDoTotal(soma, obra.valor)}
      </p>
    </section>
  )
}
