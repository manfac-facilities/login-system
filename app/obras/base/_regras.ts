/**
 * Base de obras — filtro, ordenação, colunas e indicadores.
 *
 * Tudo aqui é FUNÇÃO PURA sobre `Obra[]`: nada de React, nada de Supabase.
 * É o que permite testar a regra sem montar tela (app/obras/__tests__/base.test.ts).
 *
 * As regras de negócio (sev, critico, semCobertura, posCampo…) vêm de
 * `../_lib/tipos` e NÃO são reescritas aqui — este arquivo só as combina.
 *
 * Origem linha a linha: mockup-obras.html `COLS` (:3106), `filtradas` (:3157),
 * `renderBase` (:3175). Os rótulos são os aprovados pelo cliente.
 */

import {
  CICLO,
  cancelada,
  nomeEtapa,
  encerrada,
  faseDe,
  liberada,
  posCampo,
  semCobertura,
  type AncoraDias,
  type Etapa,
  type Fase,
  type Obra,
} from '../_lib/tipos'
import {
  aprovacaoAConfirmar,
  comPendencia,
  precisaDaSoma,
  seloDaNota,
  type EntradaNota,
  type SeloNota,
} from '../_lib/nota-selo'

/* -------------------------------------------------------------------------- */
/* Cores por etapa                                                            */
/* -------------------------------------------------------------------------- */

/**
 * A cor de cada etapa, como no mockup (`CICLO`, :1157).
 *
 * DÍVIDA CONHECIDA: isto deveria morar em `_ui/primitivos.tsx` ou em
 * `_lib/tipos.ts` (o `EtapaInfo` de lá não tem campo `cor`), que são arquivos
 * da frente A e não podem ser editados por esta frente. Fica local e está
 * reportado — quando a fundação ganhar o campo, apagar daqui.
 */
export const COR_ETAPA: Record<Etapa, string> = {
  definir: '#f05a28', // --accent
  levantamento: '#5aa9f0', // --info
  andamento: '#35c98a', // --ok
  paralisado: '#ff4d6d', // --crit
  relatorio: '#5aa9f0', // --info
  aprovarOS: '#ff4d6d', // --crit
  fecharOS: '#f4b73f', // --warn
  pendFat: '#f4b73f', // --warn
  faturado: '#64748b', // --ink-faint
  cancelado: '#64748b', // --ink-faint, a mesma de encerrada (spec do cancelamento §7.1)
}

/** A cor de cada fase, para o cabeçalho das colunas do Kanban (`FASES`, :1150). */
export const COR_FASE: Record<Fase, string> = {
  antes: '#5aa9f0',
  campo: '#35c98a',
  fechamento: '#f4b73f',
  faturamento: '#f05a28',
}

/** Cor da pílula de prioridade. Só "Urgente" grita; "Normal" é neutro. */
export const COR_PRIORIDADE: Record<string, string> = {
  Normal: '#94a3b8',
  Urgente: '#f05a28',
}

/* -------------------------------------------------------------------------- */
/* Filtros                                                                    */
/* -------------------------------------------------------------------------- */

/** `todos` | `__sem` (ainda sem responsável) | o nome do responsável. */
export type FiltroPcm = string
/** `todas` | `__fechamento` | `__pendfat` | `fase:<k>` | a chave da etapa. */
export type FiltroEtapa = string
export type FiltroOs = 'todas' | 'sim' | 'nao' | 'liberada' | 'semcob'
export type FiltroMau = 'todas' | 'sim' | 'nao'
export type FiltroField = 'todas' | 'ausentes'
export type FiltroNota = 'todas' | 'pendencia' | 'canceladas' | 'aprovacao'

/** Soma do faturado (centavos) por OS; `null` = a leitura da soma falhou. */
export type Somas = Record<string, number> | null

export type NotaBase = { selo: SeloNota | null; aConfirmar: boolean }

