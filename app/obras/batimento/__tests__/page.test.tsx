/** Porta da página: sem acesso nada é lido; erro em qualquer leitura = texto fixo, nunca "0 conferidas". */
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/auth/systemAccess', () => ({ hasSystemAccess: jest.fn() }))
jest.mock('../../ciclo/_lib/hoje', () => ({ ...jest.requireActual('../../ciclo/_lib/hoje'), hojeSaoPaulo: () => '2026-12-06' }))
jest.mock('../../programacao/_lib/leitura', () => ({ lerBaseSpot: jest.fn() }))
jest.mock('../_lib/leitura', () => ({ lerMarcacoesBatimento: jest.fn() }))
jest.mock('../_batimento', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    telaProps = props
    return <div>tela do batimento</div>
  },
}))

import { render, screen } from '@testing-library/react'
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { lerBaseSpot } from '../../programacao/_lib/leitura'
import { lerMarcacoesBatimento } from '../_lib/leitura'
import BatimentoPage from '../page'

let telaProps: Record<string, unknown> | null = null
const sessao = { auth: { getUser: jest.fn() } }
const sp = (q: Record<string, string> = {}) => ({ searchParams: Promise.resolve(q) })
const ERRO = 'Não deu para carregar as obras. Recarregue a página em alguns instantes.'

beforeEach(() => {
  jest.clearAllMocks()
  telaProps = null
  ;(createClient as jest.Mock).mockResolvedValue(sessao)
  sessao.auth.getUser.mockResolvedValue({ data: { user: { email: 'a@manfac.com.br' } } })
  ;(hasSystemAccess as jest.Mock).mockResolvedValue(true)
  ;(lerBaseSpot as jest.Mock).mockResolvedValue({ data: { oss: [], pessoas: {} } })
  ;(lerMarcacoesBatimento as jest.Mock).mockResolvedValue({ data: { conferencias: {}, notas: {} } })
})

it('sem sessão ou sem acesso: estado vazio e nada é lido', async () => {
  for (const acesso of [false, null]) {
    ;(hasSystemAccess as jest.Mock).mockResolvedValue(acesso)
    const { unmount } = render(await BatimentoPage(sp()))
    expect(screen.getByText('Esta tela é de quem é responsável pelas obras')).toBeInTheDocument()
    unmount()
  }
  sessao.auth.getUser.mockResolvedValue({ data: { user: null } })
  render(await BatimentoPage(sp()))
  expect(screen.getByText('Esta tela é de quem é responsável pelas obras')).toBeInTheDocument()
  expect(lerBaseSpot).not.toHaveBeenCalled()
  expect(lerMarcacoesBatimento).not.toHaveBeenCalled()
  expect(telaProps).toBeNull()
})

it('com acesso: carteira aberta e marcações da segunda-feira de São Paulo, pela sessão', async () => {
  render(await BatimentoPage(sp({ q: 'penha', atalho: 'vencidas' })))
  expect(hasSystemAccess).toHaveBeenCalledWith(sessao, 'a@manfac.com.br', 'obras')
  expect(lerBaseSpot).toHaveBeenCalledWith(sessao, 'batimento', '2026-12-06')
  expect(lerMarcacoesBatimento).toHaveBeenCalledWith(sessao, '2026-11-30')
  expect(telaProps).toMatchObject({ hoje: '2026-12-06', conferencias: {}, notas: {}, filtrosIniciais: { q: 'penha', atalho: 'vencidas' } })
})

it('erro ao ler as OS ou as marcações: mensagem fixa e nenhuma tela com números', async () => {
  ;(lerBaseSpot as jest.Mock).mockResolvedValue({ error: 'x' })
  const { unmount } = render(await BatimentoPage(sp()))
  expect(screen.getByText(ERRO)).toBeInTheDocument()
  unmount()

  ;(lerBaseSpot as jest.Mock).mockResolvedValue({ data: { oss: [], pessoas: {} } })
  ;(lerMarcacoesBatimento as jest.Mock).mockResolvedValue({ error: 'y' })
  render(await BatimentoPage(sp()))
  expect(screen.getByText(ERRO)).toBeInTheDocument()
  expect(telaProps).toBeNull()
})
