/**
 * Cobranças agendadas do Ciclo do cliente (spec §6.5), chamadas pelo pg_cron
 * (`sdd-sql-obras-ciclo-cliente-cron.sql`) com {"tipo":"extrato"|"gabriel"|"diretoria"}.
 *
 * Falha fechado: erro de leitura → nada é enviado e o erro fica gravado em
 * `obras_ciclo_envio` (resultado 'nao_enviado'). Cada envio vira uma linha; o
 * mesmo (tipo, cliente, dia) já enviado (ok ou parcial) não sai de novo. Falha
 * de SMTP → uma nova tentativa após 60 s, só para quem falhou (padrão do
 * relatório diário). Cliente com o extrato desligado não gera linha.
 */

import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { autorizacaoDoCronValida } from '@/app/api/obras/sincronizar/route'
import { enviarEmail } from '@/app/obras/obras/_lib/enviar'
import { ROTULO_CAMPO, type CampoHistorico } from '@/app/obras/_lib/historico'
import { lerTodasAsLinhas } from '@/app/obras/_lib/ler-paginas'
import {
  decidirExtrato,
  extratoLigado,
  faltasDoExtrato,
  itemDaOS,
  itensDoExtrato,
  type ConfigCliente,
} from '@/app/obras/ciclo/_lib/cobranca'
import { montarExtratoCliente, montarResumoDiretoria, montarResumoGabriel, type ItemExtrato } from '@/app/obras/ciclo/_lib/emails'
import { NOME_ETAPA } from '@/app/obras/ciclo/_lib/formato'
import { hojeSaoPaulo } from '@/app/obras/ciclo/_lib/hoje'
import { lerContatos, lerOsDoCiclo, lerUltimasConferencias } from '@/app/obras/ciclo/_lib/leitura'
import { diasNaEtapa, montarPainelCiclo, type Soma } from '@/app/obras/ciclo/_lib/painel'
import type { OsCiclo } from '@/app/obras/ciclo/_lib/tipos'
import { estaPulada, vezDaOS } from '@/app/obras/ciclo/_lib/vez'

export const runtime = 'nodejs'
export const maxDuration = 180

const LOG = '[ciclo-cobrancas]'
const ESPERA_NOVA_TENTATIVA_MS = 60_000
const DIA_MS = 86_400_000

type Tipo = 'extrato' | 'gabriel' | 'diretoria'
type Resultado<T> = { data: T } | { error: string }
type Envio = {
  tipo: Tipo
  cliente: string | null
  referencia: string
  modo: 'ensaio' | 'ativo' | 'interno'
  destinatarios_previstos: string[]
  destinatarios_efetivos: string[]
  itens: unknown[]
  totais: Record<string, unknown>
  resultado: 'ok' | 'falha' | 'parcial' | 'nao_enviado'
  detalhe: string | null
}
type Saida = { erro: boolean; envios: { cliente: string | null; resultado: Envio['resultado'] | 'ja_enviado'; detalhe?: string | null }[] }
type Config = { emailGabriel: string | null; emailsDiretoria: string[]; diasParadaAlerta: number }
type Email = { assunto: string; html: string; texto: string }

const unicos = (xs: string[]) => [...new Set(xs.map((x) => x.trim().toLowerCase()).filter(Boolean))]
const erros = (...rs: Resultado<unknown>[]) => rs.flatMap((r) => ('error' in r ? [r.error] : [])).join('; ')
const juntar = (...partes: (string | null | undefined)[]) => partes.filter(Boolean).join(' ') || null
const somar = (centavos: number[]): Soma => ({ qtd: centavos.length, centavos: centavos.reduce((a, c) => a + c, 0) })
const centavosDe = (valor: number | null | undefined) => Math.round((valor ?? 0) * 100)
const porDiasDesc = (a: { dias: number | null }, b: { dias: number | null }) => (b.dias ?? -1) - (a.dias ?? -1)

function menosDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / DIA_MS)

const naoEnviado = (tipo: Tipo, cliente: string | null, referencia: string, modo: Envio['modo'], detalhe: string): Envio => ({
  tipo, cliente, referencia, modo, destinatarios_previstos: [], destinatarios_efetivos: [], itens: [], totais: {},
  resultado: 'nao_enviado', detalhe,
})

const linhaDoItem = (i: ItemExtrato) => ({ obra_id: i.obraId, os: i.os, loja: i.loja, etapa: i.etapa, dias: i.dias, centavos: i.centavos })

