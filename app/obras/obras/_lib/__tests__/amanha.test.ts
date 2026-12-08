import { ehSugestao, execAposDiario, programacaoDeAmanha, type ContextoAmanha } from '../amanha'

// Macaé 3, 07 e 08/12/2026 (reduzido): 1ª sondagem no dia 07, 2ª e limpeza final no dia 08, relatório de 3 dias no dia 09.
const a = (numero: number, etapa: string, descricao: string, pred1: number | null, pred2: number | null, duracao: number, inicioFixo: string) =>
  ({ numero, etapa, descricao, pred1, pred2, duracao, inicioFixo, bloqueiaPorTrava: false, pesoValor: 0 })
const ctx = (over: Partial<ContextoAmanha> = {}): ContextoAmanha => ({
  plano: [
    a(1, '1ª sondagem', 'Isolamento', null, null, 1, '2026-12-07'), a(2, '1ª sondagem', 'Ponto 1', 1, null, 1, '2026-12-07'),
    a(3, '2ª sondagem', 'Ponto 4', null, null, 1, '2026-12-08'), a(4, 'Conclusão', 'Limpeza final', 3, 2, 1, '2026-12-08'),
    a(5, 'Projeto', 'Relatório', 4, null, 3, '2026-12-09'),
  ],
  exec: [], dataBase: '2026-12-07', feriados: [], atividadeTrava: null, travadasPeloCliente: [1], sugestaoAnterior: 'antiga', ...over,
})
const av = (numero: number, para = 0) => ({ numero, de: 0, para, concluida: para === 1 })

describe('programacaoDeAmanha', () => {
  it('o que não foi feito é retomado, o previsto continua e o que depende passa para outro dia', () => {
    expect(programacaoDeAmanha(ctx(), '2026-12-07', [av(1), av(2)])).toBe(
      [
        'Retomar o que não foi feito hoje, se o cliente liberar:', '1ª sondagem: Isolamento, Ponto 1',
        'Já previstas para 08/12:', '2ª sondagem: Ponto 4',
        'Passam para 09/12:', 'Conclusão: Limpeza final',
      ].join('\n'),
    )
  })

  it('tudo feito no dia: só as previstas', () => {
    expect(programacaoDeAmanha(ctx(), '2026-12-07', [av(1, 1), av(2, 1)])).toBe(
      'Já previstas para 08/12:\n2ª sondagem: Ponto 4\nConclusão: Limpeza final',
    )
  })

  it('atividade que andou e não terminou entra em "Continuar"; a parada sem impedimento do cliente, em "Retomar" sem o "se"', () => {
    const t = programacaoDeAmanha(ctx({ travadasPeloCliente: [] }), '2026-12-07', [av(1, 0.5), av(2)])
    expect(t).toContain('Continuar:\n1ª sondagem: Isolamento')
    expect(programacaoDeAmanha(ctx({ travadasPeloCliente: [] }), '2026-12-07', [av(1), av(2)])).toContain('Retomar o que não foi feito hoje:\n')
  })

  it('"se o cliente liberar" só cobre o que depende do cliente', () => {
    const plano = [...ctx().plano, a(8, 'Forro', 'Placas', null, null, 1, '2026-12-07'), a(9, 'Forro', 'Pintura', null, null, 1, '2026-12-07')]
    const t = programacaoDeAmanha(ctx({ plano }), '2026-12-07', [av(1), av(2), { ...av(8), causa: 'material' }, { ...av(9), causa: 'cliente' }])!
    expect(t).toContain('Retomar o que não foi feito hoje, se o cliente liberar:\n1ª sondagem: Isolamento, Ponto 1\nForro: Pintura\nRetomar o que não foi feito hoje:\nForro: Placas\n')
  })

  it('diário retroativo: atividade iniciada depois do dia não é "não feita hoje"; sem etapa, sem prefixo', () => {
    const exec = [{ numero: 3, status: 'em_andamento' as const, percentual: 0.5, inicioReal: '2026-12-08', fimReal: null }]
    const plano = ctx().plano.map((x) => (x.numero === 3 ? { ...x, etapa: '' } : x))
    expect(programacaoDeAmanha(ctx({ plano, exec }), '2026-12-07', [av(1, 1), av(2, 1)])).toContain('Já previstas para 08/12:\nPonto 4')
  })

  it('sexta-feira aponta para a segunda; travada e bloqueada não entram; sem nada, null', () => {
    const plano = [a(1, 'E', 'Pintura', null, null, 1, '2026-12-14'), { ...a(2, 'E', 'Porta', null, null, 1, '2026-12-14'), bloqueiaPorTrava: true }, a(9, 'E', 'Trava', null, null, 1, '2026-12-28')]
    expect(programacaoDeAmanha(ctx({ plano, atividadeTrava: 9 }), '2026-12-11', [])).toBe('Já previstas para 14/12:\nE: Pintura')
    const exec = [{ numero: 1, status: 'bloqueado' as const, percentual: 0, inicioReal: null, fimReal: null }]
    expect(programacaoDeAmanha(ctx({ plano, atividadeTrava: 9, exec }), '2026-12-11', [])).toBeNull()
  })
})

it('ehSugestao: reconhece a antiga e a nova (com ou sem o "se"); texto escrito à mão não', () => {
  const avancos = [av(1), av(2)]
  const nova = programacaoDeAmanha(ctx(), '2026-12-07', avancos)!
  expect(ehSugestao('antiga', ctx(), '2026-12-07', avancos)).toBe(true)
  expect(ehSugestao(nova, ctx(), '2026-12-07', avancos)).toBe(true)
  expect(ehSugestao(nova.replace(', se o cliente liberar', ''), ctx(), '2026-12-07', avancos)).toBe(true)
  expect(ehSugestao('Só a 1ª sondagem', ctx(), '2026-12-07', avancos)).toBe(false)
  expect(ehSugestao(null, ctx({ sugestaoAnterior: null }), '2026-12-07', avancos)).toBe(false)
})

it('execAposDiario: conclui, avança, nunca volta e zera os dias restantes', () => {
  const exec = [
    { numero: 1, status: 'em_andamento' as const, percentual: 0.6, inicioReal: '2026-12-01', fimReal: null, diasRestantes: 3 },
    { numero: 2, status: 'concluido' as const, percentual: 1, inicioReal: '2026-12-01', fimReal: '2026-12-02' },
  ]
  const r = execAposDiario(exec, [av(1, 0.4), av(2), av(3, 1), av(4, 0.5)], '2026-12-07')
  expect(r[0]).toEqual(exec[0])
  expect(r[1]).toEqual(exec[1])
  expect(r[2]).toMatchObject({ numero: 3, status: 'concluido', percentual: 1, inicioReal: '2026-12-07', fimReal: '2026-12-07' })
  expect(r[3]).toMatchObject({ numero: 4, status: 'em_andamento', percentual: 0.5, fimReal: null })
  expect(execAposDiario(exec, [av(1, 0.8)], '2026-12-07')[0]).toMatchObject({ percentual: 0.8, diasRestantes: null })
})
