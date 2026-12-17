import { lerAjustesValorAConferir, lerOsDoCiclo, lerOsComNotaForaDoCiclo, lerUltimaCobrancaPorObra, contatoDaOS, type Contato } from '../_lib/leitura'
import type { OsCiclo } from '../_lib/tipos'

type R = { data: unknown; error: { message: string } | null }

/** Consulta encadeável: qualquer método devolve ela mesma; `await` resolve na resposta da tabela. */
function fake(tabelas: Record<string, R>, rpc: R = { data: [], error: null }) {
  const filtros: Record<string, unknown[][]> = {}
  const sb = {
    from(t: string) {
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in', 'not', 'is', 'order', 'range', 'limit']) {
        q[m] = (...a: unknown[]) => {
          ;(filtros[t] ??= []).push([m, ...a])
          return q
        }
      }
      q.then = (ok: (r: R) => unknown, ko: (e: unknown) => unknown) => {
        // aplica os .eq() sobre as linhas que têm o campo, como o banco faria
        let r = tabelas[t]
        if (Array.isArray(r.data)) {
          const eqs = (filtros[t] ?? []).filter((f) => f[0] === 'eq')
          r = { ...r, data: r.data.filter((l: Record<string, unknown>) => eqs.every(([, c, v]) => !(String(c) in l) || l[String(c)] === v)) }
        }
        return Promise.resolve(r).then(ok, ko)
      }
      return q
    },
    rpc: jest.fn(async () => rpc),
  }
  return { sb: sb as never, rpc: sb.rpc, filtros }
}

const linha = { id: 'a', os: '1', loja: 'L', cliente: 'DPSP', etapa: 'pendFat', valor: 10, aprovacao: null, desde_etapa: '2026-11-01', analista_cliente: null, fat_pedido: null, fat_nfse: '1831' }

describe('lerOsDoCiclo', () => {
  it('junta o faturado do lote e devolve erro sem números quando a RPC falha', async () => {
    const ok = fake(
      { obras_obra: { data: [linha, { ...linha, id: 'b' }], error: null } },
      { data: [{ obra_id: 'a', faturado_centavos: '2500' }], error: null },
    )
    const r = await lerOsDoCiclo(ok.sb)
    expect(r).toEqual({
      data: [
        expect.objectContaining({ id: 'a', desdeEtapa: '2026-11-01', fatNfse: '1831', faturadoCentavos: 2500 }),
        expect.objectContaining({ id: 'b', faturadoCentavos: 0 }),
      ],
    })
    expect(ok.rpc).toHaveBeenCalledWith('obras_ciclo_faturado_lote', { p_obras: ['a', 'b'] })

    const ruim = fake({ obras_obra: { data: [linha], error: null } }, { data: null, error: { message: 'boom' } })
    const e = await lerOsDoCiclo(ruim.sb)
    expect(e).toEqual({ error: expect.stringContaining('boom') })
    expect('data' in e).toBe(false)
  })
})

describe('lerOsComNotaForaDoCiclo', () => {
  const fora = { id: 'a', os: '1', loja: 'L', cliente: 'DPSP', etapa: 'andamento', valor: 10, aprovacao: null, fat_nfse: '1831' }

  it('lê as OS com nota fora do ciclo: SPOT, as 5 etapas, fat_nfse não nulo; descarta soma 0', async () => {
    const ok = fake(
      { obras_obra: { data: [fora, { ...fora, id: 'b', etapa: 'cancelado' }, { ...fora, id: 'c' }], error: null } },
      { data: [{ obra_id: 'a', faturado_centavos: '1000' }, { obra_id: 'b', faturado_centavos: 0 }], error: null },
    )
    const r = await lerOsComNotaForaDoCiclo(ok.sb)
    expect(r).toEqual({
      data: [
        { id: 'a', os: '1', loja: 'L', cliente: 'DPSP', etapa: 'andamento', valor: 10, aprovacao: null, fatNfse: '1831', faturadoCentavos: 1000 },
      ],
    })
    expect(ok.filtros.obras_obra).toEqual(
      expect.arrayContaining([
        ['eq', 'modalidade', 'spot'],
        ['in', 'etapa', ['definir', 'levantamento', 'andamento', 'paralisado', 'cancelado']],
        ['not', 'fat_nfse', 'is', null],
      ]),
    )
    expect(ok.rpc).toHaveBeenCalledWith('obras_ciclo_faturado_lote', { p_obras: ['a', 'b', 'c'] })
  })

  it('rpc em erro devolve { error } e nenhum número', async () => {
    const ruim = fake({ obras_obra: { data: [fora], error: null } }, { data: null, error: { message: 'boom' } })
    const e = await lerOsComNotaForaDoCiclo(ruim.sb)
    expect(e).toEqual({ error: expect.stringContaining('boom') })
    expect('data' in e).toBe(false)
  })

  it('leitura da tabela em erro devolve { error }', async () => {
    const ruim = fake({ obras_obra: { data: null, error: { message: 'caiu' } } })
    expect(await lerOsComNotaForaDoCiclo(ruim.sb)).toEqual({ error: expect.stringContaining('caiu') })
  })
})

