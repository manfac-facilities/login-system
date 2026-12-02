/**
 * Registra a aprovação da D1000 (e-mail da analista) pela fila do Ciclo do cliente.
 * multipart: obra_id, data (AAAA-MM-DD) e arquivo opcional (prova no bucket privado `obras-ciclo`).
 *
 * A RPC roda com o cliente do usuário (o JWT vira o `quem` do histórico); o upload usa o
 * admin client, só depois da checagem de acesso.
 */
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { extensaoDe, nomeSaneado } from '@/app/obras/obras/_lib/documentos'

export const runtime = 'nodejs'

const BUCKET = 'obras-ciclo'
const TAMANHO_MAXIMO = 10 * 1024 * 1024
// Tipo gravado no storage pela extensão, nunca o declarado pelo navegador (extensaoDe normaliza jpeg → jpg).
const TIPO: Record<string, string> = {
  msg: 'application/vnd.ms-outlook',
  eml: 'message/rfc822',
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
}
const EXTENSOES = Object.keys(TIPO)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATA = /^\d{4}-\d{2}-\d{2}$/

const falha = (status: number, error: string) => NextResponse.json({ error }, { status })

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) return falha(401, 'Sessão expirada. Entre de novo.')
  if ((await hasSystemAccess(supabase, user.email, 'obras')) !== true) return falha(403, 'Sem acesso ao Gestão de Obras.')

  // Barra antes de ler o corpo: formData() carregaria tudo na memória. Folga de 0,5 MB do multipart.
  const cl = request.headers.get('content-length')
  if (cl === null || !/^\d+$/.test(cl)) return falha(400, 'Envio sem tamanho informado.')
  const tamanho = Number(cl)
  if (tamanho > TAMANHO_MAXIMO + 512 * 1024) return falha(400, 'A prova passa de 10 MB.')

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return falha(400, 'Envio inválido.')
  }
  const obraId = form.get('obra_id')
  const data = form.get('data')
  const arquivo = form.get('arquivo')
  if (typeof obraId !== 'string' || !UUID.test(obraId)) return falha(400, 'OS inválida.')
  if (typeof data !== 'string' || !DATA.test(data)) return falha(400, 'Data inválida.')

  const temArquivo = arquivo instanceof File && arquivo.size > 0
  if (temArquivo) {
    if (arquivo.size > TAMANHO_MAXIMO) return falha(400, 'A prova passa de 10 MB.')
    if (!EXTENSOES.includes(extensaoDe(arquivo.name))) {
      return falha(400, 'Tipo não aceito: use MSG, EML, PDF, PNG ou JPG.')
    }
  }

  let caminho: string | null = null
  if (temArquivo) {
    caminho = `provas/${obraId}/${crypto.randomUUID()}-${nomeSaneado(arquivo.name)}`
    const { error } = await createAdminClient()
      .storage.from(BUCKET)
      .upload(caminho, arquivo, { contentType: TIPO[extensaoDe(arquivo.name)], upsert: false })
    if (error) return falha(400, `Não consegui guardar a prova: ${error.message}`)
  }

  const removerProva = async () => {
    if (!caminho) return
    try {
      await createAdminClient().storage.from(BUCKET).remove([caminho])
    } catch {
      // melhor esforço
    }
  }
  try {
    const { data: res, error } = await supabase.rpc('obras_ciclo_registrar_aprovacao', {
      p_obra: obraId,
      p_data: data,
      p_prova_caminho: caminho,
      p_prova_nome: temArquivo ? arquivo.name : null,
    })
    if (error) {
      await removerProva()
      return falha(400, error.message.replace(/^OBRAS_CICLO:\s*/, ''))
    }
    return NextResponse.json({ ok: true, etapa: (res as { etapa?: string } | null)?.etapa })
  } catch {
    // Resultado desconhecido (a conexão pode cair depois do commit): não apaga a prova.
    return falha(400, 'Não deu para confirmar o registro. Confira a OS antes de tentar de novo.')
  }
}
