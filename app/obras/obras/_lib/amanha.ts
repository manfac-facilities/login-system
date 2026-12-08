/**
 * Fim do dia do diário (José, 08/12/2026): execução com o que foi marcado no dia e o
 * texto do "Amanhã" (continuar / retomar / previstas / passam para outro dia).
 * Puro: sem banco, sem React (roda no servidor e na tela do diário).
 */
import { somarDiasUteis } from './calendario'
import { calcularCronograma, type AtividadeCalculada, type AtividadeExec, type AtividadePlano } from './cronograma'

export type AvancoDoDia = { numero: number; de: number; para: number; concluida: boolean; causa?: string | null }

/** A execução como fica depois de validar o diário (mesma regra de `aplicarEValidar`: nunca para trás). */
export function execAposDiario(exec: AtividadeExec[], avancos: AvancoDoDia[], data: string): AtividadeExec[] {
  const por = new Map(exec.map((e) => [e.numero, e]))
  for (const a of avancos) {
    const atual: AtividadeExec = por.get(a.numero) ?? { numero: a.numero, status: 'nao_iniciado', percentual: 0, inicioReal: null, fimReal: null }
    const percentual = a.concluida ? 1 : Math.max(atual.percentual, a.para)
    if (atual.status === 'concluido' || (!a.concluida && percentual === atual.percentual)) continue
    por.set(a.numero, {
      ...atual,
      status: a.concluida ? 'concluido' : atual.status === 'bloqueado' ? 'bloqueado' : 'em_andamento',
      percentual,
      inicioReal: atual.inicioReal ?? data,
      fimReal: a.concluida ? (atual.fimReal ?? data) : atual.fimReal,
      diasRestantes: null,
    })
  }
  return [...por.values()]
}

/** O que a tela do diário precisa para montar o "Amanhã" (sem peso nem valor). */
export type ContextoAmanha = {
  plano: AtividadePlano[]
  exec: AtividadeExec[]
  dataBase: string
  feriados: string[]
  atividadeTrava: number | null
  /** Atividades travadas por impedimento do cliente que continua aberto depois do dia. */
  travadasPeloCliente: number[]
  /** Sugestão até 08/12/2026 (só as previstas): rascunho com este texto não foi editado à mão. */
  sugestaoAnterior: string | null
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

export function programacaoDeAmanha(c: ContextoAmanha, data: string, avancos: AvancoDoDia[]): string | null {
  const feriados = new Set(c.feriados)
  const amanha = somarDiasUteis(data, 1, feriados)
  const { atividades } = calcularCronograma({
    plano: c.plano, exec: execAposDiario(c.exec, avancos, data), dataBase: c.dataBase, hoje: data, dataStatus: amanha,
    feriados, atividadeTrava: c.atividadeTrava, impedimentos: [],
  })
  const andou = new Set(avancos.filter((a) => a.concluida || a.para > a.de).map((a) => a.numero))
  const continuar: AtividadeCalculada[] = []
  const retomar: AtividadeCalculada[] = []
  const previstas: AtividadeCalculada[] = []
  const passam = new Map<string, AtividadeCalculada[]>()
  for (const a of atividades) {
    if (a.status === 'concluido' || a.status === 'bloqueado' || a.travada) continue
    // Iniciada depois do dia (diário retroativo fora de ordem): vale a data prevista.
    if (a.status === 'em_andamento' && (a.inicioReal ?? data) <= data) (andou.has(a.numero) ? continuar : retomar).push(a)
    else if (a.inicioPrevisto > amanha) continue
    else if (a.inicioProjetado > amanha) passam.set(a.inicioProjetado, [...(passam.get(a.inicioProjetado) ?? []), a])
    else (a.inicioPrevisto <= data ? retomar : previstas).push(a)
  }
  const bloco = (titulo: string, as: AtividadeCalculada[]): string[] => {
    const etapas = new Map<string, string[]>()
    for (const a of as) etapas.set(a.etapa, [...(etapas.get(a.etapa) ?? []), a.descricao])
    return as.length ? [`${titulo}:`, ...[...etapas].map(([etapa, d]) => `${etapa ? `${etapa}: ` : ''}${d.join(', ')}`)] : []
  }
  // "Se o cliente liberar" só no que depende dele: travada, atrás de uma travada, ou com causa "cliente" no dia.
  const abertas = new Map(atividades.filter((a) => a.status !== 'concluido').map((a) => [a.numero, a]))
  const atrasDaTravada = (n: number | null): boolean => {
    const a = n === null ? undefined : abertas.get(n)
    return !!a && (c.travadasPeloCliente.includes(a.numero) || atrasDaTravada(a.pred1) || atrasDaTravada(a.pred2))
  }
  const causaCliente = new Set(c.travadasPeloCliente.length ? avancos.filter((a) => a.causa === 'cliente').map((a) => a.numero) : [])
  const doCliente = (a: AtividadeCalculada) => causaCliente.has(a.numero) || atrasDaTravada(a.numero)
  const linhas = [
    ...bloco('Continuar', continuar),
    ...bloco('Retomar o que não foi feito hoje, se o cliente liberar', retomar.filter(doCliente)),
    ...bloco('Retomar o que não foi feito hoje', retomar.filter((a) => !doCliente(a))),
    ...bloco(`Já previstas para ${ddmm(amanha)}`, previstas),
    ...[...passam].sort(([a], [b]) => a.localeCompare(b)).flatMap(([dia, as]) => bloco(`Passam para ${ddmm(dia)}`, as)),
  ]
  return linhas.join('\n') || null
}

/** O texto salvo é uma sugestão do sistema (com ou sem o "se o cliente liberar"), não algo escrito à mão? */
export const ehSugestao = (texto: string | null, c: ContextoAmanha, data: string, avancos: AvancoDoDia[]): boolean =>
  (texto !== null && texto === c.sugestaoAnterior) || // vazio não conta: pode ter sido apagado à mão
  [programacaoDeAmanha(c, data, avancos), programacaoDeAmanha({ ...c, travadasPeloCliente: [] }, data, avancos)].includes(texto)
