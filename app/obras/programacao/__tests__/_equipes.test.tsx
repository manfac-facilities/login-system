import { render, screen, within } from '@testing-library/react'
import { FILTROS_VAZIOS } from '../_lib/filtros'
import type { AtividadeField } from '../_lib/field'
import TelaEquipes from '../equipes/_equipes'
import { HOJE, osDeTeste } from './fixtures/os'

const OSS = [
  osDeTeste({ equipe: 'MANFAC - 9', inicio_plan: '2026-12-08', loja: 'LOJA FUTURA', valor: 500 }),
  osDeTeste({ equipe: 'MANFAC - 23', loja: 'LOJA EM CAMPO', valor: 900 }),
  osDeTeste({ equipe: 'DEFINIR', loja: 'LOJA SEM EQUIPE', valor: 12000 }),
  osDeTeste({ equipe: 'ANDERSON CRUZ', inicio_plan: '2026-12-08', loja: 'LOJA PRESTADOR', valor: 700 }),
]
const ATIVIDADES: AtividadeField[] = [
  { equipe: 'MANFAC - 9', dia: HOJE, tipo: 'manutencao', os: '555' },
  { equipe: 'MANFAC - 9', dia: HOJE, tipo: 'obra', os: '556' },
]
const oss = (lista = OSS) => lista
const tela = (atividades: AtividadeField[] | null, lista = oss()) =>
  render(<TelaEquipes oss={lista} pessoas={{}} hoje={HOJE} filtrosIniciais={FILTROS_VAZIOS} atividades={atividades} ativas={[]} inativas={[]} />)

beforeEach(() => window.history.replaceState({}, '', '/obras/programacao/equipes'))

it('mostra "ociosa hoje" só para a equipe sem OS nem atividade, "Manutenção – OS 555" com "+1" e o bloco "Sem equipe definida"', () => {
  const ociosa = osDeTeste({ equipe: 'MANFAC - 4', inicio_plan: '2026-12-08', loja: 'LOJA OCIOSA' })
  tela(ATIVIDADES, [...OSS, ociosa])
  expect(screen.getAllByText('ociosa hoje')).toHaveLength(1)
  expect(screen.getByText('Manutenção – OS 555 +1')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: /Sem equipe definida/ })).toBeInTheDocument()
  expect(screen.getByText('LOJA SEM EQUIPE')).toBeInTheDocument()
})

it('sem dado do Field, mostra "sem dado do Field hoje" e nenhum "ociosa hoje"', () => {
  tela(null)
  expect(screen.queryByText('ociosa hoje')).toBeNull()
  expect(screen.getAllByText('sem dado do Field hoje').length).toBeGreaterThan(0)
})

it('prestador sem OS em execução nunca aparece como "ociosa hoje"', () => {
  tela([], [osDeTeste({ equipe: 'ANDERSON CRUZ', inicio_plan: '2026-12-08', loja: 'LOJA PRESTADOR' })])
  expect(screen.queryByText('ociosa hoje')).toBeNull()
  expect(screen.getByRole('heading', { name: /Prestadores/ })).toBeInTheDocument()
})

it('equipe inativa mostra "cadastro: inativa" e "inativa com OS em campo"', () => {
  render(<TelaEquipes oss={[osDeTeste({ equipe: 'MANFAC - 21' })]} pessoas={{}} hoje={HOJE} filtrosIniciais={FILTROS_VAZIOS} atividades={[]} ativas={[]} inativas={['MANFAC - 21']} />)
  expect(screen.getByText('cadastro: inativa')).toBeInTheDocument()
  expect(screen.getByText('inativa com OS em campo')).toBeInTheDocument()
})

it('filtro de equipe escolhida esconde o bloco "Sem equipe definida"', () => {
  render(<TelaEquipes oss={OSS} pessoas={{}} hoje={HOJE} filtrosIniciais={{ ...FILTROS_VAZIOS, equipe: 'MANFAC - 23' }} atividades={[]} ativas={[]} inativas={[]} />)
  expect(screen.queryByRole('heading', { name: /Sem equipe definida/ })).toBeNull()
  expect(screen.getByText('LOJA EM CAMPO')).toBeInTheDocument()
})

