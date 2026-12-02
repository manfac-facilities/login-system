/**
 * Ciclo do cliente: conferência com o relatório do cliente — `/obras/ciclo/conferencia`.
 * A página confere o acesso (o layout não confere). Erro de leitura = mensagem, nunca lista vazia.
 */
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { EstadoVazio } from '../../_ui/primitivos'
import { lerTodasAsLinhas } from '../../_lib/ler-paginas'
import { lerUltimasConferencias } from '../_lib/leitura'
import { hojeSaoPaulo } from '../_lib/hoje'
import type { ClienteConferencia } from '../_lib/tipos'
import Conferencia, { type CartaoCliente, type ConferenciaLinha, type ItemLinha } from './_conferencia'

export const dynamic = 'force-dynamic'

const diasEntre = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000)
const diaSaoPaulo = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso))

type LinhaConferencia = {
  id: string
  cliente: ClienteConferencia
  nome_arquivo: string
  enviado_por: string
  criado_em: string
  lidas: number
  cruzadas: number
  situacao: 'lida' | 'aplicada'
  resumo: { sem_numero_de_os?: number } | null
}

export default async function ConferenciaPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user?.email || !(await hasSystemAccess(supabase, user.email, 'obras'))) {
    return <EstadoVazio>Esta tela é de quem é responsável pelas obras</EstadoVazio>
  }

  const [ultimas, historico] = await Promise.all([
    lerUltimasConferencias(supabase),
    supabase
      .from('obras_ciclo_conferencia')
      .select('id, cliente, nome_arquivo, enviado_por, criado_em, lidas, cruzadas, situacao, resumo')
      .order('criado_em', { ascending: false })
      .limit(30),
  ])
  if ('error' in ultimas) return <EstadoVazio>{ultimas.error}</EstadoVazio>
  if (historico.error) return <EstadoVazio>Não deu para carregar o histórico das conferências.</EstadoVazio>

  const confs = (historico.data ?? []) as LinhaConferencia[]
  // Itens de todo o histórico (em páginas: o PostgREST corta em 1.000 linhas): dão os números reais de
  // cada conferência e a lista da mais recente de cada cliente, que é o que ainda se aplica ou se resolve.
  const maisRecentes = (['DPSP', 'D1000'] as const)
    .map((c) => confs.find((x) => x.cliente === c))
    .filter((x): x is LinhaConferencia => !!x)
  type LinhaItem = {
    id: string
    conferencia_id: string
    obra_id: string | null
    os: string
    tipo: 'atualiza' | 'divergencia'
    texto: string
    resultado: ItemLinha['resultado']
    motivo_resultado: string | null
  }
  let todos: LinhaItem[] = []
  if (confs.length) {
    const ids = confs.map((c) => c.id)
    const { data, error } = await lerTodasAsLinhas<LinhaItem>((de, ate, estavel) => {
      const q = supabase
        .from('obras_ciclo_conferencia_item')
        .select('id, conferencia_id, obra_id, os, tipo, texto, resultado, motivo_resultado')
        .in('conferencia_id', ids)
      return (estavel ? q.order('id', { ascending: true }) : q).range(de, ate)
    })
    if (error || !data) return <EstadoVazio>Não deu para carregar os itens da conferência.</EstadoVazio>
    todos = data
  }
  const idsRecentes = new Set(maisRecentes.map((x) => x.id))
  const itens: ItemLinha[] = todos
    .filter((i) => idsRecentes.has(i.conferencia_id))
    .sort((a, b) => a.os.localeCompare(b.os))
    .map((i) => ({
      id: i.id,
      conferenciaId: i.conferencia_id,
      obraId: i.obra_id,
      os: i.os,
      tipo: i.tipo,
      texto: i.texto,
      resultado: i.resultado,
      motivo: i.motivo_resultado,
    }))
  const conta = (id: string, f: (i: LinhaItem) => boolean) => todos.filter((i) => i.conferencia_id === id && f(i)).length

  const hoje = hojeSaoPaulo()
  const cartoes: CartaoCliente[] = ultimas.data.map((u) => {
    const dias = u.criadoEm ? diasEntre(diaSaoPaulo(u.criadoEm), hoje) : null
    return { cliente: u.cliente, criadoEm: u.criadoEm, dias, vencida: dias === null || dias > u.diasAviso }
  })

  const historicoLinhas: ConferenciaLinha[] = confs.map((c) => ({
    id: c.id,
    cliente: c.cliente,
    nomeArquivo: c.nome_arquivo,
    enviadoPor: c.enviado_por,
    criadoEm: c.criado_em,
    lidas: c.lidas,
    cruzadas: c.cruzadas,
    situacao: c.situacao,
    paraAplicar: conta(c.id, (i) => i.tipo === 'atualiza' && i.resultado === 'pendente'),
    aplicadas: conta(c.id, (i) => i.tipo === 'atualiza' && i.resultado === 'aplicado'),
    puladas: conta(c.id, (i) => i.tipo === 'atualiza' && i.resultado === 'pulado'),
    divPendentes: conta(c.id, (i) => i.tipo === 'divergencia' && i.resultado === 'pendente'),
    divIgnoradas: conta(c.id, (i) => i.tipo === 'divergencia' && i.resultado === 'ignorado'),
    semNumeroDeOs: c.cliente === 'D1000' ? (c.resumo?.sem_numero_de_os ?? null) : null,
  }))

  return <Conferencia cartoes={cartoes} historico={historicoLinhas} itens={itens} />
}
