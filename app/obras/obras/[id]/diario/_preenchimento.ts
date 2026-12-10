/**
 * Pré-preenchimento do diário (spec §5.3, brief da Task 8). Puro: sem banco.
 *
 * - Atividades do dia: em andamento + não iniciadas com início previsto ≤ data,
 *   e as que já estiverem no rascunho salvo. `atual` = percentual da execução.
 * - `outras`: as demais atividades não concluídas da versão, para "Incluir outra
 *   atividade" (antecipar frente de trabalho — itens 6/11 da reunião de 31/10).
 * - Sem rascunho: efetivo/equipe do último diário da obra; programação de amanhã
 *   sugerida com as atividades cujo início previsto é o próximo dia útil.
 */
import { codigosDeAtividades, podeIniciar, type AtividadeExec, type AtividadePlano, type ResultadoCronograma } from '../../_lib/cronograma'
import { somarDiasUteis } from '../../_lib/calendario'
import type { AtividadeDiario, AvancoRdo, RascunhoRdo } from './_tipos'

export function montarDiario(p: {
  calc: ResultadoCronograma
  plano: AtividadePlano[]
  exec: AtividadeExec[]
  atividadeTrava: number | null
  feriados: ReadonlySet<string>
  data: string
  /** Rascunho/RDO já gravado para o dia (sem os avanços). */
  rdo: Omit<RascunhoRdo, 'avancos'> | null
  avancosSalvos: AvancoRdo[]
  ultimo: { efetivo: number | null; equipeTexto: string | null } | null
}): { inicial: RascunhoRdo; atividades: AtividadeDiario[]; outras: AtividadeDiario[]; sugestaoAnterior: string | null } {
  const salvos = new Map(p.avancosSalvos.map((a) => [a.numero, a]))
  // Código exibido ("2.3"), nunca o numero interno: vai à tela e, no "Amanhã", ao cliente.
  const codigos = codigosDeAtividades(p.calc.atividades, p.feriados)
  const doDia = (a: ResultadoCronograma['atividades'][number]) =>
    salvos.has(a.numero) || a.status === 'em_andamento' || (a.status === 'nao_iniciado' && a.inicioPrevisto <= p.data)
  const linha = (a: ResultadoCronograma['atividades'][number]): AtividadeDiario => {
    const t = podeIniciar(a.numero, p.plano, p.exec, p.atividadeTrava)
    return {
      numero: a.numero,
      codigo: codigos.get(a.numero) ?? String(a.numero),
      etapa: a.etapa,
      descricao: a.descricao,
      atual: a.percentual,
      travada: !t.ok,
      // A trava cita o código do cronograma (o numero de `podeIniciar` é interno e não aparece na tela).
      motivoTrava: t.ok ? null : `Travada até a atividade ${codigos.get(p.atividadeTrava!) ?? p.atividadeTrava} ser concluída`,
    }
  }
  const atividades: AtividadeDiario[] = p.calc.atividades.filter(doDia).map(linha)
  const outras: AtividadeDiario[] = p.calc.atividades.filter((a) => !doDia(a) && a.status !== 'concluido').map(linha)

  const avancos: AvancoRdo[] = atividades.map(
    (a) => salvos.get(a.numero) ?? { numero: a.numero, de: a.atual, para: a.atual, concluida: false, causa: null },
  )

  const amanha = somarDiasUteis(p.data, 1, p.feriados)
  const sugestao = p.calc.atividades
    .filter((a) => a.inicioPrevisto === amanha)
    .map((a) => `${codigos.get(a.numero)} · ${a.descricao}`)
    .join('\n') || null
  if (p.rdo) return { inicial: { ...p.rdo, avancos }, atividades, outras, sugestaoAnterior: sugestao }
  return {
    inicial: {
      semExecucao: false,
      motivoSemExecucao: null,
      efetivo: p.ultimo?.efetivo ?? null,
      equipeTexto: p.ultimo?.equipeTexto ?? null,
      clima: null,
      climaManha: null,
      climaTarde: null,
      programacaoAmanha: sugestao,
      semImpedimento: false,
      avancos,
    },
    atividades,
    outras,
    sugestaoAnterior: sugestao,
  }
}
