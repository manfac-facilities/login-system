/** @jest-environment node */
const getUser = jest.fn()
const hasSystemAccess = jest.fn()
const isAdmin = jest.fn()
const chamadas: { tabela: string; op: string; dados: unknown; filtros: [string, unknown][] }[] = []
let linhasAfetadas: unknown[] = [{ ok: 1 }]
let erroBanco: { message: string } | null = null

function construtor(tabela: string) {
  const c = { tabela, op: '', dados: undefined as unknown, filtros: [] as [string, unknown][] }
  chamadas.push(c)
  const b: Record<string, unknown> = {
    insert: (d: unknown) => ((c.op = 'insert'), (c.dados = d), b),
    update: (d: unknown) => ((c.op = 'update'), (c.dados = d), b),
    eq: (k: string, v: unknown) => (c.filtros.push([k, v]), b),
    select: () => b,
    then: (res: (v: unknown) => unknown) => res({ data: erroBanco ? null : linhasAfetadas, error: erroBanco }),
  }
  return b
}

jest.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser }, from: (t: string) => construtor(t) }),
}))
jest.mock('@/lib/auth/systemAccess', () => ({ hasSystemAccess: (...a: unknown[]) => hasSystemAccess(...a) }))
jest.mock('@/lib/auth/roles', () => ({ isAdmin: (...a: unknown[]) => isAdmin(...a) }))
jest.mock('../_lib/hoje', () => ({ ...jest.requireActual('../_lib/hoje'), hojeSaoPaulo: () => '2026-12-02' }))

import {
  adiarEnsaioAction,
  desativarContatoAction,
  desligarExtratoAction,
  iniciarEnsaioAction,
  salvarConfigClienteAction,
  salvarConfigGeralAction,
  salvarContatoAction,
} from '../cobrancas/_actions'

const contatoOk = { cliente: 'DPSP' as const, nome: 'Ana', email: 'ana@dpsp.com.br', papeis: ['aprova'] }

beforeEach(() => {
  jest.clearAllMocks()
  chamadas.length = 0
  linhasAfetadas = [{ ok: 1 }]
  erroBanco = null
  getUser.mockResolvedValue({ data: { user: { email: 'g@manfac.com.br' } } })
  hasSystemAccess.mockResolvedValue(true)
  isAdmin.mockResolvedValue(true)
})

describe('salvarContatoAction', () => {
  it('contato com e-mail inválido é recusado', async () => {
    for (const email of ['ana', 'a b@x.com', 'a@b', 'a@b.com, c@d.com', '']) {
      const r = await salvarContatoAction({ ...contatoOk, email })
      expect('error' in r).toBe(true)
    }
    expect(chamadas).toHaveLength(0)
  })

  it('recusa papel desconhecido, lista vazia, cliente errado e tipos errados sem lançar', async () => {
    expect('error' in (await salvarContatoAction({ ...contatoOk, papeis: ['admin'] }))).toBe(true)
    expect('error' in (await salvarContatoAction({ ...contatoOk, papeis: [] }))).toBe(true)
    expect('error' in (await salvarContatoAction({ ...contatoOk, cliente: 'X' as never }))).toBe(true)
    expect('error' in (await salvarContatoAction({ ...contatoOk, nome: '  ' }))).toBe(true)
    expect('error' in (await salvarContatoAction({ ...contatoOk, email: 5 as never }))).toBe(true)
    expect('error' in (await salvarContatoAction(null as never))).toBe(true)
    expect(chamadas).toHaveLength(0)
  })

  it('insere sem id e atualiza com id, com e-mail em minúsculas e aparado', async () => {
    expect(await salvarContatoAction({ ...contatoOk, email: '  Ana@DPSP.com.br ' })).toEqual({ ok: true })
    expect(chamadas[0]).toMatchObject({ tabela: 'obras_ciclo_contato', op: 'insert' })
    expect(chamadas[0].dados).toMatchObject({ cliente: 'DPSP', nome: 'Ana', email: 'ana@dpsp.com.br', papeis: ['aprova'] })
    await salvarContatoAction({ ...contatoOk, id: 'c1' })
    expect(chamadas[1]).toMatchObject({ op: 'update', filtros: [['id', 'c1']] })
  })

  it('sem acesso ao obras nada é gravado', async () => {
    hasSystemAccess.mockResolvedValue(false)
    expect('error' in (await salvarContatoAction(contatoOk))).toBe(true)
    expect('error' in (await desativarContatoAction('c1'))).toBe(true)
    hasSystemAccess.mockResolvedValue(null)
    expect('error' in (await iniciarEnsaioAction('DPSP'))).toBe(true)
    expect('error' in (await salvarConfigGeralAction({ emailGabriel: 'g@x.com', emailsDiretoria: [] }))).toBe(true)
    expect(chamadas).toHaveLength(0)
  })
})

