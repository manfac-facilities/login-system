'use server'

/**
 * Server Actions do relatório semanal (Leva 3 §2.3; responsáveis da obra
 * §6.3). Os responsáveis da obra (engenheiro, coordenador, controle
 * operacional) e o admin preparam o rascunho e enviam o que já foi validado;
 * só o engenheiro da obra ou o admin valida (o trigger OBRAS_SEMANAL e a
 * guarda de `obras_envio` no banco exigem o mesmo). Guarda falha fechada; a
 * obra é relida do banco pela sessão (RLS) — o id do navegador só escolhe qual.
 *
 * - Salvar observações: só em rascunho (cria o rascunho se não existir).
 * - Sugerir com IA: só devolve o texto para o campo na tela; não grava nem envia.
 * - Validar (só engenheiro/admin): congela o que está SALVO e passa a
 *   `validado`, sem enviar.
 * - Validar e enviar: com rascunho, só engenheiro/admin (valida e envia); com
 *   validado, qualquer responsável (só envia). Manda a versão cliente aos
 *   destinatários `semanal` do cliente e a interna aos internos (PDF cliente
 *   anexo), um `obras_envio` tipo `semanal` por lado (só `semanal_id`);
 *   `enviado` quando o cliente recebeu. Já validado → manda só a quem ainda
 *   não recebeu.
 *   Na validação o conteúdo (cliente, interno, fotos) é congelado em
 *   `obras_semanal.conteudo`; o reenvio e o PDF saem dele.
 *
 * Sem `export type` aqui — tipos em `_tipos.ts`.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { hojeISO } from '../../../../_lib/tipos'
import { montarEmailSemanal, resumoParaIa } from '../../../_lib/email-semanal'
import { autorizarResponsavelDaObra } from '../../../_lib/autorizar-relatorio'
import { enviarEmail } from '../../../_lib/enviar'
import { linkPortalObra } from '../../../_lib/link-portal'
import { SEM_IA, iaDisponivel, sugerirObservacoes } from '../../../_lib/ia-semanal'
import {
  congelarSemanal,
  conteudoSemanalDe,
  dadosPdfSemanal,
  lerDadosSemanal,
  renderizarSemanal,
  semanaDoRelatorio,
  semanalRowDe,
  type DadosSemanal,
} from '../../../_pdf/carregar-semanal'
import { MAX_OBSERVACOES, type Resultado, type ResultadoEnvio, type ResultadoIa } from './_tipos'

const SO_RESPONSAVEL_ENVIA = 'Só o engenheiro, o coordenador, o controle operacional da obra ou um administrador envia'
const SO_VALIDADOR_RELATORIO = 'Só o engenheiro da obra ou um administrador valida o relatório'
const JA_VALIDADO = 'Relatório semanal já validado — as observações não mudam mais'
const SEM_RASCUNHO = 'Salve as observações antes de validar'
const SEM_DESTINATARIO_CLIENTE =
  'Nenhum destinatário do cliente com o tipo Semanal em Configurações da obra (peça a um administrador)'
const VALIDADO_MAS = 'Relatório validado, mas o e-mail não saiu'

type Erro = { ok: false; erro: string }
type Linha = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
type Lado = 'cliente' | 'interno'

const falha = (erro: string): Erro => ({ ok: false, erro })

function erroBanco(acao: string, e: { message: string; code?: string }): Erro {
  // Trigger obras_semanal_estado (sdd-sql-obras-responsaveis.sql): 42501 com "OBRAS_SEMANAL: só o engenheiro da obra
  // ou administrador valida o relatório semanal" — antes do 42501 genérico.
  if (e.code === '42501' && e.message.includes('valida o relatório')) return falha(SO_VALIDADOR_RELATORIO)
  if (e.code === '42501' || e.message.includes('row-level security')) return falha(SO_RESPONSAVEL_ENVIA)
  if (e.message.includes('OBRAS_SEMANAL')) return falha(JA_VALIDADO)
  if (e.code === '23505') return falha('Outra pessoa criou o relatório desta semana agora. Recarregue a página.')
  return falha(`Não foi possível ${acao}. Tente de novo em instantes. (${e.message})`)
}

/** Sessão + acesso obras/admin + obra OBRA lida pela sessão + responsável da obra ou admin; devolve `validador` (`autorizar-relatorio.ts`). */
const autorizar = (obraId: string) => autorizarResponsavelDaObra(obraId, { soResponsavel: SO_RESPONSAVEL_ENVIA, erroBanco })

const revalidar = (obraId: string) => {
  revalidatePath(`/obras/obras/${obraId}/comunicacao/semanal`)
  revalidatePath(`/obras/obras/${obraId}/comunicacao`)
}

/**
 * rascunho → congela (cliente, interno, fotos) → `validado`. Quem chama já
 * conferiu o validador; validado_por/validado_em: o trigger OBRAS_SEMANAL grava
 * (e-mail da sessão, now()). Atualiza `dados.semanal` com o congelado.
 */
