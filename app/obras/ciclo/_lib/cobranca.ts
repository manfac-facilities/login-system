/**
 * Decisão do extrato ao cliente (spec §6.5). Na dúvida, nada vai ao cliente:
 * ensaio sem data de fim fica em ensaio, e sem contato que aprova ou libera,
 * ou sem `responder_para`, o extrato continua indo só ao Gabriel.
 */
import type { ItemExtrato } from './emails'
import type { Contato } from './leitura'
import { diasNaEtapa } from './painel'
import type { OsCiclo } from './tipos'
import { estaPulada, naoFaturadoCentavos } from './vez'

export type ConfigCliente = {
  cliente: string
  extrato: 'desligado' | 'ensaio' | 'ativo'
  ensaioAte: string | null
  incluiLiberacao: boolean
  responderPara: string | null
}

export type DecisaoExtrato =
  | { modo: 'nao_envia'; motivo: string }
  | { modo: 'ensaio'; para: string[]; iriaPara: string[]; aviso?: string }
  | { modo: 'ativo'; para: string[]; copia: string[]; responderPara: string }

const chave = (s: string | null | undefined) => (s ?? '').trim().toUpperCase()
const unicos = (xs: string[]) => [...new Set(xs.map((x) => x.trim().toLowerCase()).filter(Boolean))]

function destinatarios(cfg: ConfigCliente, contatos: Contato[]) {
  const doCliente = contatos.filter((c) => chave(c.cliente) === chave(cfg.cliente))
  const para = unicos(doCliente.filter((c) => c.papeis.includes('aprova') || c.papeis.includes('libera')).map((c) => c.email))
  const copia = unicos(doCliente.filter((c) => c.papeis.includes('copia')).map((c) => c.email)).filter((e) => !para.includes(e))
  return { para, copia }
}

/** O que impede o extrato de ir ao cliente (vazio = nada falta). Também listado no resumo do Gabriel. */
export function faltasDoExtrato(cfg: ConfigCliente, contatos: Contato[]): string[] {
  const faltas: string[] = []
  if (!destinatarios(cfg, contatos).para.length) faltas.push('sem contato que aprova ou libera')
  if (!cfg.responderPara?.trim()) faltas.push('sem e-mail para as respostas (responder_para)')
  return faltas
}

export function decidirExtrato(
  cfg: ConfigCliente,
  contatos: Contato[],
  emailGabriel: string | null,
  hoje: string,
): DecisaoExtrato {
  if (cfg.extrato === 'desligado') return { modo: 'nao_envia', motivo: 'extrato desligado' }

  const { para, copia } = destinatarios(cfg, contatos)
  const emEnsaio = cfg.extrato === 'ensaio' && (cfg.ensaioAte === null || hoje < cfg.ensaioAte)
  let aviso: string | undefined
  if (!emEnsaio) {
    const faltas = faltasDoExtrato(cfg, contatos)
    if (!faltas.length) return { modo: 'ativo', para, copia, responderPara: cfg.responderPara!.trim() }
    aviso = `Não foi ao cliente: ${faltas.join('; ')}.`
  }

  const gabriel = emailGabriel?.trim()
  if (!gabriel) return { modo: 'nao_envia', motivo: 'sem e-mail do Gabriel' }
  return { modo: 'ensaio', para: [gabriel], iriaPara: [...para, ...copia], ...(aviso ? { aviso } : {}) }
}

export function itemDaOS(o: OsCiclo, hoje: string): ItemExtrato {
  return {
    obraId: o.id,
    os: o.os ?? '—',
    loja: o.loja ?? '—',
    etapa: o.etapa,
    dias: diasNaEtapa(o, hoje),
    centavos: naoFaturadoCentavos(o),
  }
}

/** OS que esperam o cliente: aprovação sempre; liberação só se o cliente cobra liberação. Sem OS pulada. */
export function itensDoExtrato(oss: OsCiclo[], cfg: ConfigCliente, hoje: string): ItemExtrato[] {
  return oss
    .filter((o) => chave(o.cliente) === chave(cfg.cliente) && !estaPulada(o))
    .filter((o) => (o.etapa === 'aprovarOS' && !o.aprovacao) || (o.etapa === 'pendFat' && cfg.incluiLiberacao))
    .map((o) => itemDaOS(o, hoje))
    .sort((a, b) => (a.dias === b.dias ? 0 : a.dias === null ? 1 : b.dias === null ? -1 : b.dias - a.dias))
}
