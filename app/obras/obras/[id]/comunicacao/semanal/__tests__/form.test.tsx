/**
 * Formulário do semanal: sem IA o botão some; a sugestão só preenche o campo
 * (não salva) e validar fica bloqueado até salvar. Responsável prepara o
 * rascunho e envia o validado; só quem valida (engenheiro/admin) vê "Validar".
 */
const salvarMock = jest.fn()
const sugerirMock = jest.fn()
const validarMock = jest.fn()
const validarEEnviarMock = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }))
jest.mock('../_actions', () => ({
  salvarObservacoesSemanalAction: (...a: unknown[]) => salvarMock(...a),
  sugerirObservacoesIaAction: (...a: unknown[]) => sugerirMock(...a),
  validarSemanalAction: (...a: unknown[]) => validarMock(...a),
  validarEEnviarSemanalAction: (...a: unknown[]) => validarEEnviarMock(...a),
}))
jest.mock('../../_actions', () => ({}))

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import FormSemanal from '../_form'

const props = {
  obraId: 'o1',
  segunda: '2026-10-26',
  estado: 'rascunho' as const,
  observacoes: 'Salvo.',
  podeEditar: true,
  podeValidar: true,
  temClienteSemanal: true,
}

beforeEach(() => jest.clearAllMocks())

describe('FormSemanal', () => {
  it('sem IA configurada: botão não aparece', () => {
    render(<FormSemanal {...props} ia={false} />)
    expect(screen.queryByRole('button', { name: 'Sugerir com IA' })).toBeNull()
  })

  it('IA preenche o campo sem salvar; validar bloqueado até salvar', async () => {
    sugerirMock.mockResolvedValue({ ok: true, texto: 'Texto da IA.' })
    render(<FormSemanal {...props} ia />)
    expect(screen.getByRole('button', { name: 'Validar e enviar' })).toBeEnabled()
    jest.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Sugerir com IA' }))
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('Texto da IA.'))
    expect(salvarMock).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Validar e enviar' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Validar' })).toBeDisabled()
  })

  it('responsável que não valida, em rascunho: salva e sugere, sem Validar', () => {
    render(<FormSemanal {...props} podeValidar={false} ia />)
    expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sugerir com IA' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Validar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Validar e enviar' })).toBeNull()
    expect(screen.getByText(/O engenheiro valida/)).toBeInTheDocument()
  })

  it('quem valida, em rascunho: Validar (sem enviar) e Validar e enviar', async () => {
    validarMock.mockResolvedValue({ ok: true })
    render(<FormSemanal {...props} ia />)
    expect(screen.getByRole('button', { name: 'Validar e enviar' })).toBeInTheDocument()
    jest.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }))
    await waitFor(() => expect(validarMock).toHaveBeenCalledWith('o1', '2026-10-26'))
    expect(validarEEnviarMock).not.toHaveBeenCalled()
  })

  it('validado + podeEditar (sem validar): campo só leitura, sem salvar nem IA, botão Enviar', async () => {
    validarEEnviarMock.mockResolvedValue({ ok: true, enviados: 2 })
    render(<FormSemanal {...props} estado="validado" podeValidar={false} ia />)
    expect(screen.getByRole('textbox')).toHaveAttribute('readonly')
    expect(screen.queryByRole('button', { name: 'Salvar rascunho' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Sugerir com IA' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Validar' })).toBeNull()
    jest.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(validarEEnviarMock).toHaveBeenCalledWith('o1', '2026-10-26'))
  })

  it('quem não é responsável não vê ações', () => {
    render(<FormSemanal {...props} podeEditar={false} podeValidar={false} ia />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})
