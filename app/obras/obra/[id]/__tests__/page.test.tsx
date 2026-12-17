/**
 * Testes de `../page.tsx` — item 6 da revisão de 20/09: nenhuma das 8
 * consultas conferia erro, e uma falha momentânea do banco terminava
 * indistinguível de "obra não encontrada".
 *
 * Padrão de `app/crm/__tests__/page.test.tsx`: mocka `next/navigation`,
 * `@/lib/supabase/server` e `@/lib/auth/systemAccess`, chama a Server
 * Component como função e confere o que ela faz (lança vs. `notFound()`).
 */

// Os testes do selo renderizam a página: a Triagem chama useRouter() no render, fora de um app router.
jest.mock('next/navigation', () => ({
  ...jest.requireActual('next/navigation'),
  useRouter: () => ({ refresh: jest.fn(), push: jest.fn(), replace: jest.fn() }),
  notFound: jest.fn(() => {
    throw new Error('NOT_FOUND')
  }),
}))

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/auth/systemAccess', () => ({ hasSystemAccess: jest.fn() }))
// `page.tsx` importa `_ficha.tsx` → `_etapa.tsx` → `_actions.ts`, que importa
// `next/cache` de verdade — isso puxa internals do servidor Next que pedem
// `TextEncoder`, ausente no jsdom do Jest. Mesmo mock de
// `app/obras/__tests__/ficha.test.ts`.
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('../_financeiro/dados', () => ({
  lerFinanceiroSpot: jest.fn(async () => ({ ok: false, motivo: 'sem-permissao' })),
}))

import { render, screen } from '@testing-library/react'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import FichaDaObraPage from '../page'
import Ficha from '../_ficha'
import { lerFinanceiroSpot } from '../_financeiro/dados'
import Triagem from '../_triagem'

const OK = { data: [], error: null }
let rpcMock: jest.Mock

/** Uma "obra" completa o bastante para `derivar()` não estourar. */
function linhaObra(over: Record<string, unknown> = {}) {
  return {
    id: 'o1',
    os: '0826-001',
    loja: 'Loja 1',
    descricao: 'Piso',
    tipo: 'CIVIL',
    valor: 1000,
    origem: 'Sistema DPSP',
    fonte: 'field',
    field_id: null,
    field_ausente_desde: null,
    field_ausente_em: null,
    analista_cliente: 'LEANDRO',
    pcm: 'YURI',
    equipe: 'MANFAC-7',
    os_aprovada: false,
    liberado_por: null,
    liberado_em: null,
    etapa: 'andamento',
    bloqueio: 'Sem bloqueio',
    mau_uso: false,
    prioridade: 'Normal',
    aprovacao: null,
    inicio_plan: '2026-09-01',
    inicio_real: '2026-09-01',
    duracao: 7,
    fim_real: null,
    desde_etapa: null,
    marco_exec_fim: null,
    marco_relatorio: null,
    marco_os_aprov: null,
    marco_fechou_os: null,
    marco_liberou_fat: null,
    marco_faturou: null,
    pendencia: null,
    pend_resp: null,
    pend_prazo: null,
    prox_acao: null,
    atualizacao: '2026-09-01',
    nao_andou_seguidos: 0,
    bloqueada_dias: 0,
    criado_por: null,
    created_at: '2026-09-01T00:00:00Z',
    updated_at: null,
    ...over,
  }
}

/** Cada tabela responde por duas vias: `.maybeSingle()` OU `await` direto do
 * builder (via `.then`). `obras_obra` é a única consultada das duas formas
 * (a linha principal e, depois, só `equipe, analista_cliente`) — como cada
 * `from()` devolve um builder novo, os dois caminhos convivem sem conflito. */
