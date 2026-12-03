/** @jest-environment node */
const getUser = jest.fn()
const hasSystemAccess = jest.fn()

type Resposta = { data: unknown; error: { code?: string; message: string } | null }
type Chamada = { tabela: string; op: string; dados: unknown; opcoes: unknown; colunas: unknown; filtros: [string, unknown][]; fim: string }
const chamadas: Chamada[] = []
/** Respostas na ordem das consultas; sem fila, o `select` resolve com a linha padrão do gatilho. */
let respostas: Resposta[] = []
const PADRAO: Resposta = { data: { conferido_por: 'g@manfac.com.br', conferido_em: '2026-12-06T21:00:00Z' }, error: null }

function construtor(tabela: string) {
  const c: Chamada = { tabela, op: '', dados: undefined, opcoes: undefined, colunas: undefined, filtros: [], fim: '' }
  chamadas.push(c)
  const resposta = respostas.shift() ?? PADRAO
  const b: Record<string, unknown> = {
    insert: (d: unknown) => ((c.op = 'insert'), (c.dados = d), b),
    upsert: (d: unknown, o: unknown) => ((c.op = 'upsert'), (c.dados = d), (c.opcoes = o), b),
    delete: () => ((c.op = 'delete'), b),
    eq: (k: string, v: unknown) => (c.filtros.push([k, v]), b),
    select: (cols: unknown) => ((c.op ||= 'select'), (c.colunas = cols), b),
    single: () => ((c.fim = 'single'), b),
    maybeSingle: () => ((c.fim = 'maybeSingle'), b),
    then: (res: (v: unknown) => unknown) => res(resposta),
  }
  return b
}

jest.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser }, from: (t: string) => construtor(t) }),
}))
jest.mock('@/lib/auth/systemAccess', () => ({ hasSystemAccess: (...a: unknown[]) => hasSystemAccess(...a) }))
/** `hoje = null` usa o `hojeSaoPaulo` de verdade (relógio falso), para provar a virada do dia em São Paulo. */
let hoje: string | null = '2026-12-03'
jest.mock('../../ciclo/_lib/hoje', () => {
  const real = jest.requireActual('../../ciclo/_lib/hoje')
  return { ...real, hojeSaoPaulo: () => (hoje === null ? real.hojeSaoPaulo() : hoje) }
})

import { conferirAction, desconferirAction, salvarNotaAction } from '../_actions'

const ID = '0b5f2a8e-3c1d-4e6f-9a7b-1c2d3e4f5a6b'
const FALHA = 'Não deu para gravar. Recarregue a página e confira antes de tentar de novo.'
const notaGravada = (texto: string): Resposta => ({
  data: { texto, escrito_por: 'g@manfac.com.br', escrito_em: '2026-12-03T13:00:00Z' },
  error: null,
})

beforeEach(() => {
  jest.clearAllMocks()
  chamadas.length = 0
  respostas = []
  hoje = '2026-12-03'
  getUser.mockResolvedValue({ data: { user: { email: 'g@manfac.com.br' } } })
  hasSystemAccess.mockResolvedValue(true)
})

it('recusa id que não é uuid sem tocar no banco', async () => {
  for (const id of ['x', '', 5, null, undefined, '0b5f2a8e-3c1d-4e6f-9a7b-1c2d3e4f5a6', `${ID}' or 1=1`]) {
    for (const f of [conferirAction, desconferirAction]) expect(await f(id as never)).toEqual({ error: 'OS inválida.' })
    expect(await salvarNotaAction(id as never, 'texto')).toEqual({ error: 'OS inválida.' })
  }
  expect(chamadas).toHaveLength(0)
})

it('recusa observação que não é texto sem tocar no banco', async () => {
  for (const texto of [5, null, undefined, {}, ['a']]) {
    expect(await salvarNotaAction(ID, texto as never)).toEqual({ error: 'Observação inválida.' })
  }
  expect(chamadas).toHaveLength(0)
})

it('sem sessão ou sem acesso ao Obras nada é gravado', async () => {
  const todas = () => Promise.all([conferirAction(ID), desconferirAction(ID), salvarNotaAction(ID, 'texto')])

  getUser.mockResolvedValue({ data: { user: null } })
  expect(await todas()).toEqual(Array(3).fill({ error: 'Sessão expirada. Entre de novo.' }))

  getUser.mockResolvedValue({ data: { user: { email: 'g@manfac.com.br' } } })
  hasSystemAccess.mockResolvedValue(false)
  expect(await todas()).toEqual(Array(3).fill({ error: 'Sem acesso ao Gestão de Obras.' }))
  hasSystemAccess.mockResolvedValue(null)
  expect(await todas()).toEqual(Array(3).fill({ error: 'Sem acesso ao Gestão de Obras.' }))
  hasSystemAccess.mockRejectedValue(new Error('rede'))
  expect(await todas()).toEqual(Array(3).fill({ error: 'Não deu para confirmar o seu acesso. Tente de novo.' }))

  expect(hasSystemAccess).toHaveBeenCalledWith(expect.anything(), 'g@manfac.com.br', 'obras')
  expect(chamadas).toHaveLength(0)
})

it('conferir grava a obra e a segunda-feira de São Paulo, sem autor nem hora', async () => {
  hoje = '2026-12-06' // domingo
  expect(await conferirAction(ID)).toEqual({ ok: true, conferencia: { por: 'g@manfac.com.br', em: '2026-12-06T21:00:00Z' } })
  expect(chamadas).toHaveLength(1)
  expect(chamadas[0]).toMatchObject({ tabela: 'obras_batimento_conferencia', op: 'insert', colunas: 'conferido_por, conferido_em', fim: 'single' })
  expect(chamadas[0].dados).toEqual({ obra_id: ID, semana: '2026-11-30' })
})

