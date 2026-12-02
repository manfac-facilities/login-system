/** @jest-environment node */
import ExcelJS from 'exceljs'

const getUser = jest.fn()
const rpc = jest.fn()
const upload = jest.fn()
const remove = jest.fn()
const fromStorage = jest.fn(() => ({ upload, remove }))
const hasSystemAccess = jest.fn()
const filtrosEq: Array<[string, unknown]> = []
const lotesIn: Array<[string, unknown[]]> = []
let hubRows: unknown[] = []
let operadoresRows: unknown[] = []
let ignoradosRows: unknown[] = []

function consulta(tabela: string) {
  const q: Record<string, unknown> = {}
  q.select = () => q
  q.eq = (c: string, v: unknown) => {
    filtrosEq.push([`${tabela}.${c}`, v])
    return q
  }
  q.ilike = (c: string, v: unknown) => {
    filtrosEq.push([`${tabela}.${c}~`, v])
    return q
  }
  q.in = (c: string, v: unknown[]) => {
    lotesIn.push([c, v])
    return q
  }
  q.then = (res: (v: unknown) => unknown) =>
    res({
      data:
        tabela === 'obras_obra' ? hubRows : tabela === 'obras_ciclo_conferencia_item' ? ignoradosRows : operadoresRows,
      error: null,
    })
  return q
}

jest.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser }, rpc, from: (t: string) => consulta(t) }),
}))
jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ storage: { from: fromStorage } }),
}))
jest.mock('@/lib/auth/systemAccess', () => ({
  hasSystemAccess: (...a: unknown[]) => hasSystemAccess(...a),
}))

import { POST } from '../route'

const CAB = [
  'Nº Chamado', 'Data de Criação da Ação', 'Data de Finalização do Chamado', 'Sequência',
  'VALOR TOTAL', 'Status Atual do Chamado - Nome', 'Nome do Operador', 'Status da Ação - Nome',
]

async function desk(): Promise<File> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('RELATORIO EFM ANALISE CUSTOS -')
  ws.addRow([])
  ws.addRow(['RELATORIO FICTICIO'])
  ws.addRow([])
  ws.addRow(CAB)
  ws.addRow(['1126-000001', new Date('2026-11-27T00:00:00Z'), null, 1, 100, 'Orçamento Aprovado', 'OP MANFAC', 'Aguardando Aprovação'])
  ws.addRow(['1126-000001', new Date('2026-11-28T00:00:00Z'), null, 2, 100, 'Orçamento Aprovado', 'OP MANFAC', 'Orçamento Aprovado'])
  const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer
  return new File([buf], 'Relatório desk.xlsx')
}

function req(campos: Record<string, string | File>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(campos)) fd.set(k, v)
  return new Request('http://localhost/api/obras/ciclo/conferencia', { method: 'POST', headers: { 'content-length': '1000' }, body: fd })
}

beforeEach(() => {
  jest.clearAllMocks()
  filtrosEq.length = 0
  lotesIn.length = 0
  hubRows = [
    { id: 'obra-1', os: '1126-000001', etapa: 'aprovarOS', aprovacao: null, valor: '100.00', fat_pedido: null },
  ]
  operadoresRows = [{ nome: 'OP MANFAC' }]
  ignoradosRows = []
  getUser.mockResolvedValue({ data: { user: { email: 'g@manfac.com.br' } } })
  hasSystemAccess.mockResolvedValue(true)
  upload.mockResolvedValue({ error: null })
  remove.mockResolvedValue({ error: null })
  rpc.mockResolvedValue({ data: 'conf-1', error: null })
})

