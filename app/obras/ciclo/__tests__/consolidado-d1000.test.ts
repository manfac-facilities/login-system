import ExcelJS from 'exceljs'
import { compararD1000, lerConsolidadoD1000, pedidosDaOs, type LinhaConsolidado } from '../_lib/consolidado-d1000'
import type { OsParaConferir } from '../_lib/regras-dpsp'

const CAB = ['NUM OS', 'PEDIDO', 'NF', 'PAGAMENTO', 'VALOR TOTAL', 'DATA APROVAÇÂO ORÇAMENTO', 'Loja']

async function planilha(linhas: unknown[][], aba = 'DETALHADO'): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(aba)
  ws.addRow(CAB)
  for (const l of linhas) ws.addRow(l)
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer
}

const linha = (o: Partial<LinhaConsolidado> = {}): LinhaConsolidado => ({
  numOs: '3158589',
  pedido: '4503245122',
  pedidoIlegivel: null,
  nf: null,
  pagamento: null,
  valorCentavos: null,
  dataAprovacao: null,
  loja: 'Loja 1',
  ...o,
})

const os = (o: Partial<OsParaConferir> = {}): OsParaConferir => ({
  id: 'id1',
  os: '3158589',
  etapa: 'pendFat',
  aprovacao: '2026-11-01',
  valor: 1000,
  fatPedido: null,
  ...o,
})

describe('lerConsolidadoD1000', () => {
  it('só cruza NUM OS de 7 dígitos e conta as linhas sem número', async () => {
    const buf = await planilha([
      [3158589, 4503245122, null, null, 1000.5, null, 'Loja 1'],
      ['3158590', '4503245123', 'NF1', 'PAGO', 20, '2026-11-02', 'Loja 2'],
      ['sem número', '4503245124', null, null, 5, null, 'Loja 3'],
      [null, null, null, null, null, null, null],
    ])
    const r = await lerConsolidadoD1000(buf)
    if ('error' in r) throw new Error(r.error)
    expect(r.lidas).toBe(3)
    expect(r.semNumeroDeOs).toBe(1)
    expect(r.linhas.map((l) => l.numOs)).toEqual(['3158589', '3158590', null])
    expect(r.linhas[0]).toMatchObject({ pedido: '4503245122', valorCentavos: 100050, loja: 'Loja 1' })
    expect(r.linhas[1]).toMatchObject({ nf: 'NF1', pagamento: 'PAGO', dataAprovacao: '2026-11-02' })
  })

  it('célula de erro no PEDIDO (#N/A, direto ou resultado de fórmula) vira vazio e não gera atualiza', async () => {
    const buf = await planilha([
      [3158589, { error: '#N/A' }, null, null, 1000, null, 'Loja 1'],
      [3158590, { formula: 'NA()', result: { error: '#N/A' } }, null, null, 20, null, 'Loja 2'],
    ])
    const r = await lerConsolidadoD1000(buf)
    if ('error' in r) throw new Error(r.error)
    expect(r.linhas.map((l) => [l.pedido, l.pedidoIlegivel])).toEqual([[null, null], [null, null]])
    const itens = compararD1000(r.linhas, [os(), os({ id: 'id2', os: '3158590', valor: 20 })])
    expect(itens.filter((i) => i.tipo === 'atualiza')).toEqual([])
    expect(JSON.stringify(itens)).not.toContain('[object Object]')
  })

  it('pedido "abc" não é aceito: vira div_pedido_ilegivel e segura a OS', async () => {
    const r = await lerConsolidadoD1000(await planilha([[3158589, 'abc', null, null, 1000, null, 'Loja 1']]))
    if ('error' in r) throw new Error(r.error)
    expect(r.linhas[0]).toMatchObject({ pedido: null, pedidoIlegivel: 'abc' })
    const itens = compararD1000(r.linhas, [os()])
    expect(itens).toEqual([
      expect.objectContaining({ tipo: 'divergencia', regra: 'div_pedido_ilegivel', mudanca: null, texto: 'Pedido ilegível no consolidado' }),
    ])
  })

  it('arquivo sem aba DETALHADO devolve erro "não parece o consolidado da Profarma"', async () => {
    const r = await lerConsolidadoD1000(await planilha([], 'OUTRA'))
    expect(r).toEqual({ error: 'não parece o consolidado da Profarma' })
  })
})

