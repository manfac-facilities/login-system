'use server'

/**
 * Ações do Batimento de obras (spec §8 e §10). Toda ação autentica e confere o acesso ao Obras (como `autorizar(false)`
 * de `app/obras/ciclo/cobrancas/_actions.ts`) e valida a entrada ANTES de tocar no banco. Gravam só em
 * `obras_batimento_conferencia` e `obras_batimento_nota`, com o cliente da sessão (a RLS vale; nunca service role).
 * Autor e hora vêm do gatilho do banco (e-mail do JWT e `now()`) e a semana é calculada aqui, com a data de São Paulo:
 * o navegador nunca escolhe semana, autor nem hora. Nunca lançam: devolvem `{ error }`. Sem `revalidatePath`: a tela
 * atualiza o próprio estado. Arquivo 'use server' só exporta função async: os tipos ficam inline.
 */
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { hojeSaoPaulo } from '../ciclo/_lib/hoje'
import { segundaDaSemana } from '../programacao/_lib/semana'

type Sb = Awaited<ReturnType<typeof createClient>>

const FALHA = 'Não deu para gravar. Recarregue a página e confira antes de tentar de novo.'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_NOTA = 200

const idValido = (id: unknown): id is string => typeof id === 'string' && UUID.test(id)

async function autorizar(): Promise<{ erro: string } | { supabase: Sb }> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user?.email) return { erro: 'Sessão expirada. Entre de novo.' }
    if ((await hasSystemAccess(supabase, user.email, 'obras')) !== true) return { erro: 'Sem acesso ao Gestão de Obras.' }
    return { supabase }
  } catch {
    return { erro: 'Não deu para confirmar o seu acesso. Tente de novo.' }
  }
}

/** Segunda-feira (São Paulo) da semana atual: domingo 23h30 BRT ainda é a semana que começou na segunda anterior. */
const semanaAtual = () => segundaDaSemana(hojeSaoPaulo())

export async function conferirAction(obraId: string): Promise<{ ok: true; conferencia: { por: string; em: string } } | { error: string }> {
  const a = await autorizar()
  if ('erro' in a) return { error: a.erro }
  if (!idValido(obraId)) return { error: 'OS inválida.' }
  try {
    const semana = semanaAtual()
    const { data, error } = await a.supabase
      .from('obras_batimento_conferencia')
      .insert({ obra_id: obraId, semana })
      .select('conferido_por, conferido_em')
      .single()
    if (!error && data) return { ok: true, conferencia: { por: data.conferido_por, em: data.conferido_em } }
    if (error?.code !== '23505') return { error: FALHA }

    // Chave (obra, semana) já existe: outra pessoa conferiu antes. Vale a conferência dela, não é erro.
    const existente = await a.supabase
      .from('obras_batimento_conferencia')
      .select('conferido_por, conferido_em')
      .eq('obra_id', obraId)
      .eq('semana', semana)
      .maybeSingle()
    // Sumiu entre o insert e a releitura (alguém desconferiu) ou não deu para ler: a tela volta a "não conferida".
    if (existente.error || !existente.data) return { error: FALHA }
    return { ok: true, conferencia: { por: existente.data.conferido_por, em: existente.data.conferido_em } }
  } catch {
    return { error: FALHA }
  }
}

export async function desconferirAction(obraId: string): Promise<{ ok: true } | { error: string }> {
  const a = await autorizar()
  if ('erro' in a) return { error: a.erro }
  if (!idValido(obraId)) return { error: 'OS inválida.' }
  try {
    // 0 linhas apagadas também é ok: o estado final pedido é "não conferida nesta semana".
    const { error } = await a.supabase.from('obras_batimento_conferencia').delete().eq('obra_id', obraId).eq('semana', semanaAtual())
    return error ? { error: FALHA } : { ok: true }
  } catch {
    return { error: FALHA }
  }
}

export async function salvarNotaAction(
  obraId: string,
  texto: string,
): Promise<{ ok: true; nota: { texto: string; por: string; em: string } | null } | { error: string }> {
  const a = await autorizar()
  if ('erro' in a) return { error: a.erro }
  if (!idValido(obraId)) return { error: 'OS inválida.' }
  if (typeof texto !== 'string') return { error: 'Observação inválida.' }
  const t = texto.trim()
  // Contado por ponto de código, como o `char_length` do banco (emoji = 1).
  if (Array.from(t).length > MAX_NOTA) return { error: `A observação passa de ${MAX_NOTA} caracteres.` }
  try {
    if (!t) {
      const { error } = await a.supabase.from('obras_batimento_nota').delete().eq('obra_id', obraId)
      return error ? { error: FALHA } : { ok: true, nota: null }
    }
    const { data, error } = await a.supabase
      .from('obras_batimento_nota')
      .upsert({ obra_id: obraId, texto: t }, { onConflict: 'obra_id' })
      .select('texto, escrito_por, escrito_em')
      .single()
    if (error || !data) return { error: FALHA }
    return { ok: true, nota: { texto: data.texto, por: data.escrito_por, em: data.escrito_em } }
  } catch {
    return { error: FALHA }
  }
}
