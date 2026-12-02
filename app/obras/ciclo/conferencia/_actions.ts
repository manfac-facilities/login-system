'use server'

/**
 * Ações da conferência com o cliente. Todas checam o acesso ao Obras antes de qualquer
 * escrita; as RPCs rodam com o cliente do usuário (o JWT vira o `quem` do histórico).
 * Arquivo 'use server' só exporta função async: os tipos de retorno ficam inline.
 */
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hasSystemAccess } from '@/lib/auth/systemAccess'

const semPrefixo = (m: string) => m.replace(/^OBRAS_CICLO:\s*/, '')

async function usuarioComAcesso(): Promise<{ erro: string } | { supabase: Awaited<ReturnType<typeof createClient>> }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) return { erro: 'Sessão expirada. Entre de novo.' }
  if ((await hasSystemAccess(supabase, user.email, 'obras')) !== true) {
    return { erro: 'Sem acesso ao Gestão de Obras.' }
  }
  return { supabase }
}

export async function aplicarConferenciaAction(
  id: string,
): Promise<{ ok: true; aplicados: number; pulados: number } | { error: string }> {
  const a = await usuarioComAcesso()
  if ('erro' in a) return { error: a.erro }
  try {
    const { data, error } = await a.supabase.rpc('obras_ciclo_aplicar_conferencia', { p_conferencia: id })
    if (error) return { error: semPrefixo(error.message) }
    const r = data as { aplicados?: number; pulados?: number } | null
    return { ok: true, aplicados: r?.aplicados ?? 0, pulados: r?.pulados ?? 0 }
  } catch {
    return { error: 'Não deu para confirmar a aplicação. Confira o histórico antes de tentar de novo.' }
  }
}

export async function ignorarItemAction(
  itemId: string,
  motivo: string,
): Promise<{ ok: true } | { error: string }> {
  const a = await usuarioComAcesso()
  if ('erro' in a) return { error: a.erro }
  if (!motivo.trim()) return { error: 'Informe o motivo.' }
  try {
    const { error } = await a.supabase.rpc('obras_ciclo_ignorar_item', { p_item: itemId, p_motivo: motivo })
    if (error) return { error: semPrefixo(error.message) }
    return { ok: true }
  } catch {
    return { error: 'Não deu para confirmar. Recarregue a página antes de tentar de novo.' }
  }
}

export async function linkDoArquivoAction(conferenciaId: string): Promise<{ url: string } | { error: string }> {
  const a = await usuarioComAcesso()
  if ('erro' in a) return { error: a.erro }
  // Lê pelo cliente do usuário: conferência que ele não enxerga não gera link.
  const { data, error } = await a.supabase
    .from('obras_ciclo_conferencia')
    .select('arquivo')
    .eq('id', conferenciaId)
    .maybeSingle()
  if (error || !data) return { error: 'Conferência não encontrada.' }
  const { data: url, error: erroUrl } = await createAdminClient()
    .storage.from('obras-ciclo')
    .createSignedUrl((data as { arquivo: string }).arquivo, 60)
  if (erroUrl || !url) return { error: 'Não consegui gerar o link do arquivo.' }
  return { url: url.signedUrl }
}
