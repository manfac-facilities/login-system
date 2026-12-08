/**
 * Bloco "Validar e enviar" do diário (responsáveis da obra, 02/12/2026): o validador
 * (engenheiro ou admin) valida — com ou sem enviar —; os demais responsáveis só
 * enviam o diário já validado.
 */
import { fireEvent, render, screen } from '@testing-library/react'

jest.mock('../_actions', () => ({
  validarEEnviarAction: jest.fn(async () => ({ ok: true, enviados: 2 })),
  validarDiarioAction: jest.fn(async () => ({ ok: true })),
}))
jest.mock('../../impedimentos/_actions', () => ({ encerrarImpedimentoAction: jest.fn(async () => ({ ok: true })) }))
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }))

import ValidarDiario from '../_validar'
import { validarDiarioAction, validarEEnviarAction } from '../_actions'
import { encerrarImpedimentoAction } from '../../impedimentos/_actions'

const montar = (over: Partial<Parameters<typeof ValidarDiario>[0]> = {}) =>
  render(
    <ValidarDiario
      obraId="o1"
      data="2026-10-29"
      estado="rascunho"
      previaHtml="<p>prévia</p>"
      pendentes={null}
      podeValidar
      podeEnviar
      engenheiroEmail="eng@x"
      {...over}
    />,
  )

beforeEach(() => jest.clearAllMocks())

describe('ValidarDiario', () => {
  it('validador + rascunho: título "Validar e enviar", botões "Validar" e "Validar e enviar"', () => {
    montar()
    expect(screen.getByRole('heading', { name: 'Validar e enviar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Validar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Validar e enviar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver prévia' })).toBeInTheDocument()
  })

  it('"Validar" grava antes o que está na tela e valida sem enviar', async () => {
    const ordem: string[] = []
    const salvarAntes = jest.fn(async () => (ordem.push('salvar'), true))
    ;(validarDiarioAction as jest.Mock).mockImplementationOnce(async () => (ordem.push('validar'), { ok: true }))
    montar({ salvarAntes })
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }))
    await screen.findByText(/Diário validado/)
    expect(ordem).toEqual(['salvar', 'validar'])
    expect(validarDiarioAction).toHaveBeenCalledWith('o1', '2026-10-29', [])
    expect(validarEEnviarAction).not.toHaveBeenCalled()
  })

  it('"Validar" com o salvar falhando não valida', async () => {
    montar({ salvarAntes: async () => false })
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/não foi salvo/)
    expect(validarDiarioAction).not.toHaveBeenCalled()
  })

  it('erro do servidor ao validar aparece na tela', async () => {
    ;(validarDiarioAction as jest.Mock).mockResolvedValueOnce({
      ok: false,
      erro: 'Só o engenheiro da obra ou um administrador valida o diário',
    })
    montar()
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Só o engenheiro da obra ou um administrador valida o diário')
  })

  it('não validador + rascunho: título "Validação", sem botão de validar, aguardando o engenheiro; a prévia continua', () => {
    montar({ podeValidar: false })
    expect(screen.getByRole('heading', { name: 'Validação' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Validar e enviar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Validar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Validar e enviar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enviar' })).not.toBeInTheDocument()
    expect(
      screen.getByText('Aguardando a validação do engenheiro (eng@x). Depois de validado, o botão Enviar aparece aqui.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver prévia' })).toBeInTheDocument()
  })

  it('não validador + rascunho, obra sem engenheiro: aguardando um administrador', () => {
    montar({ podeValidar: false, engenheiroEmail: null })
    expect(screen.getByRole('heading', { name: 'Validação' })).toBeInTheDocument()
    expect(
      screen.getByText(
        'Aguardando a validação de um administrador (a obra não tem engenheiro). Depois de validado, o botão Enviar aparece aqui.',
      ),
    ).toBeInTheDocument()
  })

  it('validado: qualquer responsável vê "Enviar"; não tenta salvar', async () => {
    const salvarAntes = jest.fn(async () => true)
    montar({ estado: 'validado', podeValidar: false, salvarAntes })
    expect(screen.queryByRole('button', { name: 'Validar' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    await screen.findByText(/Diário enviado para 2/)
    expect(validarEEnviarAction).toHaveBeenCalledWith('o1', '2026-10-29', [])
    expect(salvarAntes).not.toHaveBeenCalled()
  })

  it('enviado com destinatário pendente: "Enviar de novo"', () => {
    montar({ estado: 'enviado', pendentes: 2, podeValidar: false })
    expect(screen.getByRole('button', { name: 'Enviar de novo' })).toBeInTheDocument()
    expect(screen.getByText(/2 destinatário\(s\) ainda não receberam/)).toBeInTheDocument()
  })

  const FRASE_RASCUNHO = /Os percentuais e a entrega já incluem o que foi marcado neste diário/
  const FRASE_JA_APLICADO = 'Prévia de como o e-mail sai agora. Os percentuais são os do cronograma no momento do envio.'

  it('prévia em rascunho: avisa que já inclui o que foi marcado no diário', () => {
    montar({ estado: 'rascunho' })
    fireEvent.click(screen.getByRole('button', { name: 'Ver prévia' }))
    expect(screen.getByText(FRASE_RASCUNHO)).toBeInTheDocument()
    expect(screen.queryByText(FRASE_JA_APLICADO)).not.toBeInTheDocument()
  })

  it.each(['validado', 'enviado'] as const)('prévia em %s: texto de como o e-mail sai agora, sem a frase do rascunho', (estado) => {
    montar({ estado })
    fireEvent.click(screen.getByRole('button', { name: 'Ver prévia' }))
    expect(screen.getByText(FRASE_JA_APLICADO)).toBeInTheDocument()
    expect(screen.queryByText(FRASE_RASCUNHO)).not.toBeInTheDocument()
  })

  it('sem poder enviar: nenhum botão de envio', () => {
    montar({ estado: 'validado', podeValidar: false, podeEnviar: false })
    expect(screen.queryByRole('button', { name: 'Enviar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enviar de novo' })).not.toBeInTheDocument()
  })
})

describe('impedimento aberto: responder antes de validar (José, 08/12/2026)', () => {
  const impedimentosAbertos = [{ id: 'i1', descricao: 'Área não liberada', responsavel: 'Cliente', abertoEm: '2026-10-28', trava: true }]

  it('sem resposta não salva nem valida; "Ainda permanece" libera', async () => {
    const salvarAntes = jest.fn(async () => true)
    montar({ impedimentosAbertos, salvarAntes })
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/ainda permanece ou já foi liberado/)
    expect(salvarAntes).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ainda permanece' }))
    expect(screen.queryByRole('button', { name: /^Encerrar/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Validar' }))
    await screen.findByText(/Diário validado/)
    expect(validarDiarioAction).toHaveBeenCalledWith('o1', '2026-10-29', ['i1'])
  })

  it('já liberado: encerra com a data do diário ou outra escolhida', async () => {
    montar({ impedimentosAbertos, hoje: '2026-10-30' })
    expect(screen.getByRole('button', { name: 'Encerrar em 29/10' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Liberado em'), { target: { value: '2026-10-30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar hoje' }))
    expect(encerrarImpedimentoAction).toHaveBeenCalledWith('i1', '2026-10-30')
    await screen.findByRole('button', { name: 'Encerrar hoje' })
  })

  it('quem não valida e diário já validado não veem a pergunta', () => {
    montar({ impedimentosAbertos, podeValidar: false }).unmount()
    montar({ impedimentosAbertos, estado: 'validado' })
    expect(screen.queryByText(/Antes de validar/)).not.toBeInTheDocument()
  })
})
