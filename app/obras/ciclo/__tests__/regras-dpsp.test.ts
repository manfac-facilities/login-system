import type { ChamadoDesk } from '../_lib/desk-dpsp'
import { compararDpsp, type OsParaConferir } from '../_lib/regras-dpsp'

const OPS = new Set(['EFM TEC CENTRO'])

type Acao = [sequencia: number, statusAcao: string, operador: string, valorCentavos: number | null, dataAcao: string]

const chamado = (
  os: string,
  acoes: Acao[],
  statusAtual = 'Orçamento Aprovado',
  dataFinalizacao: string | null = null,
): ChamadoDesk => ({
  chamado: os,
  statusAtual,
  dataFinalizacao,
  acoes: acoes.map(([sequencia, statusAcao, operador, valorCentavos, dataAcao]) => ({
    chamado: os,
    sequencia,
    dataAcao,
    statusAcao,
    operador,
    valorCentavos,
  })),
})

/** Chamado com aprovação válida: "Aguardando Aprovação" nosso e depois "Orçamento Aprovado" (operador vazio). */
const aprovado = (
  os: string,
  data = '2026-11-27',
  valorCentavos: number | null = 100000,
  statusAtual = 'Orçamento Aprovado',
  fim: string | null = null,
) =>
  chamado(
    os,
    [
      [1, 'Aguardando Aprovação', 'EFM TEC CENTRO', valorCentavos, '2026-11-20'],
      [2, 'Orçamento Aprovado', '', null, data],
    ],
    statusAtual,
    fim,
  )

const hubOs = (os: string, p: Partial<OsParaConferir> = {}): OsParaConferir => ({
  id: `id-${os}`,
  os,
  etapa: 'aprovarOS',
  aprovacao: null,
  valor: 1000,
  fatPedido: null,
  ...p,
})

const esperado = (o: OsParaConferir) => ({
  etapa: o.etapa,
  aprovacao: o.aprovacao,
  valor: o.valor,
  fat_pedido: o.fatPedido,
})

