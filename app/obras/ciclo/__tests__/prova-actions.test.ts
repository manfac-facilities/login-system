/** @jest-environment node */
const getUser = jest.fn()
const createSignedUrl = jest.fn()
const hasSystemAccess = jest.fn()
let linha: { caminho: string } | null = { caminho: 'prova/x.pdf' }

jest.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: linha, error: null }) }) }) }),
  }),
}))
jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ storage: { from: () => ({ createSignedUrl }) } }),
}))
jest.mock('@/lib/auth/systemAccess', () => ({ hasSystemAccess: (...a: unknown[]) => hasSystemAccess(...a) }))

import { abrirProvaAction } from '../_actions-prova'

const ID = '11111111-1111-4111-8111-111111111111'

beforeEach(() => {
  jest.clearAllMocks()
  linha = { caminho: 'prova/x.pdf' }
  getUser.mockResolvedValue({ data: { user: { email: 'g@manfac.com.br' } } })
  hasSystemAccess.mockResolvedValue(true)
  createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://x/assinada' }, error: null })
})

describe('abrirProvaAction', () => {
  it('sem acesso recusa', async () => {
    hasSystemAccess.mockResolvedValue(false)
    expect(await abrirProvaAction(ID)).toEqual({ error: 'Sem acesso ao Gestão de Obras.' })
    expect(createSignedUrl).not.toHaveBeenCalled()
  })
  it('id inválido recusa', async () => {
    expect(await abrirProvaAction('x')).toEqual({ error: 'Prova inválida.' })
  })
  it('não enxerga a linha: erro', async () => {
    linha = null
    expect(await abrirProvaAction(ID)).toEqual({ error: 'Prova não encontrada.' })
    expect(createSignedUrl).not.toHaveBeenCalled()
  })
  it('ok devolve a url de 60 s', async () => {
    expect(await abrirProvaAction(ID)).toEqual({ url: 'https://x/assinada' })
    expect(createSignedUrl).toHaveBeenCalledWith('prova/x.pdf', 60)
  })
})
