import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FILTROS_VAZIOS, type Filtros } from '../_lib/filtros'
import BarraFiltros from '../_ui/barra-filtros'
import { useFiltros } from '../_ui/use-filtros'
import { HOJE, osDeTeste } from './fixtures/os'

const PESSOAS = { YURI: { nome: 'Yuri Alan', iniciais: 'YA' } }
const OSS = [
  osDeTeste({ loja: 'LOJA PENHA' }),
  osDeTeste({ loja: 'LOJA CENTRO', equipe: 'DEFINIR' }),
  osDeTeste({ loja: 'LOJA SE', cliente: 'D1000' }),
]

function Tela({ iniciais = FILTROS_VAZIOS }: { iniciais?: Filtros }) {
  const h = useFiltros(OSS, iniciais, HOJE)
  return (
    <>
      <BarraFiltros filtros={h.filtros} mudar={h.mudar} contagens={h.contagens} opcoes={h.opcoes} pessoas={PESSOAS} hoje={HOJE} />
      <output data-testid="n">{h.filtradas.length}</output>
    </>
  )
}

let user: ReturnType<typeof userEvent.setup>
beforeEach(() => {
  window.history.replaceState({}, '', '/obras/programacao')
  jest.spyOn(window.history, 'replaceState')
  user = userEvent.setup()
})
afterEach(() => jest.restoreAllMocks())

it('digitar na busca filtra na hora e grava ?q= no link, sem recarregar', async () => {
  render(<Tela />)
  await user.type(screen.getByRole('searchbox', { name: /Buscar loja, OS, equipe/ }), 'penha')
  expect(screen.getByTestId('n')).toHaveTextContent('1')
  expect(window.history.replaceState).toHaveBeenLastCalledWith(null, '', '/obras/programacao?q=penha')
})
it('atalho "Sem equipe" mostra a contagem, liga atalho=sem-equipe e desliga no segundo clique', async () => {
  render(<Tela />)
  const b = screen.getByRole('button', { name: /Sem equipe \(1\)/ })
  await user.click(b)
  expect(b).toHaveAttribute('aria-pressed', 'true')
  expect(window.history.replaceState).toHaveBeenLastCalledWith(null, '', '/obras/programacao?atalho=sem-equipe')
  await user.click(b)
  expect(window.history.replaceState).toHaveBeenLastCalledWith(null, '', '/obras/programacao')
})
it('atalho com contagem zero e desligado fica desabilitado', () => {
  render(<Tela />)
  expect(screen.getByRole('button', { name: /Paralisadas \(0\)/ })).toBeDisabled()
})
it('"Intervalo" mostra De e Até; outro período esconde', async () => {
  render(<Tela />)
  await user.selectOptions(screen.getByLabelText('Período'), 'intervalo')
  expect(screen.getByLabelText('De')).toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Período'), 'semana')
  expect(screen.queryByLabelText('De')).toBeNull()
})
it('trocar o período de intervalo para outro limpa De e Até do link', async () => {
  render(<Tela />)
  await user.selectOptions(screen.getByLabelText('Período'), 'intervalo')
  await user.type(screen.getByLabelText('De'), '2026-12-01')
  expect(window.history.replaceState).toHaveBeenLastCalledWith(null, '', '/obras/programacao?periodo=intervalo&de=2026-12-01')
  await user.selectOptions(screen.getByLabelText('Período'), 'hoje')
  expect(window.history.replaceState).toHaveBeenLastCalledWith(null, '', '/obras/programacao?periodo=hoje')
})
it('Responsável mostra o nome e grava a chave no link', async () => {
  render(<Tela />)
  await user.selectOptions(screen.getByLabelText('Responsável'), 'Yuri Alan')
  expect(window.history.replaceState).toHaveBeenLastCalledWith(null, '', '/obras/programacao?resp=YURI')
})
it('Equipe ou prestador oferece "sem equipe definida" e filtra por ela', async () => {
  render(<Tela />)
  await user.selectOptions(screen.getByLabelText('Equipe ou prestador'), 'sem equipe definida')
  expect(screen.getByTestId('n')).toHaveTextContent('1')
  expect(window.history.replaceState).toHaveBeenLastCalledWith(null, '', '/obras/programacao?equipe=sem-equipe')
})
it('abre com os filtros do link e "limpar filtros" volta ao link sem query', async () => {
  render(<Tela iniciais={{ ...FILTROS_VAZIOS, q: 'penha' }} />)
  expect(screen.getByRole('searchbox')).toHaveValue('penha')
  expect(screen.getByTestId('n')).toHaveTextContent('1')
  await user.click(screen.getByRole('button', { name: 'limpar filtros' }))
  expect(window.history.replaceState).toHaveBeenLastCalledWith(null, '', '/obras/programacao')
  expect(screen.getByRole('searchbox')).toHaveValue('')
  expect(screen.getByTestId('n')).toHaveTextContent('3')
  expect(screen.queryByRole('button', { name: 'limpar filtros' })).toBeNull()
})
it('"Mais filtros" alterna aria-expanded (celular)', async () => {
  render(<Tela />)
  const b = screen.getByRole('button', { name: /Mais filtros/ })
  expect(b).toHaveAttribute('aria-expanded', 'false')
  await user.click(b)
  expect(b).toHaveAttribute('aria-expanded', 'true')
})
