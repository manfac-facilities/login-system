jest.mock('../_actions', () => ({ conferirAction: jest.fn(), desconferirAction: jest.fn(), salvarNotaAction: jest.fn() }))

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FILTROS_VAZIOS } from '../../programacao/_lib/filtros'
import { HOJE, osDeTeste } from '../../programacao/__tests__/fixtures/os'
import { conferirAction, desconferirAction, salvarNotaAction } from '../_actions'
import type { Conferencia, Nota } from '../_lib/batimento'
import TelaBatimento from '../_batimento'

const conferir = conferirAction as jest.Mock
const desconferir = desconferirAction as jest.Mock
const salvarNota = salvarNotaAction as jest.Mock

const a = osDeTeste({ os: '1126-011291', loja: 'LOJA A', etapa: 'andamento', valor: 1000, inicio_plan: '2026-12-01', desde_etapa: '2026-11-01' }) // 32 dias
const b = osDeTeste({ os: '1126-011292', loja: 'LOJA B', etapa: 'andamento', valor: 5000, inicio_plan: '2026-12-03', desde_etapa: '2026-12-02' }) // 1 dia
const c = osDeTeste({ os: '1126-011293', loja: 'LOJA C', etapa: 'levantamento', valor: 2000 })
const e = osDeTeste({ os: '1126-011294', loja: 'LOJA E', etapa: 'andamento', valor: 3000, inicio_plan: '2026-11-28', desde_etapa: '2026-12-03' }) // 0 dias
const CONF_B: Conferencia = { por: 'maria.souza@manfac.com.br', em: '2026-12-01T12:00:00Z' }

let user: ReturnType<typeof userEvent.setup>
beforeEach(() => {
  jest.clearAllMocks()
  window.history.replaceState({}, '', '/obras/batimento')
  user = userEvent.setup()
})

const tela = (oss = [a, b, c], conferencias: Record<string, Conferencia> = { [b.id]: CONF_B }, notas: Record<string, Nota> = {}) =>
  render(<TelaBatimento oss={oss} pessoas={{}} hoje={HOJE} filtrosIniciais={FILTROS_VAZIOS} conferencias={conferencias} notas={notas} />)
const grupo = (nome: RegExp) => screen.getByRole('heading', { name: nome }).closest('details') as HTMLElement
const lojasDoGrupo = (nome: RegExp) =>
  within(grupo(nome))
    .getAllByRole('checkbox', { name: /Conferida: OS/ })
    .map((cb) => cb.getAttribute('aria-label'))
const caixa = (os: string) => screen.getByRole('checkbox', { name: `Conferida: OS ${os}` }) as HTMLInputElement

it('mostra o título com o selo "em teste", o subtítulo e a nota fixa', () => {
  tela()
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Batimento de obras')
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('em teste')
  expect(screen.getByText('Ir batendo obra a obra: início, fim, valor e quem conferiu.')).toBeInTheDocument()
  expect(screen.getByText('em teste: se não ajudar, a tela sai.')).toBeInTheDocument()
})

it('topo "1 de 3 conferidas esta semana", grupos na ordem do CICLO e linhas por valor', () => {
  tela()
  expect(screen.getByText(/conferidas esta semana/)).toHaveTextContent('1 de 3 conferidas esta semana')
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
    expect.stringMatching(/^Levantamento.*0 de 1 conferidas/),
    expect.stringMatching(/^Em andamento.*1 de 2 conferidas/),
  ])
  expect(grupo(/Em andamento/)).toHaveAttribute('open')
  expect(grupo(/Levantamento/)).not.toHaveAttribute('open')
  expect(lojasDoGrupo(/Em andamento/)).toEqual(['Conferida: OS 1126-011292', 'Conferida: OS 1126-011291'])
  // o grupo traz quantidade e valor
  expect(grupo(/Em andamento/).querySelector('summary')).toHaveTextContent(/2.*R\$\s*6\.000,00/)
  // a conferência já gravada mostra quem e quando
  expect(within(grupo(/Em andamento/)).getByText('Maria · 01/12')).toBeInTheDocument()
  expect(caixa('1126-011292').checked).toBe(true)
})

