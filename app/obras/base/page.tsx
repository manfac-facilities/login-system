/**
 * Base de obras — `/obras/base`.
 *
 * Server Component fino: busca as obras, calcula os derivados uma vez e
 * entrega o resto à `_visao.tsx`.
 *
 * OS INDICADORES OLHAM SEMPRE A BASE INTEIRA, NUNCA O FILTRO. É a regra
 * explícita do mockup (:3178) e é por isso que `kpisDaBase` é chamada aqui,
 * sobre `todas`, e não lá dentro sobre a lista filtrada: filtrar por uma etapa
 * não pode fazer o painel zerar e dar a impressão de que a operação parou.
 */

import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { isAdmin } from '@/lib/auth/roles'
import { EstadoVazio, KPI } from '../_ui/primitivos'
import { derivar, hojeISO, type ObraRow } from '../_lib/tipos'
import VisaoBase from './_visao'
import { idsQuePrecisamDaSoma, kpisDaBase, type Somas } from './_regras'
import { lerTodasAsLinhas } from '../_lib/ler-paginas'

export const dynamic = 'force-dynamic'

export default async function BaseDeObrasPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user?.email || !(await hasSystemAccess(supabase, user.email, 'obras'))) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <EstadoVazio>Esta tela é de quem é responsável pelas obras</EstadoVazio>
      </div>
    )
  }

  // Em páginas: o PostgREST corta em 1.000 linhas sem avisar, e os KPIs abaixo
  // contariam só as primeiras.
  // `admin` só mostra o atalho para /obras/sincronizar; quem barra é a própria
  // tela de sincronizar e a Server Action dela, não este botão.
  const [{ data, error }, admin, { data: linhasPessoa }] = await Promise.all([
    lerTodasAsLinhas<ObraRow>((de, ate, estavel) => {
      const q = supabase.from('obras_obra').select('*').eq('modalidade', 'spot')
      return (estavel ? q.order('id', { ascending: true }) : q).range(de, ate)
    }),
    isAdmin(supabase, user.email),
    supabase.from('obras_pessoa').select('chave, nome, iniciais').eq('area', 'Obras'),
  ])

  const hoje = hojeISO()
  const obras = (data ?? []).map((o) => derivar(o, hoje))
  // Quando a consulta falha, `obras` é uma lista vazia e os indicadores dariam
  // todos zero — "0 sem cobertura", "0 paralisadas" — em cima da caixa de erro.
  // Zero lido como dado é pior que indicador nenhum: passa a impressão de base
  // limpa quando na verdade não se sabe nada.
  // A soma do faturado só é lida das OS que têm nota e precisam dela, numa chamada só.
  // Erro na leitura = `null` (nunca zero): o selo cai para a lista de NFs e o indicador avisa.
  let somas: Somas = {}
  const ids = error ? [] : idsQuePrecisamDaSoma(obras)
  if (ids.length > 0) {
    const { data: linhasSoma, error: erroSoma } = await supabase.rpc('obras_ciclo_faturado_lote', { p_obras: ids })
    if (erroSoma) {
      console.error('Base: não consegui ler o faturado das OS com nota', erroSoma)
      somas = null
    } else {
      somas = {}
      for (const r of (linhasSoma ?? []) as { obra_id: string; faturado_centavos: number | string }[]) {
        somas[r.obra_id] = Number(r.faturado_centavos)
      }
    }
  }
  const kpis = error ? [] : kpisDaBase(obras, somas)

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6">
      <header className="flex flex-col items-start gap-3 sm:flex-row sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-[#e8eef7]">Base de obras</h1>
          <p className="mt-0.5 text-xs text-[#94a3b8]">
            Cadastro vivo · da chegada do Field até a obra faturada, passando pelo diário do dia
          </p>
        </div>
        {admin ? (
          <Link
            href="/obras/sincronizar"
            className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-[#1e3a5f] px-3 text-sm font-medium text-[#e8eef7] transition-colors hover:border-[#f05a28]"
          >
            Sincronizar com o Field
          </Link>
        ) : null}
      </header>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-5">
        {kpis.map((k) => (
          <KPI key={k.rotulo} rotulo={k.rotulo} valor={k.valor} cor={k.cor} />
        ))}
      </div>

      {error ? (
        <EstadoVazio>
          Não deu para carregar a base de obras. Recarregue a página em alguns instantes.
        </EstadoVazio>
      ) : obras.length === 0 ? (
        <EstadoVazio>
          Nenhuma obra cadastrada ainda. A carga inicial vem da importação da planilha.
        </EstadoVazio>
      ) : (
        <VisaoBase obras={obras} somas={somas} pessoas={Object.fromEntries((linhasPessoa ?? []).map((p) => [p.chave, p]))} />
      )}
    </div>
  )
}