function mockRespostas(respostas: {
  obra?: { data: unknown; error: unknown }
  diario?: { data: unknown; error: unknown }
  remarcacoes?: { data: unknown; error: unknown }
  tarefas?: { data: unknown; error: unknown }
  pessoas?: { data: unknown; error: unknown }
  outras?: { data: unknown; error: unknown }
  motivos?: { data: unknown; error: unknown }
  historico?: { data: unknown; error: unknown }
  provas?: { data: unknown; error: unknown }
  ajuste?: { data: unknown; error: unknown }
  lote?: { data: unknown; error: unknown }
}) {
  const porTabela: Record<string, { data: unknown; error: unknown }> = {
    obras_obra: respostas.outras ?? OK,
    obras_diario: respostas.diario ?? OK,
    obras_remarcacao: respostas.remarcacoes ?? OK,
    obras_tarefa: respostas.tarefas ?? OK,
    obras_pessoa: respostas.pessoas ?? OK,
    obras_motivo_remarcacao: respostas.motivos ?? OK,
    obras_historico: respostas.historico ?? OK,
    obras_ciclo_prova: respostas.provas ?? OK,
    obras_valor_pela_nota: respostas.ajuste ?? OK,
  }
  const respostaObraPrincipal = respostas.obra ?? { data: linhaObra(), error: null }

  const fromMock = jest.fn((tabela: string) => {
    const chain: Record<string, unknown> = {}
    chain.select = jest.fn(() => chain)
    chain.eq = jest.fn(() => chain)
    chain.order = jest.fn(() => chain)
    chain.limit = jest.fn(() => chain)
    chain.range = jest.fn(() => chain)
    chain.maybeSingle = jest.fn(async () => respostaObraPrincipal)
    chain.then = (resolve: (v: unknown) => unknown) =>
      Promise.resolve(porTabela[tabela] ?? OK).then(resolve)
    return chain
  })

  rpcMock = jest.fn(async () => respostas.lote ?? OK)
  ;(createClient as jest.Mock).mockResolvedValue({
    auth: { getUser: jest.fn(async () => ({ data: { user: { email: 'yuri@manfac.com.br' } } })) },
    from: fromMock,
    rpc: rpcMock,
    storage: { from: jest.fn(() => ({ createSignedUrls: jest.fn(async () => ({ data: [] })) })) },
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(hasSystemAccess as jest.Mock).mockResolvedValue(true)
})

const params = Promise.resolve({ id: 'o1' })

describe('FichaDaObraPage — item 6: erro de consulta não vira "obra não encontrada"', () => {
  it('erro na consulta PRINCIPAL (obras_obra) lança, nunca chama notFound()', async () => {
    mockRespostas({ obra: { data: null, error: { message: 'timeout' } } })
    await expect(FichaDaObraPage({ params })).rejects.toThrow(/Falha ao carregar a ficha/)
    expect(notFound).not.toHaveBeenCalled()
  })

  it('ausência REAL da linha (sem erro) continua chamando notFound()', async () => {
    mockRespostas({ obra: { data: null, error: null } })
    await expect(FichaDaObraPage({ params })).rejects.toThrow('NOT_FOUND')
  })

  it('erro numa consulta SECUNDÁRIA (ex.: obras_diario) também lança', async () => {
    mockRespostas({ diario: { data: null, error: { message: 'conexão perdida' } } })
    await expect(FichaDaObraPage({ params })).rejects.toThrow(/Falha ao carregar a ficha/)
    expect(notFound).not.toHaveBeenCalled()
  })

  it('erro no histórico (obras_historico) também lança — não é mais engolido em silêncio', async () => {
    mockRespostas({ historico: { data: null, error: { message: 'RLS' } } })
    await expect(FichaDaObraPage({ params })).rejects.toThrow(/Falha ao carregar a ficha/)
  })

  it('erro na leitura das provas NÃO derruba a ficha: renderiza com provas = null', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockRespostas({ provas: { data: null, error: { message: 'relation does not exist' } } })
    const el = (await FichaDaObraPage({ params })) as { props: { children: unknown } }
    expect(el).toBeDefined()
    expect(notFound).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalled()
    log.mockRestore()
  })

  it('tudo respondendo sem erro, a página não lança nem chama notFound()', async () => {
    mockRespostas({})
    await expect(FichaDaObraPage({ params })).resolves.toBeDefined()
    expect(notFound).not.toHaveBeenCalled()
  })
})

