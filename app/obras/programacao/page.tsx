/**
 * Programação · Quadro — `/obras/programacao`.
 * Porta como `app/obras/base/page.tsx`; lê uma vez e entrega a lista de OS já classificada ao componente cliente.
 */

import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { EstadoVazio } from '../_ui/primitivos'
import { hojeSaoPaulo } from '../ciclo/_lib/hoje'
import { lerFiltros } from './_lib/filtros'
import { lerBaseSpot } from './_lib/leitura'
import TelaQuadro from './_quadro'

export const dynamic = 'force-dynamic'

const CONTEINER = 'mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6'

export default async function QuadroPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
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
  const base = await lerBaseSpot(supabase, 'programacao', hoje)
  if ('error' in base) {
    return (
      <div className={CONTEINER}>
        <EstadoVazio>Não deu para carregar as obras. Recarregue a página em alguns instantes.</EstadoVazio>
      </div>
    )
  }

  return <TelaQuadro oss={base.data.oss} pessoas={base.data.pessoas} hoje={hoje} filtrosIniciais={lerFiltros(await searchParams)} />
}