describe('compararDpsp', () => {
  it('aprova OS sem aprovação e, em aprovarOS, leva a fecharOS', () => {
    const a = hubOs('1126-000001', { fatPedido: '4500000001' })
    const b = hubOs('1126-000002', { etapa: 'andamento' })
    const c = hubOs('1126-000003', { etapa: 'relatorio' })
    const r = compararDpsp([aprovado(a.os), aprovado(b.os), aprovado(c.os)], [a, b, c], OPS)
    expect(r).toEqual([
      {
        obra_id: a.id,
        os: a.os,
        tipo: 'atualiza',
        regra: 'aprovacao',
        estado_esperado: { etapa: 'aprovarOS', aprovacao: null, valor: 1000, fat_pedido: '4500000001' },
        mudanca: { aprovacao: '2026-11-27', etapa: 'fecharOS' },
        texto: expect.stringContaining('27/11/2026'),
      },
      // fora de aprovarOS, só a aprovação (sem etapa)
      {
        obra_id: b.id,
        os: b.os,
        tipo: 'atualiza',
        regra: 'aprovacao',
        estado_esperado: esperado(b),
        mudanca: { aprovacao: '2026-11-27' },
        texto: expect.any(String),
      },
      {
        obra_id: c.id,
        os: c.os,
        tipo: 'atualiza',
        regra: 'aprovacao',
        estado_esperado: esperado(c),
        mudanca: { aprovacao: '2026-11-27' },
        texto: expect.any(String),
      },
    ])
    expect(r[0].texto).toContain('Fechar OS')
  })

  it('Resolvido em fecharOS leva a pendFat com a data de finalização', () => {
    const a = hubOs('1126-000001', { etapa: 'fecharOS', aprovacao: '2026-11-10' })
    const b = hubOs('1126-000002', { etapa: 'relatorio', aprovacao: '2026-11-10' })
    const desk = [a, b].map((o) => aprovado(o.os, '2026-11-10', 100000, 'Resolvido', '2026-11-28'))
    const r = compararDpsp(desk, [a, b], OPS)
    expect(r).toEqual(
      [a, b].map((o) => ({
        obra_id: o.id,
        os: o.os,
        tipo: 'atualiza',
        regra: 'resolvido',
        estado_esperado: esperado(o),
        mudanca: { etapa: 'pendFat', fechou_os: '2026-11-28' },
        texto: expect.stringContaining('28/11/2026'),
      })),
    )
    expect(r[0].texto).toContain('Pendente faturamento')
  })

  it('Resolvido com aprovação no mesmo relatório gera uma mudança só com as duas chaves', () => {
    const a = hubOs('1126-000001')
    const r = compararDpsp([aprovado(a.os, '2026-11-27', 100000, 'Resolvido', '2026-11-28')], [a], OPS)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ tipo: 'atualiza', regra: 'resolvido', estado_esperado: esperado(a) })
    expect(r[0].mudanca).toEqual({ aprovacao: '2026-11-27', etapa: 'pendFat', fechou_os: '2026-11-28' })
    expect(r[0].texto).toContain('27/11/2026')
    expect(r[0].texto).toContain('28/11/2026')
  })

  it('Resolvido em andamento é divergência', () => {
    for (const etapa of ['definir', 'levantamento', 'andamento', 'paralisado']) {
      const a = hubOs('1126-000001', { etapa })
      const r = compararDpsp([aprovado(a.os, '2026-11-27', 100000, 'Resolvido', '2026-11-28')], [a], OPS)
      expect(r).toEqual([
        {
          obra_id: a.id,
          os: a.os,
          tipo: 'divergencia',
          regra: 'div_resolvido_antes_execucao',
          estado_esperado: esperado(a),
          mudanca: null,
          texto: expect.stringContaining('seguraria: aprovação em 27/11/2026'),
        },
      ])
    }
  })

  it('valor diferente segura a aprovação inteira', () => {
    const a = hubOs('1126-000001', { valor: 1000 })
    const r = compararDpsp([aprovado(a.os, '2026-11-27', 100002)], [a], OPS)
    expect(r).toEqual([
      {
        obra_id: a.id,
        os: a.os,
        tipo: 'divergencia',
        regra: 'div_valor',
        estado_esperado: esperado(a),
        mudanca: null,
        texto: expect.stringContaining('seguraria: aprovação em 27/11/2026 e ida para Fechar OS'),
      },
    ])
    // diferença de 1 centavo não diverge
    const r1 = compararDpsp([aprovado(a.os, '2026-11-27', 100001)], [a], OPS)
    expect(r1.map((i) => [i.tipo, i.regra])).toEqual([['atualiza', 'aprovacao']])
    // vale também com a OS já aprovada no hub, sem nada a atualizar
    const b = hubOs('1126-000002', { etapa: 'fecharOS', aprovacao: '2026-11-27', valor: 999.5 })
    const r2 = compararDpsp([aprovado(b.os, '2026-11-27', 100000)], [b], OPS)
    expect(r2.map((i) => [i.tipo, i.regra, i.mudanca])).toEqual([['divergencia', 'div_valor', null]])
    expect(r2[0].texto).not.toContain('seguraria')
  })

  it('Resolvido sem aprovação válida com OS aprovada no hub segura a ida para pendFat', () => {
    const a = hubOs('1126-000001', { etapa: 'fecharOS', aprovacao: '2026-11-10' })
    // o "Aguardando Aprovação" antes da aprovação não é de operador nosso: aprovação inválida
    const desk = chamado(
      a.os,
      [
        [1, 'Aguardando Aprovação', 'OUTRA EMPRESA', 100000, '2026-11-05'],
        [2, 'Orçamento Aprovado', '', null, '2026-11-10'],
      ],
      'Resolvido',
      '2026-11-28',
    )
    const r = compararDpsp([desk], [a], OPS)
    expect(r).toEqual([
      {
        obra_id: a.id,
        os: a.os,
        tipo: 'divergencia',
        regra: 'div_aprovada_hub_sem_desk',
        estado_esperado: esperado(a),
        mudanca: null,
        texto: expect.stringContaining('seguraria: ida para Pendente faturamento'),
      },
    ])
  })

  it('pendFat com desk ainda Aguardando Aprovação é divergência', () => {
    const a = hubOs('1126-000001', { etapa: 'pendFat', aprovacao: '2026-11-27' })
    const r = compararDpsp([aprovado(a.os, '2026-11-27', 100000, 'Aguardando Aprovação')], [a], OPS)
    expect(r).toEqual([
      {
        obra_id: a.id,
        os: a.os,
        tipo: 'divergencia',
        regra: 'div_hub_depois_desk_antes',
        estado_esperado: esperado(a),
        mudanca: null,
        texto: expect.stringContaining('Aguardando Aprovação'),
      },
    ])
    // Resolvido no desk: coerente, nada a dizer
    expect(compararDpsp([aprovado(a.os, '2026-11-27', 100000, 'Resolvido', '2026-11-28')], [a], OPS)).toEqual([])
  })

  it('aprovação desde 01/08 de chamado nosso que não está no hub é divergência; antes de 01/08 é ignorada', () => {
    const desde = aprovado('0826-000001', '2026-08-01')
    const antes = aprovado('0726-000002', '2026-07-31')
    const deOutro = chamado('0926-000003', [
      [1, 'Aguardando Aprovação', 'OUTRA EMPRESA', 100000, '2026-09-01'],
      [2, 'Orçamento Aprovado', '', null, '2026-09-02'],
    ])
    const r = compararDpsp([desde, antes, deOutro], [], OPS)
    expect(r).toEqual([
      {
        obra_id: null,
        os: '0826-000001',
        tipo: 'divergencia',
        regra: 'div_aprovada_fora_do_hub',
        estado_esperado: null,
        mudanca: null,
        texto: 'Aprovada no cliente em 01/08/2026 e não está no hub como SPOT da DPSP',
      },
    ])
  })

  it('faturado nunca muda; cancelado com aprovação é divergência', () => {
    const fat = hubOs('1126-000001', { etapa: 'faturado' })
    const canc = hubOs('1126-000002', { etapa: 'cancelado' })
    const cancResolvido = hubOs('1126-000003', { etapa: 'cancelado' })
    const cancQuieto = hubOs('1126-000004', { etapa: 'cancelado' })
    const desk = [
      aprovado(fat.os, '2026-11-27', 100000, 'Resolvido', '2026-11-28'),
      aprovado(canc.os),
      chamado(cancResolvido.os, [[1, 'Aguardando Aprovação', 'EFM TEC CENTRO', 100000, '2026-11-20']], 'Resolvido', '2026-11-28'),
      chamado(cancQuieto.os, [[1, 'Aguardando Aprovação', 'EFM TEC CENTRO', 100000, '2026-11-20']], 'Aguardando Aprovação'),
    ]
    const r = compararDpsp(desk, [fat, canc, cancResolvido, cancQuieto], OPS)
    expect(r.filter((i) => i.os === fat.os)).toEqual([])
    expect(r.filter((i) => i.tipo === 'atualiza')).toEqual([])
    expect(r).toEqual([
      {
        obra_id: canc.id,
        os: canc.os,
        tipo: 'divergencia',
        regra: 'div_cancelada',
        estado_esperado: esperado(canc),
        mudanca: null,
        texto: expect.stringContaining('27/11/2026'),
      },
      {
        obra_id: cancResolvido.id,
        os: cancResolvido.os,
        tipo: 'divergencia',
        regra: 'div_cancelada',
        estado_esperado: esperado(cancResolvido),
        mudanca: null,
        texto: expect.stringContaining('28/11/2026'),
      },
    ])
  })

  it('valor nulo no desk não gera divergência de valor', () => {
    const a = hubOs('1126-000001', { valor: 1000 })
    const b = hubOs('1126-000002', { valor: null })
    const r = compararDpsp([aprovado(a.os, '2026-11-27', null), aprovado(b.os, '2026-11-27', 100000)], [a, b], OPS)
    expect(r.map((i) => [i.os, i.tipo, i.regra])).toEqual([
      [a.os, 'atualiza', 'aprovacao'],
      [b.os, 'atualiza', 'aprovacao'],
    ])
  })

  it('Resolvido em aprovarOS sem aprovação no hub nem no desk é divergência (não vai para pendFat)', () => {
    const a = hubOs('1126-000001')
    const b = hubOs('1126-000002', { etapa: 'relatorio' })
    const desk = [a, b].map((o) =>
      chamado(o.os, [[1, 'Aguardando Aprovação', 'EFM TEC CENTRO', 100000, '2026-11-20']], 'Resolvido', '2026-11-28'),
    )
    const r = compararDpsp(desk, [a, b], OPS)
    expect(r).toEqual(
      [a, b].map((o) => ({
        obra_id: o.id,
        os: o.os,
        tipo: 'divergencia',
        regra: 'div_resolvido_sem_aprovacao',
        estado_esperado: esperado(o),
        mudanca: null,
        texto: expect.stringContaining('seguraria: ida para Pendente faturamento'),
      })),
    )
  })

  it('Resolvido sem data de finalização é divergência e segura a aprovação', () => {
    const a = hubOs('1126-000001')
    const r = compararDpsp([aprovado(a.os, '2026-11-27', 100000, 'Resolvido', null)], [a], OPS)
    expect(r).toEqual([
      {
        obra_id: a.id,
        os: a.os,
        tipo: 'divergencia',
        regra: 'div_resolvido_sem_data',
        estado_esperado: esperado(a),
        mudanca: null,
        texto: expect.stringContaining('seguraria: aprovação em 27/11/2026'),
      },
    ])
  })
})