it('domingo 23h30 em São Paulo (02:30Z de segunda) ainda confere a semana de 30/11', async () => {
  hoje = null
  jest.useFakeTimers({ now: new Date('2026-12-07T02:30:00Z'), doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] })
  try {
    await conferirAction(ID)
  } finally {
    jest.useRealTimers()
  }
  expect(chamadas[0].dados).toEqual({ obra_id: ID, semana: '2026-11-30' })
})

it('já conferida por outra pessoa (23505): devolve quem conferiu, sem erro', async () => {
  respostas = [
    { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } },
    { data: { conferido_por: 'outra@manfac.com.br', conferido_em: '2026-12-02T11:00:00Z' }, error: null },
  ]
  expect(await conferirAction(ID)).toEqual({ ok: true, conferencia: { por: 'outra@manfac.com.br', em: '2026-12-02T11:00:00Z' } })
  expect(chamadas).toHaveLength(2)
  expect(chamadas[1]).toMatchObject({
    tabela: 'obras_batimento_conferencia',
    op: 'select',
    colunas: 'conferido_por, conferido_em',
    filtros: [['obra_id', ID], ['semana', '2026-11-30']],
    fim: 'maybeSingle',
  })
})

it('23505 e a linha sumiu ou não deu para reler: erro, nunca "conferida"', async () => {
  respostas = [{ data: null, error: { code: '23505', message: 'dup' } }, { data: null, error: null }]
  expect(await conferirAction(ID)).toEqual({ error: FALHA })
  respostas = [{ data: null, error: { code: '23505', message: 'dup' } }, { data: null, error: { message: 'boom' } }]
  expect(await conferirAction(ID)).toEqual({ error: FALHA })
})

it('outro erro do banco ao conferir (ex.: RLS 42501) devolve a falha e não relê', async () => {
  respostas = [{ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } }]
  expect(await conferirAction(ID)).toEqual({ error: FALHA })
  expect(chamadas).toHaveLength(1)
})

it('desconferir apaga só a linha da semana atual', async () => {
  respostas = [{ data: null, error: null }]
  expect(await desconferirAction(ID)).toEqual({ ok: true })
  expect(chamadas).toHaveLength(1)
  expect(chamadas[0]).toMatchObject({ tabela: 'obras_batimento_conferencia', op: 'delete', filtros: [['obra_id', ID], ['semana', '2026-11-30']] })

  respostas = [{ data: null, error: { message: 'boom' } }]
  expect(await desconferirAction(ID)).toEqual({ error: FALHA })
})

it('observação: aparada, upsert por obra_id sem autor nem hora', async () => {
  respostas = [notaGravada('aguardando material')]
  expect(await salvarNotaAction(ID, '  aguardando material  ')).toEqual({
    ok: true,
    nota: { texto: 'aguardando material', por: 'g@manfac.com.br', em: '2026-12-03T13:00:00Z' },
  })
  expect(chamadas).toHaveLength(1)
  expect(chamadas[0]).toMatchObject({
    tabela: 'obras_batimento_nota',
    op: 'upsert',
    opcoes: { onConflict: 'obra_id' },
    colunas: 'texto, escrito_por, escrito_em',
    fim: 'single',
  })
  expect(chamadas[0].dados).toEqual({ obra_id: ID, texto: 'aguardando material' })

  respostas = [{ data: null, error: { code: '23514', message: 'check' } }]
  expect(await salvarNotaAction(ID, 'outra')).toEqual({ error: FALHA })
})

it('observação: 200 caracteres contados como o banco (emoji = 1), 201 recusada, só espaços apaga', async () => {
  respostas = [notaGravada('🙂'.repeat(200))]
  expect('ok' in (await salvarNotaAction(ID, '🙂'.repeat(200)))).toBe(true)
  respostas = [notaGravada('a'.repeat(200))]
  expect('ok' in (await salvarNotaAction(ID, `  ${'a'.repeat(200)} `))).toBe(true) // 200 depois de aparar
  expect(chamadas.at(-1)?.dados).toEqual({ obra_id: ID, texto: 'a'.repeat(200) })

  const antes = chamadas.length
  expect(await salvarNotaAction(ID, 'a'.repeat(201))).toEqual({ error: 'A observação passa de 200 caracteres.' })
  expect(await salvarNotaAction(ID, '🙂'.repeat(201))).toEqual({ error: 'A observação passa de 200 caracteres.' })
  expect(chamadas).toHaveLength(antes)

  respostas = [{ data: null, error: null }]
  expect(await salvarNotaAction(ID, '   ')).toEqual({ ok: true, nota: null })
  expect(chamadas.at(-1)).toMatchObject({ tabela: 'obras_batimento_nota', op: 'delete', filtros: [['obra_id', ID]] })

  respostas = [{ data: null, error: { message: 'boom' } }]
  expect(await salvarNotaAction(ID, '')).toEqual({ error: FALHA })
})

it('só toca nas tabelas do Batimento', async () => {
  respostas = [
    PADRAO, // conferir
    { data: null, error: { code: '23505', message: 'dup' } }, // conferir de novo: bate na chave
    PADRAO, // relê quem conferiu
    { data: null, error: null }, // desconferir
    notaGravada('x'), // observação
    { data: null, error: null }, // apagar observação
  ]
  await conferirAction(ID)
  await conferirAction(ID)
  await desconferirAction(ID)
  await salvarNotaAction(ID, 'x')
  await salvarNotaAction(ID, ' ')
  expect(chamadas).toHaveLength(6)
  expect(new Set(chamadas.map((c) => c.tabela))).toEqual(new Set(['obras_batimento_conferencia', 'obras_batimento_nota']))
})