describe('pedidosDaOs', () => {
  it('separa por vírgula, apara e descarta vazios', () => {
    expect(pedidosDaOs(' 4503245122, 4503297999 ,')).toEqual(['4503245122', '4503297999'])
    expect(pedidosDaOs(null)).toEqual([])
  })
})

describe('compararD1000', () => {
  it('grava pedido em OS sem pedido', () => {
    const r = compararD1000([linha()], [os()])
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({
      tipo: 'atualiza',
      mudanca: { pedido: '4503245122' },
      estado_esperado: { etapa: 'pendFat', aprovacao: '2026-11-01', valor: 1000, fat_pedido: null },
    })
  })

  it('OS com "4503245122, 4503297999" e linha 4503297999 não é divergência', () => {
    expect(compararD1000([linha({ pedido: '4503297999' })], [os({ fatPedido: '4503245122, 4503297999' })])).toEqual([])
  })

  it('outro pedido já gravado é div_pedido_diferente', () => {
    const r = compararD1000([linha({ pedido: '4509999999' })], [os({ fatPedido: '4503245122' })])
    expect(r.map((i) => i.regra)).toEqual(['div_pedido_diferente'])
  })

  it('mais de um pedido para a mesma OS é div_pedido_diferente e não grava', () => {
    const r = compararD1000([linha(), linha({ pedido: '4503297999' })], [os()])
    expect(r.map((i) => [i.tipo, i.regra])).toEqual([['divergencia', 'div_pedido_diferente']])
  })

  it('NF com OS em pendFat é divergência e não marca faturada', () => {
    const r = compararD1000([linha({ nf: '123' })], [os()])
    expect(r.map((i) => i.regra)).toEqual(['div_faturada_consolidado'])
    expect(r[0].mudanca).toBeNull()
    expect(r[0].texto).toContain('seguraria')
  })

  it('data de aprovação na linha e OS sem aprovação é divergência', () => {
    const r = compararD1000([linha({ dataAprovacao: '2026-11-02' })], [os({ aprovacao: null, fatPedido: '4503245122' })])
    expect(r.map((i) => i.regra)).toEqual(['div_aprovacao_consolidado'])
  })

  it('valor com diferença maior que 1 centavo é div_valor', () => {
    expect(compararD1000([linha({ valorCentavos: 100001 })], [os({ fatPedido: '4503245122' })])).toEqual([])
    const r = compararD1000([linha({ valorCentavos: 100500 })], [os({ fatPedido: '4503245122' })])
    expect(r.map((i) => i.regra)).toEqual(['div_valor'])
  })

  it('cancelada gera só div_cancelada; faturada não gera nada', () => {
    const l = linha({ nf: '1', valorCentavos: 1, dataAprovacao: '2026-11-02' })
    expect(compararD1000([l], [os({ etapa: 'cancelado' })]).map((i) => i.regra)).toEqual(['div_cancelada'])
    expect(compararD1000([l], [os({ etapa: 'faturado' })])).toEqual([])
  })

  it('pedido ilegível numa linha segura o pedido legível de outra (vai só no "seguraria")', () => {
    const r = compararD1000([linha(), linha({ pedido: null, pedidoIlegivel: 'PED-1' })], [os()])
    expect(r.map((i) => [i.tipo, i.regra])).toEqual([['divergencia', 'div_pedido_ilegivel']])
    expect(r[0].texto).toBe('Pedido ilegível no consolidado; seguraria: gravar o pedido 4503245122')
  })

  it('linhas sem número ou de OS fora do hub são ignoradas', () => {
    expect(compararD1000([linha({ numOs: null }), linha({ numOs: '9999999' })], [os()])).toEqual([])
  })
})
