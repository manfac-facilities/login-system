import { vezDaOS, naoFaturadoCentavos, estaPulada, atualizaPor } from '../_lib/vez'
import type { OsCiclo } from '../_lib/tipos'

const base: OsCiclo = {
  id: '1', os: '100', loja: 'L1', cliente: 'DPSP', etapa: 'aprovarOS', valor: 1000,
  aprovacao: null, desdeEtapa: '2026-11-01', analistaCliente: null, fatPedido: null, fatNfse: null, faturadoCentavos: 0,
}

describe('vezDaOS', () => {
  it('aprovarOS sem aprovação é do Gabriel', () => {
    expect(vezDaOS(base)).toEqual({ vez: 'gabriel', destrava: 'aprovação do cliente', atrasada: false })
  })
  it('aprovarOS aprovada é do COP e atrasada', () => {
    expect(vezDaOS({ ...base, aprovacao: '2026-11-10' })).toEqual({ vez: 'cop', destrava: 'fechar OS', atrasada: true })
  })
  it('demais etapas', () => {
    expect(vezDaOS({ ...base, etapa: 'fecharOS' })).toEqual({ vez: 'cop', destrava: 'fechar a OS no sistema do cliente', atrasada: false })
    expect(vezDaOS({ ...base, etapa: 'pendFat' })).toEqual({ vez: 'gabriel', destrava: 'liberação de faturamento', atrasada: false })
    expect(vezDaOS({ ...base, etapa: 'relatorio' })).toEqual({ vez: 'cop', destrava: 'relatório de entrega', atrasada: false })
  })
})

describe('naoFaturadoCentavos', () => {
  it('pendFat com faturamento parcial desconta o já faturado', () => {
    const o = { ...base, etapa: 'pendFat' as const, valor: 1000.5, faturadoCentavos: 30000 }
    expect(naoFaturadoCentavos(o)).toBe(70050)
    expect(naoFaturadoCentavos({ ...o, faturadoCentavos: 999999 })).toBe(0)
  })
  it('fora de pendFat é o valor cheio; nulo é 0', () => {
    expect(naoFaturadoCentavos(base)).toBe(100000)
    expect(naoFaturadoCentavos({ ...base, valor: null })).toBe(0)
  })
})

describe('naoFaturado desconta em qualquer etapa', () => {
  it('fecharOS de R$ 500 com R$ 300 de nota fica com R$ 200; nota maior que o valor fica 0', () => {
    const o = { ...base, etapa: 'fecharOS' as const, valor: 500, faturadoCentavos: 30000 }
    expect(naoFaturadoCentavos(o)).toBe(20000)
    expect(naoFaturadoCentavos({ ...o, faturadoCentavos: 60000 })).toBe(0)
  })
})

describe('aprovada pela nota é vez do COP', () => {
  it('aprovarOS sem aprovação e com nota: COP fecha a OS, sem atraso', () => {
    expect(vezDaOS({ ...base, faturadoCentavos: 100000 })).toEqual({
      vez: 'cop',
      destrava: 'fechar a OS (aprovada pela nota)',
      atrasada: false,
    })
  })
  it('com aprovação continua "fechar OS"', () => {
    expect(vezDaOS({ ...base, aprovacao: '2026-11-10', faturadoCentavos: 100000 })).toEqual({
      vez: 'cop',
      destrava: 'fechar OS',
      atrasada: true,
    })
  })
})

describe('estaPulada', () => {
  it('pulada: faturado > 0 em fecharOS', () => {
    expect(estaPulada({ ...base, etapa: 'fecharOS', faturadoCentavos: 500 })).toBe(true)
    expect(estaPulada({ ...base, etapa: 'pendFat', faturadoCentavos: 500 })).toBe(false)
    expect(estaPulada(base)).toBe(false)
  })
})

describe('atualizaPor', () => {
  it('aprovarOS sem aprovação: DPSP, D1000 e outros', () => {
    expect(atualizaPor(base)).toBe('Relatório do desk')
    expect(atualizaPor({ ...base, cliente: 'D1000' })).toBe('E-mail da analista')
    expect(atualizaPor({ ...base, cliente: 'Outro' })).toBe('Manual')
  })
  it('aprovarOS já aprovada ou fecharOS: DPSP e demais', () => {
    expect(atualizaPor({ ...base, aprovacao: '2026-11-02' })).toBe('COP ou relatório do desk')
    expect(atualizaPor({ ...base, etapa: 'fecharOS', cliente: 'D1000' })).toBe('COP')
  })
  it('pendFat e relatorio', () => {
    expect(atualizaPor({ ...base, etapa: 'pendFat' })).toBe('Nota do Financeiro')
    expect(atualizaPor({ ...base, etapa: 'relatorio' })).toBe('COP')
  })
})