describe('contatoDaOS', () => {
  const c = (o: Partial<Contato>): Contato => ({ id: 'x', cliente: 'DPSP', analistaCliente: null, nome: 'n', email: 'e', papeis: [], ...o })
  const os = { cliente: 'DPSP', etapa: 'aprovarOS', analistaCliente: ' JOÃO ' } as OsCiclo
  it('prefere o analista da OS, depois o papel da etapa', () => {
    const contatos = [c({ id: '1', papeis: ['aprova'] }), c({ id: '2', analistaCliente: 'joao' }), c({ id: '3', cliente: 'D1000', analistaCliente: 'joao' })]
    expect(contatoDaOS(os, contatos)?.id).toBe('2')
    expect(contatoDaOS({ ...os, analistaCliente: 'maria' }, contatos)?.id).toBe('1')
    expect(contatoDaOS({ ...os, etapa: 'pendFat', analistaCliente: null }, contatos)).toBeNull()
    expect(contatoDaOS({ ...os, etapa: 'pendFat', analistaCliente: null }, [c({ papeis: ['libera'] })])?.id).toBe('x')
  })
})

describe('lerUltimaCobrancaPorObra', () => {
  it('ignora envio de ensaio, mesmo mais recente que um ativo', async () => {
    const { sb } = fake({
      obras_ciclo_envio: {
        data: [
          { modo: 'ensaio', enviado_em: '2026-11-28T10:00:00Z', itens: [{ obra_id: 'a' }, { obra_id: 'c' }] },
          { modo: 'ativo', enviado_em: '2026-11-20T10:00:00Z', itens: [{ obra_id: 'a' }] },
        ],
        error: null,
      },
    })
    const r = await lerUltimaCobrancaPorObra(sb)
    expect('data' in r && r.data.get('a')).toBe('2026-11-20T10:00:00Z')
    expect('data' in r && r.data.has('c')).toBe(false)
  })

  it('pega a data mais recente por obra', async () => {
    const { sb } = fake({
      obras_ciclo_envio: {
        data: [
          { enviado_em: '2026-11-20T10:00:00Z', itens: [{ obra_id: 'a' }, { obra_id: 'b' }] },
          { enviado_em: '2026-11-25T10:00:00Z', itens: [{ obra_id: 'a' }] },
        ],
        error: null,
      },
    })
    const r = await lerUltimaCobrancaPorObra(sb)
    expect('data' in r && r.data.get('a')).toBe('2026-11-25T10:00:00Z')
    expect('data' in r && r.data.get('b')).toBe('2026-11-20T10:00:00Z')
  })
})

describe('lerAjustesValorAConferir', () => {
  const ajuste = {
    id: 'v1',
    obra_id: 'a',
    nfse: '0000001925',
    valor_antes: '397.12',
    valor_depois: '624.15',
    ajustado_em: '2026-12-16T12:00:00Z',
    obras_obra: { os: 'OS-9', loja: 'Loja 9', etapa: 'pendFat', valor: '624.15' },
  }

  it('lê os ajustes a conferir, com a etapa e o valor de hoje da OS', async () => {
    const f = fake({ obras_valor_pela_nota: { data: [ajuste], error: null } })
    const r = await lerAjustesValorAConferir(f.sb)
    expect(r).toEqual({
      data: [
        {
          id: 'v1', obraId: 'a', os: 'OS-9', loja: 'Loja 9', valorAntes: 397.12, valorDepois: 624.15, nfse: '0000001925',
          ajustadoEm: '2026-12-16T12:00:00Z', etapa: 'pendFat', valorHoje: 624.15,
        },
      ],
    })
    expect(f.filtros.obras_valor_pela_nota).toEqual(
      expect.arrayContaining([
        ['select', expect.stringContaining('obras_obra(os, loja, etapa, valor)')],
        ['is', 'conferido_em', null],
        ['order', 'ajustado_em', { ascending: true }],
      ]),
    )
  })

  it('OS sem valor hoje vira valorHoje null, nunca zero', async () => {
    const f = fake({ obras_valor_pela_nota: { data: [{ ...ajuste, obras_obra: { ...ajuste.obras_obra, valor: null } }], error: null } })
    const r = await lerAjustesValorAConferir(f.sb)
    expect('data' in r && r.data[0].valorHoje).toBeNull()
  })

  it('erro de leitura devolve { error }', async () => {
    const f = fake({ obras_valor_pela_nota: { data: null, error: { message: 'boom' } } })
    const r = await lerAjustesValorAConferir(f.sb)
    expect(r).toEqual({ error: expect.stringContaining('boom') })
  })
})
