'use server'

/**
 * Ações da tela de Cobranças. Toda ação autentica e confere o acesso ao Obras; as de
 * administrador conferem também `isAdmin` ANTES de tocar no banco. Gravam com o cliente do
 * usuário (a RLS vale). Nunca lançam: devolvem `{ error }`. Arquivo 'use server' só exporta
 * função async: os tipos ficam inline.
 */
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { isAdmin } from '@/lib/auth/roles'
import { EMAIL_SIMPLES } from '../../obras/_lib/email-simples'
import { hojeSaoPaulo } from '../_lib/hoje'

type Cliente = 'DPSP' | 'D1000'
type Sb = Awaited<ReturnType<typeof createClient>>

const CLIENTES = ['DPSP', 'D1000']
const PAPEIS = ['aprova', 'libera', 'copia']
const DIAS_DE_ENSAIO = 14
const FALHA = 'Não deu para gravar. Recarregue a página e confira antes de tentar de novo.'

const clienteValido = (c: unknown): c is Cliente => typeof c === 'string' && CLIENTES.includes(c)
const emailOk = (e: unknown): e is string => typeof e === 'string' && EMAIL_SIMPLES.test(e.trim())

async function autorizar(exigeAdmin: boolean): Promise<{ erro: string } | { supabase: Sb }> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user?.email) return { erro: 'Sessão expirada. Entre de novo.' }
    if ((await hasSystemAccess(supabase, user.email, 'obras')) !== true) return { erro: 'Sem acesso ao Gestão de Obras.' }
    if (exigeAdmin && (await isAdmin(supabase, user.email)) !== true) return { erro: 'Só administrador pode fazer isso.' }
    return { supabase }
  } catch {
    return { erro: 'Não deu para confirmar o seu acesso. Tente de novo.' }
  }
}

/** Update que exige pelo menos uma linha afetada: a RLS que nega devolve 0 linhas, sem erro. */
async function atualizar(sb: Sb, tabela: string, dados: Record<string, unknown>, coluna: string, valor: string | number) {
  try {
    const { data, error } = await sb.from(tabela).update(dados).eq(coluna, valor).select()
    if (error) return { error: FALHA }
    if (!data || data.length === 0) return { error: 'Nada foi alterado: o registro não existe ou você não tem permissão.' }
    return { ok: true as const }
  } catch {
    return { error: FALHA }
  }
}

function dataFutura(d: unknown, hoje: string): d is string {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false
  const t = new Date(`${d}T00:00:00Z`)
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d && d > hoje
}

export async function salvarContatoAction(c: {
  id?: string
  cliente: Cliente
  analistaCliente?: string
  nome: string
  email: string
  papeis: string[]
}): Promise<{ ok: true } | { error: string }> {
  const a = await autorizar(false)
  if ('erro' in a) return { error: a.erro }
  if (!c || typeof c !== 'object') return { error: 'Contato inválido.' }
  if (!clienteValido(c.cliente)) return { error: 'Cliente inválido.' }
  const nome = typeof c.nome === 'string' ? c.nome.trim() : ''
  if (!nome) return { error: 'Informe o nome.' }
  if (!emailOk(c.email)) return { error: 'E-mail inválido.' }
  if (!Array.isArray(c.papeis) || !c.papeis.length || !c.papeis.every((p) => PAPEIS.includes(p))) {
    return { error: 'Escolha ao menos um papel: aprova, libera ou copia.' }
  }
  if (c.id !== undefined && typeof c.id !== 'string') return { error: 'Contato inválido.' }
  const analista = typeof c.analistaCliente === 'string' ? c.analistaCliente.trim() : ''
  const dados = {
    cliente: c.cliente,
    analista_cliente: analista || null,
    nome,
    email: c.email.trim().toLowerCase(),
    papeis: [...new Set(c.papeis)],
  }
  if (c.id) return atualizar(a.supabase, 'obras_ciclo_contato', dados, 'id', c.id)
  try {
    const { error } = await a.supabase.from('obras_ciclo_contato').insert(dados)
    return error ? { error: FALHA } : { ok: true }
  } catch {
    return { error: FALHA }
  }
}

