/**
 * @jest-environment node
 *
 * responderMensagemAction: engenheiro, coordenador, controle operacional ou
 * admin respondem ao cliente; sem papel, nada é gravado.
 */
type Linha = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
let db: Record<string, Linha[]>

function construtor(tabela: string) {
  const filtros: ((l: Linha) => boolean)[] = []
  let ins: Linha | null = null
  const q: Record<string, unknown> = {
    select: () => q,
    eq: (c: string, v: unknown) => (filtros.push((l) => l[c] === v), q),
    insert: (p: Linha) => ((ins = p), q),
    maybeSingle: async () => ({ data: (db[tabela] ?? []).find((l) => filtros.every((f) => f(l))) ?? null, error: null }),
    then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
      if (ins) (db[tabela] ??= []).push(ins)
      return Promise.resolve({ data: null, error: null }).then(ok, ko)
    },
  }
  return q
}

const getUserMock = jest.fn()
jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(async () => ({ auth: { getUser: getUserMock }, from: (t: string) => construtor(t) })),
}))
jest.mock('@/lib/supabase/admin', () => ({ createAdminClient: jest.fn(() => ({ from: () => construtor('obras_portal_acesso') })) }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/lib/auth/roles', () => ({ isAdmin: jest.fn(async (_s: unknown, e: string) => e === 'adm@manfac.com.br') }))
jest.mock('../../../_lib/enviar', () => ({ enviarEmail: jest.fn() }))
jest.mock('../../../_lib/link-portal', () => ({ linkPortalObra: () => null }))

import { responderMensagemAction } from '../_mensagens'

const OBRA = '11111111-1111-4111-8111-111111111111'
const SO_RESPONSAVEL_RESPONDE = 'Só o engenheiro, o coordenador, o controle operacional da obra ou um administrador responde ao cliente'
const logar = (email: string) => getUserMock.mockResolvedValue({ data: { user: { email } } })

beforeEach(() => {
  db = {
    obras_obra: [{ id: OBRA, engenheiro_email: 'eng@manfac.com.br', coordenador_email: ' Coord@manfac.com.br ', controle_operacional_email: 'cop@manfac.com.br' }],
    obras_mensagem: [],
  }
})

describe('responderMensagemAction', () => {
  it.each(['eng@manfac.com.br', 'coord@manfac.com.br', 'cop@manfac.com.br', 'adm@manfac.com.br'])('%s responde', async (quem) => {
    logar(quem)
    expect(await responderMensagemAction(OBRA, 'Olá')).toEqual({ ok: true })
    expect(db.obras_mensagem[0]).toMatchObject({ obra_id: OBRA, autor_tipo: 'manfac', autor_email: quem, texto: 'Olá' })
  })

  it('sem papel → SO_RESPONSAVEL_RESPONDE e nada inserido', async () => {
    logar('outro@manfac.com.br')
    expect(await responderMensagemAction(OBRA, 'Olá')).toEqual({ ok: false, erro: SO_RESPONSAVEL_RESPONDE })
    expect(db.obras_mensagem).toHaveLength(0)
  })
})