describe('FichaDaObraPage — cancelamento (spec-cancelamento §6.1)', () => {
  it('obra cancelada que veio da triagem abre a FICHA, não a Triagem', async () => {
    mockRespostas({
      obra: {
        data: linhaObra({
          etapa: 'cancelado',
          cancelado_por: 'manfac',
          cancelado_etapa_anterior: 'definir',
          cancelado_em: '2026-09-23T13:42:00Z',
          cancelado_quem: 'yuri@manfac.com.br',
        }),
        error: null,
      },
    })
    const el = (await FichaDaObraPage({ params })) as React.ReactElement<{ children: React.ReactElement[] }>
    const tipos = el.props.children.map((c) => c?.type)
    expect(tipos).toContain(Ficha)
    expect(tipos).not.toContain(Triagem)
  })
})

describe('FichaDaObraPage — analistas por cliente (bug DML-58, 06/10/2026)', () => {
  async function analistasPara(cliente: string | null) {
    mockRespostas({
      obra: { data: linhaObra({ cliente, analista_cliente: null }), error: null },
      outras: {
        data: [
          { equipe: null, analista_cliente: 'LEANDRO', cliente: 'DPSP' },
          { equipe: null, analista_cliente: 'MARIA', cliente: 'DPSP' },
          { equipe: null, analista_cliente: 'JOANA', cliente: 'D1000' },
        ],
        error: null,
      },
    })
    const el = (await FichaDaObraPage({ params })) as React.ReactElement<{ children: React.ReactElement[] }>
    const ficha = el.props.children.find((c) => c?.type === Ficha) as React.ReactElement<{
      analistasCliente: string[]
    }>
    return ficha.props.analistasCliente
  }

  it('obra D1000 mostra Leticia e Felipe e não os analistas da DPSP', async () => {
    expect(await analistasPara('D1000')).toEqual(['FELIPE', 'JOANA', 'LETICIA'])
  })

  it('obra PROFARMA usa os mesmos analistas da D1000', async () => {
    expect(await analistasPara('PROFARMA')).toEqual(['FELIPE', 'LETICIA'])
  })

  it('obra DPSP continua com os seus e os da base da DPSP', async () => {
    expect(await analistasPara('DPSP')).toEqual(['ALINE', 'AMANDA', 'JUAN', 'LEANDRO', 'MARIA'])
  })

  it('cliente fora do mapa vê todos os nomes', async () => {
    expect(await analistasPara(null)).toEqual(
      ['ALINE', 'AMANDA', 'FELIPE', 'JOANA', 'JUAN', 'LEANDRO', 'LETICIA', 'MARIA']
    )
  })
})

describe('FichaDaObraPage — financeiro da OS SPOT', () => {
  const fichaDe = async () => {
    const el = (await FichaDaObraPage({ params })) as React.ReactElement<{ children: React.ReactElement[] }>
    return el.props.children.find((c) => c?.type === Ficha) as React.ReactElement<{ financeiro?: unknown }>
  }

  it('SPOT (e modalidade nula) lê o financeiro e passa à Ficha', async () => {
    for (const modalidade of ['spot', null]) {
      ;(lerFinanceiroSpot as jest.Mock).mockClear()
      mockRespostas({ obra: { data: linhaObra({ modalidade }), error: null } })
      const ficha = await fichaDe()
      expect(lerFinanceiroSpot).toHaveBeenCalledTimes(1)
      expect(ficha.props.financeiro).toEqual({ ok: false, motivo: 'sem-permissao' })
    }
  })

  it('obra de modalidade obra não lê o financeiro', async () => {
    ;(lerFinanceiroSpot as jest.Mock).mockClear()
    mockRespostas({ obra: { data: linhaObra({ modalidade: 'obra' }), error: null } })
    const ficha = await fichaDe()
    expect(lerFinanceiroSpot).not.toHaveBeenCalled()
    expect(ficha.props.financeiro).toBeUndefined()
  })
})