async function congelarEValidar(supabase: SupabaseClient, obraId: string, id: string, dados: DadosSemanal): Promise<Erro | null> {
  // Congela o conteúdo validado (cliente, interno, fotos): reenvio e "Abrir PDF" saem dele.
  const conteudo = await congelarSemanal(supabase, dados)
  const { data, error } = await supabase
    .from('obras_semanal')
    .update({ estado: 'validado', conteudo })
    .eq('id', id)
    .eq('obra_id', obraId)
    .eq('estado', 'rascunho')
    .select('*')
    .maybeSingle()
  if (error) return erroBanco('validar o relatório', error)
  if (!data) return falha(JA_VALIDADO)
  dados.semanal = { ...semanalRowDe(data as Linha), conteudo }
  revalidar(obraId)
  return null
}

export async function salvarObservacoesSemanalAction(obraId: string, segunda: string, observacoes: string): Promise<Resultado> {
  const a = await autorizar(obraId)
  if ('ok' in a) return a
  const s = semanaDoRelatorio(String(segunda), hojeISO())
  if (!s.ok) return falha(s.erro)
  const texto = (typeof observacoes === 'string' ? observacoes : '').trim()
  if (texto.length > MAX_OBSERVACOES) return falha(`Observações longas demais (até ${MAX_OBSERVACOES.toLocaleString('pt-BR')} caracteres)`)

  const { data: atual, error: errA } = await a.supabase
    .from('obras_semanal')
    .select('id, estado')
    .eq('obra_id', a.obraId)
    .eq('semana_inicio', segunda)
    .maybeSingle()
  if (errA) return erroBanco('ler o relatório', errA)
  if (atual) {
    if ((atual as Linha).estado !== 'rascunho') return falha(JA_VALIDADO)
    const { data, error } = await a.supabase
      .from('obras_semanal')
      .update({ observacoes: texto || null })
      .eq('id', (atual as Linha).id)
      .eq('obra_id', a.obraId)
      .eq('estado', 'rascunho')
      .select('id')
      .maybeSingle()
    if (error) return erroBanco('salvar as observações', error)
    if (!data) return falha(JA_VALIDADO)
  } else {
    const { error } = await a.supabase
      .from('obras_semanal')
      .insert({ obra_id: a.obraId, semana_inicio: segunda, observacoes: texto || null })
    if (error) return erroBanco('salvar as observações', error)
  }
  revalidar(a.obraId)
  return { ok: true }
}

/** Rascunho das observações com IA, a partir SÓ do conteúdo do cliente. Não grava. */
export async function sugerirObservacoesIaAction(obraId: string, segunda: string): Promise<ResultadoIa> {
  const a = await autorizar(obraId)
  if ('ok' in a) return a
  if (!iaDisponivel()) return falha(SEM_IA)
  const l = await lerDadosSemanal(a.supabase, a.obraId, String(segunda), hojeISO())
  if (!l.ok) return falha(l.erro)
  return sugerirObservacoes(resumoParaIa(conteudoSemanalDe(l.dados, 'cliente')))
}

/** Só valida (engenheiro/admin): congela o que está SALVO, sem enviar; o envio fica para qualquer responsável. */
export async function validarSemanalAction(obraId: string, segunda: string): Promise<Resultado> {
  const a = await autorizar(obraId)
  if ('ok' in a) return a
  if (!a.validador) return falha(SO_VALIDADOR_RELATORIO)
  const hoje = hojeISO()
  const s = semanaDoRelatorio(String(segunda), hoje)
  if (!s.ok) return falha(s.erro)

  const { data: rowL, error } = await a.supabase
    .from('obras_semanal')
    .select('id, estado')
    .eq('obra_id', a.obraId)
    .eq('semana_inicio', segunda)
    .maybeSingle()
  if (error) return erroBanco('ler o relatório', error)
  if (!rowL) return falha(SEM_RASCUNHO)
  const row = rowL as Linha
  if (row.estado !== 'rascunho') return falha(JA_VALIDADO)

  // Lido do banco: as observações são as SALVAS, nunca as do navegador.
  const l = await lerDadosSemanal(a.supabase, a.obraId, String(segunda), hoje)
  if (!l.ok) return falha(l.erro)
  const e = await congelarEValidar(a.supabase, a.obraId, row.id, l.dados)
  if (e) return e
  return { ok: true }
}

