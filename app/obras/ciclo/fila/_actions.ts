'use server'

/**
 * Fila do Gabriel: marca como conferido o valor da OS que subiu por uma nota maior. Autentica e
 * confere o acesso ao Obras ANTES de tocar no banco (falha fechada); nunca lança. Arquivo
 * 'use server' só exporta função async: os tipos ficam inline.
 */
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'

const PREFIXO = 'OBRAS_VALOR_NOTA:'
const FALHA = 'Não deu para conferir. Recarregue a página.'

export async function conferirValorPelaNotaAction(id: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  try {
    if (typeof id !== 'string' || !id) return { ok: false, erro: FALHA }
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user?.email) return { ok: false, erro: 'Sessão expirada. Entre de novo.' }
    if ((await hasSystemAccess(supabase, user.email, 'obras')) !== true) return { ok: false, erro: 'Sem acesso ao Gestão de Obras.' }

    const { error } = await supabase.rpc('obras_conferir_valor_pela_nota', { p_id: id })
    if (error) {
      const i = error.message?.indexOf(PREFIXO) ?? -1
      return { ok: false, erro: i >= 0 ? error.message.slice(i + PREFIXO.length).trim() : FALHA }
    }
    revalidatePath('/obras/ciclo/fila')
    return { ok: true }
  } catch {
    return { ok: false, erro: FALHA }
  }
}
