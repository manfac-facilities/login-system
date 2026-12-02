/**
 * Ciclo do cliente: conferência com o relatório do cliente — `/obras/ciclo/conferencia`.
 * A página confere o acesso (o layout não confere). Erro de leitura = mensagem, nunca lista vazia.
 */
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { EstadoVazio } from '../../_ui/primitivos'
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
  resumo: { atualizacoes?: number; divergencias?: number } | null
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
  // Os itens são os da conferência mais recente de cada cliente: é o que ainda se aplica ou se resolve.
  const maisRecentes = (['DPSP', 'D1000'] as const)
    .map((c) => confs.find((x) => x.cliente === c))
    .filter((x): x is LinhaConferencia => !!x)
  let itens: ItemLinha[] = []
  if (maisRecentes.length) {
    const { data, error } = await supabase
      .from('obras_ciclo_conferencia_item')
      .select('id, conferencia_id, obra_id, os, tipo, texto, resultado, motivo_resultado')
      .in('conferencia_id', maisRecentes.map((x) => x.id))
      .order('os', { ascending: true })
    if (error) return <EstadoVazio>Não deu para carregar os itens da conferência.</EstadoVazio>
    itens = ((data ?? []) as Array<{
      id: string
      conferencia_id: string
      obra_id: string | null
      os: string
      tipo: 'atualiza' | 'divergencia'
      texto: string
      resultado: ItemLinha['resultado']
      motivo_resultado: string | null
    }>).map((i) => ({
      id: i.id,
      conferenciaId: i.conferencia_id,
      obraId: i.obra_id,
      os: i.os,
      tipo: i.tipo,
      texto: i.texto,
      resultado: i.resultado,
      motivo: i.motivo_resultado,
    }))
  }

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
    atualizacoes: c.resumo?.atualizacoes ?? 0,
    divergencias: c.resumo?.divergencias ?? 0,
  }))

  return <Conferencia cartoes={cartoes} historico={historicoLinhas} itens={itens} />
}
