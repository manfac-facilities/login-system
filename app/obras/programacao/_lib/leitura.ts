/**
 * Leituras da Programação e do Batimento (spec §9). Nunca lançam: `{ data }`/`{ error }` ou lista/`null`, e `null`
 * quer dizer "a leitura falhou" (a tela trata; nunca vira lista vazia, zero nem "ociosa").
 *
 * PORTA ANTES DO SERVICE ROLE. `lerEquipesCadastro` e `lerAtividadesField` recebem o cliente de service role pronto
 * e nunca o criam: quem chama é o Server Component, que já conferiu `hasSystemAccess(supabase, user.email, 'obras')`
 * (como `app/obras/base/page.tsx`) e só então chama `createAdminClient()`. Este módulo não é `'use server'` (não vira
 * ação chamável pelo navegador) e nunca grava. O service role lê só `equipes (codigo, ativo)` e o espelho do Field;
 * todo o resto (`obras_*`) vai pelo cliente da sessão, com RLS.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { lerTodasAsLinhas } from '../../_lib/ler-paginas'
import { numerosDaNota } from '../../_lib/nota-selo'
import { somaDias } from '../../_lib/tipos'
import type { MapaResp } from '../../_lib/responsavel'
import { ETAPAS_PROGRAMACAO, montarOsSpot, type LinhaObraSpot, type OsSpot } from './classificacao'
import { equipesAtivas, equipesInativas } from './equipes'
import { mapearAtividadesField, type AtividadeField, type LinhaAtividadeField } from './field'

export const COLUNAS_OBRA = 'id, os, loja, cliente, etapa, valor, equipe, pcm, inicio_plan, duracao, desde_etapa, modalidade, fat_nfse'

export type BaseSpot = { oss: OsSpot[]; pessoas: MapaResp }

/** OS SPOT do universo da tela, já classificadas, com as remarcações contadas e o mapa de responsáveis. */
export async function lerBaseSpot(
  sb: SupabaseClient,
  universo: 'programacao' | 'batimento',
  hoje: string,
): Promise<{ data: BaseSpot } | { error: string }> {
  const [obras, remarcacoes, pessoas] = await Promise.all([
    lerTodasAsLinhas<LinhaObraSpot>((de, ate, estavel) => {
      const base = sb.from('obras_obra').select(COLUNAS_OBRA).eq('modalidade', 'spot')
      const q = universo === 'programacao' ? base.in('etapa', [...ETAPAS_PROGRAMACAO]) : base.not('etapa', 'in', '(faturado,cancelado)')
      return (estavel ? q.order('id') : q).range(de, ate) as never
    }),
    // Inteira e contada aqui: `in (...)` com centenas de uuids estouraria a URL.
    lerTodasAsLinhas<{ obra_id: string }>((de, ate, estavel) => {
      const q = sb.from('obras_remarcacao').select('obra_id')
      return (estavel ? q.order('id') : q).range(de, ate) as never
    }),
    sb.from('obras_pessoa').select('chave, nome, iniciais').eq('area', 'Obras'),
  ])
  if (obras.error || !obras.data) return { error: `Falha ao ler as OS SPOT: ${obras.error?.message ?? 'sem dados'}` }
  if (remarcacoes.error || !remarcacoes.data) {
    return { error: `Falha ao ler as remarcações: ${remarcacoes.error?.message ?? 'sem dados'}` }
  }

  const porObra = new Map<string, number>()
  for (const r of remarcacoes.data) porObra.set(r.obra_id, (porObra.get(r.obra_id) ?? 0) + 1)

  // Sem o cadastro de pessoas a tela mostra a chave do responsável no lugar do nome: perde só o rótulo, nenhum número.
  if (pessoas.error || !pessoas.data) console.error('[obras/programacao] falha ao ler obras_pessoa:', pessoas.error?.message ?? 'sem dados')
  const mapa: MapaResp = {}
  for (const p of (pessoas.data ?? []) as { chave: string; nome: string; iniciais: string | null }[]) {
    mapa[p.chave] = { nome: p.nome, iniciais: p.iniciais }
  }

  // A soma da nota só é lida das OS que têm número de nota, numa chamada só. Erro = `null` (nunca zero): o selo cai para
  // a lista de NFs e a tela segue.
  const idsComNota = obras.data.filter((l) => numerosDaNota(l.fat_nfse).length > 0).map((l) => l.id)
  let somas: Record<string, number> | null = {}
  if (idsComNota.length > 0) {
    const { data: linhasSoma, error: erroSoma } = await sb.rpc('obras_ciclo_faturado_lote', { p_obras: idsComNota })
    if (erroSoma) {
      console.error('[obras/programacao] falha ao ler o faturado das OS com nota:', erroSoma.message)
      somas = null
    } else {
      for (const r of (linhasSoma ?? []) as { obra_id: string; faturado_centavos: number | string }[]) {
        somas[r.obra_id] = Number(r.faturado_centavos)
      }
    }
  }
  const comNota = new Set(idsComNota)
  const oss = obras.data.map((l) => {
    const os = montarOsSpot(l, porObra.get(l.id) ?? 0, mapa, hoje)
    return comNota.has(l.id) ? { ...os, faturadoCentavos: somas === null ? null : (somas[l.id] ?? 0) } : os
  })
  return { data: { oss, pessoas: mapa } }
}