function entradaDaNota(o: Obra): EntradaNota {
  return { etapa: o.etapa, valor: o.valor, fatNfse: o.fat_nfse ?? null, aprovacao: o.aprovacao }
}

/** Só as OS que têm nota e precisam da soma entram na chamada em lote. */
export function idsQuePrecisamDaSoma(obras: Pick<Obra, 'id' | 'etapa' | 'valor' | 'fat_nfse' | 'aprovacao'>[]): string[] {
  return obras
    .filter((o) => precisaDaSoma({ etapa: o.etapa, valor: o.valor, fatNfse: o.fat_nfse ?? null, aprovacao: o.aprovacao }))
    .map((o) => o.id)
}

/** Leitura que falha (`somas === null`) nunca vira zero: o selo sai só pela lista. */
export function notaDaBase(o: Obra, somas: Somas): NotaBase {
  const e = entradaDaNota(o)
  const soma = !precisaDaSoma(e) ? 0 : somas === null ? null : (somas[o.id] ?? 0)
  return { selo: seloDaNota(e, soma), aConfirmar: aprovacaoAConfirmar(e, soma) }
}

export type Filtros = {
  pcm: FiltroPcm
  etapa: FiltroEtapa
  os: FiltroOs
  mau: FiltroMau
  field: FiltroField
  nota: FiltroNota
  /** "Buscar loja ou OS" (spec-busca-base-2026-09-24). Texto livre, cru — normalizado só em `filtrar`. */
  q: string
}

export const FILTROS_PADRAO: Filtros = {
  pcm: 'todos',
  etapa: 'todas',
  os: 'todas',
  mau: 'todas',
  field: 'todas',
  nota: 'todas',
  q: '',
}

/**
 * NFD + remove diacríticos + minúsculo + trim — "praca do o" acha "DP PRAÇA DO
 * Ó" (spec-busca-base-2026-09-24 §2). Mesma técnica do mockup (`norm`, :117).
 */
