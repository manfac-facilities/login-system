/**
 * Batimento de obras (em teste) — `/obras/batimento`.
 * Porta como `app/obras/base/page.tsx`; tudo pela sessão (RLS). Lê a carteira SPOT aberta e as marcações da semana
 * (segunda-feira de São Paulo) uma vez; qualquer erro = texto fixo, nunca "0 conferidas".
 */

import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { EstadoVazio } from '../_ui/primitivos'
import { hojeSaoPaulo } from '../ciclo/_lib/hoje'
import { lerFiltros } from '../programacao/_lib/filtros'
import { lerBaseSpot } from '../programacao/_lib/leitura'
import { segundaDaSemana } from '../programacao/_lib/semana'
import { lerMarcacoesBatimento } from './_lib/leitura'
import TelaBatimento from './_batimento'

export const dynamic = 'force-dynamic'

const CONTEINER = 'mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6'

export default async function BatimentoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user?.email || !(await hasSystemAccess(supabase, user.email, 'obras'))) {
    return (
      <div className={CONTEINER}>
        <EstadoVazio>Esta tela é de quem é responsável pelas obras</EstadoVazio>
      </div>
    )
  }

  const hoje = hojeSaoPaulo()
  const [base, marcacoes] = await Promise.all([lerBaseSpot(supabase, 'batimento', hoje), lerMarcacoesBatimento(supabase, segundaDaSemana(hoje))])
  if ('error' in base || 'error' in marcacoes) {
    return (
      <div className={CONTEINER}>
        <EstadoVazio>Não deu para carregar as obras. Recarregue a página em alguns instantes.</EstadoVazio>
      </div>
    )
  }

  return (
    <TelaBatimento
      oss={base.data.oss}
      pessoas={base.data.pessoas}
      hoje={hoje}
      filtrosIniciais={lerFiltros(await searchParams)}
      conferencias={marcacoes.data.conferencias}
      notas={marcacoes.data.notas}
    />
  )
}
