import { diaSaoPaulo } from '../../ciclo/_lib/hoje'
import { segundaDaSemana, fimDoMes } from '../_lib/semana'
import {
  ATALHOS, FILTROS_VAZIOS, SEM_EQUIPE_DEFINIDA, contarAtalhos, filtroAtivo, filtrosParaQuery, intervaloDoPeriodo,
  lerFiltros, opcoesDosFiltros, passaNoFiltro, type Filtros,
} from '../_lib/filtros'
import { HOJE, osDeTeste } from './fixtures/os'

const F = (p: Partial<Filtros>): Filtros => ({ ...FILTROS_VAZIOS, ...p })

it('semana de segunda a domingo, em datas de São Paulo', () => {
  expect(segundaDaSemana('2026-12-03')).toBe('2026-11-30'); expect(segundaDaSemana('2026-12-06')).toBe('2026-11-30')
  expect(segundaDaSemana('2026-12-07')).toBe('2026-12-07'); expect(segundaDaSemana('2027-01-01')).toBe('2026-12-28')
  expect(fimDoMes('2026-12-03')).toBe('2026-12-31'); expect(fimDoMes('2028-02-10')).toBe('2028-02-29')
})
it('domingo às 23h30 em São Paulo continua na semana que termina nele', () => {
  const dia = diaSaoPaulo('2026-12-07T02:30:00Z') // domingo 06/12, 23:30 BRT
  expect(dia).toBe('2026-12-06')
  expect(segundaDaSemana(dia)).toBe('2026-11-30')
})
it('intervalo de cada período', () => {
  const f = (p: Partial<Filtros>) => intervaloDoPeriodo(F(p), HOJE)
  expect(f({ periodo: 'hoje' })).toEqual(['2026-12-03', '2026-12-03']); expect(f({ periodo: 'semana' })).toEqual(['2026-11-30', '2026-12-06'])
  expect(f({ periodo: 'proxima' })).toEqual(['2026-12-07', '2026-12-13']); expect(f({ periodo: 'mes' })).toEqual(['2026-12-01', '2026-12-31'])
  expect(f({ periodo: 'intervalo', de: '2026-12-10' })).toEqual(['2026-12-10', '9999-12-31']); expect(f({})).toBeNull()
})
it('período por sobreposição de [início, fim]; OS sem data só em "Todo o período"', () => {
  const semana = F({ periodo: 'semana' })
  expect(passaNoFiltro(osDeTeste({ inicio_plan: '2026-11-26', duracao: 5 }), semana, HOJE)).toBe(true)
  expect(passaNoFiltro(osDeTeste({ inicio_plan: '2026-12-08' }), semana, HOJE)).toBe(false)
  expect(passaNoFiltro(osDeTeste({ inicio_plan: null }), semana, HOJE)).toBe(false)
  expect(passaNoFiltro(osDeTeste({ inicio_plan: null }), FILTROS_VAZIOS, HOJE)).toBe(true)
})
it('busca parcial, sem acento, sem caixa e sem pontuação', () => {
  const o = osDeTeste({ loja: 'DP SÃO GONÇALO', os: '0926-016193', equipe: 'MANFAC-23' })
  for (const q of ['manfac 23', 'sao goncalo', 'são gonçalo', '0926016193', '0926-016']) expect(passaNoFiltro(o, F({ q }), HOJE)).toBe(true)
  expect(passaNoFiltro(o, F({ q: 'penha' }), HOJE)).toBe(false)
  expect(passaNoFiltro(o, F({ q: ' - ' }), HOJE)).toBe(true) // só pontuação = sem filtro
})
it('cliente, responsável, equipe (com sem equipe definida), etapa e valor', () => {
  const p = (o: ReturnType<typeof osDeTeste>, f: Partial<Filtros>) => passaNoFiltro(o, F(f), HOJE)
  expect(p(osDeTeste({ valor: 10000 }), { valor: '10mil' })).toBe(true)
  expect(p(osDeTeste({ valor: 9999.99 }), { valor: '10mil' })).toBe(false)
  expect(p(osDeTeste({ valor: null }), { valor: 'sem-valor' })).toBe(true)
  expect(p(osDeTeste({ valor: 0 }), { valor: 'sem-valor' })).toBe(true)
  expect(p(osDeTeste({ valor: 1 }), { valor: 'sem-valor' })).toBe(false)
  expect(p(osDeTeste({ equipe: 'DEFINIR' }), { equipe: SEM_EQUIPE_DEFINIDA })).toBe(true)
  expect(p(osDeTeste({ equipe: 'MANFAC - 23' }), { equipe: SEM_EQUIPE_DEFINIDA })).toBe(false)
  expect(p(osDeTeste({ equipe: 'manfac-23' }), { equipe: 'MANFAC - 23' })).toBe(true)
  expect(p(osDeTeste({ equipe: 'MANFAC - 5' }), { equipe: 'MANFAC - 23' })).toBe(false)
  expect(p(osDeTeste({ pcm: 'yuri ' }), { resp: 'YURI' })).toBe(true)
  expect(p(osDeTeste({ pcm: 'JOAO' }), { resp: 'YURI' })).toBe(false)
  expect(p(osDeTeste({ cliente: 'D1000' }), { cliente: 'D1000' })).toBe(true)
  expect(p(osDeTeste({ cliente: 'DPSP' }), { cliente: 'D1000' })).toBe(false)
  expect(p(osDeTeste({ etapa: 'paralisado' }), { etapa: 'paralisado' })).toBe(true)
  expect(p(osDeTeste({ etapa: 'andamento' }), { etapa: 'paralisado' })).toBe(false)
})
it('atalhos: cada um escolhe só as OS da sua regra', () => {
  const p = (o: ReturnType<typeof osDeTeste>, a: Filtros['atalho']) => passaNoFiltro(o, F({ atalho: a }), HOJE)
  expect(p(osDeTeste({ equipe: '' }), 'sem-equipe')).toBe(true); expect(p(osDeTeste(), 'sem-equipe')).toBe(false)
  expect(p(osDeTeste({ inicio_plan: null }), 'sem-data')).toBe(true); expect(p(osDeTeste(), 'sem-data')).toBe(false)
  expect(p(osDeTeste({ inicio_plan: '2026-11-26', duracao: 5 }), 'vencidas')).toBe(true)
  expect(p(osDeTeste({ inicio_plan: '2026-12-03', duracao: 1 }), 'vencidas')).toBe(false) // fim 04/12 >= hoje
  expect(p(osDeTeste({ etapa: 'relatorio', inicio_plan: '2026-11-01' }), 'vencidas')).toBe(false) // etapa fora da programação
  expect(p(osDeTeste({ remarcacoes: 2 }), 'remarcadas')).toBe(true); expect(p(osDeTeste({ remarcacoes: 1 }), 'remarcadas')).toBe(false)
  expect(p(osDeTeste({ etapa: 'paralisado' }), 'paralisadas')).toBe(true); expect(p(osDeTeste(), 'paralisadas')).toBe(false)
})
it('atalhos e contagem ignorando o próprio atalho, mas não os outros filtros', () => {
  const oss = [osDeTeste({ equipe: '' }), osDeTeste({ inicio_plan: null }), osDeTeste({ inicio_plan: '2026-11-26', duracao: 5 }),
               osDeTeste({ remarcacoes: 2 }), osDeTeste({ etapa: 'paralisado', cliente: 'D1000' })]
  expect(contarAtalhos(oss, F({ atalho: 'sem-data' }), HOJE)).toEqual({ 'sem-equipe': 1, 'sem-data': 1, vencidas: 1, remarcadas: 1, paralisadas: 1, faturadas: 0 })
  expect(contarAtalhos(oss, F({ cliente: 'D1000' }), HOJE).paralisadas).toBe(1)
  expect(contarAtalhos(oss, F({ cliente: 'D1000' }), HOJE)['sem-equipe']).toBe(0)
  expect(ATALHOS.map((a) => a.k)).toEqual(['sem-equipe', 'sem-data', 'vencidas', 'remarcadas', 'paralisadas', 'faturadas'])
  expect(ATALHOS[5].rotulo).toBe('Faturadas sem execução')
})
it('link: ida e volta estável, chaves na ordem da spec, vazio sem "?"', () => {
  const f = F({ q: 'dp penha', periodo: 'intervalo', de: '2026-12-01', ate: '2026-12-10', equipe: 'MANFAC - 23', valor: '10mil', atalho: 'sem-equipe' })
  expect(filtrosParaQuery(f)).toBe('?q=dp+penha&periodo=intervalo&de=2026-12-01&ate=2026-12-10&equipe=MANFAC+-+23&valor=10mil&atalho=sem-equipe')
  expect(lerFiltros(new URLSearchParams(filtrosParaQuery(f)))).toEqual(f); expect(filtrosParaQuery(FILTROS_VAZIOS)).toBe('')
})
it('link antigo ou editado à mão: valores inválidos são ignorados', () => {
  expect(lerFiltros({ periodo: 'ontem', valor: 'x', atalho: 'foo', etapa: 'xyz', de: '2026-13-40' })).toEqual(FILTROS_VAZIOS)
  expect(lerFiltros(new URLSearchParams('periodo=ontem&valor=x&atalho=foo&etapa=xyz&de=2026-13-40'))).toEqual(FILTROS_VAZIOS)
  expect(lerFiltros({ periodo: 'intervalo', de: '2026-13-40', ate: '2026-02-30' })).toEqual(F({ periodo: 'intervalo' }))
  expect(lerFiltros({ periodo: 'semana', de: '2026-12-01' }).de).toBe('')
  expect(lerFiltros({ q: ['penha', 'outra'] }).q).toBe('penha')
  expect(lerFiltros({ etapa: 'cancelado' }).etapa).toBe(''); expect(lerFiltros({ etapa: 'paralisado' }).etapa).toBe('paralisado')
  expect(lerFiltros({ q: '  penha  ', cliente: ' D1000 ' })).toEqual(F({ q: 'penha', cliente: 'D1000' }))
})
it('filtroAtivo só é verdadeiro quando algum campo difere do vazio', () => {
  expect(filtroAtivo(FILTROS_VAZIOS)).toBe(false); expect(filtroAtivo(F({ atalho: 'sem-data' }))).toBe(true); expect(filtroAtivo(F({ q: 'x' }))).toBe(true)
})
it('opções: etapas na ordem do ciclo, equipes e prestadores separados, responsáveis por nº de OS', () => {
  const oss = [osDeTeste({ etapa: 'paralisado', equipe: 'MANFAC - 10', pcm: 'ANA', cliente: 'B' }), osDeTeste({ etapa: 'definir', equipe: 'MANFAC - 2', pcm: 'YURI', cliente: 'A' }),
               osDeTeste({ equipe: 'ZE PINTOR', pcm: 'YURI', cliente: 'A' }), osDeTeste({ equipe: 'DEFINIR', pcm: 'YURI' })]
  const o = opcoesDosFiltros(oss)
  expect(o.etapas).toEqual(['definir', 'andamento', 'paralisado'])
  expect(o.equipes).toEqual(['MANFAC - 2', 'MANFAC - 10']); expect(o.prestadores).toEqual(['ZE PINTOR'])
  expect(o.responsaveis).toEqual(['YURI', 'ANA']); expect(o.clientes).toEqual(['A', 'B', 'DPSP'])
})

it('atalho Faturadas sem execução', () => {
  const p = (o: ReturnType<typeof osDeTeste>) => passaNoFiltro(o, F({ atalho: 'faturadas' }), HOJE)
  expect(p(osDeTeste({ etapa: 'andamento', valor: 1000, fat_nfse: '1831', faturadoCentavos: 100000 }))).toBe(true) // nota cheia
  expect(p(osDeTeste({ etapa: 'andamento', valor: 1000, fat_nfse: '1831', faturadoCentavos: 40000 }))).toBe(true) // em parte
  expect(p(osDeTeste({ etapa: 'andamento', fat_nfse: null, faturadoCentavos: 0 }))).toBe(false) // sem nota
  expect(p(osDeTeste({ etapa: 'andamento', fat_nfse: '1831', faturadoCentavos: null }))).toBe(true) // soma não lida, pela lista
})
