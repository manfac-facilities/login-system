/**
 * Bloco "Nota já emitida" da ficha do SPOT e as contas que o cabeçalho, o passo Faturado e a
 * Autorização compartilham. A nota nunca muda a etapa; aqui ela só informa.
 * Leitura que falha nunca vira zero: sem a soma, o selo sai só pela lista de notas.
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

/** Soma já faturada da OS; `null` quando o financeiro não pôde ser lido. */
export function somaDaFicha(f: FinanceiroSpot | undefined): number | null {
  if (!f || !f.ok) return null
  return f.resumo.foraDoSistema ? 0 : f.resumo.faturadoCentavos
}

type ObraNota = Pick<ObraRow, 'etapa' | 'valor' | 'aprovacao' | 'modalidade'> & { fat_nfse?: string | null }

export function entradaDaFicha(o: ObraNota): EntradaNota {
  return { etapa: o.etapa, valor: o.valor, fatNfse: o.fat_nfse ?? null, aprovacao: o.aprovacao }
}

/** Selo e "aprovação a confirmar" da OS. Só SPOT; OBRA fica como sempre foi. */
export function notaDaFicha(o: ObraNota, f: FinanceiroSpot | undefined): { selo: SeloNota | null; aConfirmar: boolean } {
  if ((o.modalidade ?? 'spot') !== 'spot') return { selo: null, aConfirmar: false }
  const e = entradaDaFicha(o)
  const soma = !precisaDaSoma(e) ? 0 : somaDaFicha(f)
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

export function NotaEmitida({ obra, financeiro }: { obra: ObraNota & { fat_nfse?: string | null }; financeiro?: FinanceiroSpot }) {
  const { selo } = notaDaFicha(obra, financeiro)
  if (!selo) return null
  const lista = selo.nfs.join(', ')
  const fat = financeiro && financeiro.ok && financeiro.fin.faturamento.ok ? { f: financeiro, notas: financeiro.fin.faturamento.dados } : null

  return (
    <section aria-label="Nota já emitida" className="rounded-lg border border-[#1e3a5f] bg-[#0d2050] p-3">
      <h2 className="text-sm font-semibold text-[#e8eef7]">Nota já emitida</h2>
      {!fat ? (
        <p className="mt-1 text-sm text-[#94a3b8]">NF {lista} · valores indisponíveis</p>
      ) : (
        <>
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
          <p className="mt-1 text-sm text-[#94a3b8]">
            Total {brl(fat.f.resumo.faturadoCentavos)}
            {fat.f.resumo.faturadoPct !== null ? ` · ${String(fat.f.resumo.faturadoPct).replace('.', ',')}% do valor` : ''}
            {fat.f.resumo.faltaCentavos !== null ? ` · falta ${brl(fat.f.resumo.faltaCentavos)}` : ''}
          </p>
        </>
      )}
    </section>
  )
}
