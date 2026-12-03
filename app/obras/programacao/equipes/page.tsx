/**
 * Programação · Equipes × obras — `/obras/programacao/equipes`.
 * Porta como `app/obras/base/page.tsx`; o service role só nasce depois dela (equipes e espelho do Field).
 */

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { EstadoVazio } from '../../_ui/primitivos'
import { hojeSaoPaulo } from '../../ciclo/_lib/hoje'
import { lerFiltros } from '../_lib/filtros'
import { lerAtividadesField, lerBaseSpot, lerEquipesCadastro } from '../_lib/leitura'
import TelaEquipes from './_equipes'

export const dynamic = 'force-dynamic'

const CONTEINER = 'mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6'

export default async function EquipesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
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

  const admin = createAdminClient()
  const hoje = hojeSaoPaulo()
  const [base, cadastro, atividades] = await Promise.all([
    lerBaseSpot(supabase, 'programacao', hoje),
    lerEquipesCadastro(admin),
    lerAtividadesField(admin, supabase, hoje),
  ])
  if ('error' in base) {
    return (
      <div className={CONTEINER}>
        <EstadoVazio>Não deu para carregar as obras. Recarregue a página em alguns instantes.</EstadoVazio>
      </div>
    )
  }

  return (
    <TelaEquipes
      oss={base.data.oss}
      pessoas={base.data.pessoas}
      hoje={hoje}
      filtrosIniciais={lerFiltros(await searchParams)}
      atividades={atividades}
      ativas={cadastro?.ativas ?? []}
      inativas={cadastro?.inativas ?? []}
    />
  )
}
