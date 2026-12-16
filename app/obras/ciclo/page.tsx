/**
 * Ciclo do cliente: produzido e não faturado — `/obras/ciclo`.
 * Somente leitura. Erro de leitura = mensagem e nenhum número (zero lido como
 * dado passaria a impressão de que não há nada a cobrar).
 */
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { EstadoVazio } from '../_ui/primitivos'
import { lerOsComNotaForaDoCiclo, lerOsDoCiclo, lerUltimasConferencias } from './_lib/leitura'
import { montarPainelCiclo } from './_lib/painel'
import { hojeSaoPaulo } from './_lib/hoje'
import PainelCicloView from './_painel'

export const dynamic = 'force-dynamic'

export default async function CicloPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user?.email || !(await hasSystemAccess(supabase, user.email, 'obras'))) {
    return <EstadoVazio>Esta tela é de quem é responsável pelas obras</EstadoVazio>
  }

  const [oss, conferencias, fora] = await Promise.all([
    lerOsDoCiclo(supabase),
    lerUltimasConferencias(supabase),
    lerOsComNotaForaDoCiclo(supabase),
  ])
  if ('error' in oss) return <PainelCicloView erro={oss.error} />
  if ('error' in conferencias) return <PainelCicloView erro={conferencias.error} />
  if ('error' in fora) return <PainelCicloView erro={fora.error} />

  return <PainelCicloView painel={montarPainelCiclo(oss.data, conferencias.data, hojeSaoPaulo(), fora.data)} />
}
