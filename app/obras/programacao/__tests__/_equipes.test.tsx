import { render, screen } from '@testing-library/react'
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
  render(<TelaEquipes oss={lista} pessoas={{}} hoje={HOJE} filtrosIniciais={FILTROS_VAZIOS} atividades={atividades} inativas={[]} />)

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
  render(<TelaEquipes oss={[osDeTeste({ equipe: 'MANFAC - 21' })]} pessoas={{}} hoje={HOJE} filtrosIniciais={FILTROS_VAZIOS} atividades={[]} inativas={['MANFAC - 21']} />)
  expect(screen.getByText('cadastro: inativa')).toBeInTheDocument()
  expect(screen.getByText('inativa com OS em campo')).toBeInTheDocument()
})

it('filtro de equipe escolhida esconde o bloco "Sem equipe definida"', () => {
  render(<TelaEquipes oss={OSS} pessoas={{}} hoje={HOJE} filtrosIniciais={{ ...FILTROS_VAZIOS, equipe: 'MANFAC - 23' }} atividades={[]} inativas={[]} />)
  expect(screen.queryByRole('heading', { name: /Sem equipe definida/ })).toBeNull()
  expect(screen.getByText('LOJA EM CAMPO')).toBeInTheDocument()
})
