/**
 * Conferência com o relatório do cliente (DPSP: desk; D1000: consolidado da Profarma).
 * multipart: cliente (`DPSP` | `D1000`) e arquivo (.xlsx).
 *
 * Lê o arquivo, cruza com as OS SPOT do hub e grava a conferência (arquivo no bucket privado
 * `obras-ciclo` + itens) para a tela mostrar o que vai mudar. Nada muda numa OS aqui: quem
 * aplica é `obras_ciclo_aplicar_conferencia`, chamada depois pelo botão "Aplicar".
 *
 * As RPCs rodam com o cliente do usuário (o JWT vira o `enviado_por`); o upload usa o admin
 * client, só depois da checagem de acesso.
 */
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { extensaoDe, nomeSaneado } from '@/app/obras/obras/_lib/documentos'
import { lerDeskDpsp } from '@/app/obras/ciclo/_lib/desk-dpsp'
import { compararDpsp, type ItemConferencia, type OsParaConferir } from '@/app/obras/ciclo/_lib/regras-dpsp'
import { compararD1000, lerConsolidadoD1000 } from '@/app/obras/ciclo/_lib/consolidado-d1000'

export const runtime = 'nodejs'

const BUCKET = 'obras-ciclo'
const TAMANHO_MAXIMO = 25 * 1024 * 1024
const LOTE = 500
// Só .xlsx passa: o tipo gravado no storage vem da extensão, nunca do declarado pelo navegador.
const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const falha = (status: number, error: string) => NextResponse.json({ error }, { status })