it('"Ordenar por" Início e Dias na etapa reordenam; "Só não conferidas" esconde a conferida', async () => {
  tela([a, b, c, e])
  const ordenar = screen.getByRole('group', { name: 'Ordenar por' })
  expect(within(ordenar).getByRole('button', { name: 'Valor' })).toHaveAttribute('aria-pressed', 'true')
  expect(lojasDoGrupo(/Em andamento/)).toEqual(['Conferida: OS 1126-011292', 'Conferida: OS 1126-011294', 'Conferida: OS 1126-011291'])

  await user.click(within(ordenar).getByRole('button', { name: 'Início' }))
  expect(within(ordenar).getByRole('button', { name: 'Início' })).toHaveAttribute('aria-pressed', 'true')
  expect(lojasDoGrupo(/Em andamento/)).toEqual(['Conferida: OS 1126-011294', 'Conferida: OS 1126-011291', 'Conferida: OS 1126-011292'])

  await user.click(within(ordenar).getByRole('button', { name: 'Dias na etapa' }))
  expect(lojasDoGrupo(/Em andamento/)).toEqual(['Conferida: OS 1126-011291', 'Conferida: OS 1126-011292', 'Conferida: OS 1126-011294'])

  const so = screen.getByRole('switch', { name: 'Só não conferidas' })
  expect(so).toHaveAttribute('aria-checked', 'false')
  await user.click(so)
  expect(so).toHaveAttribute('aria-checked', 'true')
  expect(lojasDoGrupo(/Em andamento/)).toEqual(['Conferida: OS 1126-011291', 'Conferida: OS 1126-011294'])
  // o topo continua contando todas
  expect(screen.getByText(/conferidas esta semana/)).toHaveTextContent('1 de 4 conferidas esta semana')
})

it('"Só não conferidas" com a etapa toda conferida mostra o aviso da etapa', async () => {
  tela([a, b], { [a.id]: CONF_B, [b.id]: CONF_B })
  await user.click(screen.getByRole('switch', { name: 'Só não conferidas' }))
  expect(within(grupo(/Em andamento/)).getByText('Todas as obras desta etapa já foram conferidas.')).toBeInTheDocument()
  expect(within(grupo(/Em andamento/)).queryAllByRole('checkbox')).toHaveLength(0)
})

it('conferir chama a action e mostra quem e quando; erro mostra a mensagem e a caixa volta a desmarcada', async () => {
  tela([a, b, c, e])
  conferir.mockResolvedValue({ ok: true, conferencia: { por: 'jose.guilherme@manfac.com.br', em: '2026-12-03T13:00:00Z' } })
  await user.click(caixa('1126-011291'))
  expect(conferir).toHaveBeenCalledWith(a.id)
  expect(screen.getByText(/Jose · 03\/12/)).toBeInTheDocument()
  expect(caixa('1126-011291').checked).toBe(true)
  expect(screen.getByText(/conferidas esta semana/)).toHaveTextContent('2 de 4 conferidas esta semana')

  conferir.mockResolvedValue({ error: 'Não deu para gravar.' })
  await user.click(caixa('1126-011294'))
  expect(conferir).toHaveBeenLastCalledWith(e.id)
  expect(screen.getByRole('alert')).toHaveTextContent('Não deu para gravar.')
  expect(caixa('1126-011294').checked).toBe(false)
  expect(screen.getByText(/conferidas esta semana/)).toHaveTextContent('2 de 4 conferidas esta semana')
})