async function gravar(admin: SupabaseClient, s: Saida, e: Envio) {
  const { error } = await admin.from('obras_ciclo_envio').insert(e)
  if (error) {
    s.erro = true
    console.error(`${LOG} ${e.tipo} ${e.cliente ?? ''}: resultado ${e.resultado}, mas a linha não foi gravada: ${error.message}`)
  }
  s.envios.push({ cliente: e.cliente, resultado: e.resultado, detalhe: juntar(e.detalhe, error ? `(não gravado: ${error.message})` : null) })
}

async function enviarComNovaTentativa(email: Email, para: string[], extras: { responderPara?: string; nomeRemetente?: string } = {}) {
  const base = { ...email, anexos: [], ...extras }
  const primeira = await enviarEmail({ ...base, para })
  if (!primeira.falhas.length) return { aceitos: primeira.aceitos, falhas: [] as { para: string; erro: string }[] }
  await new Promise((r) => setTimeout(r, ESPERA_NOVA_TENTATIVA_MS))
  const segunda = await enviarEmail({ ...base, para: primeira.falhas.map((f) => f.para) })
  return { aceitos: [...primeira.aceitos, ...segunda.aceitos], falhas: segunda.falhas }
}

const resultadoDoEnvio = (para: string[], aceitos: string[]): Envio['resultado'] =>
  aceitos.length >= para.length ? 'ok' : aceitos.length ? 'parcial' : 'falha'
const detalheDasFalhas = (falhas: { para: string; erro: string }[]) =>
  falhas.length ? `Falharam: ${falhas.map((f) => `${f.para} (${f.erro})`).join(', ')}.` : null

// ---------- leituras ----------

async function lerConfig(admin: SupabaseClient): Promise<Resultado<Config>> {
  const { data, error } = await admin
    .from('obras_ciclo_config')
    .select('email_gabriel, emails_diretoria, dias_parada_alerta')
    .eq('id', 1)
  if (error) return { error: `Falha ao ler a configuração do ciclo: ${error.message}` }
  const l = (data ?? [])[0] as { email_gabriel: string | null; emails_diretoria: string[] | null; dias_parada_alerta: number } | undefined
  if (!l) return { error: 'Configuração do ciclo não encontrada' }
  return {
    data: {
      emailGabriel: l.email_gabriel?.trim() || null,
      emailsDiretoria: unicos(l.emails_diretoria ?? []),
      diasParadaAlerta: l.dias_parada_alerta,
    },
  }
}

async function lerClientes(admin: SupabaseClient): Promise<Resultado<ConfigCliente[]>> {
  const { data, error } = await admin
    .from('obras_ciclo_cliente')
    .select('cliente, extrato, ensaio_ate, inclui_liberacao, responder_para')
    .order('cliente')
  if (error) return { error: `Falha ao ler a configuração dos clientes: ${error.message}` }
  type L = { cliente: string; extrato: ConfigCliente['extrato']; ensaio_ate: string | null; inclui_liberacao: boolean; responder_para: string | null }
  return {
    data: ((data ?? []) as L[]).map((l) => ({
      cliente: l.cliente,
      extrato: l.extrato,
      ensaioAte: l.ensaio_ate,
      incluiLiberacao: l.inclui_liberacao,
      responderPara: l.responder_para,
    })),
  }
}

/** Clientes ('' = sem cliente) que já têm envio ok ou parcial deste tipo hoje. */
async function jaEnviadosHoje(admin: SupabaseClient, tipo: Tipo, hoje: string): Promise<Resultado<Set<string>>> {
  const { data, error } = await admin
    .from('obras_ciclo_envio')
    .select('cliente')
    .eq('tipo', tipo)
    .eq('referencia', hoje)
    .in('resultado', ['ok', 'parcial'])
  if (error) return { error: `Falha ao ler os envios de hoje: ${error.message}` }
  return { data: new Set(((data ?? []) as { cliente: string | null }[]).map((l) => l.cliente ?? '')) }
}