it('equipe ativa do cadastro sem OS aparece como "ociosa hoje" com R$ 0', () => {
  render(<TelaEquipes oss={[]} pessoas={{}} hoje={HOJE} filtrosIniciais={FILTROS_VAZIOS} atividades={[]} ativas={['MANFAC - 12']} inativas={[]} />)
  expect(screen.getByText('MANFAC - 12')).toBeInTheDocument()
  expect(screen.getByText('ociosa hoje')).toBeInTheDocument()
  expect(screen.getByText(/^R\$\s*0,00$/)).toBeInTheDocument()
})

it('equipe inativa sem execução mostra "cadastro: inativa" e nunca "ociosa hoje"', () => {
  render(<TelaEquipes oss={[osDeTeste({ equipe: 'MANFAC - 21', inicio_plan: '2026-12-08' })]} pessoas={{}} hoje={HOJE} filtrosIniciais={FILTROS_VAZIOS} atividades={[]} ativas={[]} inativas={['MANFAC - 21']} />)
  expect(screen.getByText('cadastro: inativa')).toBeInTheDocument()
  expect(screen.queryByText('ociosa hoje')).toBeNull()
})

it('Período "hoje" não esconde equipe sem OS: a ociosa do cadastro e a de OS futura ficam, com a linha de resumo; outro filtro esconde', () => {
  const futura = osDeTeste({ equipe: 'MANFAC - 4', inicio_plan: '2026-12-08', loja: 'LOJA FUTURA 4' })
  const emCampo = osDeTeste({ equipe: 'MANFAC - 23', loja: 'LOJA EM CAMPO', cliente: 'D1000' })
  const comPeriodo = (filtros: Partial<typeof FILTROS_VAZIOS>) =>
    render(<TelaEquipes oss={[futura, emCampo]} pessoas={{}} hoje={HOJE} filtrosIniciais={{ ...FILTROS_VAZIOS, ...filtros }} atividades={[]} ativas={['MANFAC - 12']} inativas={[]} />)

  // o nome da equipe também aparece nas opções do filtro: procura só dentro da seção Equipes
  const secao = () => screen.getByRole('heading', { name: /^Equipes/ }).closest('section') as HTMLElement

  const { unmount } = comPeriodo({ periodo: 'hoje' })
  expect(within(secao()).getByText('MANFAC - 12')).toBeInTheDocument()
  expect(within(secao()).getByText('MANFAC - 4')).toBeInTheDocument()
  expect(within(secao()).getAllByText('ociosa hoje')).toHaveLength(2)
  expect(screen.getByText(/2 equipes sem OS de SPOT em execução e sem atividade do Field hoje/).closest('p')).toHaveTextContent('MANFAC - 4, MANFAC - 12.')
  unmount()

  comPeriodo({ periodo: 'hoje', cliente: 'D1000' })
  expect(within(secao()).queryByText('MANFAC - 12')).toBeNull()
  expect(within(secao()).queryByText('MANFAC - 4')).toBeNull()
  expect(screen.queryByText('ociosa hoje')).toBeNull()
  expect(within(secao()).getByText('MANFAC - 23')).toBeInTheDocument()
})

it('filtro "sem equipe definida" esconde as listas Equipes e Prestadores e mantém o bloco', () => {
  render(<TelaEquipes oss={OSS} pessoas={{}} hoje={HOJE} filtrosIniciais={{ ...FILTROS_VAZIOS, equipe: 'sem-equipe' }} atividades={[]} ativas={[]} inativas={[]} />)
  expect(screen.queryByRole('heading', { name: /^Equipes/ })).toBeNull()
  expect(screen.queryByRole('heading', { name: /^Prestadores/ })).toBeNull()
  expect(screen.getByText('LOJA SEM EQUIPE')).toBeInTheDocument()
})
