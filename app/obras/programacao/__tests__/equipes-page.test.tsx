/** Porta da página: sem acesso o service role nem é criado; com acesso ele lê só equipes e Field, depois da porta. */
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/auth/systemAccess', () => ({ hasSystemAccess: jest.fn() }))
jest.mock('@/lib/supabase/admin', () => ({ createAdminClient: jest.fn() }))
jest.mock('../_lib/leitura', () => ({ lerBaseSpot: jest.fn(), lerEquipesCadastro: jest.fn(), lerAtividadesField: jest.fn() }))
jest.mock('../equipes/_equipes', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    telaProps = props
    return <div>tela de equipes</div>
  },
}))

import { render, screen } from '@testing-library/react'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { lerAtividadesField, lerBaseSpot, lerEquipesCadastro } from '../_lib/leitura'
import EquipesPage from '../equipes/page'

let telaProps: Record<string, unknown> | null = null
const sessao = { auth: { getUser: jest.fn() } }
const admin = { marca: 'admin' }
const sp = { searchParams: Promise.resolve({}) }

beforeEach(() => {
  jest.clearAllMocks()
  telaProps = null
  ;(createClient as jest.Mock).mockResolvedValue(sessao)
  sessao.auth.getUser.mockResolvedValue({ data: { user: { email: 'a@manfac.com.br' } } })
  ;(createAdminClient as jest.Mock).mockReturnValue(admin)
  ;(lerBaseSpot as jest.Mock).mockResolvedValue({ data: { oss: [], pessoas: {} } })
  ;(lerEquipesCadastro as jest.Mock).mockResolvedValue({ ativas: ['MANFAC - 3'], inativas: ['MANFAC - 21'] })
  ;(lerAtividadesField as jest.Mock).mockResolvedValue([])
})

it('sem acesso: estado vazio e o service role nem é criado nem lido', async () => {
  ;(hasSystemAccess as jest.Mock).mockResolvedValue(false)
  render(await EquipesPage(sp))
  expect(screen.getByText('Esta tela é de quem é responsável pelas obras')).toBeInTheDocument()
  expect(createAdminClient).not.toHaveBeenCalled()
  expect(lerEquipesCadastro).not.toHaveBeenCalled()
  expect(lerAtividadesField).not.toHaveBeenCalled()
})

it('com acesso: cria o service role uma vez e lê equipes e Field com ele; a base vem da sessão', async () => {
  ;(hasSystemAccess as jest.Mock).mockResolvedValue(true)
  render(await EquipesPage(sp))
  expect(hasSystemAccess).toHaveBeenCalledWith(sessao, 'a@manfac.com.br', 'obras')
  expect(createAdminClient).toHaveBeenCalledTimes(1)
  expect(lerEquipesCadastro).toHaveBeenCalledWith(admin)
  expect((lerAtividadesField as jest.Mock).mock.calls[0].slice(0, 2)).toEqual([admin, sessao])
  expect((lerBaseSpot as jest.Mock).mock.calls[0][0]).toBe(sessao)
  expect(telaProps).toMatchObject({ ativas: ['MANFAC - 3'], inativas: ['MANFAC - 21'], atividades: [] })
})

it('leitura do Field e de equipes nulas: a tela abre com atividades null e inativas vazias', async () => {
  ;(hasSystemAccess as jest.Mock).mockResolvedValue(true)
  ;(lerEquipesCadastro as jest.Mock).mockResolvedValue(null)
  ;(lerAtividadesField as jest.Mock).mockResolvedValue(null)
  render(await EquipesPage(sp))
  expect(telaProps).toMatchObject({ ativas: [], inativas: [], atividades: null })
})

it('erro ao ler a base: mensagem fixa e nenhuma tela com números', async () => {
  ;(hasSystemAccess as jest.Mock).mockResolvedValue(true)
  ;(lerBaseSpot as jest.Mock).mockResolvedValue({ error: 'x' })
  render(await EquipesPage(sp))
  expect(screen.getByText('Não deu para carregar as obras. Recarregue a página em alguns instantes.')).toBeInTheDocument()
  expect(telaProps).toBeNull()
})