export function normalizarBusca(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

/** Rótulos exatos do mockup (:2515-2531). Não reescrever — foram aprovados. */
export const OPCOES_OS: { v: FiltroOs; t: string }[] = [
  { v: 'todas', t: 'Todas' },
  { v: 'sim', t: 'Com OS aprovada' },
  { v: 'nao', t: 'Sem OS aprovada' },
  { v: 'liberada', t: 'Liberadas, ainda sem OS' },
  { v: 'semcob', t: 'Sem cobertura — nem OS nem liberação' },
]

export const OPCOES_MAU: { v: FiltroMau; t: string }[] = [
  { v: 'todas', t: 'Todas' },
  { v: 'sim', t: 'Só mau uso' },
  { v: 'nao', t: 'Sem mau uso' },
]

export const OPCOES_FIELD: { v: FiltroField; t: string }[] = [
  { v: 'todas', t: 'Todas' },
  { v: 'ausentes', t: 'Não estão mais no Field' },
]

export const OPCOES_NOTA: { v: Exclude<FiltroNota, 'todas'>; t: string }[] = [
  { v: 'pendencia', t: 'Faturadas com pendência' },
  { v: 'canceladas', t: 'Canceladas com nota' },
  { v: 'aprovacao', t: 'Aprovação a confirmar' },
]

/**
 * Ponto de variação da pergunta ainda aberta com o cliente. O padrão seguro é
 * manter a obra visível com a etiqueta; se a decisão mudar, a política fica
 * concentrada aqui e não se espalha pela Tabela e pelo Kanban.
 */
export function ocultarObrasAusentesDoField(): boolean {
  return false
}

/** Coluna ausente em deploy anterior (`undefined`) não pode virar alerta. */
export function temAlertaDeAusenciaField(
  obra: { field_ausente_em?: string | null },
): boolean {
  return typeof obra.field_ausente_em === 'string' && obra.field_ausente_em.trim() !== ''
}

/**
 * As opções do filtro "Etapa da obra". Segue a ordem do ciclo e agrupa por
 * fase — nove etapas soltas viram lista ilegível. "Executadas, ainda no
 * fechamento" e "Pendente faturamento" vêm antes de tudo porque são a
 * pergunta que motivou o projeto — separadas (spec-pendente-faturamento-B
 * -2026-09-28, leitura B): o que ainda depende da Manfac (fechamento) do que
 * já depende só do pedido de compra do cliente (pendente faturamento).
 */
export type GrupoEtapa = { fase: string; opcoes: { v: string; t: string }[] }

export function opcoesEtapa(): { soltas: { v: string; t: string }[]; grupos: GrupoEtapa[] } {
  const fases: Fase[] = ['antes', 'campo', 'fechamento', 'faturamento']
  const nomes: Record<Fase, string> = {
    antes: 'Antes de executar',
    campo: 'Executando',
    fechamento: 'Fechamento',
    faturamento: 'Faturamento',
  }
  return {
    soltas: [
      { v: 'todas', t: 'Todas' },
      { v: '__fechamento', t: 'Executadas, ainda no fechamento' },
      { v: '__pendfat', t: 'Pendente faturamento (aguardando pedido de compra)' },
    ],
    grupos: fases.map((f) => ({
      fase: nomes[f],
      opcoes: [
        { v: `fase:${f}`, t: `Toda a fase ${nomes[f].toLowerCase()}` },
        ...CICLO.filter((c) => c.fase === f).map((c) => ({ v: c.k as string, t: c.nome })),
      ],
    })).concat({
      // Spec do cancelamento §7.1: fora de "Todas", só se vê aqui.
      fase: 'Canceladas',
      opcoes: [
        { v: 'cancelado', t: 'Todas as canceladas' },
        { v: 'cancelado:cliente', t: 'Canceladas pelo Cliente' },
        { v: 'cancelado:manfac', t: 'Canceladas pela Manfac' },
      ],
    }),
  }
}

/** Os responsáveis que existem de fato na base, em ordem alfabética. */
export function responsaveisDaBase(obras: Pick<Obra, 'pcm'>[]): string[] {
  const vistos = new Set<string>()
  obras.forEach((o) => {
    if (o.pcm) vistos.add(o.pcm)
  })
  return [...vistos].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

/** `filtradas(mockup:3157)`. Cada filtro é independente dos outros. */
export function filtrar(obras: Obra[], f: Filtros, somas: Somas = null): Obra[] {
  return obras.filter((o) => {
    if (ocultarObrasAusentesDoField() && temAlertaDeAusenciaField(o)) return false

    if (f.pcm === '__sem') {
      if (o.pcm) return false
    } else if (f.pcm !== 'todos' && o.pcm !== f.pcm) {
      return false
    }

    if (f.etapa === 'todas') {
      // "Todas" esconde as canceladas (spec do cancelamento §7.1), salvo no filtro Nota "canceladas".
      if (cancelada(o) && f.nota !== 'canceladas') return false
    } else if (f.etapa === '__fechamento') {
      if (faseDe(o) !== 'fechamento' || encerrada(o)) return false
    } else if (f.etapa === '__pendfat') {
      if (o.etapa !== 'pendFat') return false
    } else if (f.etapa.startsWith('fase:')) {
      if (faseDe(o) !== f.etapa.slice(5)) return false
    } else if (f.etapa.startsWith('cancelado:')) {
      if (!cancelada(o) || o.cancelado_por !== f.etapa.slice(10)) return false
    } else if (o.etapa !== f.etapa) {
      return false
    }

    if (f.os === 'sim' && !o.os_aprovada) return false
    if (f.os === 'nao' && o.os_aprovada) return false
    if (f.os === 'liberada' && !(!o.os_aprovada && liberada(o))) return false
    if (f.os === 'semcob' && !semCobertura(o)) return false

    if (f.mau === 'sim' && !o.mau_uso) return false
    if (f.mau === 'nao' && o.mau_uso) return false

    if (f.field === 'ausentes' && !temAlertaDeAusenciaField(o)) return false

    if (f.nota !== 'todas') {
      const n = notaDaBase(o, somas)
      if (f.nota === 'pendencia' && !comPendencia(n.selo)) return false
      if (f.nota === 'canceladas' && n.selo?.tipo !== 'cancelada') return false
      if (f.nota === 'aprovacao' && !n.aConfirmar) return false
    }

    const q = normalizarBusca(f.q)
    if (q) {
      const achou = [o.loja, o.os, o.descricao, o.fat_nfse, o.fat_pedido, o.fat_folhas].some((campo) => normalizarBusca(campo).includes(q))
      if (!achou) return false
    }

    return true
  })
}

/**
 * Quantas canceladas a lista "Todas" deixou de fora — com os OUTROS filtros
 * ativos, para o número do aviso ser o que o "ver canceladas" vai mostrar.
 */
export function canceladasFora(obras: Obra[], f: Filtros, somas: Somas = null): number {
  // Com Nota = canceladas, elas já estão na lista: nada ficou de fora.
  if (f.nota === 'canceladas') return 0
  return filtrar(obras, { ...f, etapa: 'cancelado' }, somas).length
}

/** Quantas OS cada opção do filtro Nota mostraria (sobre a lista recebida). */
export function contarNotas(obras: Obra[], somas: Somas): Record<Exclude<FiltroNota, 'todas'>, number> {
  const c = { pendencia: 0, canceladas: 0, aprovacao: 0 }
  for (const o of obras) {
    const n = notaDaBase(o, somas)
    if (comPendencia(n.selo)) c.pendencia++
    if (n.selo?.tipo === 'cancelada') c.canceladas++
    if (n.aConfirmar) c.aprovacao++
  }
  return c
}

/* -------------------------------------------------------------------------- */
/* Colunas e ordenação                                                        */
/* -------------------------------------------------------------------------- */

export type Coluna = {
  /** A chave em `Obra` pela qual a coluna ordena. */
  k: string
  /** O rótulo do cabeçalho, aprovado no mockup. */
  t: string
  /** Alinhamento numérico à direita. */
  n?: boolean
}

/**
 * `COLS(mockup:3106)`, mais **Prioridade**.
 *
 * A coluna de prioridade é acréscimo desta frente (decisão técnica 5 da spec):
 * o mockup captura o campo na triagem e nunca o exibe. Campo obrigatório que
 * não aparece em lugar nenhum é campo que ninguém entende por que preenche.
 * Ela entra logo depois da etapa, que é a outra coluna de "situação".
 */
export const COLS: Coluna[] = [
  { k: 'os', t: 'Nº OS' },
  { k: 'loja', t: 'Loja' },
  { k: 'tipo', t: 'Tipo' },
  { k: 'pcm', t: 'Responsável' },
  { k: 'equipe', t: 'Equipe / prestador' },
  { k: 'etapa', t: 'Etapa da obra' },
  { k: 'prioridade', t: 'Prioridade' },
  { k: 'dono', t: 'Com quem está' },
  { k: 'paradaEtapa', t: 'Parada nesta etapa', n: true },
  { k: 'os_aprovada', t: 'OS do cliente' },
  { k: 'bloqueio', t: 'Bloqueio' },
  // Rótulo provisório (spec A5): "desde a aprovação" ficou falso quando a
  // contagem passou a correr da âncora. Aguarda o texto aprovado.
  { k: 'diasAlerta', t: 'Dias em aberto', n: true },
  { k: 'fracPrazo', t: 'Prazo consumido' },
  { k: 'atualizacao', t: 'Última atualização', n: true },
]

export type Ordem = { col: string; dir: 1 | -1 }

/** O default: mais dias desde a âncora primeiro — as críticas no topo. */
export const ORDEM_PADRAO: Ordem = { col: 'diasAlerta', dir: -1 }

/** Clique no cabeçalho: mesma coluna inverte, coluna nova começa descendente. */
export function alternarOrdem(atual: Ordem, col: string): Ordem {
  if (atual.col === col) return { col, dir: atual.dir === 1 ? -1 : 1 }
  return { col, dir: -1 }
}

/**
 * `renderTabela(mockup:3213)`. Vazio vai sempre para o FIM da lista, nos dois
 * sentidos — obra sem responsável não pode encabeçar a ordenação por
 * responsável só porque `null` é menor que qualquer string.
 */
export function ordenar(obras: Obra[], ordem: Ordem): Obra[] {
  const { col, dir } = ordem
  const valor = (o: Obra): unknown => {
    if (col === 'etapa') return nomeEtapa(o.etapa)
    return (o as unknown as Record<string, unknown>)[col]
  }
  return obras.slice().sort((a, b) => {
    const x = valor(a)
    const y = valor(b)
    const xVazio = x === null || x === undefined || x === ''
    const yVazio = y === null || y === undefined || y === ''
    if (xVazio && yVazio) return 0
    if (xVazio) return 1
    if (yVazio) return -1
    if (typeof x === 'string' && typeof y === 'string') {
      // Nº OS ordena por VALOR, não por texto — "985" antes de "10024", que
      // localeCompare puro erra por comparar caractere a caractere. `numeric:
      // true` (Unicode Collation Algorithm) compara qualquer trecho de dígitos
      // pelo valor, nos três formatos que aparecem em produção: puramente
      // numérica ("985"), com prefixo ("0126-013004" < "0926-009923") e texto
      // livre ("DP CATETE 5" < "DP CATETE 10") — de forma total e consistente,
      // ao contrário de comparar número só quando os dois lados são dígitos
      // (não-transitivo quando um lado é texto e o outro é número).
      const numerico = col === 'os'
      return dir * x.localeCompare(y, 'pt-BR', numerico ? { numeric: true } : undefined)
    }
    if (typeof x === 'boolean' && typeof y === 'boolean') return dir * (Number(x) - Number(y))
    return dir * (Number(x) - Number(y))
  })
}

/* -------------------------------------------------------------------------- */
/* Selo de dias                                                               */
/* -------------------------------------------------------------------------- */

/** Como a âncora aparece no selo (mockup J4 v01, seção E, :270). */
export const ROTULO_ANCORA: Record<AncoraDias['de'], string> = {
  aprovacao: 'aprovação',
  liberacao: 'liberação',
  entrada: 'entrada',
}

/** "dias desde a liberação" / "dia desde a entrada" / "dias" (curto ou sem âncora). */
export function sufixoDias(o: Pick<Obra, 'diasAlerta' | 'ancora'>, curto = false): string {
  const unidade = o.diasAlerta === 1 ? 'dia' : 'dias'
  if (curto || !o.ancora) return unidade
  return `${unidade} desde a ${ROTULO_ANCORA[o.ancora.de]}`
}

/* -------------------------------------------------------------------------- */
/* Indicadores                                                                */
/* -------------------------------------------------------------------------- */

export type Kpi = { valor: number; rotulo: string; cor: string }

/**
 * `renderBase(mockup:3178)`.
 *
 * REGRA QUE NÃO SE DOBRA: os indicadores olham SEMPRE a base inteira, nunca a
 * lista filtrada. Filtrar por uma etapa não pode fazer o painel zerar e dar a
 * impressão de que a operação parou. Por isso esta função recebe `todas`, e a
 * tela nunca lhe passa o resultado de `filtrar()`.
 */
export function kpisDaBase(todas: Obra[], somas: Somas = null): Kpi[] {
  const ACCENT = '#f05a28'
  const OK = '#35c98a'
  const CRIT = '#ff4d6d'
  const WARN = '#f4b73f'

  const notas = new Map(todas.map((o) => [o.id, notaDaBase(o, somas)]))
  const jaFaturadas = (lista: Obra[]) => lista.filter((o) => comPendencia(notas.get(o.id)!.selo)).length
  const sufixoFaturadas = (n: number) => (n > 0 ? ` · ${n} já faturadas` : '')
  const comNota = todas.filter((o) => comPendencia(notas.get(o.id)!.selo)).length
  const canceladasComNota = todas.filter((o) => notas.get(o.id)!.selo?.tipo === 'cancelada').length

  const emAndamento = todas.filter((o) => o.etapa === 'andamento')
  const andamento = emAndamento.length
  const paralisadas = todas.filter((o) => o.etapa === 'paralisado').length
  const velhas = todas.filter((o) => !posCampo(o) && !encerrada(o) && o.dias !== null && o.dias >= 60).length
  const estouradas = todas.filter((o) => !posCampo(o) && o.atraso !== null && o.atraso > 0).length

  const aDefinir = todas.filter((o) => o.etapa === 'definir')
  const maisVelha = aDefinir.reduce((m, o) => Math.max(m, o.dias ?? 0), 0)

  // O indicador que não existia: obra já executada em campo e ainda presa numa
  // etapa de papel. Na planilha inteira eram 89 — é onde o dinheiro está
  // parado. Separado em dois (spec-pendente-faturamento-B-2026-09-28, leitura
  // B): o que ainda depende da Manfac (fechamento) do que já depende só do
  // pedido de compra do cliente (pendente faturamento).
  const fechamento = todas.filter((o) => faseDe(o) === 'fechamento' && !encerrada(o))
  const fechamentoVelha = fechamento.reduce((m, o) => Math.max(m, o.paradaEtapa ?? 0), 0)

  const pendFat = todas.filter((o) => o.etapa === 'pendFat')
  const pendFatVelha = pendFat.reduce((m, o) => Math.max(m, o.paradaEtapa ?? 0), 0)

  const semOS = todas.filter((o) => !o.os_aprovada && !encerrada(o)).length
  // O número que hoje ninguém consegue responder.
  const semCob = todas.filter((o) => semCobertura(o)).length

  return [
    {
      valor: aDefinir.length,
      rotulo: aDefinir.length
        ? `aguardando definição · a mais antiga há ${maisVelha} dias`
        : 'aguardando definição',
      cor: ACCENT,
    },
    { valor: andamento, rotulo: `em andamento${sufixoFaturadas(jaFaturadas(emAndamento))}`, cor: OK },
    { valor: paralisadas, rotulo: 'paralisadas', cor: CRIT },
    {
      valor: fechamento.length,
      rotulo:
        (fechamento.length
          ? `executadas, ainda no fechamento · a mais parada há ${fechamentoVelha} dias`
          : 'executadas, ainda no fechamento') + sufixoFaturadas(jaFaturadas(fechamento)),
      cor: WARN,
    },
    {
      valor: pendFat.length,
      rotulo: pendFat.length
        ? `pendente faturamento · a mais parada há ${pendFatVelha} dias`
        : 'pendente faturamento',
      cor: ACCENT,
    },
    {
      valor: comNota,
      rotulo:
        'faturadas com pendência' +
        (canceladasComNota > 0 ? ` · ${canceladasComNota} canceladas com nota` : '') +
        (somas === null ? ' · soma indisponível' : ''),
      cor: WARN,
    },
    { valor: semOS, rotulo: 'sem OS aprovada no cliente', cor: CRIT },
    { valor: semCob, rotulo: 'sem cobertura — nem OS nem liberação', cor: CRIT },
    { valor: velhas, rotulo: 'aprovadas há mais de 60 dias', cor: WARN },
    { valor: estouradas, rotulo: 'passaram da duração planejada', cor: WARN },
  ]
}
