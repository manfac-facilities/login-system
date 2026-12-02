// Conferência DPSP × hub: as regras da tabela da spec §6.4 (spots-frente1-ciclo-cliente).
// Função pura: lê os chamados do desk e as OS do hub e devolve os itens que a rota grava em
// obras_ciclo_conferencia_item. Quem aplica é obras_ciclo_aplicar_conferencia, que só aceita
// as chaves de `Mudanca` e pula o item se a OS não estiver mais no `estado_esperado`.
import { ETAPAS, type EtapaCiclo } from '../../_lib/tipos'
import { aprovacaoValida, chamadoNosso, type ChamadoDesk } from './desk-dpsp'
import { brl, dataBR } from './formato'

export type OsParaConferir = {
  id: string
  os: string
  etapa: string /* qualquer etapa do banco */
  aprovacao: string | null
  valor: number | null
  fatPedido: string | null
}

export type EstadoEsperado = { etapa: string; aprovacao: string | null; valor: number | null; fat_pedido: string | null }

export type Mudanca = { aprovacao?: string; etapa?: 'fecharOS' | 'pendFat'; fechou_os?: string; pedido?: string }

export type ItemConferencia = {
  obra_id: string | null
  os: string
  tipo: 'atualiza' | 'divergencia'
  regra: string
  estado_esperado: EstadoEsperado | null
  mudanca: Mudanca | null
  texto: string
}

const ANTES_DA_EXECUCAO = new Set(['definir', 'levantamento', 'andamento', 'paralisado'])
const FECHAMENTO = new Set(['relatorio', 'aprovarOS', 'fecharOS'])
const DEPOIS_DE_APROVAR = new Set(['fecharOS', 'pendFat', 'faturado'])
// Etapa desconhecida não recebe nada (falha fechada).
const ACEITA_APROVACAO = new Set([...ANTES_DA_EXECUCAO, ...FECHAMENTO, 'pendFat'])
const FORA_DO_HUB_DESDE = '2026-08-01'

const nomeEtapa = (e: string) => ETAPAS[e as EtapaCiclo]?.nome ?? e

const estaResolvido = (c: ChamadoDesk) =>
  c.statusAtual
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toUpperCase() === 'RESOLVIDO'

/** O que seria atualizado, para o texto da divergência que segura a OS. */
function retida(m: Mudanca): string {
  const partes: string[] = []
  if (m.aprovacao) partes.push(`aprovação em ${dataBR(m.aprovacao)}`)
  if (m.etapa === 'fecharOS') partes.push('ida para Fechar OS')
  if (m.etapa === 'pendFat' && m.fechou_os) {
    partes.push(`ida para Pendente faturamento (fechada no cliente em ${dataBR(m.fechou_os)})`)
  }
  return partes.join(' e ')
}

function textoAtualiza(m: Mudanca): string {
  const aprov = m.aprovacao ? `Aprovada no desk em ${dataBR(m.aprovacao)}` : ''
  if (m.etapa === 'pendFat' && m.fechou_os) {
    const fim = dataBR(m.fechou_os)
    return aprov
      ? `${aprov} e resolvida em ${fim}; vai para Pendente faturamento`
      : `Resolvida no desk em ${fim}; vai para Pendente faturamento`
  }
  return m.etapa === 'fecharOS' ? `${aprov}; vai para Fechar OS` : aprov
}