describe('desativarContatoAction', () => {
  it('desativa com ativo = false', async () => {
    expect(await desativarContatoAction('c1')).toEqual({ ok: true })
    expect(chamadas[0]).toMatchObject({ op: 'update', dados: { ativo: false }, filtros: [['id', 'c1']] })
  })
})

describe('ações de admin', () => {
  it('não admin não inicia ensaio nem edita config', async () => {
    isAdmin.mockResolvedValue(false)
    expect('error' in (await iniciarEnsaioAction('DPSP'))).toBe(true)
    expect('error' in (await adiarEnsaioAction('DPSP', '2026-12-30'))).toBe(true)
    expect('error' in (await desligarExtratoAction('DPSP'))).toBe(true)
    expect('error' in (await salvarConfigClienteAction('DPSP', { incluiLiberacao: true, responderPara: 'a@b.com' }))).toBe(true)
    expect('error' in (await salvarConfigGeralAction({ emailGabriel: 'g@x.com', emailsDiretoria: [] }))).toBe(true)
    expect(chamadas).toHaveLength(0)
  })

  it('iniciar ensaio grava ensaio_ate = hoje + 14', async () => {
    expect(await iniciarEnsaioAction('D1000')).toEqual({ ok: true })
    expect(chamadas[0]).toMatchObject({
      tabela: 'obras_ciclo_cliente',
      op: 'update',
      dados: { extrato: 'ensaio', ensaio_ate: '2026-12-16' },
      filtros: [['cliente', 'D1000']],
    })
  })

  it('adiar aceita só data futura AAAA-MM-DD', async () => {
    for (const d of ['2026-12-02', '2026-11-01', '2026-13-40', '02/01/2027', '', 'amanhã']) {
      expect('error' in (await adiarEnsaioAction('DPSP', d))).toBe(true)
    }
    expect(chamadas).toHaveLength(0)
    expect(await adiarEnsaioAction('DPSP', '2026-12-20')).toEqual({ ok: true })
    expect(chamadas[0].dados).toEqual({ ensaio_ate: '2026-12-20' })
  })

  it('desligar grava extrato desligado', async () => {
    expect(await desligarExtratoAction('DPSP')).toEqual({ ok: true })
    expect(chamadas[0].dados).toEqual({ extrato: 'desligado' })
  })

  it('config do cliente valida o e-mail de resposta e aceita vazio', async () => {
    expect('error' in (await salvarConfigClienteAction('DPSP', { incluiLiberacao: true, responderPara: 'ruim' }))).toBe(true)
    expect(chamadas).toHaveLength(0)
    expect(await salvarConfigClienteAction('DPSP', { incluiLiberacao: false, responderPara: ' R@Manfac.com.br ' })).toEqual({ ok: true })
    expect(chamadas[0].dados).toEqual({ inclui_liberacao: false, responder_para: 'r@manfac.com.br' })
  })

  it('config geral valida e-mails e grava na linha 1', async () => {
    expect('error' in (await salvarConfigGeralAction({ emailGabriel: 'g', emailsDiretoria: [] }))).toBe(true)
    expect('error' in (await salvarConfigGeralAction({ emailGabriel: 'g@x.com', emailsDiretoria: ['ok@x.com', 'ruim'] }))).toBe(true)
    expect(chamadas).toHaveLength(0)
    expect(await salvarConfigGeralAction({ emailGabriel: 'G@x.com', emailsDiretoria: [' d@x.com '] })).toEqual({ ok: true })
    expect(chamadas[0]).toMatchObject({
      tabela: 'obras_ciclo_config',
      dados: { email_gabriel: 'g@x.com', emails_diretoria: ['d@x.com'] },
      filtros: [['id', 1]],
    })
  })

  it('cliente inválido é recusado', async () => {
    expect('error' in (await iniciarEnsaioAction('XYZ' as never))).toBe(true)
    expect(chamadas).toHaveLength(0)
  })

  it('nenhuma linha afetada (RLS) vira erro, e erro do banco também', async () => {
    linhasAfetadas = []
    expect('error' in (await desligarExtratoAction('DPSP'))).toBe(true)
    linhasAfetadas = [{ ok: 1 }]
    erroBanco = { message: 'boom' }
    expect('error' in (await desativarContatoAction('c1'))).toBe(true)
  })
})
