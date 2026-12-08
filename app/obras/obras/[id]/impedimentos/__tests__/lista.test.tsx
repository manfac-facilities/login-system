import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const encerrarMock = jest.fn(async (id: string, data: string) => ({ ok: true, id, data }))
jest.mock('../_actions', () => ({ encerrarImpedimentoAction: (id: string, data: string) => encerrarMock(id, data) }))
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn(), push: jest.fn() }) }))

import ListaImpedimentos from '../_lista'
import type { ImpedimentoRow } from '../../../_lib/leitura'

const imp = (over: Partial<ImpedimentoRow> = {}): ImpedimentoRow =>
  ({
    id: 'i1', obraId: 'o1', categoria: 'impedimento', tipo: 'Área não liberada', responsavel: 'cliente',
    atividadeNumero: null, descricao: 'Loja fechada', pessoaCliente: null, fotoPath: null, travaAtividade: false,
    impactoDias: null, exibirAoCliente: true, abertoEm: '2026-11-04', encerradoEm: null, rdoId: null,
    orientacaoId: null, criadoEm: null, ...over,
  }) as ImpedimentoRow

describe('ListaImpedimentos — encerrar (item 9)', () => {
  beforeEach(() => encerrarMock.mockClear())

  it('no diário de 04/11 aberto em 31/10, encerra na data do diário (não em hoje)', async () => {
    render(<ListaImpedimentos itens={[imp()]} hoje="2026-10-31" dataReferencia="2026-11-04" feriados={new Set()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar em 04/11' }))
    await waitFor(() => expect(encerrarMock).toHaveBeenCalledWith('i1', '2026-11-04'))
  })

  it('sem data de referência, encerra hoje', async () => {
    render(<ListaImpedimentos itens={[imp({ abertoEm: '2026-10-20' })]} hoje="2026-10-31" feriados={new Set()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar hoje' }))
    await waitFor(() => expect(encerrarMock).toHaveBeenCalledWith('i1', '2026-10-31'))
  })

  it('aberto depois da referência: encerra na data de abertura', async () => {
    render(<ListaImpedimentos itens={[imp({ abertoEm: '2026-11-04' })]} hoje="2026-10-31" feriados={new Set()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar em 04/11' }))
    await waitFor(() => expect(encerrarMock).toHaveBeenCalledWith('i1', '2026-11-04'))
  })
})

describe('data da liberação (José, 08/12/2026)', () => {
  beforeEach(() => encerrarMock.mockClear())
  const campo = () => screen.getByLabelText('Liberado em')

  it('encerra com a data escolhida', async () => {
    render(<ListaImpedimentos itens={[imp({ abertoEm: '2026-12-07' })]} hoje="2026-12-09" feriados={new Set()} />)
    fireEvent.change(campo(), { target: { value: '2026-12-08' } })
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar em 08/12' }))
    await waitFor(() => expect(encerrarMock).toHaveBeenCalledWith('i1', '2026-12-08'))
  })

  it('antes da abertura, no futuro ou vazia: botão desligado', () => {
    render(<ListaImpedimentos itens={[imp({ abertoEm: '2026-12-07' })]} hoje="2026-12-09" feriados={new Set()} />)
    for (const value of ['2026-12-06', '2026-12-10', '']) {
      fireEvent.change(campo(), { target: { value } })
      expect(screen.getByRole('button', { name: 'Encerrar' })).toBeDisabled()
    }
  })

  it('avisa que o mesmo dia da abertura não conta dia parado, só no que trava', () => {
    const { unmount } = render(<ListaImpedimentos itens={[imp({ travaAtividade: true, abertoEm: '2026-12-07' })]} hoje="2026-12-07" feriados={new Set()} />)
    expect(screen.getByText(/não conta dia parado/)).toBeInTheDocument()
    unmount()
    render(<ListaImpedimentos itens={[imp({ abertoEm: '2026-12-07' })]} hoje="2026-12-07" feriados={new Set()} />)
    expect(screen.queryByText(/não conta dia parado/)).toBeNull()
  })
})