describe('FichaDaObraPage — ajuste de valor pela nota', () => {
  const fichaDe = async () => {
    const el = (await FichaDaObraPage({ params })) as React.ReactElement<{ children: React.ReactElement[] }>
    return el.props.children.find((c) => c?.type === Ficha) as React.ReactElement<{ ajusteValor?: unknown }>
  }

  it('SPOT: a última linha vira o ajuste, com numeric como número', async () => {
    mockRespostas({
      ajuste: {
        data: [{ valor_antes: '100.50', valor_depois: '90', ajustado_em: '2026-12-15T15:00:00Z', conferido_por: null, conferido_em: null }],
        error: null,
      },
    })
    expect((await fichaDe()).props.ajusteValor).toEqual({ valorAntes: 100.5, valorDepois: 90, ajustadoEm: '2026-12-15T15:00:00Z', conferidoPor: null, conferidoEm: null })
  })

  it('SPOT sem linha: null; com erro de leitura: "erro", nunca null', async () => {
    mockRespostas({})
    expect((await fichaDe()).props.ajusteValor).toBeNull()
    mockRespostas({ ajuste: { data: null, error: { message: 'RLS' } } })
    expect((await fichaDe()).props.ajusteValor).toBe('erro')
  })

  it('obra de modalidade obra não lê o ajuste', async () => {
    mockRespostas({ obra: { data: linhaObra({ modalidade: 'obra' }), error: null } })
    expect((await fichaDe()).props.ajusteValor).toBeUndefined()
  })
})

describe('FichaDaObraPage — selo da nota pela soma do lote (revisão final I1/I4)', () => {
  const comNota = { fat_nfse: '0000000001831', valor: 1000 }
  const lote = (centavos: string) => ({ data: [{ obra_id: 'o1', faturado_centavos: centavos }], error: null })

  it('quem não vê os valores, com a soma do lote em parte, vê "Faturada em parte · falta"', async () => {
    mockRespostas({ obra: { data: linhaObra(comNota), error: null }, lote: lote('88700') })
    render((await FichaDaObraPage({ params })) as React.ReactElement)
    expect(lerFinanceiroSpot).toHaveBeenCalledTimes(1) // continua 'sem-permissao' (mock)
    expect(rpcMock).toHaveBeenCalledWith('obras_ciclo_faturado_lote', { p_obras: ['o1'] })
    expect(screen.getByText(/^Faturada em parte · falta R\$\s113,00$/)).toBeInTheDocument()
    expect(screen.queryByText('Faturada · NF 1831')).not.toBeInTheDocument()
    // O bloco mostra a NF, o total e a falta pela soma do lote; as linhas por nota, não.
    const bloco = screen.getByRole('region', { name: 'Nota já emitida' })
    expect(bloco).toHaveTextContent(/NF 1831 · Total R\$\s887,00 · 88,7% do valor · falta R\$\s113,00/)
    expect(bloco).not.toHaveTextContent(/NFS-e/)
  })

  it('erro na leitura do lote: o selo cai na lista (Faturada · NF), sem "em parte"', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockRespostas({ obra: { data: linhaObra(comNota), error: null }, lote: { data: null, error: { message: 'timeout' } } })
    const el = (await FichaDaObraPage({ params })) as React.ReactElement<{ children: React.ReactElement[] }>
    const ficha = el.props.children.find((c) => c?.type === Ficha) as React.ReactElement<{ somaLote?: unknown }>
    expect(ficha.props.somaLote).toBeNull()
    render(el)
    expect(screen.getAllByText('Faturada · NF 1831').length).toBeGreaterThan(0)
    expect(screen.queryByText(/em parte/)).not.toBeInTheDocument()
    expect(log).toHaveBeenCalled()
    log.mockRestore()
  })

  it('OBRA não chama o lote', async () => {
    mockRespostas({ obra: { data: linhaObra({ ...comNota, modalidade: 'obra' }), error: null }, lote: lote('88700') })
    await FichaDaObraPage({ params })
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('SPOT sem nota na lista não chama o lote', async () => {
    mockRespostas({})
    await FichaDaObraPage({ params })
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('Triagem (definir) com nota mostra o selo ao lado da etapa', async () => {
    mockRespostas({ obra: { data: linhaObra({ ...comNota, etapa: 'definir' }), error: null }, lote: lote('88700') })
    const el = (await FichaDaObraPage({ params })) as React.ReactElement<{ children: React.ReactElement[] }>
    expect(el.props.children.map((c) => c?.type)).toContain(Triagem)
    render(el)
    expect(screen.getByText(/^Faturada em parte · falta R\$\s113,00$/)).toBeInTheDocument()
  })
})