function compararOs(o: OsParaConferir, c: ChamadoDesk, operadores: Set<string>): ItemConferencia[] {
  const apv = aprovacaoValida(c, operadores)
  const resolvido = estaResolvido(c)
  const fim = c.dataFinalizacao ? ` em ${dataBR(c.dataFinalizacao)}` : ''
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

  // Cancelado nunca muda; aprovação ou Resolvido no desk vira divergência.
  if (o.etapa === 'cancelado') {
    if (!apv && !resolvido) return []
    const noDesk = [apv ? `aprovada em ${dataBR(apv.data)}` : '', resolvido ? `resolvida${fim}` : '']
      .filter(Boolean)
      .join(' e ')
    return [divergencia('div_cancelada', `Cancelada no hub; no desk, ${noDesk}`)]
  }

  const m: Mudanca = {}
  const divs: Array<[regra: string, texto: string]> = []

  // Faturado fica fora: nunca muda.
  if (!o.aprovacao && apv && ACEITA_APROVACAO.has(o.etapa)) {
    m.aprovacao = apv.data
    if (o.etapa === 'aprovarOS') m.etapa = 'fecharOS'
  }

  if (resolvido) {
    if (ANTES_DA_EXECUCAO.has(o.etapa)) {
      divs.push([
        'div_resolvido_antes_execucao',
        `Resolvida no cliente${fim}, no hub ainda antes da execução (${nomeEtapa(o.etapa)})`,
      ])
    } else if (FECHAMENTO.has(o.etapa)) {
      // A ida para pendFat substitui a ida para fecharOS; a aprovação do mesmo relatório vai junto.
      delete m.etapa
      if (c.dataFinalizacao) {
        m.etapa = 'pendFat'
        m.fechou_os = c.dataFinalizacao
      } else {
        divs.push(['div_resolvido_sem_data', 'Resolvida no desk sem data de finalização'])
      }
      // Sem aprovação em lugar nenhum não vai para pendFat. Em fecharOS quem avisa é div_aprovada_hub_sem_desk.
      if (!apv && !o.aprovacao && !DEPOIS_DE_APROVAR.has(o.etapa)) {
        divs.push(['div_resolvido_sem_aprovacao', `Resolvida no desk${fim} sem aprovação no hub nem no desk`])
      }
    }
  } else if (o.etapa === 'pendFat' || o.etapa === 'faturado') {
    divs.push([
      'div_hub_depois_desk_antes',
      `No hub em ${nomeEtapa(o.etapa)}, depois do fechamento; no desk ainda em ${c.statusAtual || 'sem status'}`,
    ])
  }

  if (apv && apv.valorCentavos !== null && o.valor !== null) {
    const hubCentavos = Math.round(o.valor * 100)
    if (Math.abs(hubCentavos - apv.valorCentavos) > 1) {
      divs.push(['div_valor', `Valor diferente: desk ${brl(apv.valorCentavos)}, hub ${brl(hubCentavos)}`])
    }
  }

  if (!apv && (o.aprovacao || DEPOIS_DE_APROVAR.has(o.etapa))) {
    divs.push([
      'div_aprovada_hub_sem_desk',
      o.aprovacao
        ? `Aprovada no hub em ${dataBR(o.aprovacao)}, sem aprovação válida no desk`
        : `No hub em ${nomeEtapa(o.etapa)}, sem aprovação válida no desk`,
    ])
  }

  const temMudanca = Object.keys(m).length > 0
  // Uma divergência segura a OS inteira: nada é atualizado, e o texto diz o que seria.
  if (divs.length) {
    const seguraria = temMudanca ? `; seguraria: ${retida(m)}` : ''
    return divs.map(([regra, texto]) => divergencia(regra, texto + seguraria))
  }
  if (!temMudanca) return []
  return [
    {
      obra_id: o.id,
      os: o.os,
      tipo: 'atualiza',
      regra: m.etapa === 'pendFat' ? 'resolvido' : 'aprovacao',
      estado_esperado: estado,
      mudanca: m,
      texto: textoAtualiza(m),
    },
  ]
}

export function compararDpsp(chamados: ChamadoDesk[], hub: OsParaConferir[], operadores: Set<string>): ItemConferencia[] {
  const porChamado = new Map(chamados.map((c) => [c.chamado, c]))
  const noHub = new Set(hub.map((o) => o.os))
  const itens: ItemConferencia[] = []

  for (const o of hub) {
    const c = porChamado.get(o.os)
    if (c) itens.push(...compararOs(o, c, operadores))
  }

  for (const c of chamados) {
    if (noHub.has(c.chamado) || !chamadoNosso(c, operadores)) continue
    const apv = aprovacaoValida(c, operadores)
    if (apv && apv.data >= FORA_DO_HUB_DESDE) {
      itens.push({
        obra_id: null,
        os: c.chamado,
        tipo: 'divergencia',
        regra: 'div_aprovada_fora_do_hub',
        estado_esperado: null,
        mudanca: null,
        texto: `Aprovada no cliente em ${dataBR(apv.data)} e não está no hub como SPOT da DPSP`,
      })
    }
  }

  return itens
}
