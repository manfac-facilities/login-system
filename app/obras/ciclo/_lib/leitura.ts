/**
 * Leituras do Ciclo do cliente. Recebem o cliente Supabase do usuário (RLS + RPC
 * definer) e nunca lançam: devolvem `{ data }` ou `{ error }`.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { lerTodasAsLinhas } from '../../_lib/ler-paginas'
import type { Etapa } from '../../_lib/tipos'
import type { ClienteConferencia, EtapaDoCiclo, OsCiclo, OsComNota } from './tipos'
import type { UltimaConferencia } from './painel'

type Resultado<T> = { data: T } | { error: string }

export type Contato = {
  id: string
  cliente: string
  analistaCliente: string | null
  nome: string
  email: string
  papeis: ('aprova' | 'libera' | 'copia')[]
}

const ETAPAS: EtapaDoCiclo[] = ['relatorio', 'aprovarOS', 'fecharOS', 'pendFat']
const COLUNAS_OS = 'id, os, loja, cliente, etapa, valor, aprovacao, desde_etapa, analista_cliente, fat_pedido, fat_nfse'

type LinhaOs = {
  id: string
  os: string | null
  loja: string | null
  cliente: string | null
  etapa: EtapaDoCiclo
  valor: number | null
  aprovacao: string | null
  desde_etapa: string | null
  analista_cliente: string | null
  fat_pedido: string | null
  fat_nfse: string | null
}

export async function lerOsDoCiclo(sb: SupabaseClient): Promise<Resultado<OsCiclo[]>> {
  const { data: linhas, error } = await lerTodasAsLinhas<LinhaOs>((de, ate, estavel) => {
    const q = sb.from('obras_obra').select(COLUNAS_OS).eq('modalidade', 'spot').in('etapa', ETAPAS)
    return (estavel ? q.order('id') : q).range(de, ate) as never
  })
  if (error || !linhas) return { error: `Falha ao ler as OS do ciclo: ${error?.message ?? 'sem dados'}` }

  const faturado = new Map<string, number>()
  if (linhas.length) {
    const { data, error: erroRpc } = await sb.rpc('obras_ciclo_faturado_lote', { p_obras: linhas.map((l) => l.id) })
    if (erroRpc) return { error: `Falha ao ler o faturado das OS: ${erroRpc.message}` }
    for (const r of (data ?? []) as { obra_id: string; faturado_centavos: number | string }[]) {
      faturado.set(r.obra_id, Number(r.faturado_centavos))
    }
  }

  return {
    data: linhas.map((l) => ({
      id: l.id,
      os: l.os,
      loja: l.loja,
      cliente: l.cliente,
      etapa: l.etapa,
      valor: l.valor,
      aprovacao: l.aprovacao,
      desdeEtapa: l.desde_etapa,
      analistaCliente: l.analista_cliente,
      fatPedido: l.fat_pedido,
      fatNfse: l.fat_nfse,
      faturadoCentavos: faturado.get(l.id) ?? 0,
    })),
  }
}

/** Etapas fora do ciclo em que uma OS pode já ter nota: antes do Relatório, ou cancelada. */
const ETAPAS_FORA: Etapa[] = ['definir', 'levantamento', 'andamento', 'paralisado', 'cancelado']
const COLUNAS_FORA = 'id, os, loja, cliente, etapa, valor, aprovacao, fat_nfse'

type LinhaFora = {
  id: string
  os: string | null
  loja: string | null
  cliente: string | null
  etapa: Etapa
  valor: number | null
  aprovacao: string | null
  fat_nfse: string | null
}

/**
 * OS SPOT com nota fora do ciclo. Só as que têm soma do faturado > 0. Se a soma
 * não puder ser lida, devolve erro: esta tela não mostra número sem a soma.
 */
export async function lerOsComNotaForaDoCiclo(sb: SupabaseClient): Promise<Resultado<OsComNota[]>> {
  const { data: linhas, error } = await lerTodasAsLinhas<LinhaFora>((de, ate, estavel) => {
    const q = sb
      .from('obras_obra')
      .select(COLUNAS_FORA)
      .eq('modalidade', 'spot')
      .in('etapa', ETAPAS_FORA)
      .not('fat_nfse', 'is', null)
    return (estavel ? q.order('id') : q).range(de, ate) as never
  })
  if (error || !linhas) return { error: `Falha ao ler as OS com nota fora do ciclo: ${error?.message ?? 'sem dados'}` }
  if (!linhas.length) return { data: [] }

  const { data, error: erroRpc } = await sb.rpc('obras_ciclo_faturado_lote', { p_obras: linhas.map((l) => l.id) })
  if (erroRpc) return { error: `Falha ao ler o faturado das OS com nota: ${erroRpc.message}` }
  const faturado = new Map<string, number>()
  for (const r of (data ?? []) as { obra_id: string; faturado_centavos: number | string }[]) {
    faturado.set(r.obra_id, Number(r.faturado_centavos))
  }

  return {
    data: linhas
      .map((l) => ({
        id: l.id,
        os: l.os,
        loja: l.loja,
        cliente: l.cliente,
        etapa: l.etapa,
        valor: l.valor,
        aprovacao: l.aprovacao,
        fatNfse: l.fat_nfse,
        faturadoCentavos: faturado.get(l.id) ?? 0,
      }))
      .filter((o) => o.faturadoCentavos > 0),
  }
}

