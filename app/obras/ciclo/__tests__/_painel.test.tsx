import { render, screen } from '@testing-library/react'
import PainelCicloView from '../_painel'
import { montarPainelCiclo } from '../_lib/painel'
import type { OsCiclo, OsComNota } from '../_lib/tipos'

const HOJE = '2026-12-02'

function os(over: Partial<OsCiclo>): OsCiclo {
  return {
    id: Math.random().toString(36).slice(2),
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

const OSS: OsCiclo[] = [
  os({ etapa: 'aprovarOS', valor: 1000 }), // gabriel
  os({ etapa: 'pendFat', valor: 2000, desdeEtapa: '2026-10-01', cliente: 'D1000' }), // gabriel, mais de 30
  os({ etapa: 'fecharOS', valor: 500 }), // cop
]
const CONF = [
  { cliente: 'DPSP' as const, criadoEm: '2026-12-01T10:00:00Z', diasAviso: 10 },
  { cliente: 'D1000' as const, criadoEm: '2026-11-01T10:00:00Z', diasAviso: 30 },
]

describe('PainelCicloView', () => {
  it('mostra o total, a divisão Gabriel/COP e as faixas', () => {
    render(<PainelCicloView painel={montarPainelCiclo(OSS, CONF, HOJE)} />)
    expect(screen.getByText(/R\$\s*3\.500,00/)).toBeInTheDocument()
    expect(screen.getByText('Com o Gabriel')).toBeInTheDocument()
    expect(screen.getByText('Com a COP')).toBeInTheDocument()
    expect(screen.getByText(/R\$\s*3\.000,00/)).toBeInTheDocument()
    expect(screen.getByText('mais de 30 dias')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Com o Gabriel/ })).toHaveAttribute('href', '/obras/ciclo/fila?vez=gabriel')
  })

  it('erro de leitura mostra a mensagem e nenhum número', () => {
    render(<PainelCicloView erro="Falha ao ler as OS do ciclo: boom" />)
    expect(screen.getByText(/Falha ao ler as OS do ciclo: boom/)).toBeInTheDocument()
    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument()
  })

  it('mostra os quadros: já faturadas esperando a etapa, em parte, canceladas e a que não virou Faturado', () => {
    const fora = (over: Partial<OsComNota>): OsComNota => ({
      id: 'f', os: null, loja: null, cliente: 'DPSP', etapa: 'andamento', valor: 1000, aprovacao: null,
      fatNfse: '1900', faturadoCentavos: 100000, ...over,
    })
    const doCiclo = [
      os({ id: 'fech', os: 'OS-FECHAR', etapa: 'fecharOS', fatNfse: '0000001831', faturadoCentavos: 100000 }),
      // como a 1226-005600: OS de R$ 397,12 com nota de R$ 624,15
      os({ id: 'apr', os: 'OS-APR', etapa: 'aprovarOS', valor: 397.12, fatNfse: '1925', faturadoCentavos: 62415 }),
      os({ id: 'parte', os: 'OS-PARTE', etapa: 'fecharOS', fatNfse: '1833', faturadoCentavos: 88700 }),
      os({ id: 'nv', os: 'OS-NAOVIROU', etapa: 'pendFat', fatNfse: '1834', faturadoCentavos: 100000 }),
    ]
    const foraDoCiclo = [
      fora({ id: 'exec', os: 'OS-EXEC', etapa: 'andamento' }),
      fora({ id: 'canc', os: 'OS-CANC', etapa: 'cancelado', fatNfse: '1710' }),
    ]
    render(<PainelCicloView painel={montarPainelCiclo(doCiclo, CONF, HOJE, foraDoCiclo)} />)

    expect(screen.getByText('Já faturadas, esperando a etapa')).toBeInTheDocument()
    expect(screen.getByText(/3 OS · R\$\s*2\.397,12/)).toBeInTheDocument()
    expect(screen.getByText(/1 OS · R\$\s*397,12/)).toBeInTheDocument()
    expect(screen.getByText('nota maior: R$ 624,15')).toBeInTheDocument()
    expect(screen.getByText('executar')).toBeInTheDocument()
    expect(screen.getByText('fechar a OS (aprovadas pela nota, data a confirmar)')).toBeInTheDocument()
    expect(screen.getByText('fechar OS')).toBeInTheDocument()
    expect(screen.getByText('Faturada · NF 1831')).toBeInTheDocument()

    expect(screen.getByText('Faturadas em parte')).toBeInTheDocument()
    expect(screen.getByText('você decide a diferença')).toBeInTheDocument()
    expect(screen.getByText('Faturada em parte · falta R$ 113,00')).toBeInTheDocument()

    expect(screen.getByText('Canceladas com nota')).toBeInTheDocument()
    expect(screen.getByText('alguém precisa decidir')).toBeInTheDocument()
    expect(screen.getByText('Cancelada com nota · NF 1710')).toBeInTheDocument()

    expect(screen.getByText('nota cobre o valor, mas a OS não virou Faturado')).toBeInTheDocument()

    for (const [id, n] of [['fech', 'OS-FECHAR'], ['apr', 'OS-APR'], ['parte', 'OS-PARTE'], ['nv', 'OS-NAOVIROU'], ['exec', 'OS-EXEC'], ['canc', 'OS-CANC']]) {
      expect(screen.getByRole('link', { name: n })).toHaveAttribute('href', `/obras/obra/${id}`)
    }
    expect(screen.queryByText('Para olhar')).not.toBeInTheDocument()
  })

  it('sem OS com nota, nenhum dos quadros aparece', () => {
    render(<PainelCicloView painel={montarPainelCiclo(OSS, CONF, HOJE)} />)
    for (const t of ['Já faturadas, esperando a etapa', 'Faturadas em parte', 'Canceladas com nota']) {
      expect(screen.queryByText(t)).not.toBeInTheDocument()
    }
    expect(screen.queryByText('nota cobre o valor, mas a OS não virou Faturado')).not.toBeInTheDocument()
  })

  it('conferência vencida aparece com aviso', () => {
    render(<PainelCicloView painel={montarPainelCiclo(OSS, CONF, '2026-12-20')} />)
    expect(screen.getAllByText(/vencida/i).length).toBeGreaterThan(0)
  })
})
