/**
 * Guardas das Server Actions dos relatórios (semanal e de período) e do
 * analista: sessão → acesso `obras` ou admin → obra lida PELA SESSÃO (RLS) com
 * modalidade 'obra' → papel na obra. Falha fechada em cada passo. O id
 * devolvido é o da linha do banco, não o do navegador.
 *
 * - `autorizarEngenheiroDaObra`: engenheiro da obra ou admin (analista).
 * - `autorizarResponsavelDaObra`: engenheiro, coordenador, controle operacional
 *   ou admin (semanal e relatórios); devolve `validador` (engenheiro ou admin),
 *   que a action confere antes de validar.
 *
 * Módulo comum (não `use server`): exportar daqui não cria endpoint. Só deve
 * ser importado por código de servidor (as actions).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { isAdmin } from '@/lib/auth/roles'
import { COLUNAS_RESPONSAVEIS, papelNaObra } from './responsaveis'

type Erro = { ok: false; erro: string }
type Linha = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
type ErroBanco = (acao: string, e: { message: string; code?: string }) => Erro

/** Sessão → acesso `obras` ou admin → obra OBRA lida pela sessão (RLS), com as colunas pedidas. */
async function obraDaSessao(
  obraId: string,
  colunas: string,
  erroBanco: ErroBanco,
): Promise<{ supabase: SupabaseClient; email: string; admin: boolean; obra: Linha } | Erro> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const email = user?.email?.trim().toLowerCase()
  if (!email) return { ok: false, erro: 'Não autenticado' }
  const admin = await isAdmin(supabase, email)
  if (!admin && !(await hasSystemAccess(supabase, email, 'obras'))) return { ok: false, erro: 'Sem acesso ao Gestão de Obras' }
  const { data, error } = await supabase
    .from('obras_obra')
    .select(`id, modalidade, ${colunas}`)
    .eq('id', obraId)
    .maybeSingle()
  if (error) return erroBanco('ler a obra', error)
  const obra = data as Linha | null
  if (!obra || obra.modalidade !== 'obra') return { ok: false, erro: 'Obra não encontrada' }
  return { supabase, email, admin, obra }
}

export async function autorizarEngenheiroDaObra(
  obraId: string,
  p: {
    /** Mensagem de quem não é o engenheiro nem admin. */
    soEngenheiro: string
    /** Tradução do erro de banco ao ler a obra (a mesma das demais escritas da action). */
    erroBanco: ErroBanco
  },
): Promise<{ supabase: SupabaseClient; obraId: string } | Erro> {
  const s = await obraDaSessao(obraId, 'engenheiro_email', p.erroBanco)
  if ('ok' in s) return s
  const engenheiro = String(s.obra.engenheiro_email ?? '').trim().toLowerCase()
  if (!s.admin && !(engenheiro !== '' && engenheiro === s.email)) return { ok: false, erro: p.soEngenheiro }
  return { supabase: s.supabase, obraId: String(s.obra.id) }
}

export async function autorizarResponsavelDaObra(
  obraId: string,
  p: {
    /** Mensagem de quem não é engenheiro, coordenador, controle operacional nem admin. */
    soResponsavel: string
    /** Tradução do erro de banco ao ler a obra (a mesma das demais escritas da action). */
    erroBanco: ErroBanco
  },
): Promise<{ supabase: SupabaseClient; obraId: string; validador: boolean } | Erro> {
  const s = await obraDaSessao(obraId, COLUNAS_RESPONSAVEIS, p.erroBanco)
  if ('ok' in s) return s
  const papel = papelNaObra(s.obra, s.email, s.admin)
  if (!papel.responsavel) return { ok: false, erro: p.soResponsavel }
  return { supabase: s.supabase, obraId: String(s.obra.id), validador: papel.validador }
}
