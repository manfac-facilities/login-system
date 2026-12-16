/**
 * Ciclo do cliente: Fila do Gabriel — `/obras/ciclo/fila`.
 * Aceita `?vez=&etapa=&cliente=&espera=` (links do painel). Somente leitura.
 */
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { EstadoVazio } from '../../_ui/primitivos'
import { contatoDaOS, lerAjustesValorAConferir, lerContatos, lerOsDoCiclo, lerUltimaCobrancaPorObra } from '../_lib/leitura'
import type { FiltrosFila } from '../_lib/painel'
import { hojeSaoPaulo } from '../_lib/hoje'
import Fila, { type LinhaFila } from './_fila'

export const dynamic = 'force-dynamic'

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const escolher = <T extends string>(v: string | undefined, validos: readonly T[], padrao: T): T =>
  validos.includes(v as T) ? (v as T) : padrao

export default async function FilaPage({
  searchParams,
}: {
  searchParams: Promise<{ [chave: string]: string | string[] | undefined }>
}) {
  const sp = await searchParams
  const inicial: FiltrosFila = {
    cliente: escolher(um(sp.cliente), ['todos', 'DPSP', 'D1000'], 'todos'),
    vez: escolher(um(sp.vez), ['gabriel', 'cop', 'todas'], 'gabriel'),
    etapa: escolher(um(sp.etapa), ['todas', 'relatorio', 'aprovarOS', 'fecharOS', 'pendFat'], 'todas'),
    espera: escolher(um(sp.espera), ['todas', 'ate7', 'de8a30', 'mais30'], 'todas'),
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user?.email || !(await hasSystemAccess(supabase, user.email, 'obras'))) {
    return <EstadoVazio>Esta tela é de quem é responsável pelas obras</EstadoVazio>
  }

  const [oss, contatos, cobrancas, ajustes] = await Promise.all([
    lerOsDoCiclo(supabase),
    lerContatos(supabase),
    lerUltimaCobrancaPorObra(supabase),
    lerAjustesValorAConferir(supabase),
  ])
  const erro = 'error' in oss ? oss.error : 'error' in contatos ? contatos.error : 'error' in cobrancas ? cobrancas.error : null
  if (erro || !('data' in oss) || !('data' in contatos) || !('data' in cobrancas)) {
    return <EstadoVazio>{erro ?? 'Não deu para carregar a fila.'}</EstadoVazio>
  }

  const linhas: LinhaFila[] = oss.data.map((o) => {
    const c = contatoDaOS(o, contatos.data)
    return {
      os: o,
      contato: c ? { nome: c.nome, semEmail: !c.email } : null,
      ultimaCobranca: cobrancas.data.get(o.id) ?? null,
    }
  })

  return (
    <Fila
      linhas={linhas}
      inicial={inicial}
      hoje={hojeSaoPaulo()}
      ajustes={'data' in ajustes ? ajustes.data : { erro: ajustes.error }}
    />
  )
}