/** Cadastro de equipes em nome canônico: `ativo = true` e `ativo = false`. Service role (a RLS de `equipes` é a da Gestão de Frotas). */
export async function lerEquipesCadastro(admin: SupabaseClient): Promise<{ ativas: string[]; inativas: string[] } | null> {
  const { data, error } = await admin.from('equipes').select('codigo, ativo')
  if (error || !data) {
    console.error('[obras/programacao] falha ao ler o cadastro de equipes:', error?.message ?? 'sem dados')
    return null
  }
  const linhas = data as { codigo: string | null; ativo: boolean | null }[]
  return { ativas: equipesAtivas(linhas), inativas: equipesInativas(linhas) }
}

type LinhaActivity = {
  id: string
  order_id: string
  scheduled_at: string
  technicians: { name: string | null } | { name: string | null }[] | null
  work_orders: { field_identifier: string | null } | { field_identifier: string | null }[] | null
}

/** Embutido do PostgREST pode vir como objeto ou como lista: fica o primeiro. */
const primeiro = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))

/**
 * Atividades do Field das equipes Manfac de `hoje` a `hoje + 13` (dias de São Paulo), já no formato que vai ao
 * navegador. `activities` pelo service role (a RLS é a do Cockpit); o vínculo com o hub (`field_id`, `modalidade`)
 * pela sessão. Qualquer erro: `null` (e a mensagem do PostgREST no log do servidor).
 */
export async function lerAtividadesField(admin: SupabaseClient, sb: SupabaseClient, hoje: string): Promise<AtividadeField[] | null> {
  const [atividades, vinculo] = await Promise.all([
    lerTodasAsLinhas<LinhaActivity>((de, ate, estavel) => {
      // Meia-noite de São Paulo (sem horário de verão desde 2019): `done`/`reported` contam, só `canceled` sai.
      const q = admin
        .from('activities')
        .select('id, order_id, scheduled_at, technicians!inner(name), work_orders(field_identifier)')
        .eq('archived', false)
        .neq('status', 'canceled')
        .ilike('technicians.name', 'MANFAC%')
        .gte('scheduled_at', `${hoje}T00:00:00-03:00`)
        .lt('scheduled_at', `${somaDias(hoje, 14)}T00:00:00-03:00`)
      return (estavel ? q.order('id') : q).range(de, ate) as never
    }),
    lerTodasAsLinhas<{ field_id: string; modalidade: 'spot' | 'obra' }>((de, ate, estavel) => {
      const q = sb.from('obras_obra').select('field_id, modalidade').not('field_id', 'is', null)
      return (estavel ? q.order('id') : q).range(de, ate) as never
    }),
  ])
  if (atividades.error || !atividades.data || vinculo.error || !vinculo.data) {
    console.error('[obras/programacao] falha ao ler as atividades do Field (ou o vínculo field_id):', (atividades.error ?? vinculo.error)?.message ?? 'sem dados')
    return null
  }

  const modalidadePorFieldId = new Map(vinculo.data.map((v) => [v.field_id, v.modalidade]))
  const linhas: LinhaAtividadeField[] = atividades.data.map((a) => ({
    order_id: a.order_id,
    scheduled_at: a.scheduled_at,
    tecnico: primeiro(a.technicians)?.name ?? null,
    identificador: primeiro(a.work_orders)?.field_identifier ?? null,
  }))
  return mapearAtividadesField(linhas, modalidadePorFieldId)
}
