import { fireEvent, render, screen, within } from '@testing-library/react'
import { FILTROS_VAZIOS } from '../_lib/filtros'
import type { AtividadeField } from '../_lib/field'
import TelaAgenda from '../agenda/_agenda'
import { HOJE, osDeTeste } from './fixtures/os'

const tres = [884.94, 500, 100].map((valor, i) => osDeTeste({ equipe: 'MANFAC - 13', inicio_plan: '2026-12-05', valor, loja: `LOTE ${i}` }))
const OSS = [...tres, osDeTeste({ equipe: 'MANFAC - 3', inicio_plan: '2026-12-08', loja: 'LOJA TRES', valor: 700 }), osDeTeste({ equipe: 'MANFAC - 5', inicio_plan: '2026-11-20', loja: 'VENCIDA' })]
const ATIVIDADES: AtividadeField[] = [{ equipe: 'MANFAC - 9', dia: '2026-12-04', tipo: 'manutencao', os: '555' }]
const tela = (atividades: AtividadeField[] | null, oss = OSS) =>
  render(<TelaAgenda oss={oss} pessoas={{}} hoje={HOJE} filtrosIniciais={FILTROS_VAZIOS} atividades={atividades} inativas={[]} />)

beforeEach(() => window.history.replaceState({}, '', '/obras/programacao/agenda'))

it('14 colunas de dia, fim de semana marcado', () => {
  tela(ATIVIDADES)
  const dias = screen.getAllByRole('columnheader').filter((h) => h.hasAttribute('data-dia'))
  expect(dias).toHaveLength(14)
  const fds = dias.filter((h) => h.getAttribute('data-fim-de-semana') === 'true').map((h) => h.getAttribute('data-dia'))
  expect(fds).toEqual(['2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13'])
})

it('"+N" no mesmo dia, sem alerta de conflito', () => {
  tela(ATIVIDADES)
  expect(screen.getAllByRole('button', { name: '+2' }).length).toBeGreaterThan(0)
  expect(screen.queryByText(/conflito/i)).toBeNull()
})

it('"+N" abre a lista do dia com as três OS', () => {
  tela(ATIVIDADES)
  fireEvent.click(screen.getAllByRole('button', { name: '+2' })[0])
  const lista = screen.getByText('MANFAC - 13 · 05/12').closest('dialog') as HTMLElement
  expect(within(lista).getByText('LOTE 0')).toBeInTheDocument()
  expect(within(lista).getByText('LOTE 1')).toBeInTheDocument()
  expect(within(lista).getByText('LOTE 2')).toBeInTheDocument()
})

it('"Manutenção – OS 555" na célula do Field e "livre" em equipe sem nada no dia', () => {
  tela(ATIVIDADES)
  expect(screen.getByText('Manutenção – OS 555')).toBeInTheDocument()
  const linha = screen.getByRole('rowheader', { name: 'MANFAC - 9' }).closest('tr') as HTMLElement
  const celula = (dia: string) => linha.querySelector(`td[data-dia="${dia}"]`) as HTMLElement
  expect(within(celula('2026-12-04')).queryByText('livre')).toBeNull()
  expect(within(celula('2026-12-07')).getByText('livre')).toBeInTheDocument()
})

it('sem dado do Field, avisa acima da grade e nunca afirma livre por falta de dado de atividade', () => {
  tela(null)
  expect(screen.getByText('sem dado do Field hoje')).toBeInTheDocument()
  expect(screen.queryByText(/Manutenção – OS/)).toBeNull()
  expect(screen.queryByRole('rowheader', { name: 'MANFAC - 9' })).toBeNull()
  // MANFAC - 13 e MANFAC - 3 estão na grade com dias vazios: sem o Field, nenhum deles vira "livre"
  expect(screen.getByRole('rowheader', { name: 'MANFAC - 3' })).toBeInTheDocument()
  expect(screen.queryByText('livre')).toBeNull()
})

it('equipe inativa nunca mostra "livre", mesmo com o Field em dia', () => {
  render(<TelaAgenda oss={OSS} pessoas={{}} hoje={HOJE} filtrosIniciais={FILTROS_VAZIOS} atividades={[]} inativas={['MANFAC - 3']} />)
  const linha = (n: string) => screen.getByRole('rowheader', { name: new RegExp(`^${n}`) }).closest('tr') as HTMLElement
  expect(within(linha('MANFAC - 3')).getByText('cadastro: inativa')).toBeInTheDocument()
  expect(within(linha('MANFAC - 3')).queryByText('livre')).toBeNull()
  expect(within(linha('MANFAC - 13')).getAllByText('livre').length).toBeGreaterThan(0)
})

it('com Field ok não avisa; grupos aparecem na ordem Equipes depois Prestadores', () => {
  tela([], [...OSS, osDeTeste({ equipe: 'ANDERSON CRUZ', inicio_plan: '2026-12-08', loja: 'PREST' })])
  expect(screen.queryByText('sem dado do Field hoje')).toBeNull()
  const th = (n: string) => screen.getByRole('rowheader', { name: n })
  const ordem = (a: string, b: string) => th(a).compareDocumentPosition(th(b)) & Node.DOCUMENT_POSITION_FOLLOWING
  expect(ordem('Equipes', 'Prestadores')).toBeTruthy()
  expect(ordem('MANFAC - 13', 'ANDERSON CRUZ')).toBeTruthy()
})

it('nota de rodapé conta as OS de Reprogramar, que não entram na grade', () => {
  tela(ATIVIDADES)
  expect(screen.getByText(/1 OS de Reprogramar não entra na grade/)).toBeInTheDocument()
  expect(screen.queryByText('VENCIDA')).toBeNull()
})

it('clicar no chip da OS abre o painel dela', () => {
  tela(ATIVIDADES)
  fireEvent.click(screen.getAllByText('LOJA TRES')[0])
  expect(screen.getAllByText('LOJA TRES').length).toBeGreaterThan(1)
  expect(screen.getByText('Abrir ficha')).toBeInTheDocument()
})
