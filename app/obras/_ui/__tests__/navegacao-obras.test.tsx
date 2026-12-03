/**
 * Testes da navegação em dois níveis (`_ui/navegacao-obras.tsx` e `navegacao.ts`).
 * Links são achados por nome com regex porque contêm legenda e selo.
 */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

let caminho = '/obras/base'
const push = jest.fn()
jest.mock('next/navigation', () => ({
  usePathname: () => caminho,
  useRouter: () => ({ push }),
}))

import NavegacaoObras from '../navegacao-obras'
import { posicaoDaRota } from '../navegacao'

beforeEach(() => {
  caminho = '/obras/base'
  push.mockReset()
  window.history.replaceState({}, '', '/')
})

describe('posicaoDaRota', () => {
  it.each([
    ['/obras/base', 'spot', 'base', null], ['/obras/obra/abc', 'spot', 'base', null],
    ['/obras/programacao', 'spot', 'programacao', '/obras/programacao'], ['/obras/programacao/equipes', 'spot', 'programacao', '/obras/programacao/equipes'],
    ['/obras/programacao/agenda', 'spot', 'programacao', '/obras/programacao/agenda'], ['/obras/diario', 'spot', 'campo', '/obras/diario'],
    ['/obras/tarefas', 'spot', 'campo', '/obras/tarefas'], ['/obras/ciclo/fila', 'spot', 'ciclo', null], ['/obras/batimento', 'spot', 'batimento', null],
    ['/obras/painel', 'spot', 'painel', null], ['/obras/obras', 'obras', null, null], ['/obras/obras/x/cronograma', 'obras', null, null],
    ['/obras/sincronizar', 'spot', null, null],
  ])('posicaoDaRota(%s)', (p, n1, item, sub) => expect(posicaoDaRota(p)).toEqual({ nivel1: n1, item, subaba: sub }))
})

describe('NavegacaoObras', () => {
  it('marca item e subaba ativos com aria-current="page"', () => {
    caminho = '/obras/programacao/agenda'
    render(<NavegacaoObras />)
    expect(screen.getByRole('link', { name: /Programação/ })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Agenda' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Quadro' })).not.toHaveAttribute('aria-current')
  })

  it('em /obras/obras só o nível 1 aparece', () => {
    caminho = '/obras/obras'
    render(<NavegacaoObras />)
    expect(screen.getByRole('link', { name: 'OBRAS' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('link', { name: /Programação/ })).toBeNull()
  })

  it('"Batimento de obras" traz o selo "em teste"', () => {
    render(<NavegacaoObras />)
    expect(screen.getByRole('link', { name: /Batimento de obras/ })).toHaveTextContent('em teste')
  })

  it('Ciclo do cliente não repete as subabas da tela', () => {
    caminho = '/obras/ciclo/fila'
    render(<NavegacaoObras />)
    expect(screen.getByRole('link', { name: /Ciclo do cliente/ })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('link', { name: 'Fila do Gabriel' })).toBeNull()
  })

  it('as rotas de hoje continuam as mesmas', () => {
    caminho = '/obras/diario'
    render(<NavegacaoObras />)
    const href = (n: RegExp | string) => screen.getByRole('link', { name: n }).getAttribute('href')
    expect(href(/^Base/)).toBe('/obras/base')
    expect(href(/^Campo/)).toBe('/obras/diario')
    expect(href('Diário do dia')).toBe('/obras/diario')
    expect(href('Tarefas')).toBe('/obras/tarefas')
    expect(href(/Ciclo do cliente/)).toBe('/obras/ciclo')
    expect(href(/Painel gerencial/)).toBe('/obras/painel')
    expect(href('OBRAS')).toBe('/obras/obras')
  })

  it('subaba da Programação leva os filtros do link', async () => {
    const user = userEvent.setup()
    window.history.replaceState({}, '', '/obras/programacao?q=penha')
    caminho = '/obras/programacao'
    render(<NavegacaoObras />)
    await user.click(screen.getByRole('link', { name: 'Agenda' }))
    expect(push).toHaveBeenCalledWith('/obras/programacao/agenda?q=penha')
  })

  it('o link de Batimento não carrega os filtros da Programação', () => {
    window.history.replaceState({}, '', '/obras/programacao?q=penha')
    caminho = '/obras/programacao'
    render(<NavegacaoObras />)
    const link = screen.getByRole('link', { name: /Batimento de obras/ })
    expect(link.getAttribute('href')).toBe('/obras/batimento')
  })
})
