/** @jest-environment node */
const getUser = jest.fn()
const hasSystemAccess = jest.fn()
const rpc = jest.fn()
const revalidatePath = jest.fn()

jest.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser }, rpc }),
}))
jest.mock('@/lib/auth/systemAccess', () => ({ hasSystemAccess: (...a: unknown[]) => hasSystemAccess(...a) }))
jest.mock('next/cache', () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }))

import { conferirValorPelaNotaAction } from '../fila/_actions'

beforeEach(() => {
  jest.resetAllMocks()
  getUser.mockResolvedValue({ data: { user: { email: 'g@x' } } })
  hasSystemAccess.mockResolvedValue(true)
  rpc.mockResolvedValue({ data: { ok: true }, error: null })
})

describe('conferirValorPelaNotaAction', () => {
  it('confere o ajuste', async () => {
    expect(await conferirValorPelaNotaAction('v1')).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith('obras_conferir_valor_pela_nota', { p_id: 'v1' })
    expect(revalidatePath).toHaveBeenCalledWith('/obras/ciclo/fila')
  })

  it('sem acesso ou sem sessão não chama o rpc', async () => {
    hasSystemAccess.mockResolvedValue(false)
    expect(await conferirValorPelaNotaAction('v1')).toMatchObject({ ok: false })
    hasSystemAccess.mockResolvedValue(null)
    expect(await conferirValorPelaNotaAction('v1')).toMatchObject({ ok: false })
    getUser.mockResolvedValue({ data: { user: null } })
    expect(await conferirValorPelaNotaAction('v1')).toMatchObject({ ok: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('id inválido não chama o rpc', async () => {
    expect(await conferirValorPelaNotaAction('')).toMatchObject({ ok: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('devolve o texto da recusa do banco sem o prefixo', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'OBRAS_VALOR_NOTA: Este ajuste já foi conferido por gabriel@x em 16/12/2026.' } })
    expect(await conferirValorPelaNotaAction('v1')).toEqual({
      ok: false,
      erro: 'Este ajuste já foi conferido por gabriel@x em 16/12/2026.',
    })
  })

  it('outro erro vira a mensagem genérica, inclusive se o rpc lançar', async () => {
    const generico = { ok: false, erro: 'Não deu para conferir. Recarregue a página.' }
    rpc.mockResolvedValue({ data: null, error: { message: 'connection reset' } })
    expect(await conferirValorPelaNotaAction('v1')).toEqual(generico)
    rpc.mockRejectedValue(new Error('x'))
    expect(await conferirValorPelaNotaAction('v1')).toEqual(generico)
  })
})
