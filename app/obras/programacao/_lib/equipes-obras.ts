import { obraGrande, ordemPorValor, somaValor, type OsSpot } from './classificacao'
import { compararEquipes, ehEquipeManfac } from './equipes'
import { atividadesDoDia, rotuloAtividade, type AtividadeField } from './field'
import { emExecucaoHoje, proximasProgramadas } from './ocupacao'

export type LinhaEquipe = {
  nome: string
  manfac: boolean
  emExecucao: OsSpot[]
  emExecucaoForaDoFiltro: number
  proximas: OsSpot[]
  maisProximas: number
  total: number
  quantidade: number
  reprogramar: { quantidade: number; valor: number; grandes: OsSpot[] }
  hojeFora: { rotulo: string; mais: number } | null
  ociosa: boolean
  semDadoDoField: boolean
  inativa: boolean
  inativaComOsEmCampo: boolean
}

/**
 * Spec §8. "Em execução hoje" para decidir ociosa olha TODAS as OS da equipe; as listas e o total, só as filtradas.
 * Equipe inativa nunca é ociosa. Atividades `null` (leitura do Field falhou): nunca `ociosa`, vira `semDadoDoField`. Prestador nunca é ocioso.
 * Qualquer atividade de hoje conta para "ociosa", inclusive a `'spot'` (ligada a OS SPOT do hub com datas diferentes no Field).
 * `filtroAtivo` = algum filtro ligado **além do Período**: só ele esconde equipe sem OS que bata; o Período sozinho não
 * esconde (a equipe parada hoje é justamente o que ele procura). Quem chama tira o Período da conta.
 */
export function montarEquipesObras(p: {
  todas: OsSpot[]
  passa: (o: OsSpot) => boolean
  filtroAtivo: boolean
  atividades: AtividadeField[] | null
  ativas: string[]
  inativas: string[]
  hoje: string
}): { semEquipe: OsSpot[]; equipes: LinhaEquipe[]; prestadores: LinhaEquipe[]; ociosas: string[] } {
  const { todas, passa, hoje } = p
  const filtradas = todas.filter(passa)
  const semEquipe = filtradas.filter((o) => o.semEquipe).sort(ordemPorValor)

  // Prestadores: só quem tem OS. Equipes Manfac: as das OS, as ativas do cadastro e as com atividade do Field na janela.
  const nomes = [
    ...new Set([
      ...todas.filter((o) => !o.semEquipe).map((o) => o.equipe),
      ...p.ativas.filter(ehEquipeManfac),
      ...(p.atividades ?? []).map((a) => a.equipe),
    ]),
  ]
  const linhas: LinhaEquipe[] = []
  for (const nome of nomes) {
    const L = filtradas.filter((o) => o.equipe === nome)
    if (p.filtroAtivo && !L.length) continue
    const manfac = ehEquipeManfac(nome)
    const execucaoTodas = emExecucaoHoje(todas, nome, hoje)
    const emExecucao = emExecucaoHoje(L, nome, hoje)
    const proximas = proximasProgramadas(L, nome, hoje, 3)
    const programadas = L.filter((o) => o.coluna === 'programado').length
    const reprog = L.filter((o) => o.coluna === 'reprogramar')
    const semExecucao = execucaoTodas.length === 0
    const doDia = semExecucao && p.atividades ? atividadesDoDia(p.atividades, nome, hoje) : []
    const inativa = p.inativas.includes(nome)
    linhas.push({
      nome,
      manfac,
      emExecucao,
      emExecucaoForaDoFiltro: execucaoTodas.length - emExecucao.length,
      proximas,
      maisProximas: programadas - proximas.length,
      total: somaValor(L.filter((o) => o.coluna === 'execucao' || o.coluna === 'programado')),
      quantidade: L.length,
      reprogramar: { quantidade: reprog.length, valor: somaValor(reprog), grandes: reprog.filter(obraGrande).sort(ordemPorValor) },
      hojeFora: doDia.length ? { rotulo: rotuloAtividade(doDia[0]), mais: doDia.length - 1 } : null,
      ociosa: manfac && !inativa && semExecucao && p.atividades !== null && doDia.length === 0,
      semDadoDoField: manfac && !inativa && semExecucao && p.atividades === null,
      inativa,
      inativaComOsEmCampo: inativa && todas.some((o) => o.equipe === nome),
    })
  }
  linhas.sort((a, b) => b.total - a.total || b.quantidade - a.quantidade || compararEquipes(a.nome, b.nome))
  return {
    semEquipe,
    equipes: linhas.filter((l) => l.manfac),
    prestadores: linhas.filter((l) => !l.manfac),
    ociosas: linhas.filter((l) => l.ociosa).map((l) => l.nome),
  }
}
