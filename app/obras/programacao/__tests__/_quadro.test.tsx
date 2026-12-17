import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FILTROS_VAZIOS } from '../_lib/filtros'
import TelaQuadro from '../_quadro'
import { HOJE, osDeTeste } from './fixtures/os'

const PESSOAS = { YURI: { nome: 'Yuri Alan', iniciais: 'YA' } }
const penha = osDeTeste({ loja: 'DP PENHA 2', equipe: 'MANFAC - 23', valor: 56818.76, inicio_plan: '2026-11-26', duracao: 5, remarcacoes: 3 })
const semValor = osDeTeste({ loja: 'LOJA SEM VALOR', inicio_plan: '2026-12-09', valor: null })
const semEquipe = osDeTeste({ loja: 'LOJA SEM EQUIPE', equipe: 'DEFINIR', valor: 12000 })
const pequena = osDeTeste({ loja: 'LOJA EM CAMPO', equipe: 'MANFAC - 23', valor: 800 })
const OSS = [penha, semValor, semEquipe, pequena]

let user: ReturnType<typeof userEvent.setup>
beforeEach(() => {
  window.history.replaceState({}, '', '/obras/programacao')
  user = userEvent.setup()
})
const tela = (filtrosIniciais = FILTROS_VAZIOS) =>
  render(<TelaQuadro oss={OSS} pessoas={PESSOAS} hoje={HOJE} filtrosIniciais={filtrosIniciais} />)
const coluna = (nome: string) => screen.getByRole('region', { name: nome })

it('mostra as quatro colunas com "N OS" e a soma em R$', () => {
  tela()
  expect(['A programar', 'Reprogramar', 'Programado', 'Em execução'].map((n) => coluna(n).querySelector('h3')?.textContent)).toEqual([
    'A programar', 'Reprogramar', 'Programado', 'Em execução',
  ])
  expect(coluna('Reprogramar')).toHaveTextContent('1 OS')
  expect(coluna('Reprogramar')).toHaveTextContent(/R\$\s*56\.818,76/)
  expect(coluna('Programado')).toHaveTextContent('1 OS')
  expect(coluna('Programado')).toHaveTextContent('1 sem valor oculta')
})

it('em Reprogramar mostra "venceu há 3 dias" e "remarcada 3×"; obra grande ganha "obra grande esperando"; sem equipe ganha selo', () => {
  tela()
  // 26/11 com 5 dias: último dia 30/11 (decisão B8); hoje 03/12.
  expect(coluna('Reprogramar')).toHaveTextContent('venceu há 3 dias')
  expect(coluna('Reprogramar')).toHaveTextContent('remarcada 3×')
  expect(coluna('Reprogramar')).toHaveTextContent('obra grande esperando')
  expect(coluna('A programar')).toHaveTextContent('sem equipe')
  expect(coluna('A programar')).toHaveTextContent('obra grande esperando')
  // fora de Reprogramar o cartão não mostra vencimento nem remarcação
  expect(coluna('Em execução')).not.toHaveTextContent(/venceu|remarcada|prazo até/)
})

it('"Ocultar OS sem valor (N)" começa ligado e esconde o cartão sem valor; desligar mostra', async () => {
  tela()
  const t = screen.getByRole('switch', { name: /Ocultar OS sem valor \(1\)/ })
  expect(t).toHaveAttribute('aria-checked', 'true')
  expect(screen.queryByText('LOJA SEM VALOR')).toBeNull()
  await user.click(t)
  expect(screen.getByText('LOJA SEM VALOR')).toBeInTheDocument()
})

it('com filtro de valor ativo o interruptor some', () => {
  tela({ ...FILTROS_VAZIOS, valor: '10mil' })
  expect(screen.queryByRole('switch', { name: /Ocultar OS sem valor/ })).toBeNull()
})

it('a faixa soma o que está em execução e o que espera', () => {
  tela()
  expect(screen.getByText('Em execução agora').parentElement).toHaveTextContent(/R\$\s*800,00.*em 1 OS/)
  expect(screen.getByText('Esperando').parentElement).toHaveTextContent(/R\$\s*68\.818,76.*em 2 OS \(reprogramar \+ a programar\)/)
})

it('a caixa de obras grandes paradas mostra a equipe em obra menor', () => {
  tela()
  expect(screen.getByRole('heading', { name: 'Obras grandes paradas × equipes em obras pequenas' }).parentElement).toHaveTextContent('equipe em obra menor')
})

it('clicar no cartão abre o painel com "Abrir ficha" para /obras/obra/<id>', async () => {
  tela()
  await user.click(within(coluna('Reprogramar')).getByRole('button', { name: /DP PENHA 2/ }))
  expect(screen.getByRole('link', { name: 'Abrir ficha' })).toHaveAttribute('href', `/obras/obra/${penha.id}`)
  expect(screen.getByRole('dialog')).toHaveAttribute('data-lateral', 'true')
})

it('o painel de OS sem equipe diz que falta escolher quem executa', async () => {
  tela()
  await user.click(within(coluna('A programar')).getByRole('button', { name: /LOJA SEM EQUIPE/ }))
  expect(screen.getByText('Sem equipe definida: falta escolher quem executa.')).toBeInTheDocument()
})

it('cartão com selo', () => {
  const comNota = osDeTeste({ loja: 'LOJA COM NOTA', equipe: 'MANFAC - 23', valor: 800, fat_nfse: '0000001831', faturadoCentavos: 80000 })
  render(<TelaQuadro oss={[comNota]} pessoas={PESSOAS} hoje={HOJE} filtrosIniciais={FILTROS_VAZIOS} />)
  expect(screen.getByText('Faturada · NF 1831')).toBeInTheDocument()
})
