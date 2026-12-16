/**
 * `../page.tsx` — a base lê TODAS as obras, em páginas: o PostgREST corta em
 * 1.000 linhas sem erro, e os KPIs (sempre sobre a base inteira) mentiriam.
 */

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/auth/systemAccess', () => ({ hasSystemAccess: jest.fn() }))
jest.mock('@/lib/auth/roles', () => ({ isAdmin: jest.fn() }))
jest.mock('../_visao', () => ({
  __esModule: true,
  default: (props: { obras: { id: string }[]; somas: Record<string, number> | null }) => {
    visaoProps = props
    return null
  },
}))

import { render } from '@testing-library/react'
import { createClient } from '@/lib/supabase/server'
import { hasSystemAccess } from '@/lib/auth/systemAccess'
import { isAdmin } from '@/lib/auth/roles'
import BaseDeObrasPage from '../page'

let visaoProps: { obras: { id: string }[]; somas: Record<string, number> | null } | null = null
const order = jest.fn()
const eq = jest.fn()
const range = jest.fn()
const rpc = jest.fn()
let banco: unknown[] = []
let erroNaPagina: number | null = null

function mockBanco() {
  ;(createClient as jest.Mock).mockResolvedValue({
    auth: { getUser: jest.fn(async () => ({ data: { user: { email: 'a@manfac.com.br' } } })) },
    rpc,
    from: jest.fn(() => {
      const q: Record<string, unknown> = {}
      q.select = jest.fn(() => q)
      q.eq = jest.fn((...a: unknown[]) => {
        eq(...a)
        return q
      })
      q.order = jest.fn((...a: unknown[]) => {
        order(...a)
        return q
      })
      q.range = jest.fn((de: number, ate: number) => {
        range(de, ate)
        if (erroNaPagina !== null && de === erroNaPagina) {
          return Promise.resolve({ data: null, error: { message: 'boom' } })
        }
        return Promise.resolve({ data: banco.slice(de, ate + 1), error: null })
      })
      return q
    }),
  })
}

const linha = (i: number) => ({ id: `o${i}`, os: String(i), etapa: 'andamento' })

beforeEach(() => {
  visaoProps = null
  order.mockClear()
  range.mockClear()
  rpc.mockReset()
  erroNaPagina = null
  ;(hasSystemAccess as jest.Mock).mockResolvedValue(true)
  ;(isAdmin as jest.Mock).mockResolvedValue(false)
  mockBanco()
})

test('até 999 obras: uma consulta só, sem order (igual a antes)', async () => {
  banco = Array.from({ length: 241 }, (_, i) => linha(i))
  render(await BaseDeObrasPage())
  expect(visaoProps!.obras).toHaveLength(241)
  expect(range).toHaveBeenCalledTimes(1)
  expect(eq).toHaveBeenCalledWith('modalidade', 'spot')
  expect(order).not.toHaveBeenCalled()
})

test('mais de 1000 obras: nenhuma é cortada', async () => {
  banco = Array.from({ length: 2345 }, (_, i) => linha(i))
  render(await BaseDeObrasPage())
  expect(visaoProps!.obras).toHaveLength(2345)
  expect(new Set(visaoProps!.obras.map((o) => o.id)).size).toBe(2345)
  expect(order).toHaveBeenCalledWith('id', { ascending: true })
})

test('erro em qualquer página: tela de erro, nunca lista parcial', async () => {
  banco = Array.from({ length: 2345 }, (_, i) => linha(i))
  erroNaPagina = 1000
  const { container } = render(await BaseDeObrasPage())
  expect(visaoProps).toBeNull()
  expect(container.textContent).toContain('Não deu para carregar a base de obras')
})

test('admin vê o botão para sincronizar com o Field', async () => {
  banco = [linha(1)]
  ;(isAdmin as jest.Mock).mockResolvedValue(true)
  const { getByRole } = render(await BaseDeObrasPage())
  expect(getByRole('link', { name: 'Sincronizar com o Field' }).getAttribute('href')).toBe('/obras/sincronizar')
})

test('quem não é admin não vê o botão de sincronizar', async () => {
  banco = [linha(1)]
  const { queryByRole } = render(await BaseDeObrasPage())
  expect(queryByRole('link', { name: 'Sincronizar com o Field' })).toBeNull()
})

test('lê a soma só das OS com nota', async () => {
  banco = [
    { ...linha(1), fat_nfse: '1831', valor: 1000 },
    linha(2),
    { ...linha(3), fat_nfse: ' , ' },
  ]
  rpc.mockResolvedValue({ data: [{ obra_id: 'o1', faturado_centavos: '50000' }], error: null })
  render(await BaseDeObrasPage())
  expect(rpc).toHaveBeenCalledTimes(1)
  expect(rpc).toHaveBeenCalledWith('obras_ciclo_faturado_lote', { p_obras: ['o1'] })
  expect(visaoProps!.somas).toEqual({ o1: 50000 })
})

test('sem OS com nota, não chama o rpc', async () => {
  banco = [linha(1)]
  render(await BaseDeObrasPage())
  expect(rpc).not.toHaveBeenCalled()
  expect(visaoProps!.somas).toEqual({})
})

test('rpc em erro: a tabela segue e o indicador avisa soma indisponível', async () => {
  banco = [{ ...linha(1), fat_nfse: '1831', valor: 1000 }]
  rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
  const { container } = render(await BaseDeObrasPage())
  expect(visaoProps).not.toBeNull()
  expect(visaoProps!.somas).toBeNull()
  expect(container.textContent).toContain('soma indisponível')
  expect(spy).toHaveBeenCalled()
  spy.mockRestore()
})
