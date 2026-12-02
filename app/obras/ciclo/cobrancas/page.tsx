/**
 * Ciclo do cliente: cobranças do agente, contatos e configuração — `/obras/ciclo/cobrancas`.
 * A página confere o acesso (o layout não confere). Erro de leitura = mensagem, nunca tela vazia.
 * A prévia do extrato é montada aqui, com os dados de hoje, e não envia nada.
 */
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { isAdmin } from '@/lib/auth/roles'
import { EstadoVazio } from '../../_ui/primitivos'
import { decidirExtrato, itensDoExtrato, type ConfigCliente, type DecisaoExtrato } from '../_lib/cobranca'
import { montarExtratoCliente } from '../_lib/emails'
import { hojeSaoPaulo } from '../_lib/hoje'
import { lerContatos, lerOsDoCiclo } from '../_lib/leitura'
import Cobrancas, { type ClienteLinha, type EnvioLinha } from './_cobrancas'

export const dynamic = 'force-dynamic'

const CLIENTES = ['DPSP', 'D1000'] as const

type LinhaCliente = {
  cliente: string
  extrato: ConfigCliente['extrato']
  ensaio_ate: string | null
  inclui_liberacao: boolean
  responder_para: string | null
}
type LinhaEnvio = {
  id: string
  tipo: EnvioLinha['tipo']
  cliente: string | null
  modo: string
  destinatarios_efetivos: string[] | null
  resultado: string
  detalhe: string | null
  enviado_em: string
}

export default async function CobrancasPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user?.email || !(await hasSystemAccess(supabase, user.email, 'obras'))) {
    return <EstadoVazio>Esta tela é de quem é responsável pelas obras</EstadoVazio>
  }

  const [admin, cfg, cli, contatos, oss, envios] = await Promise.all([
    isAdmin(supabase, user.email),
    supabase.from('obras_ciclo_config').select('email_gabriel, emails_diretoria').eq('id', 1).maybeSingle(),
    supabase.from('obras_ciclo_cliente').select('cliente, extrato, ensaio_ate, inclui_liberacao, responder_para').order('cliente'),
    lerContatos(supabase),
    lerOsDoCiclo(supabase),
    supabase
      .from('obras_ciclo_envio')
      .select('id, tipo, cliente, modo, destinatarios_efetivos, resultado, detalhe, enviado_em')
      .order('enviado_em', { ascending: false })
      .limit(30),
  ])
  if (cfg.error) return <EstadoVazio>Não deu para carregar a configuração das cobranças.</EstadoVazio>
  if (cli.error) return <EstadoVazio>Não deu para carregar a configuração dos clientes.</EstadoVazio>
  if ('error' in contatos) return <EstadoVazio>{contatos.error}</EstadoVazio>
  if ('error' in oss) return <EstadoVazio>{oss.error}</EstadoVazio>
  if (envios.error) return <EstadoVazio>Não deu para carregar o histórico de envios.</EstadoVazio>

  const emailGabriel = (cfg.data as { email_gabriel: string | null } | null)?.email_gabriel ?? null
  const emailsDiretoria = (cfg.data as { emails_diretoria: string[] | null } | null)?.emails_diretoria ?? []
  const hoje = hojeSaoPaulo()

  const linhasCli = (cli.data ?? []) as LinhaCliente[]
  const clientes: ClienteLinha[] = CLIENTES.map((nome) => {
    const l = linhasCli.find((x) => x.cliente === nome)
    const config: ConfigCliente = {
      cliente: nome,
      extrato: l?.extrato ?? 'desligado',
      ensaioAte: l?.ensaio_ate ?? null,
      incluiLiberacao: l?.inclui_liberacao ?? false,
      responderPara: l?.responder_para ?? null,
    }
    const itens = itensDoExtrato(oss.data, config, hoje)
    const decisao: DecisaoExtrato = decidirExtrato(config, contatos.data, emailGabriel, hoje)
    const email = montarExtratoCliente({
      cliente: nome,
      itens,
      ensaio: decisao.modo !== 'ativo',
      iriaPara: decisao.modo === 'ensaio' ? decisao.iriaPara : decisao.modo === 'ativo' ? [...decisao.para, ...decisao.copia] : [],
      hoje,
      aviso: decisao.modo === 'ensaio' ? decisao.aviso : undefined,
    })
    return { config, decisao, qtdItens: itens.length, assunto: email.assunto, html: email.html, existe: !!l }
  })

  const historico: EnvioLinha[] = ((envios.data ?? []) as LinhaEnvio[]).map((e) => ({
    id: e.id,
    tipo: e.tipo,
    cliente: e.cliente,
    modo: e.modo,
    para: e.destinatarios_efetivos ?? [],
    resultado: e.resultado,
    detalhe: e.detalhe,
    enviadoEm: e.enviado_em,
  }))

  return (
    <Cobrancas
      admin={admin}
      hoje={hoje}
      emailGabriel={emailGabriel}
      emailsDiretoria={emailsDiretoria}
      clientes={clientes}
      contatos={contatos.data}
      historico={historico}
    />
  )
}