type LinhaHub = {
  id: string
  os: string
  etapa: string
  aprovacao: string | null
  valor: number | string | null
  fat_pedido: string | null
}

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) return falha(401, 'Sessão expirada. Entre de novo.')
  if ((await hasSystemAccess(supabase, user.email, 'obras')) !== true) return falha(403, 'Sem acesso ao Gestão de Obras.')

  // Barra antes de ler o corpo: formData() carregaria tudo na memória. Folga de 0,5 MB do multipart.
  const cl = request.headers.get('content-length')
  if (cl === null || !/^\d+$/.test(cl)) return falha(400, 'Envio sem tamanho informado.')
  const tamanho = Number(cl)
  if (tamanho > TAMANHO_MAXIMO + 512 * 1024) return falha(400, 'O arquivo passa de 25 MB.')

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return falha(400, 'Envio inválido.')
  }
  const cliente = form.get('cliente')
  const arquivo = form.get('arquivo')
  if (cliente !== 'DPSP' && cliente !== 'D1000') return falha(400, 'Cliente inválido.')
  if (!(arquivo instanceof File) || arquivo.size === 0) return falha(400, 'Envie o arquivo do cliente.')
  if (arquivo.size > TAMANHO_MAXIMO) return falha(400, 'O arquivo passa de 25 MB.')
  if (extensaoDe(arquivo.name) !== 'xlsx') return falha(400, 'Tipo não aceito: use XLSX.')

  const buffer = await arquivo.arrayBuffer()
  const lido = cliente === 'DPSP' ? await lerDeskDpsp(buffer) : await lerConsolidadoD1000(buffer)
  if ('error' in lido) return falha(400, lido.error)

  const chamados = 'chamados' in lido ? lido.chamados : []
  const linhas = 'linhas' in lido ? lido.linhas : []
  const semNumeroDeOs = 'semNumeroDeOs' in lido ? lido.semNumeroDeOs : null
  const oss = [
    ...new Set(
      cliente === 'DPSP'
        ? chamados.map((c) => c.chamado)
        : linhas.map((l) => l.numOs).filter((n): n is string => !!n),
    ),
  ]

  // Só SPOT do cliente, por os in (...) em lotes (a URL e o limite de linhas do PostgREST).
  const hub: OsParaConferir[] = []
  for (let i = 0; i < oss.length; i += LOTE) {
    const { data, error } = await supabase
      .from('obras_obra')
      .select('id, os, etapa, aprovacao, valor, fat_pedido')
      .eq('modalidade', 'spot')
      .ilike('cliente', cliente)
      .in('os', oss.slice(i, i + LOTE))
    if (error) return falha(500, `Não consegui ler as OS do hub: ${error.message}`)
    for (const o of (data ?? []) as LinhaHub[]) {
      hub.push({
        id: o.id,
        os: o.os,
        etapa: o.etapa,
        aprovacao: o.aprovacao,
        valor: o.valor === null ? null : Number(o.valor),
        fatPedido: o.fat_pedido,
      })
    }
  }

  let itens: ItemConferencia[]
  if (cliente === 'DPSP') {
    const { data, error } = await supabase
      .from('obras_ciclo_operador')
      .select('nome')
      .eq('cliente', 'DPSP')
      .eq('ativo', true)
    if (error) return falha(500, `Não consegui ler os operadores da DPSP: ${error.message}`)
    const operadores = new Set(((data ?? []) as { nome: string }[]).map((o) => o.nome))
    itens = compararDpsp(chamados, hub, operadores)
  } else {
    itens = compararD1000(linhas, hub)
  }

  // Divergência já ignorada só volta se o relatório trouxer algo diferente (mesmo os, regra e texto = não volta).
  // Itens `atualiza` nunca são filtrados.
  const { data: ignorados, error: erroIgnorados } = await supabase
    .from('obras_ciclo_conferencia_item')
    .select('os, regra, texto, obras_ciclo_conferencia!inner(cliente)')
    .eq('obras_ciclo_conferencia.cliente', cliente)
    .eq('tipo', 'divergencia')
    .eq('resultado', 'ignorado')
  if (erroIgnorados) return falha(500, `Não consegui ler as divergências já ignoradas: ${erroIgnorados.message}`)
  const chave = (x: { os: string; regra: string; texto: string }) => JSON.stringify([x.os, x.regra, x.texto])
  const jaIgnoradas = new Set(((ignorados ?? []) as { os: string; regra: string; texto: string }[]).map(chave))
  const total = itens.length
  itens = itens.filter((i) => i.tipo !== 'divergencia' || !jaIgnoradas.has(chave(i)))
  const ignoradasAntes = total - itens.length

  const atualizacoes = itens.filter((i) => i.tipo === 'atualiza').length
  const divergencias = itens.length - atualizacoes

  const caminho = `conferencias/${crypto.randomUUID()}-${nomeSaneado(arquivo.name)}`
  const { error: erroUpload } = await createAdminClient()
    .storage.from(BUCKET)
    .upload(caminho, arquivo, { contentType: TIPO_XLSX, upsert: false })
  if (erroUpload) return falha(400, `Não consegui guardar o arquivo: ${erroUpload.message}`)

  try {
    const { data: id, error } = await supabase.rpc('obras_ciclo_gravar_conferencia', {
      p_cliente: cliente,
      p_arquivo: caminho,
      p_nome: arquivo.name,
      p_lidas: lido.lidas,
      p_cruzadas: hub.length,
      p_resumo: {
        atualizacoes,
        divergencias,
        ignoradas_antes: ignoradasAntes,
        ...(semNumeroDeOs !== null ? { sem_numero_de_os: semNumeroDeOs } : {}),
      },
      p_itens: itens,
    })
    if (error) {
      try {
        await createAdminClient().storage.from(BUCKET).remove([caminho])
      } catch {
        // melhor esforço
      }
      return falha(400, error.message.replace(/^OBRAS_CICLO:\s*/, ''))
    }
    return NextResponse.json({
      conferenciaId: id as string,
      lidas: lido.lidas,
      cruzadas: hub.length,
      atualizacoes,
      divergencias,
      ignoradasAntes,
      ...(semNumeroDeOs !== null ? { semNumeroDeOs } : {}),
    })
  } catch {
    // Resultado desconhecido (a conexão pode cair depois do commit): não apaga o arquivo.
    return falha(400, 'Não deu para confirmar a gravação. Confira o histórico antes de tentar de novo.')
  }
}
