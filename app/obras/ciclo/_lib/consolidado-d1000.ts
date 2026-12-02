// Consolidado financeiro da Profarma (D1000) × hub: regras da spec §6.4 (spots-frente1-ciclo-cliente).
// Função pura. Quem aplica é obras_ciclo_aplicar_conferencia: a mudança { pedido } só grava se
// fat_pedido for nulo, então só geramos `atualiza` quando a OS não tem nenhum pedido.
import ExcelJS from 'exceljs'
import { valorDoDesk } from './desk-dpsp'
import { brl, dataBR } from './formato'
import type { EstadoEsperado, ItemConferencia, OsParaConferir } from './regras-dpsp'

export type LinhaConsolidado = {
  numOs: string | null /* 7 dígitos ou null */
  pedido: string | null /* só dígitos ou null */
  pedidoIlegivel: string | null /* texto da célula PEDIDO que não é só dígitos */
  nf: string | null
  pagamento: string | null
  valorCentavos: number | null
  dataAprovacao: string | null
  loja: string | null
}

const ABA = 'DETALHADO'
const ERRO = 'não parece o consolidado da Profarma'

// Célula de erro (#N/A, #REF!...) e fórmula com resultado de erro viram vazio, nunca "[object Object]".
function texto(v: ExcelJS.CellValue): string {
  if (v == null) return ''
  if (typeof v === 'object' && !(v instanceof Date)) {
    if ('error' in v) return ''
    if ('result' in v) return texto(v.result as ExcelJS.CellValue)
    if ('richText' in v) return v.richText.map((r) => r.text).join('')
    if ('text' in v) return String(v.text)
  }
  return String(v).trim()
}

const ouNulo = (v: ExcelJS.CellValue) => texto(v) || null

function dataISO(v: ExcelJS.CellValue): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  const t = texto(v)
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(t)
  if (iso) return iso[1]
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(t)
  return br ? `${br[3]}-${br[2]}-${br[1]}` : null
}

function valor(v: ExcelJS.CellValue): number | null {
  if (v && typeof v === 'object' && !(v instanceof Date) && 'result' in v) return valorDoDesk(v.result)
  return valorDoDesk(v)
}

export async function lerConsolidadoD1000(
  buffer: ArrayBuffer,
): Promise<{ linhas: LinhaConsolidado[]; lidas: number; semNumeroDeOs: number } | { error: string }> {
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(buffer)
  } catch {
    return { error: ERRO }
  }
  const ws = wb.getWorksheet(ABA)
  if (!ws) return { error: ERRO }

  const cols: Record<string, number> = {}
  ws.getRow(1).eachCell((c, n) => {
    cols[texto(c.value)] = n
  })
  if (!cols['NUM OS'] || !cols['PEDIDO']) return { error: ERRO }

  const cel = (r: ExcelJS.Row, nome: string) => (cols[nome] ? r.getCell(cols[nome]).value : null)
  const linhas: LinhaConsolidado[] = []
  let semNumeroDeOs = 0
  for (let i = 2; i <= ws.rowCount; i++) {
    const r = ws.getRow(i)
    const bruto = texto(cel(r, 'NUM OS'))
    const pedidoBruto = texto(cel(r, 'PEDIDO')).replace(/\.0+$/, '')
    const pedido = /^\d+$/.test(pedidoBruto) ? pedidoBruto : null
    const nf = ouNulo(cel(r, 'NF'))
    const val = valor(cel(r, 'VALOR TOTAL'))
    if (!bruto && !pedidoBruto && !nf && val === null) continue
    const numOs = /^\d{7}$/.test(bruto.replace(/\.0+$/, '')) ? bruto.replace(/\.0+$/, '') : null
    if (!numOs) semNumeroDeOs++
    linhas.push({
      numOs,
      pedido,
      pedidoIlegivel: pedidoBruto && !pedido ? pedidoBruto : null,
      nf,
      pagamento: ouNulo(cel(r, 'PAGAMENTO')),
      valorCentavos: val,
      dataAprovacao: dataISO(cel(r, 'DATA APROVAÇÂO ORÇAMENTO')),
      loja: ouNulo(cel(r, 'Loja')),
    })
  }
  return { linhas, lidas: linhas.length, semNumeroDeOs }
}