/** Mudanças dos blocos Esteira e Autorização desde `desde`, só de OS SPOT. */
async function lerMudancas(admin: SupabaseClient, desde: string): Promise<Resultado<{ os: string; texto: string }[]>> {
  type L = { id: string; campo: string; de: string | null; para: string | null; created_at: string; obras_obra: { os: string | null } | null }
  const { data, error } = await lerTodasAsLinhas<L>((de, ate, estavel) => {
    const q = admin
      .from('obras_historico')
      .select('id, campo, de, para, created_at, obras_obra!inner(os, modalidade)')
      .in('bloco', ['Esteira', 'Autorização'])
      .gte('created_at', desde)
      .eq('obras_obra.modalidade', 'spot')
    return (estavel ? q.order('id') : q).range(de, ate) as never
  })
  if (error || !data) return { error: `Falha ao ler o histórico das OS: ${error?.message ?? 'sem dados'}` }
  return {
    data: [...data]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((l) => ({
        os: l.obras_obra?.os ?? '—',
        texto: `${ROTULO_CAMPO[l.campo as CampoHistorico] ?? l.campo}: ${l.de ?? '—'} → ${l.para ?? '—'}`,
      })),
  }
}

const NOME_RESULTADO: Record<Envio['resultado'], string> = {
  ok: 'enviado', parcial: 'enviado em parte', falha: 'falhou', nao_enviado: 'não enviado',
}

async function lerUltimosExtratos(admin: SupabaseClient): Promise<Resultado<{ cliente: string; resultado: string; data: string }[]>> {
  const { data, error } = await admin
    .from('obras_ciclo_envio')
    .select('cliente, referencia, modo, resultado, detalhe')
    .eq('tipo', 'extrato')
    .order('enviado_em', { ascending: false })
    .limit(50)
  if (error) return { error: `Falha ao ler os extratos enviados: ${error.message}` }
  type L = { cliente: string | null; referencia: string; modo: Envio['modo']; resultado: Envio['resultado']; detalhe: string | null }
  const ultimos = new Map<string, { cliente: string; resultado: string; data: string }>()
  for (const e of (data ?? []) as L[]) {
    const cliente = e.cliente ?? '—'
    if (ultimos.has(cliente)) continue
    const resultado = `${NOME_RESULTADO[e.resultado] ?? e.resultado}${e.modo === 'ensaio' ? ' (ensaio, só ao Gabriel)' : ''}${e.detalhe ? `: ${e.detalhe}` : ''}`
    ultimos.set(cliente, { cliente, resultado, data: e.referencia })
  }
  return { data: [...ultimos.values()] }
}

/** OS SPOT com aprovação gravada desde `desde` (linhas `os_aprovada_em` com data), uma vez cada. */
async function lerAprovadas(admin: SupabaseClient, desde: string): Promise<Resultado<Soma>> {
  type L = { id: string; obra_id: string; para: string | null; obras_obra: { valor: number | null } | null }
  const { data, error } = await lerTodasAsLinhas<L>((de, ate, estavel) => {
    const q = admin
      .from('obras_historico')
      .select('id, obra_id, para, obras_obra!inner(valor, modalidade)')
      .eq('campo', 'os_aprovada_em')
      .gte('created_at', desde)
      .eq('obras_obra.modalidade', 'spot')
    return (estavel ? q.order('id') : q).range(de, ate) as never
  })
  if (error || !data) return { error: `Falha ao ler as aprovações da semana: ${error?.message ?? 'sem dados'}` }
  const porObra = new Map<string, number>()
  for (const l of data) if (l.para) porObra.set(l.obra_id, centavosDe(l.obras_obra?.valor))
  return { data: somar([...porObra.values()]) }
}

type Faturada = { valor: number | null; marco_faturou: string; marco_exec_fim: string | null }

async function lerFaturadas(admin: SupabaseClient, desde: string, ate: string): Promise<Resultado<Faturada[]>> {
  const { data, error } = await lerTodasAsLinhas<Faturada & { id: string }>((de, fim, estavel) => {
    const q = admin
      .from('obras_obra')
      .select('id, valor, marco_faturou, marco_exec_fim')
      .eq('modalidade', 'spot')
      .gte('marco_faturou', desde)
      .lte('marco_faturou', ate)
    return (estavel ? q.order('id') : q).range(de, fim) as never
  })
  if (error || !data) return { error: `Falha ao ler as OS faturadas: ${error?.message ?? 'sem dados'}` }
  return { data }
}

