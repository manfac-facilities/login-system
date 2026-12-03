/** Porta da página do Quadro: sem sessão ou sem acesso, estado vazio e nada é lido. */
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/auth/systemAccess', () => ({ hasSystemAccess: jest.fn() }))
jest.mock('../_lib/leitura', () => ({ lerBaseSpot: jest.fn() }))
jest.mock('../_quadro', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    telaProps = props
    return <div>tela do quadro</div>
  },
}))

import { render, screen } from '@testing-library/react'
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { lerBaseSpot } from '../_lib/leitura'
import QuadroPage from '../page'

let telaProps: Record<string, unknown> | null = null
const sessao = { auth: { getUser: jest.fn() } }
const sp = { searchParams: Promise.resolve({}) }

beforeEach(() => {
  jest.clearAllMocks()
  telaProps = null
  ;(createClient as jest.Mock).mockResolvedValue(sessao)
  sessao.auth.getUser.mockResolvedValue({ data: { user: { email: 'a@manfac.com.br' } } })
  ;(lerBaseSpot as jest.Mock).mockResolvedValue({ data: { oss: [], pessoas: {} } })
})

it('sem sessão ou sem acesso: estado vazio e nada é lido', async () => {
  for (const acesso of [false, null]) {
    ;(hasSystemAccess as jest.Mock).mockResolvedValue(acesso)
    const { unmount } = render(await QuadroPage(sp))
    expect(screen.getByText('Esta tela é de quem é responsável pelas obras')).toBeInTheDocument()
    unmount()
  }
  sessao.auth.getUser.mockResolvedValue({ data: { user: null } })
  render(await QuadroPage(sp))
  expect(screen.getByText('Esta tela é de quem é responsável pelas obras')).toBeInTheDocument()
  expect(lerBaseSpot).not.toHaveBeenCalled()
  expect(telaProps).toBeNull()
})

it('com acesso: confere o slug obras e lê a base pela sessão', async () => {
  ;(hasSystemAccess as jest.Mock).mockResolvedValue(true)
  render(await QuadroPage(sp))
  expect(hasSystemAccess).toHaveBeenCalledWith(sessao, 'a@manfac.com.br', 'obras')
  expect((lerBaseSpot as jest.Mock).mock.calls[0].slice(0, 2)).toEqual([sessao, 'programacao'])
  expect(screen.getByText('tela do quadro')).toBeInTheDocument()
})
