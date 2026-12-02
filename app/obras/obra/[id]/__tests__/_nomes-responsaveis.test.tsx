import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BlocoCronograma from '../_bloco-cronograma'

jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn(), push: jest.fn() }) }))

const pessoas = { LUANA: { nome: 'Luana Silva', iniciais: 'LS' } }

function montar(valorResp: string, comMapa = true) {
  return render(
    <BlocoCronograma
      obraId="o1"
      versao="v1"
      valores={{ resp: valorResp, equipe: 'MANFAC-7', prioridade: 'Normal', inicio: '2026-08-24', duracao: '20' }}
      responsaveis={['LUANA']}
      pessoas={comMapa ? pessoas : undefined}
      equipes={['MANFAC-7']}
      motivos={['Clima']}
      rodape={null}
      salvar={jest.fn()}
    />
  )
}

test('Cronograma em leitura mostra nome e iniciais', () => {
  montar('LUANA')
  expect(screen.getByText('Luana Silva')).toBeInTheDocument()
  expect(screen.getByText('LS')).toBeInTheDocument()
})

test('Cronograma em leitura sem cadastro mostra a chave', () => {
  montar('LUANA', false)
  expect(screen.getByText('LUANA')).toBeInTheDocument()
})

test('select de edição: rótulo é o nome, value é a chave', async () => {
  const u = userEvent.setup()
  montar('LUANA')
  await u.click(screen.getByRole('button', { name: 'Editar Cronograma' }))
  const opcao = screen.getByRole('option', { name: 'Luana Silva' }) as HTMLOptionElement
  expect(opcao.value).toBe('LUANA')
})