async function lerCobrancasDaSemana(admin: SupabaseClient, inicio: string, fim: string): Promise<Resultado<{ cliente: string; data: string; modo: string }[]>> {
  const { data, error } = await admin
    .from('obras_ciclo_envio')
    .select('cliente, referencia, modo, destinatarios_efetivos')
    .eq('tipo', 'extrato')
    .in('resultado', ['ok', 'parcial'])
    .gte('referencia', inicio)
    .lte('referencia', fim)
    .order('referencia')
  if (error) return { error: `Falha ao ler as cobranças da semana: ${error.message}` }
  type L = { cliente: string | null; referencia: string; modo: Envio['modo']; destinatarios_efetivos: string[] | null }
  return {
    data: ((data ?? []) as L[]).map((l) => ({
      cliente: l.cliente ?? '—',
      data: l.referencia,
      modo: l.modo === 'ensaio' ? 'ensaio, só ao Gabriel' : `ao cliente: ${(l.destinatarios_efetivos ?? []).join(', ')}`,
    })),
  }
}

/** `totais.atual` do último resumo da diretoria que saiu. */
async function lerAnterior(admin: SupabaseClient): Promise<Resultado<Soma | null>> {
  const { data, error } = await admin
    .from('obras_ciclo_envio')
    .select('totais')
    .eq('tipo', 'diretoria')
    .in('resultado', ['ok', 'parcial'])
    .order('enviado_em', { ascending: false })
    .limit(1)
  if (error) return { error: `Falha ao ler o resumo anterior da diretoria: ${error.message}` }
  const atual = ((data ?? [])[0] as { totais: { atual?: Soma } | null } | undefined)?.totais?.atual
  return { data: atual ?? null }
}

// ---------- os três envios ----------

async function cobrarExtratos(admin: SupabaseClient, hoje: string, s: Saida) {
  const [clientes, config, contatos, oss, ja] = await Promise.all([
    lerClientes(admin), lerConfig(admin), lerContatos(admin), lerOsDoCiclo(admin), jaEnviadosHoje(admin, 'extrato', hoje),
  ])
  if ('error' in clientes) {
    s.erro = true
    return gravar(admin, s, naoEnviado('extrato', null, hoje, 'ativo', clientes.error))
  }
  const ligados = clientes.data.filter(extratoLigado)
  const modoDoEstado = (c: ConfigCliente) => (c.extrato === 'ensaio' ? 'ensaio' : 'ativo')
  if ('error' in config || 'error' in contatos || 'error' in oss || 'error' in ja) {
    s.erro = true
    const detalhe = erros(config, contatos, oss, ja)
    for (const c of ligados) await gravar(admin, s, naoEnviado('extrato', c.cliente, hoje, modoDoEstado(c), detalhe))
    return
  }

  for (const cfg of ligados) {
    if (ja.data.has(cfg.cliente)) {
      s.envios.push({ cliente: cfg.cliente, resultado: 'ja_enviado' })
      continue
    }
    const decisao = decidirExtrato(cfg, contatos.data, config.data.emailGabriel, hoje)
    if (decisao.modo === 'nao_envia') {
      await gravar(admin, s, naoEnviado('extrato', cfg.cliente, hoje, modoDoEstado(cfg), decisao.motivo))
      continue
    }
    const itens = itensDoExtrato(oss.data, cfg, hoje)
    if (!itens.length) {
      await gravar(admin, s, naoEnviado('extrato', cfg.cliente, hoje, decisao.modo, 'Nenhuma OS a cobrar.'))
      continue
    }
    const ensaio = decisao.modo === 'ensaio'
    const para = ensaio ? decisao.para : unicos([...decisao.para, ...decisao.copia])
    const email = montarExtratoCliente({
      cliente: cfg.cliente,
      itens,
      ensaio,
      iriaPara: ensaio ? decisao.iriaPara : [],
      hoje,
      aviso: ensaio ? decisao.aviso : undefined,
    })
    const r = await enviarComNovaTentativa(email, para, {
      nomeRemetente: 'Gabriel · Manfac',
      ...(decisao.modo === 'ativo' ? { responderPara: decisao.responderPara } : {}),
    })
    await gravar(admin, s, {
      tipo: 'extrato',
      cliente: cfg.cliente,
      referencia: hoje,
      modo: decisao.modo,
      destinatarios_previstos: ensaio ? decisao.iriaPara : para,
      destinatarios_efetivos: r.aceitos,
      itens: itens.map(linhaDoItem),
      totais: {
        ...somar(itens.map((i) => i.centavos)),
        aprovarOS: somar(itens.filter((i) => i.etapa === 'aprovarOS').map((i) => i.centavos)),
        pendFat: somar(itens.filter((i) => i.etapa === 'pendFat').map((i) => i.centavos)),
      },
      resultado: resultadoDoEnvio(para, r.aceitos),
      detalhe: juntar(ensaio ? decisao.aviso : null, detalheDasFalhas(r.falhas)),
    })
  }
}