export async function validarEEnviarSemanalAction(obraId: string, segunda: string): Promise<ResultadoEnvio> {
  const a = await autorizar(obraId)
  if ('ok' in a) return a
  const { supabase } = a
  const hoje = hojeISO()
  const s = semanaDoRelatorio(String(segunda), hoje)
  if (!s.ok) return falha(s.erro)

  const { data: rowL, error: errS } = await supabase
    .from('obras_semanal')
    .select('*')
    .eq('obra_id', a.obraId)
    .eq('semana_inicio', segunda)
    .maybeSingle()
  if (errS) return erroBanco('ler o relatório', errS)
  if (!rowL) return falha(SEM_RASCUNHO)
  const row = rowL as Linha
  let estado = String(row.estado)
  // Tela velha: quem não valida só envia o que já foi validado.
  if (estado === 'rascunho' && !a.validador) return falha(SO_VALIDADOR_RELATORIO)

  const { data: dest, error: errD } = await supabase
    .from('obras_destinatario')
    .select('email, lado')
    .eq('obra_id', a.obraId)
    .eq('ativo', true)
    .contains('tipos', ['semanal'])
  if (errD) return erroBanco('ler os destinatários', errD)
  const doLado = (lado: Lado) =>
    ((dest ?? []) as Linha[]).filter((d) => d.lado === lado).map((d) => String(d.email ?? '').trim()).filter(Boolean)
  const cadastrados = { cliente: doLado('cliente'), interno: doLado('interno') }
  if (!cadastrados.cliente.length) return falha(SEM_DESTINATARIO_CLIENTE)

  // Lido do banco: as observações são as SALVAS, nunca as do navegador. Já validado: vem o congelado.
  const l = await lerDadosSemanal(supabase, a.obraId, String(segunda), hoje)
  if (!l.ok) return falha(estado === 'rascunho' ? l.erro : `${VALIDADO_MAS}: ${l.erro}`)

  if (estado === 'rascunho') {
    const e = await congelarEValidar(supabase, a.obraId, row.id, l.dados)
    if (e) return e
    estado = 'validado'
  }

  const { data: envL, error: errE } = await supabase.from('obras_envio').select('lado, destinatarios').eq('semanal_id', row.id)
  if (errE) return falha(`${VALIDADO_MAS}: não deu para ler os envios anteriores (${errE.message})`)
  const jaRecebeu = (lado: Lado) =>
    new Set(
      ((envL ?? []) as Linha[])
        .filter((e) => e.lado === lado)
        .flatMap((e) => ((e.destinatarios ?? []) as string[]).map((x) => x.trim().toLowerCase())),
    )
  const pendentes = {
    cliente: cadastrados.cliente.filter((x) => !jaRecebeu('cliente').has(x.toLowerCase())),
    interno: cadastrados.interno.filter((x) => !jaRecebeu('interno').has(x.toLowerCase())),
  }
  const marcarEnviado = async () => {
    const { error } = await supabase
      .from('obras_semanal')
      .update({ estado: 'enviado' })
      .eq('id', row.id)
      .eq('obra_id', a.obraId)
      .eq('estado', 'validado')
    return error ? `não deu para marcar o relatório como enviado (${error.message})` : null
  }
  if (!pendentes.cliente.length && !pendentes.interno.length) {
    if (estado === 'validado' && jaRecebeu('cliente').size > 0) {
      const e = await marcarEnviado()
      if (e) return falha(`${VALIDADO_MAS}: ${e}`)
      revalidar(a.obraId)
    }
    return { ok: true, enviados: 0 }
  }

  let pdf: Buffer
  let nomeArquivo: string
  let fotos: number
  try {
    const p = await dadosPdfSemanal(supabase, l.dados)
    pdf = await renderizarSemanal(p.dados)
    nomeArquivo = p.nomeArquivo
    fotos = p.dados.fotos.length
  } catch (e) {
    return falha(`${VALIDADO_MAS}: não deu para gerar o PDF (${e instanceof Error ? e.message : 'erro'})`)
  }

  let enviados = 0
  let clienteRecebeu = false
  const problemas: string[] = []
  for (const lado of ['cliente', 'interno'] as const) {
    const para = pendentes[lado]
    if (!para.length) continue
    const msg = montarEmailSemanal(conteudoSemanalDe(l.dados, lado), { fotos, linkObra: linkPortalObra() })
    const r = await enviarEmail({ para, ...msg, anexos: [{ nome: nomeArquivo, conteudo: pdf }] })
    enviados += r.aceitos.length
    if (lado === 'cliente' && r.aceitos.length) clienteRecebeu = true
    const detalhe = r.falhas.length ? `Falhou: ${r.falhas.map((f) => `${f.para} (${f.erro})`).join(', ')}` : null
    if (detalhe) problemas.push(`${lado} — ${detalhe}`)
    // enviado_por vem do JWT (trigger obras_envio_autor).
    const { error } = await supabase.from('obras_envio').insert({
      obra_id: a.obraId,
      tipo: 'semanal',
      referencia: segunda,
      semanal_id: row.id,
      lado,
      destinatarios: r.aceitos,
      resultado: r.falhas.length ? 'falha' : 'ok',
      detalhe,
    })
    if (error) problemas.push(`registro do envio (${lado}) falhou: ${error.message}`)
  }
  if (clienteRecebeu && estado === 'validado') {
    const e = await marcarEnviado()
    if (e) problemas.push(e)
  }
  revalidar(a.obraId)

  if (enviados === 0) return falha(`${VALIDADO_MAS}: ${problemas.join(' · ')}`)
  if (problemas.length) return { ok: false, erro: `Enviado a ${enviados} destinatário(s), mas: ${problemas.join(' · ')}`, enviados }
  return { ok: true, enviados }
}