export async function desativarContatoAction(id: string): Promise<{ ok: true } | { error: string }> {
  const a = await autorizar(false)
  if ('erro' in a) return { error: a.erro }
  if (typeof id !== 'string' || !id) return { error: 'Contato inválido.' }
  return atualizar(a.supabase, 'obras_ciclo_contato', { ativo: false }, 'id', id)
}

export async function iniciarEnsaioAction(cliente: Cliente): Promise<{ ok: true } | { error: string }> {
  const a = await autorizar(true)
  if ('erro' in a) return { error: a.erro }
  if (!clienteValido(cliente)) return { error: 'Cliente inválido.' }
  const fim = new Date(`${hojeSaoPaulo()}T00:00:00Z`)
  fim.setUTCDate(fim.getUTCDate() + DIAS_DE_ENSAIO)
  return atualizar(a.supabase, 'obras_ciclo_cliente', { extrato: 'ensaio', ensaio_ate: fim.toISOString().slice(0, 10) }, 'cliente', cliente)
}

export async function adiarEnsaioAction(cliente: Cliente, novaData: string): Promise<{ ok: true } | { error: string }> {
  const a = await autorizar(true)
  if ('erro' in a) return { error: a.erro }
  if (!clienteValido(cliente)) return { error: 'Cliente inválido.' }
  if (!dataFutura(novaData, hojeSaoPaulo())) return { error: 'Informe uma data futura.' }
  return atualizar(a.supabase, 'obras_ciclo_cliente', { ensaio_ate: novaData }, 'cliente', cliente)
}

export async function desligarExtratoAction(cliente: Cliente): Promise<{ ok: true } | { error: string }> {
  const a = await autorizar(true)
  if ('erro' in a) return { error: a.erro }
  if (!clienteValido(cliente)) return { error: 'Cliente inválido.' }
  return atualizar(a.supabase, 'obras_ciclo_cliente', { extrato: 'desligado' }, 'cliente', cliente)
}

export async function salvarConfigClienteAction(
  cliente: Cliente,
  c: { incluiLiberacao: boolean; responderPara: string },
): Promise<{ ok: true } | { error: string }> {
  const a = await autorizar(true)
  if ('erro' in a) return { error: a.erro }
  if (!clienteValido(cliente)) return { error: 'Cliente inválido.' }
  if (!c || typeof c.incluiLiberacao !== 'boolean' || typeof c.responderPara !== 'string') return { error: 'Configuração inválida.' }
  const resposta = c.responderPara.trim()
  if (resposta && !emailOk(resposta)) return { error: 'E-mail de resposta inválido.' }
  return atualizar(
    a.supabase,
    'obras_ciclo_cliente',
    { inclui_liberacao: c.incluiLiberacao, responder_para: resposta ? resposta.toLowerCase() : null },
    'cliente',
    cliente,
  )
}

export async function salvarConfigGeralAction(c: {
  emailGabriel: string
  emailsDiretoria: string[]
}): Promise<{ ok: true } | { error: string }> {
  const a = await autorizar(true)
  if ('erro' in a) return { error: a.erro }
  if (!c || typeof c.emailGabriel !== 'string' || !Array.isArray(c.emailsDiretoria)) return { error: 'Configuração inválida.' }
  const gabriel = c.emailGabriel.trim()
  if (gabriel && !emailOk(gabriel)) return { error: 'E-mail do Gabriel inválido.' }
  if (!c.emailsDiretoria.every(emailOk)) return { error: 'Há e-mail inválido na lista da Diretoria.' }
  const diretoria = [...new Set(c.emailsDiretoria.map((e) => e.trim().toLowerCase()))]
  return atualizar(
    a.supabase,
    'obras_ciclo_config',
    { email_gabriel: gabriel ? gabriel.toLowerCase() : null, emails_diretoria: diretoria },
    'id',
    1,
  )
}
