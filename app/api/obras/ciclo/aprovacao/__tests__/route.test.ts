/** @jest-environment node */
const getUser = jest.fn()
const rpc = jest.fn()
const upload = jest.fn()
const remove = jest.fn()
const fromStorage = jest.fn(() => ({ upload, remove }))
const hasSystemAccess = jest.fn()

jest.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser }, rpc }),
}))
jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ storage: { from: fromStorage } }),
}))
jest.mock('@/lib/auth/systemAccess', () => ({
  hasSystemAccess: (...a: unknown[]) => hasSystemAccess(...a),
}))

import { POST } from '../route'

const OBRA = '11111111-1111-4111-8111-111111111111'

function req(campos: Record<string, string | File>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(campos)) fd.set(k, v)
  return new Request('http://localhost/api/obras/ciclo/aprovacao', { method: 'POST', headers: { 'content-length': '1000' }, body: fd })
}

beforeEach(() => {
  jest.clearAllMocks()
  getUser.mockResolvedValue({ data: { user: { email: 'g@manfac.com.br' } } })
  hasSystemAccess.mockResolvedValue(true)
  upload.mockResolvedValue({ error: null })
  remove.mockResolvedValue({ error: null })
  rpc.mockResolvedValue({ data: { ok: true, etapa: 'fecharOS' }, error: null })
})

describe('POST /api/obras/ciclo/aprovacao', () => {
  it('sem sessão 401', async () => {
    getUser.mockResolvedValue({ data: { user: null } })
    const r = await POST(req({ obra_id: OBRA, data: '2026-12-01' }))
    expect(r.status).toBe(401)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('sem acesso ao obras 403', async () => {
    hasSystemAccess.mockResolvedValue(false)
    const r = await POST(req({ obra_id: OBRA, data: '2026-12-01' }))
    expect(r.status).toBe(403)
    expect(hasSystemAccess).toHaveBeenCalledWith(expect.anything(), 'g@manfac.com.br', 'obras')
    expect(rpc).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
  })

  it('arquivo acima de 10 MB 400 sem chamar a RPC', async () => {
    const grande = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'a.pdf', { type: 'application/pdf' })
    const r = await POST(req({ obra_id: OBRA, data: '2026-12-01', arquivo: grande }))
    expect(r.status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
  })

  it('tipo fora da lista 400 sem chamar a RPC', async () => {
    const f = new File(['x'], 'planilha.xlsx')
    const r = await POST(req({ obra_id: OBRA, data: '2026-12-01', arquivo: f }))
    expect(r.status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('sem arquivo: só chama a RPC, sem upload', async () => {
    const r = await POST(req({ obra_id: OBRA, data: '2026-12-01' }))
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ ok: true, etapa: 'fecharOS' })
    expect(upload).not.toHaveBeenCalled()
    expect(rpc).toHaveBeenCalledWith('obras_ciclo_registrar_aprovacao', {
      p_obra: OBRA, p_data: '2026-12-01', p_prova_caminho: null, p_prova_nome: null,
    })
  })

  it('com arquivo: sobe em obras-ciclo/provas/<obra>/<uuid>-<nome saneado> e chama a RPC com o caminho', async () => {
    const f = new File(['x'], 'E-mail da Analista ção.msg')
    const r = await POST(req({ obra_id: OBRA, data: '2026-12-01', arquivo: f }))
    expect(r.status).toBe(200)
    expect(fromStorage).toHaveBeenCalledWith('obras-ciclo')
    const caminho = upload.mock.calls[0][0] as string
    expect(caminho).toMatch(new RegExp(`^provas/${OBRA}/[0-9a-f-]{36}-E-mail_da_Analista_cao\.msg$`))
    expect(rpc).toHaveBeenCalledWith('obras_ciclo_registrar_aprovacao', {
      p_obra: OBRA, p_data: '2026-12-01', p_prova_caminho: caminho, p_prova_nome: 'E-mail da Analista ção.msg',
    })
    expect(upload.mock.calls[0][2]).toEqual({ contentType: 'application/vnd.ms-outlook', upsert: false })
  })

  it('tipo gravado vem da extensão, não do declarado pelo navegador', async () => {
    const casos: [string, string][] = [
      ['a.eml', 'message/rfc822'], ['a.PDF', 'application/pdf'], ['a.png', 'image/png'],
      ['a.jpg', 'image/jpeg'], ['a.jpeg', 'image/jpeg'],
    ]
    for (const [nome, tipo] of casos) {
      upload.mockClear()
      const f = new File(['x'], nome, { type: 'text/html' })
      const r = await POST(req({ obra_id: OBRA, data: '2026-12-01', arquivo: f }))
      expect(r.status).toBe(200)
      expect(upload.mock.calls[0][2]).toEqual({ contentType: tipo, upsert: false })
    }
  })

  it('erro da RPC vira 400 com a mensagem e remove o arquivo subido', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'OBRAS_CICLO: a OS já tem aprovação' } })
    const f = new File(['x'], 'a.pdf')
    const r = await POST(req({ obra_id: OBRA, data: '2026-12-01', arquivo: f }))
    expect(r.status).toBe(400)
    expect((await r.json()).error).toContain('a OS já tem aprovação')
    expect(remove).toHaveBeenCalledWith([upload.mock.calls[0][0]])
  })

  it('Content-Length acima de 10,5 MB 400 sem ler o corpo, subir ou chamar a RPC', async () => {
    const r0 = req({ obra_id: OBRA, data: '2026-12-01' })
    const formData = jest.spyOn(r0, 'formData')
    const r1 = new Request(r0.url, { method: 'POST', headers: { 'content-length': String(11 * 1024 * 1024) }, body: await r0.clone().text() })
    const spy = jest.spyOn(r1, 'formData')
    const r = await POST(r1)
    expect(r.status).toBe(400)
    expect((await r.json()).error).toContain('10 MB')
    expect(spy).not.toHaveBeenCalled()
    expect(formData).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('Content-Length ausente, não numérico ou negativo 400 sem ler o corpo', async () => {
    for (const cl of [null, 'abc', '-5']) {
      const fd = new FormData()
      fd.set('obra_id', OBRA)
      fd.set('data', '2026-12-01')
      const r1 = new Request('http://localhost/x', { method: 'POST', headers: cl === null ? {} : { 'content-length': cl }, body: fd })
      const spy = jest.spyOn(r1, 'formData')
      const r = await POST(r1)
      expect(r.status).toBe(400)
      expect((await r.json()).error).toBe('Envio sem tamanho informado.')
      expect(spy).not.toHaveBeenCalled()
    }
    expect(rpc).not.toHaveBeenCalled()
  })

  it('RPC que rejeita a promise: resultado desconhecido, NÃO remove o arquivo', async () => {
    rpc.mockRejectedValue(new Error('segredo interno'))
    const r = await POST(req({ obra_id: OBRA, data: '2026-12-01', arquivo: new File(['x'], 'a.pdf') }))
    expect(r.status).toBe(400)
    expect((await r.json()).error).toBe('Não deu para confirmar o registro. Confira a OS antes de tentar de novo.')
    expect(remove).not.toHaveBeenCalled()
  })

  it('obra_id ou data inválidos 400', async () => {
    expect((await POST(req({ obra_id: 'x', data: '2026-12-01' }))).status).toBe(400)
    expect((await POST(req({ obra_id: OBRA, data: '01/12/2026' }))).status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
  })
})
