import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const abrirProvaAction = jest.fn()
jest.mock('@/app/obras/ciclo/_actions-prova', () => ({ abrirProvaAction: (...a: unknown[]) => abrirProvaAction(...a) }))

import LinkProva from '../_prova'

describe('LinkProva', () => {
  it('abre a aba no clique sem opener e depois leva para a URL assinada', async () => {
    const aba = { opener: {} as unknown, location: { href: '' }, close: jest.fn() }
    const open = jest.spyOn(window, 'open').mockReturnValue(aba as unknown as Window)
    abrirProvaAction.mockResolvedValue({ url: 'https://exemplo.invalid/assinada' })

    render(<LinkProva provaId="p1" nome="prova.pdf" />)
    fireEvent.click(screen.getByRole('button', { name: 'prova' }))

    expect(open).toHaveBeenCalledWith('', '_blank')
    expect(aba.opener).toBeNull()
    await waitFor(() => expect(aba.location.href).toBe('https://exemplo.invalid/assinada'))
    expect(abrirProvaAction).toHaveBeenCalledWith('p1')
    open.mockRestore()
  })
})
