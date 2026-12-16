import { render, screen, within } from '@testing-library/react'
import Fila, { type LinhaFila } from '../fila/_fila'
import type { OsCiclo } from '../_lib/tipos'

jest.mock('../fila/_actions', () => ({ conferirValorPelaNotaAction: jest.fn() }))
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }))

const HOJE = '2026-12-02'
const TODOS = { cliente: 'todos', vez: 'todas', etapa: 'todas', espera: 'todas' } as const

function os(over: Partial<OsCiclo>): OsCiclo {
  return {
    id: over.os ?? 'x',
    os: 'OS-1',
    loja: 'Loja 1',
    cliente: 'DPSP',
    etapa: 'aprovarOS',
    valor: 1000,
    aprovacao: null,
    desdeEtapa: '2026-11-30',
    analistaCliente: null,
    fatPedido: null,
    fatNfse: null,
    faturadoCentavos: 0,
    ...over,
  }
}

const linha = (o: OsCiclo, contato: LinhaFila['contato'] = null): LinhaFila => ({ os: o, contato, ultimaCobranca: null })
const linhaDaOS = (n: string) => screen.getByText(n).closest('tr') as HTMLElement

describe('Fila do Gabriel', () => {
  it('linha da vez do Gabriel sem contato mostra "sem contato cadastrado", não o texto do COP', () => {
    render(<Fila linhas={[linha(os({ os: 'OS-GAB', etapa: 'pendFat' }))]} inicial={TODOS} hoje={HOJE} />)
    const tr = linhaDaOS('OS-GAB')
    expect(within(tr).getByText('sem contato cadastrado')).toBeInTheDocument()
    expect(within(tr).queryByText('COP fecha no sistema do cliente')).not.toBeInTheDocument()
  })

  it('linha da vez do COP sem contato mostra o texto do COP', () => {
    render(<Fila linhas={[linha(os({ os: 'OS-COP', etapa: 'fecharOS' }))]} inicial={TODOS} hoje={HOJE} />)
    const tr = linhaDaOS('OS-COP')
    expect(within(tr).getByText('COP fecha no sistema do cliente')).toBeInTheDocument()
    expect(within(tr).queryByText('sem contato cadastrado')).not.toBeInTheDocument()
  })

  it('linha com contato mostra o nome do contato', () => {
    render(<Fila linhas={[linha(os({ os: 'OS-CTT' }), { nome: 'Ana', semEmail: false })]} inicial={TODOS} hoje={HOJE} />)
    const tr = linhaDaOS('OS-CTT')
    expect(within(tr).getByText('Ana')).toBeInTheDocument()
    expect(within(tr).queryByText('sem contato cadastrado')).not.toBeInTheDocument()
  })

  it('OS pulada mostra o alerta "nota emitida, OS fora de pendente faturamento"; as outras não', () => {
    render(
      <Fila
        linhas={[
          linha(os({ os: 'OS-PULADA', etapa: 'fecharOS', faturadoCentavos: 10000 })),
          linha(os({ os: 'OS-NORMAL', etapa: 'pendFat', faturadoCentavos: 10000 })),
        ]}
        inicial={TODOS}
        hoje={HOJE}
      />,
    )
    expect(within(linhaDaOS('OS-PULADA')).getByText('nota emitida, OS fora de pendente faturamento')).toBeInTheDocument()
    expect(within(linhaDaOS('OS-NORMAL')).queryByText(/nota emitida/)).not.toBeInTheDocument()
  })
})

describe('seção de ajustes', () => {
  const ajuste = {
    id: 'v1', obraId: 'o1', os: 'OS-AJ', loja: 'Loja AJ',
    valorAntes: 397.12, valorDepois: 624.15, nfse: '0000001925', ajustadoEm: '2026-12-16T12:00:00Z',
  }

  it('mostra título, a linha com a NF sem zeros e o botão Conferido', () => {
    render(<Fila linhas={[]} inicial={TODOS} hoje={HOJE} ajustes={[ajuste]} />)
    expect(screen.getByText('Valor ajustado pela nota — conferir')).toBeInTheDocument()
    expect(screen.getByText(/R\$\s397,12 → R\$\s624,15 pela NF 1925/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Conferido' })).toBeInTheDocument()
  })

  it('leitura com erro mostra o aviso, sem derrubar a fila', () => {
    render(<Fila linhas={[]} inicial={TODOS} hoje={HOJE} ajustes={{ erro: 'x' }} />)
    expect(screen.getByText('Não foi possível ler os ajustes de valor.')).toBeInTheDocument()
    expect(screen.getByText('Fila do Gabriel')).toBeInTheDocument()
  })

  it('lista vazia: a seção não aparece', () => {
    render(<Fila linhas={[]} inicial={TODOS} hoje={HOJE} ajustes={[]} />)
    expect(screen.queryByText('Valor ajustado pela nota — conferir')).not.toBeInTheDocument()
  })
})