export type AjusteValor = {
  id: string
  obraId: string
  os: string | null
  loja: string | null
  valorAntes: number
  valorDepois: number
  nfse: string
  ajustadoEm: string
  /** Situação de HOJE da OS (spec §5.2 f): a nota pode ter sido cancelada depois do ajuste. `null` = não lida. */
  etapa: string | null
  valorHoje: number | null
}

type ObraDoAjuste = { os: string | null; loja: string | null; etapa: string | null; valor: number | string | null }

type LinhaAjuste = {
  id: string
  obra_id: string
  nfse: string
  valor_antes: number | string
  valor_depois: number | string
  ajustado_em: string
  obras_obra: ObraDoAjuste | ObraDoAjuste[] | null
}

/** Ajustes de valor pela nota ainda não conferidos, do mais antigo para o mais novo. */
export async function lerAjustesValorAConferir(sb: SupabaseClient): Promise<Resultado<AjusteValor[]>> {
  const { data, error } = await sb
    .from('obras_valor_pela_nota')
    .select('id, obra_id, nfse, valor_antes, valor_depois, ajustado_em, obras_obra(os, loja, etapa, valor)')
    .is('conferido_em', null)
    .order('ajustado_em', { ascending: true })
  if (error) return { error: `Falha ao ler os ajustes de valor: ${error.message}` }
  return {
    data: ((data ?? []) as unknown as LinhaAjuste[]).map((l) => {
      const ob = Array.isArray(l.obras_obra) ? l.obras_obra[0] : l.obras_obra
      return {
        id: l.id,
        obraId: l.obra_id,
        os: ob?.os ?? null,
        loja: ob?.loja ?? null,
        valorAntes: Number(l.valor_antes),
        valorDepois: Number(l.valor_depois),
        nfse: l.nfse,
        ajustadoEm: l.ajustado_em,
        etapa: ob?.etapa ?? null,
        valorHoje: ob?.valor == null ? null : Number(ob.valor),
      }
    }),
  }
}

export async function lerUltimasConferencias(sb: SupabaseClient): Promise<Resultado<UltimaConferencia[]>> {
  const [conf, cli] = await Promise.all([
    sb.from('obras_ciclo_conferencia').select('cliente, criado_em').order('criado_em', { ascending: false }),
    sb.from('obras_ciclo_cliente').select('cliente, dias_aviso_conferencia'),
  ])
  if (conf.error) return { error: `Falha ao ler as conferências: ${conf.error.message}` }
  if (cli.error) return { error: `Falha ao ler a configuração dos clientes: ${cli.error.message}` }

  const ultima = new Map<string, string>()
  for (const r of (conf.data ?? []) as { cliente: string; criado_em: string }[]) {
    if (!ultima.has(r.cliente) || r.criado_em > ultima.get(r.cliente)!) ultima.set(r.cliente, r.criado_em)
  }
  const aviso = new Map(
    ((cli.data ?? []) as { cliente: string; dias_aviso_conferencia: number }[]).map((r) => [r.cliente, r.dias_aviso_conferencia]),
  )
  const clientes: ClienteConferencia[] = ['DPSP', 'D1000']
  return {
    data: clientes.map((c) => ({ cliente: c, criadoEm: ultima.get(c) ?? null, diasAviso: aviso.get(c) ?? 30 })),
  }
}

export async function lerContatos(sb: SupabaseClient): Promise<Resultado<Contato[]>> {
  const { data, error } = await sb
    .from('obras_ciclo_contato')
    .select('id, cliente, analista_cliente, nome, email, papeis')
    .eq('ativo', true)
  if (error) return { error: `Falha ao ler os contatos: ${error.message}` }
  type L = { id: string; cliente: string; analista_cliente: string | null; nome: string; email: string; papeis: Contato['papeis'] }
  return {
    data: ((data ?? []) as L[]).map((l) => ({
      id: l.id,
      cliente: l.cliente,
      analistaCliente: l.analista_cliente,
      nome: l.nome,
      email: l.email,
      papeis: l.papeis ?? [],
    })),
  }
}

export async function lerUltimaCobrancaPorObra(sb: SupabaseClient): Promise<Resultado<Map<string, string>>> {
  const { data, error } = await sb
    .from('obras_ciclo_envio')
    .select('enviado_em, itens')
    .eq('tipo', 'extrato')
    .eq('modo', 'ativo')
    .in('resultado', ['ok', 'parcial'])
    .order('enviado_em', { ascending: false })
    .limit(30)
  if (error) return { error: `Falha ao ler as cobranças enviadas: ${error.message}` }
  const mapa = new Map<string, string>()
  for (const e of (data ?? []) as { enviado_em: string; itens: { obra_id?: string }[] | null }[]) {
    for (const it of e.itens ?? []) {
      if (it.obra_id && (!mapa.has(it.obra_id) || e.enviado_em > mapa.get(it.obra_id)!)) mapa.set(it.obra_id, e.enviado_em)
    }
  }
  return { data: mapa }
}

const norm = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

export function contatoDaOS(o: OsCiclo, contatos: Contato[]): Contato | null {
  const doCliente = contatos.filter((c) => norm(c.cliente) === norm(o.cliente))
  const analista = norm(o.analistaCliente)
  if (analista) {
    const achou = doCliente.find((c) => norm(c.analistaCliente) === analista)
    if (achou) return achou
  }
  const papel = o.etapa === 'aprovarOS' ? 'aprova' : o.etapa === 'pendFat' ? 'libera' : null
  return (papel && doCliente.find((c) => c.papeis.includes(papel))) || null
}
