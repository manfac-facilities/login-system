import { render, screen } from '@testing-library/react'
import PainelCicloView from '../_painel'
import { montarPainelCiclo } from '../_lib/painel'
import type { OsCiclo } from '../_lib/tipos'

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

  it('OS pulada aparece com o alerta "nota emitida, OS fora de pendente faturamento"', () => {
    const pulada = os({ etapa: 'fecharOS', os: 'OS-PULADA', faturadoCentavos: 10000 })
    render(<PainelCicloView painel={montarPainelCiclo([pulada], CONF, HOJE)} />)
    expect(screen.getByText(/nota emitida, OS fora de pendente faturamento/)).toBeInTheDocument()
    expect(screen.getByText(/OS-PULADA/)).toBeInTheDocument()
  })

  it('conferência vencida aparece com aviso', () => {
    render(<PainelCicloView painel={montarPainelCiclo(OSS, CONF, '2026-12-20')} />)
    expect(screen.getAllByText(/vencida/i).length).toBeGreaterThan(0)
  })
})
