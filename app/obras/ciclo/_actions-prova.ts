'use server'

/** Abre a prova (arquivo) de um marco do ciclo: URL assinada de 60 s. Nunca lança. */
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hasSystemAccess } from '@/lib/auth/systemAccess'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function abrirProvaAction(provaId: string): Promise<{ url: string } | { error: string }> {
  try {
    if (typeof provaId !== 'string' || !UUID.test(provaId)) return { error: 'Prova inválida.' }
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user?.email) return { error: 'Sessão expirada. Entre de novo.' }
    if ((await hasSystemAccess(supabase, user.email, 'obras')) !== true) {
      return { error: 'Sem acesso ao Gestão de Obras.' }
    }
    // Pelo cliente do usuário: prova que ele não enxerga não gera link.
    const { data, error } = await supabase
      .from('obras_ciclo_prova')
      .select('caminho')
      .eq('id', provaId)
      .maybeSingle()
    if (error || !data) return { error: 'Prova não encontrada.' }
    const { data: url, error: erroUrl } = await createAdminClient()
      .storage.from('obras-ciclo')
      .createSignedUrl((data as { caminho: string }).caminho, 60)
    if (erroUrl || !url) return { error: 'Não consegui gerar o link da prova.' }
    return { url: url.signedUrl }
  } catch {
    return { error: 'Não consegui abrir a prova.' }
  }
}