/** Config e "já saiu hoje?" dos resumos internos. Devolve os destinatários, ou null quando não há o que enviar. */
async function prepararInterno(admin: SupabaseClient, tipo: 'gabriel' | 'diretoria', hoje: string, s: Saida) {
  const [config, ja] = await Promise.all([lerConfig(admin), jaEnviadosHoje(admin, tipo, hoje)])
  if ('error' in config || 'error' in ja) {
    s.erro = true
    await gravar(admin, s, naoEnviado(tipo, null, hoje, 'interno', erros(config, ja)))
    return null
  }
  if (ja.data.has('')) {
    s.envios.push({ cliente: null, resultado: 'ja_enviado' })
    return null
  }
  const para = tipo === 'gabriel' ? (config.data.emailGabriel ? [config.data.emailGabriel] : []) : config.data.emailsDiretoria
  if (!para.length) {
    await gravar(admin, s, naoEnviado(tipo, null, hoje, 'interno', tipo === 'gabriel' ? 'sem e-mail do Gabriel' : 'sem e-mails da Diretoria'))
    return null
  }
  return { para, config: config.data }
}

async function resumirParaGabriel(admin: SupabaseClient, hoje: string, s: Saida) {
  const p = await prepararInterno(admin, 'gabriel', hoje, s)
  if (!p) return
  const [oss, conferencias, contatos, clientes, mudancas, extratos] = await Promise.all([
    lerOsDoCiclo(admin), lerUltimasConferencias(admin), lerContatos(admin), lerClientes(admin),
    lerMudancas(admin, new Date(Date.now() - DIA_MS).toISOString()), lerUltimosExtratos(admin),
  ])
  if ('error' in oss || 'error' in conferencias || 'error' in contatos || 'error' in clientes || 'error' in mudancas || 'error' in extratos) {
    s.erro = true
    return gravar(admin, s, naoEnviado('gabriel', null, hoje, 'interno', erros(oss, conferencias, contatos, clientes, mudancas, extratos)))
  }

  const painel = montarPainelCiclo(oss.data, conferencias.data, hoje)
  // o resumo do Gabriel continua listando as puladas como antes (nota emitida, OS fora de Pendente faturamento)
  const puladas = oss.data.filter(estaPulada)
  const paradas30 = oss.data
    .filter((o) => !estaPulada(o))
    .map((o) => itemDaOS(o, hoje))
    .filter((i) => i.dias !== null && i.dias > p.config.diasParadaAlerta)
    .sort(porDiasDesc)
  const conferenciasVencidas = painel.conferencias.filter((c) => c.vencida).map((c) => ({ cliente: c.cliente, dias: c.dias }))
  const clientesSemContato = clientes.data.flatMap((c) => {
    const faltas = faltasDoExtrato(c, contatos.data)
    return faltas.length ? [`${c.cliente}: ${faltas.join('; ')}`] : []
  })
  const email = montarResumoGabriel({
    hoje,
    mudancas: mudancas.data,
    paradas30,
    puladas: puladas.map((o) => ({ os: o.os ?? '—', etapa: NOME_ETAPA[o.etapa] })),
    conferenciasVencidas,
    clientesSemContato,
    ultimoExtrato: extratos.data,
  })
  const r = await enviarComNovaTentativa(email, p.para)
  await gravar(admin, s, {
    tipo: 'gabriel',
    cliente: null,
    referencia: hoje,
    modo: 'interno',
    destinatarios_previstos: p.para,
    destinatarios_efetivos: r.aceitos,
    itens: paradas30.map(linhaDoItem),
    totais: {
      mudancas: mudancas.data.length,
      paradas30: paradas30.length,
      puladas: puladas.length,
      conferenciasVencidas: conferenciasVencidas.length,
      clientesComFalta: clientesSemContato.length,
    },
    resultado: resultadoDoEnvio(p.para, r.aceitos),
    detalhe: detalheDasFalhas(r.falhas),
  })
}