it('outra pessoa conferiu antes (a action devolve a conferência dela): mostra quem chegou antes', async () => {
  tela([a, b])
  conferir.mockResolvedValue({ ok: true, conferencia: { por: 'outra.pessoa@manfac.com.br', em: '2026-12-02T14:00:00Z' } })
  await user.click(caixa('1126-011291'))
  expect(screen.getByText('Outra · 02/12')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('desconferir chama a action e desmarca; erro mantém a caixa marcada', async () => {
  tela([a, b])
  desconferir.mockResolvedValue({ error: 'Sem acesso ao Gestão de Obras.' })
  await user.click(caixa('1126-011292'))
  expect(desconferir).toHaveBeenCalledWith(b.id)
  expect(screen.getByRole('alert')).toHaveTextContent('Sem acesso ao Gestão de Obras.')
  expect(caixa('1126-011292').checked).toBe(true)

  desconferir.mockResolvedValue({ ok: true })
  await user.click(caixa('1126-011292'))
  expect(caixa('1126-011292').checked).toBe(false)
  expect(screen.queryByText('Maria · 01/12')).toBeNull()
  expect(screen.getByText(/conferidas esta semana/)).toHaveTextContent('0 de 2 conferidas esta semana')
})

const CONEXAO = 'Falha de conexão. Recarregue antes de tentar de novo.'

it('conferir que rejeita (rede caiu): alerta de conexão e a caixa volta desmarcada e habilitada', async () => {
  tela([a, b])
  conferir.mockRejectedValue(new Error('Failed to fetch'))
  await user.click(caixa('1126-011291'))
  expect(screen.getByRole('alert')).toHaveTextContent(CONEXAO)
  expect(caixa('1126-011291').checked).toBe(false)
  expect(caixa('1126-011291')).toBeEnabled()
  expect(screen.getByText(/conferidas esta semana/)).toHaveTextContent('1 de 2 conferidas esta semana')
})

it('desconferir que rejeita (rede caiu): alerta de conexão e a caixa volta marcada e habilitada', async () => {
  tela([a, b])
  desconferir.mockRejectedValue(new Error('Failed to fetch'))
  await user.click(caixa('1126-011292'))
  expect(screen.getByRole('alert')).toHaveTextContent(CONEXAO)
  expect(caixa('1126-011292').checked).toBe(true)
  expect(caixa('1126-011292')).toBeEnabled()
  expect(screen.getByText('Maria · 01/12')).toBeInTheDocument()
})

it('observação que rejeita (rede caiu): alerta de conexão e o texto digitado fica', async () => {
  tela([a, b])
  salvarNota.mockRejectedValue(new Error('Failed to fetch'))
  const campo = screen.getByRole('textbox', { name: 'Observação da OS 1126-011291' })
  await user.type(campo, 'aguardando material')
  await user.tab()
  expect(screen.getByRole('alert')).toHaveTextContent(CONEXAO)
  expect(campo).toHaveValue('aguardando material')
  expect(screen.queryByText(/^por /)).toBeNull()
})

it('observação tem maxLength 200, salva ao sair do campo e mostra quem escreveu', async () => {
  tela([a, b], {}, { [b.id]: { texto: 'cliente pediu', por: 'maria.souza@manfac.com.br', em: '2026-11-28T12:00:00Z' } })
  expect(screen.getByRole('textbox', { name: 'Observação da OS 1126-011292' })).toHaveValue('cliente pediu')
  expect(screen.getByText('por Maria · 28/11')).toBeInTheDocument()

  const campo = screen.getByRole('textbox', { name: 'Observação da OS 1126-011291' })
  expect(campo).toHaveAttribute('maxLength', '200')
  salvarNota.mockResolvedValue({ ok: true, nota: { texto: 'aguardando material', por: 'jose.guilherme@manfac.com.br', em: '2026-12-03T13:00:00Z' } })
  await user.type(campo, 'aguardando material')
  expect(salvarNota).not.toHaveBeenCalled()
  await user.tab()
  expect(salvarNota).toHaveBeenCalledTimes(1)
  expect(salvarNota).toHaveBeenCalledWith(a.id, 'aguardando material')
  expect(screen.getByText('por Jose · 03/12')).toBeInTheDocument()

  // sair do campo sem mudar nada não grava de novo
  await user.click(campo)
  await user.tab()
  expect(salvarNota).toHaveBeenCalledTimes(1)
})

it('observação salva no Enter; erro mostra a mensagem e mantém o texto digitado', async () => {
  tela([a, b])
  const campo = screen.getByRole('textbox', { name: 'Observação da OS 1126-011291' })
  salvarNota.mockResolvedValue({ error: 'A observação passa de 200 caracteres.' })
  await user.type(campo, 'texto{Enter}')
  expect(salvarNota).toHaveBeenCalledTimes(1)
  expect(salvarNota).toHaveBeenCalledWith(a.id, 'texto')
  expect(screen.getByRole('alert')).toHaveTextContent('A observação passa de 200 caracteres.')
  expect(campo).toHaveValue('texto')
})

it('clicar na OS abre o painel com "Abrir ficha"', async () => {
  tela([a, b])
  await user.click(screen.getByRole('button', { name: '1126-011291' }))
  expect(screen.getByRole('link', { name: 'Abrir ficha' })).toHaveAttribute('href', `/obras/obra/${a.id}`)
})

it('atalho "Vencidas" conta só as etapas da Programação com prazo vencido; "Sem data" conta as sem início', () => {
  const vencida = osDeTeste({ etapa: 'andamento', inicio_plan: '2026-11-20', duracao: 2 })
  const relatorioAntigo = osDeTeste({ etapa: 'relatorio', inicio_plan: '2026-11-01', duracao: 2 })
  const semData = osDeTeste({ etapa: 'pendFat', inicio_plan: null })
  tela([vencida, relatorioAntigo, semData], {})
  expect(screen.getByRole('button', { name: /^Vencidas/ })).toHaveTextContent('Vencidas (1)')
  expect(screen.getByRole('button', { name: /^Sem data/ })).toHaveTextContent('Sem data (1)')
})

it('filtro da barra vale para o topo, os grupos e as linhas', async () => {
  tela([a, b, c])
  await user.type(screen.getByRole('searchbox'), 'LOJA A')
  expect(screen.getByText(/conferidas esta semana/)).toHaveTextContent('0 de 1 conferidas esta semana')
  expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1)
  expect(lojasDoGrupo(/Em andamento/)).toEqual(['Conferida: OS 1126-011291'])
  expect(window.location.pathname + window.location.search).toBe('/obras/batimento?q=LOJA+A')
})
