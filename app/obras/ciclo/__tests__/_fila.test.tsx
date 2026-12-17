import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Fila, { type LinhaFila } from '../fila/_fila'
import type { OsCiclo } from '../_lib/tipos'
import { conferirValorPelaNotaAction } from '../fila/_actions'

const mockRefresh = jest.fn()
jest.mock('../fila/_actions', () => ({ conferirValorPelaNotaAction: jest.fn() }))
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mockRefresh }) }))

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
    etapa: 'faturado', valorHoje: 624.15,
  }

  beforeEach(() => {
    mockRefresh.mockClear()
    ;(conferirValorPelaNotaAction as jest.Mock).mockReset()
  })

  it('linha normal: mostra "hoje: Faturado" e nenhum aviso', () => {
    render(<Fila linhas={[]} inicial={TODOS} hoje={HOJE} ajustes={[ajuste]} />)
    expect(screen.getByText('hoje: Faturado')).toBeInTheDocument()
    expect(screen.queryByText(/Atenção/)).not.toBeInTheDocument()
  })

  it('OS que voltou para Pendente faturamento: a etapa de hoje e o aviso aparecem', () => {
    render(<Fila linhas={[]} inicial={TODOS} hoje={HOJE} ajustes={[{ ...ajuste, etapa: 'pendFat' }]} />)
    expect(screen.getByText('hoje: Pendente faturamento')).toBeInTheDocument()
    expect(screen.getByText(/Atenção: a OS não está mais em Faturado/)).toBeInTheDocument()
    expect(screen.queryByText(/não é o do ajuste/)).not.toBeInTheDocument()
  })

  it('valor de hoje diferente do ajuste: o aviso mostra o valor de hoje', () => {
    render(<Fila linhas={[]} inicial={TODOS} hoje={HOJE} ajustes={[{ ...ajuste, valorHoje: 397.12 }]} />)
    expect(screen.getByText(/Atenção: o valor de hoje \(R\$\s397,12\) não é o do ajuste/)).toBeInTheDocument()
    expect(screen.queryByText(/não está mais em Faturado/)).not.toBeInTheDocument()
  })

  it('situação de hoje não lida: avisa em vez de calar', () => {
    render(<Fila linhas={[]} inicial={TODOS} hoje={HOJE} ajustes={[{ ...ajuste, etapa: null, valorHoje: null }]} />)
    expect(screen.getByText(/Atenção: não foi possível ler a situação de hoje da OS/)).toBeInTheDocument()
  })

  it('"Conferido" com erro: a mensagem fica na linha e a fila não relê', async () => {
    ;(conferirValorPelaNotaAction as jest.Mock).mockResolvedValue({ ok: false, erro: 'Este ajuste já foi conferido por gabriel@manfac.com.br em 16/12/2026.' })
    render(<Fila linhas={[]} inicial={TODOS} hoje={HOJE} ajustes={[ajuste]} />)
    await userEvent.click(screen.getByRole('button', { name: 'Conferido' }))
    expect(await screen.findByText('Este ajuste já foi conferido por gabriel@manfac.com.br em 16/12/2026.')).toBeInTheDocument()
    expect(mockRefresh).not.toHaveBeenCalled()
  })

  it('"Conferido" que dá certo relê a fila', async () => {
    ;(conferirValorPelaNotaAction as jest.Mock).mockResolvedValue({ ok: true })
    render(<Fila linhas={[]} inicial={TODOS} hoje={HOJE} ajustes={[ajuste]} />)
    await userEvent.click(screen.getByRole('button', { name: 'Conferido' }))
    expect(conferirValorPelaNotaAction).toHaveBeenCalledWith('v1')
    expect(mockRefresh).toHaveBeenCalledTimes(1)
  })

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