async function resumirParaDiretoria(admin: SupabaseClient, hoje: string, s: Saida) {
  const p = await prepararInterno(admin, 'diretoria', hoje, s)
  if (!p) return
  const inicio = menosDias(hoje, 6)
  const [oss, aprovadas, faturadas, cobrancas, anterior] = await Promise.all([
    lerOsDoCiclo(admin),
    lerAprovadas(admin, `${inicio}T00:00:00-03:00`),
    lerFaturadas(admin, menosDias(hoje, 29), hoje),
    lerCobrancasDaSemana(admin, inicio, hoje),
    lerAnterior(admin),
  ])
  if ('error' in oss || 'error' in aprovadas || 'error' in faturadas || 'error' in cobrancas || 'error' in anterior) {
    s.erro = true
    return gravar(admin, s, naoEnviado('diretoria', null, hoje, 'interno', erros(oss, aprovadas, faturadas, cobrancas, anterior)))
  }

  const atual = montarPainelCiclo(oss.data, [], hoje).total
  const faturadasNaSemana = somar(faturadas.data.filter((f) => f.marco_faturou >= inicio).map((f) => centavosDe(f.valor)))
  const tempos = faturadas.data.flatMap((f) => (f.marco_exec_fim ? [diasEntre(f.marco_exec_fim, f.marco_faturou)] : []))
  const tempoMedioDias = tempos.length ? Math.round(tempos.reduce((a, t) => a + t, 0) / tempos.length) : null
  const top5 = oss.data
    .map((o) => ({ o, dias: diasNaEtapa(o, hoje) }))
    .filter((x): x is { o: OsCiclo; dias: number } => x.dias !== null)
    .sort(porDiasDesc)
    .slice(0, 5)
    .map(({ o, dias }) => {
      const v = vezDaOS(o)
      return { obraId: o.id, os: o.os ?? '—', loja: o.loja ?? '—', dias, dono: v.vez === 'gabriel' ? 'Gabriel' : 'COP', proximoPasso: v.destrava }
    })
  const email = montarResumoDiretoria({
    inicio,
    fim: hoje,
    cobrancas: cobrancas.data,
    aprovadas: aprovadas.data,
    faturadas: faturadasNaSemana,
    atual,
    anterior: anterior.data,
    tempoMedioDias,
    top5,
  })
  const r = await enviarComNovaTentativa(email, p.para)
  await gravar(admin, s, {
    tipo: 'diretoria',
    cliente: null,
    referencia: hoje,
    modo: 'interno',
    destinatarios_previstos: p.para,
    destinatarios_efetivos: r.aceitos,
    itens: top5.map(({ obraId, ...t }) => ({ obra_id: obraId, ...t })),
    totais: { atual, aprovadas: aprovadas.data, faturadas: faturadasNaSemana, tempoMedioDias },
    resultado: resultadoDoEnvio(p.para, r.aceitos),
    detalhe: detalheDasFalhas(r.falhas),
  })
}

export async function POST(request: Request) {
  const segredo = process.env.OBRAS_CRON_SECRET ?? ''
  if (!segredo.trim()) return NextResponse.json({ error: 'OBRAS_CRON_SECRET não configurado' }, { status: 503 })
  if (!autorizacaoDoCronValida(request.headers.get('authorization'), segredo)) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  let tipo: Tipo
  try {
    const corpo = (await request.json()) as { tipo?: unknown } | null
    if (corpo?.tipo !== 'extrato' && corpo?.tipo !== 'gabriel' && corpo?.tipo !== 'diretoria') throw new Error()
    tipo = corpo.tipo
  } catch {
    return NextResponse.json({ error: 'Corpo inválido; tipo deve ser extrato, gabriel ou diretoria' }, { status: 400 })
  }

  const hoje = hojeSaoPaulo()
  const s: Saida = { erro: false, envios: [] }
  try {
    const admin = createAdminClient()
    if (tipo === 'extrato') await cobrarExtratos(admin, hoje, s)
    else if (tipo === 'gabriel') await resumirParaGabriel(admin, hoje, s)
    else await resumirParaDiretoria(admin, hoje, s)
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error(`${LOG} ${tipo} 500 ${msg}`)
    return NextResponse.json({ tipo, envios: s.envios, error: msg }, { status: 500 })
  }

  const status = s.erro ? 500 : s.envios.some((e) => e.resultado === 'falha' || e.resultado === 'parcial') ? 502 : 200
  if (status !== 200) console.error(`${LOG} ${tipo} ${status} ${JSON.stringify(s.envios)}`)
  return NextResponse.json({ tipo, envios: s.envios }, { status })
}
