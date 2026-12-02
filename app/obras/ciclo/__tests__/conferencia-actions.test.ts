/** @jest-environment node */
const getUser = jest.fn()
const rpc = jest.fn()
const createSignedUrl = jest.fn()
const fromStorage = jest.fn(() => ({ createSignedUrl }))
const hasSystemAccess = jest.fn()
let arquivoRow: { arquivo: string } | null = { arquivo: 'conferencias/x-a.xlsx' }

jest.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser },
    rpc,
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: arquivoRow, error: null }) }) }),
    }),
  }),
}))
jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ storage: { from: fromStorage } }),
}))
jest.mock('@/lib/auth/systemAccess', () => ({
  hasSystemAccess: (...a: unknown[]) => hasSystemAccess(...a),
}))

import { aplicarConferenciaAction, ignorarItemAction, linkDoArquivoAction } from '../conferencia/_actions'

beforeEach(() => {
  jest.clearAllMocks()
  arquivoRow = { arquivo: 'conferencias/x-a.xlsx' }
  getUser.mockResolvedValue({ data: { user: { email: 'g@manfac.com.br' } } })
  hasSystemAccess.mockResolvedValue(true)
  rpc.mockResolvedValue({ data: { aplicados: 3, pulados: 1 }, error: null })
  createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://x/assinada' }, error: null })
})

describe('aplicarConferenciaAction', () => {
  it('aplicar devolve aplicados e pulados da RPC', async () => {
    const r = await aplicarConferenciaAction('c1')
    expect(rpc).toHaveBeenCalledWith('obras_ciclo_aplicar_conferencia', { p_conferencia: 'c1' })
    expect(r).toEqual({ ok: true, aplicados: 3, pulados: 1 })
  })

  it('erro da RPC sai sem o prefixo', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'OBRAS_CICLO: sem acesso ao Gestão de Obras' } })
    expect(await aplicarConferenciaAction('c1')).toEqual({ error: 'sem acesso ao Gestão de Obras' })
  })

  it('sem acesso não chama RPC', async () => {
    hasSystemAccess.mockResolvedValue(false)
    const r = await aplicarConferenciaAction('c1')
    expect('error' in r).toBe(true)
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('ignorarItemAction', () => {
  it('ignorar exige motivo', async () => {
    const r = await ignorarItemAction('i1', '   ')
    expect(r).toEqual({ error: 'Informe o motivo.' })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('chama a RPC com o motivo', async () => {
    expect(await ignorarItemAction('i1', 'cliente errou')).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith('obras_ciclo_ignorar_item', { p_item: 'i1', p_motivo: 'cliente errou' })
  })

  it('sem acesso não chama RPC', async () => {
    hasSystemAccess.mockResolvedValue(false)
    expect('error' in (await ignorarItemAction('i1', 'x'))).toBe(true)
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('linkDoArquivoAction', () => {
  it('URL assinada de 60 s pelo admin, depois da checagem', async () => {
    expect(await linkDoArquivoAction('c1')).toEqual({ url: 'https://x/assinada' })
    expect(fromStorage).toHaveBeenCalledWith('obras-ciclo')
    expect(createSignedUrl).toHaveBeenCalledWith('conferencias/x-a.xlsx', 60)
  })

  it('sem acesso não assina', async () => {
    hasSystemAccess.mockResolvedValue(false)
    expect('error' in (await linkDoArquivoAction('c1'))).toBe(true)
    expect(createSignedUrl).not.toHaveBeenCalled()
  })

  it('conferência que o usuário não enxerga não assina', async () => {
    arquivoRow = null
    expect('error' in (await linkDoArquivoAction('c1'))).toBe(true)
    expect(createSignedUrl).not.toHaveBeenCalled()
  })
})