describe('POST /api/obras/ciclo/conferencia', () => {
  it('sem sessão 401', async () => {
    getUser.mockResolvedValue({ data: { user: null } })
    const r = await POST(req({ cliente: 'DPSP', arquivo: await desk() }))
    expect(r.status).toBe(401)
    expect(upload).not.toHaveBeenCalled()
  })

  it('sem acesso 403', async () => {
    hasSystemAccess.mockResolvedValue(false)
    const r = await POST(req({ cliente: 'DPSP', arquivo: await desk() }))
    expect(r.status).toBe(403)
    expect(hasSystemAccess).toHaveBeenCalledWith(expect.anything(), 'g@manfac.com.br', 'obras')
    expect(upload).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('arquivo acima de 25 MB 400', async () => {
    const grande = new File([new Uint8Array(25 * 1024 * 1024 + 1)], 'a.xlsx')
    const r = await POST(req({ cliente: 'DPSP', arquivo: grande }))
    expect(r.status).toBe(400)
    expect(upload).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('Content-Length acima do limite 400 antes de ler o corpo', async () => {
    const r = await POST(
      new Request('http://localhost/x', {
        method: 'POST',
        headers: { 'content-length': String(26 * 1024 * 1024) },
        body: 'x',
      }),
    )
    expect(r.status).toBe(400)
    expect((await r.json()).error).toBe('O arquivo passa de 25 MB.')
  })

  it('Content-Length ausente, não numérico ou negativo 400 sem ler o corpo', async () => {
    for (const cl of [null, 'abc', '-5']) {
      const fd = new FormData()
      fd.set('cliente', 'DPSP')
      const r1 = new Request('http://localhost/x', { method: 'POST', headers: cl === null ? {} : { 'content-length': cl }, body: fd })
      const spy = jest.spyOn(r1, 'formData')
      const r = await POST(r1)
      expect(r.status).toBe(400)
      expect((await r.json()).error).toBe('Envio sem tamanho informado.')
      expect(spy).not.toHaveBeenCalled()
    }
    expect(upload).not.toHaveBeenCalled()
  })

  it('desk no cartão da D1000 devolve o erro da leitura e não grava nada', async () => {
    const r = await POST(req({ cliente: 'D1000', arquivo: await desk() }))
    expect(r.status).toBe(400)
    expect((await r.json()).error).toBe('não parece o consolidado da Profarma')
    expect(upload).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('grava o arquivo em obras-ciclo/conferencias/<uuid>-<nome> e chama gravar_conferencia com os itens', async () => {
    const r = await POST(req({ cliente: 'DPSP', arquivo: await desk() }))
    expect(r.status).toBe(200)
    const j = await r.json()
    expect(j.conferenciaId).toBe('conf-1')
    expect(j.lidas).toBe(2)
    expect(j.cruzadas).toBe(1)
    expect(j.atualizacoes).toBe(1)
    expect(j.divergencias).toBe(0)

    expect(fromStorage).toHaveBeenCalledWith('obras-ciclo')
    const caminho = upload.mock.calls[0][0] as string
    expect(caminho).toMatch(/^conferencias\/[0-9a-f-]{36}-Relatorio_desk\.xlsx$/)
    // tipo pela extensão (.xlsx), não o declarado pelo navegador (o File do teste não declara nenhum)
    expect(upload.mock.calls[0][2]).toEqual({
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      upsert: false,
    })

    expect(rpc).toHaveBeenCalledTimes(1)
    const [nome, args] = rpc.mock.calls[0]
    expect(nome).toBe('obras_ciclo_gravar_conferencia')
    expect(args).toMatchObject({ p_cliente: 'DPSP', p_arquivo: caminho, p_nome: 'Relatório desk.xlsx', p_lidas: 2, p_cruzadas: 1 })
    expect(args.p_itens).toHaveLength(1)
    expect(args.p_itens[0]).toMatchObject({ obra_id: 'obra-1', os: '1126-000001', tipo: 'atualiza' })
    expect(args.p_resumo).toMatchObject({ atualizacoes: 1, divergencias: 0 })
  })

  it('lê só SPOT do cliente, por os in (...), com valor numérico, e os operadores ativos da DPSP', async () => {
    await POST(req({ cliente: 'DPSP', arquivo: await desk() }))
    expect(filtrosEq).toEqual(
      expect.arrayContaining([
        ['obras_obra.modalidade', 'spot'],
        ['obras_obra.cliente~', 'DPSP'],
        ['obras_ciclo_operador.cliente', 'DPSP'],
        ['obras_ciclo_operador.ativo', true],
      ]),
    )
    expect(lotesIn).toEqual([['os', ['1126-000001']]])
    const item = rpc.mock.calls[0][1].p_itens[0]
    expect(item.estado_esperado.valor).toBe(100)
  })

  it('divergência igual a uma ignorada antes não é gravada; texto diferente é', async () => {
    hubRows = [{ id: 'obra-1', os: '1126-000001', etapa: 'aprovarOS', aprovacao: null, valor: '1.00', fat_pedido: null }]
    await POST(req({ cliente: 'DPSP', arquivo: await desk() }))
    const div = rpc.mock.calls[0][1].p_itens[0]
    expect(div).toMatchObject({ tipo: 'divergencia', regra: 'div_valor' })

    rpc.mockClear()
    ignoradosRows = [{ os: div.os, regra: div.regra, texto: div.texto }]
    let r = await POST(req({ cliente: 'DPSP', arquivo: await desk() }))
    expect(rpc.mock.calls[0][1].p_itens).toEqual([])
    expect(rpc.mock.calls[0][1].p_resumo).toMatchObject({ divergencias: 0, ignoradas_antes: 1 })
    expect((await r.json()).ignoradasAntes).toBe(1)
    expect(filtrosEq).toEqual(expect.arrayContaining([['obras_ciclo_conferencia_item.obras_ciclo_conferencia.cliente', 'DPSP'], ['obras_ciclo_conferencia_item.resultado', 'ignorado']]))

    rpc.mockClear()
    ignoradosRows = [{ os: div.os, regra: div.regra, texto: div.texto + ' (outro)' }]
    r = await POST(req({ cliente: 'DPSP', arquivo: await desk() }))
    expect(rpc.mock.calls[0][1].p_itens).toHaveLength(1)
    expect(rpc.mock.calls[0][1].p_resumo).toMatchObject({ divergencias: 1, ignoradas_antes: 0 })
  })

  it('D1000: linhas sem número de OS vão no resumo e na resposta', async () => {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('DETALHADO')
    ws.addRow(['NUM OS', 'PEDIDO', 'NF', 'PAGAMENTO', 'VALOR TOTAL', 'DATA APROVAÇÂO ORÇAMENTO', 'Loja'])
    ws.addRow([3158589, 4503245122, null, null, 10, null, 'Loja 1'])
    ws.addRow(['sem número', '4503245124', null, null, 5, null, 'Loja 3'])
    const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer
    hubRows = []
    const r = await POST(req({ cliente: 'D1000', arquivo: new File([buf], 'consolidado.xlsx') }))
    expect(r.status).toBe(200)
    expect((await r.json()).semNumeroDeOs).toBe(1)
    expect(rpc.mock.calls[0][1].p_resumo).toMatchObject({ sem_numero_de_os: 1 })
  })

  it('falha da RPC remove o arquivo', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'OBRAS_CICLO: sem acesso ao Gestão de Obras' } })
    const r = await POST(req({ cliente: 'DPSP', arquivo: await desk() }))
    expect(r.status).toBe(400)
    expect((await r.json()).error).toBe('sem acesso ao Gestão de Obras')
    expect(remove).toHaveBeenCalledWith([upload.mock.calls[0][0]])
  })

  it('RPC que lança (resultado desconhecido) não remove o arquivo', async () => {
    rpc.mockRejectedValue(new Error('conexão caiu'))
    const r = await POST(req({ cliente: 'DPSP', arquivo: await desk() }))
    expect(r.status).toBe(400)
    expect((await r.json()).error).toBe('Não deu para confirmar a gravação. Confira o histórico antes de tentar de novo.')
    expect(remove).not.toHaveBeenCalled()
  })
})
