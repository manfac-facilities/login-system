/**
 * Leitura das marcações do Batimento (spec §9 e §10), com o cliente da sessão (RLS `obras_has_access()`). Nunca lança:
 * `{ data }` ou `{ error }`, e erro em qualquer das duas tabelas derruba a leitura (a tela mostra o texto fixo, nunca
 * "0 conferidas"). Não é `'use server'` e não grava.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { lerTodasAsLinhas } from '../../_lib/ler-paginas'
import type { Conferencia, Nota } from './batimento'

type LinhaConferencia = { obra_id: string; conferido_por: string; conferido_em: string }
type LinhaNota = { obra_id: string; texto: string; escrito_por: string; escrito_em: string }

/** Conferências da semana pedida (segunda-feira de São Paulo) e todas as observações (são da obra, não da semana). */
export async function lerMarcacoesBatimento(
  sb: SupabaseClient,
  semana: string,
): Promise<{ data: { conferencias: Record<string, Conferencia>; notas: Record<string, Nota> } } | { error: string }> {
  const [conferencias, notas] = await Promise.all([
    lerTodasAsLinhas<LinhaConferencia>((de, ate, estavel) => {
      const q = sb.from('obras_batimento_conferencia').select('obra_id, conferido_por, conferido_em').eq('semana', semana)
      return (estavel ? q.order('obra_id') : q).range(de, ate) as never
    }),
    lerTodasAsLinhas<LinhaNota>((de, ate, estavel) => {
      const q = sb.from('obras_batimento_nota').select('obra_id, texto, escrito_por, escrito_em')
      return (estavel ? q.order('obra_id') : q).range(de, ate) as never
    }),
  ])
  if (conferencias.error || !conferencias.data) {
    return { error: `Falha ao ler as conferências: ${conferencias.error?.message ?? 'sem dados'}` }
  }
  if (notas.error || !notas.data) return { error: `Falha ao ler as observações: ${notas.error?.message ?? 'sem dados'}` }

  const porObra: Record<string, Conferencia> = {}
  for (const c of conferencias.data) porObra[c.obra_id] = { por: c.conferido_por, em: c.conferido_em }
  const notasPorObra: Record<string, Nota> = {}
  for (const n of notas.data) notasPorObra[n.obra_id] = { texto: n.texto, por: n.escrito_por, em: n.escrito_em }
  return { data: { conferencias: porObra, notas: notasPorObra } }
}