export function pedidosDaOs(fatPedido: string | null): string[] {
  return (fatPedido ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
}

export function compararD1000(linhas: LinhaConsolidado[], hub: OsParaConferir[]): ItemConferencia[] {
  const porOs = new Map<string, LinhaConsolidado[]>()
  for (const l of linhas) {
    if (l.numOs) porOs.set(l.numOs, [...(porOs.get(l.numOs) ?? []), l])
  }

  const itens: ItemConferencia[] = []
  for (const o of hub) {
    const ls = porOs.get(o.os)
    if (!ls || o.etapa === 'faturado') continue

    const estado: EstadoEsperado = { etapa: o.etapa, aprovacao: o.aprovacao, valor: o.valor, fat_pedido: o.fatPedido }
    const divergencia = (regra: string, texto: string): ItemConferencia => ({
      obra_id: o.id,
      os: o.os,
      tipo: 'divergencia',
      regra,
      estado_esperado: estado,
      mudanca: null,
      texto,
    })

    const pedidosArquivo = [...new Set(ls.map((l) => l.pedido).filter((p): p is string => !!p))]

    if (o.etapa === 'cancelado') {
      const ped = pedidosArquivo.length ? ` (pedido ${pedidosArquivo.join(', ')})` : ''
      itens.push(divergencia('div_cancelada', `Cancelada no hub; consta no consolidado da Profarma${ped}`))
      continue
    }

    const pedidosHub = pedidosDaOs(o.fatPedido)
    const divs: Array<[string, string]> = []

    if (ls.some((l) => l.pedidoIlegivel)) divs.push(['div_pedido_ilegivel', 'Pedido ilegível no consolidado'])

    if (pedidosArquivo.length > 1) {
      divs.push(['div_pedido_diferente', `Mais de um pedido no consolidado: ${pedidosArquivo.join(', ')}`])
    } else if (pedidosArquivo.length === 1 && pedidosHub.length && !pedidosHub.includes(pedidosArquivo[0])) {
      divs.push([
        'div_pedido_diferente',
        `Pedido diferente: consolidado ${pedidosArquivo[0]}, hub ${pedidosHub.join(', ')}`,
      ])
    }

    const nf = ls.find((l) => l.nf)?.nf
    if (nf) divs.push(['div_faturada_consolidado', `Consolidado com NF ${nf}; no hub a OS não está faturada`])

    const aprov = ls.find((l) => l.dataAprovacao)?.dataAprovacao
    if (aprov && !o.aprovacao) {
      divs.push(['div_aprovacao_consolidado', `Consolidado com aprovação em ${dataBR(aprov)}; no hub sem aprovação`])
    }

    const valores = ls.map((l) => l.valorCentavos).filter((v): v is number => v !== null)
    if (valores.length && o.valor !== null) {
      const arq = valores.reduce((a, b) => a + b, 0)
      const hubCentavos = Math.round(o.valor * 100)
      if (Math.abs(hubCentavos - arq) > 1) {
        divs.push(['div_valor', `Valor diferente: consolidado ${brl(arq)}, hub ${brl(hubCentavos)}`])
      }
    }

    const grava = pedidosArquivo.length === 1 && pedidosHub.length === 0 ? pedidosArquivo[0] : null
    if (divs.length) {
      const seguraria = grava ? `; seguraria: gravar o pedido ${grava}` : ''
      for (const [regra, t] of divs) itens.push(divergencia(regra, t + seguraria))
    } else if (grava) {
      itens.push({
        obra_id: o.id,
        os: o.os,
        tipo: 'atualiza',
        regra: 'pedido',
        estado_esperado: estado,
        mudanca: { pedido: grava },
        texto: `Pedido ${grava} do consolidado da Profarma`,
      })
    }
  }
  return itens
}
