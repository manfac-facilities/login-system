import { render, screen } from '@testing-library/react'

jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }))
jest.mock('../_actions', () => ({ salvarResponsaveisAction: jest.fn() }))

import ResponsaveisForm from '../_responsaveis'

describe('ResponsaveisForm', () => {
  it('valor salvo com maiúscula e espaço abre com o botão desabilitado', () => {
    render(<ResponsaveisForm obraId="o1" inicial={{ engenheiroEmail: '  Eng@X.com ', coordenadorEmail: null, controleOperacionalEmail: null }} />)
    expect(screen.getByRole('button', { name: 'Salvar responsáveis' })).toBeDisabled()
  })
})
