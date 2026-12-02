import { montarExtratoCliente, montarResumoGabriel, montarResumoDiretoria, type ItemExtrato } from '../_lib/emails'

const item = (o: Partial<ItemExtrato> = {}): ItemExtrato => ({
  obraId: 'o1', os: '1001', loja: 'Loja Centro', etapa: 'aprovarOS', dias: 5, centavos: 123456, ...o,
})

describe('montarExtratoCliente', () => {
  const p = { cliente: 'DPSP', hoje: '2026-12-02', ensaio: false, iriaPara: [] as string[] }

  it('extrato no ensaio tem [ENSAIO] e a lista de quem receberia', () => {
    const e = montarExtratoCliente({ ...p, ensaio: true, iriaPara: ['ana@dpsp.com', 'bia@dpsp.com'], itens: [item()] })
    expect(e.assunto).toBe('[ENSAIO] OS de SPOT aguardando aprovação ou liberação · DPSP · 02/12')
    expect(e.html).toContain('Ensaio: este extrato iria para ana@dpsp.com, bia@dpsp.com')
    expect(e.texto).toContain('Ensaio: este extrato iria para ana@dpsp.com, bia@dpsp.com')
    const real = montarExtratoCliente({ ...p, itens: [item()] })
    expect(real.assunto).toBe('OS de SPOT aguardando aprovação ou liberação · DPSP · 02/12')
    expect(real.html).not.toContain('Ensaio')
  })

  it('extrato não mostra margem nem custo, só valor', () => {
    const e = montarExtratoCliente({
      ...p, itens: [item(), item({ os: '1002', etapa: 'pendFat', centavos: 50000 })],
    })
    const todo = `${e.html} ${e.texto}`.toLowerCase()
    expect(todo).not.toContain('margem')
    expect(todo).not.toContain('custo')
    expect(e.html).toContain('Aguardando aprovação')
    expect(e.html).toContain('Aguardando liberação de faturamento')
    expect(e.texto).toMatch(/1\.234,56/)
    expect(e.texto).toMatch(/500,00/)
    expect(e.texto).toMatch(/1\.734,56/)
    expect(e.texto.toLowerCase()).toContain('responda')
  })

  it('extrato escapa nome de loja com <script>', () => {
    const e = montarExtratoCliente({ ...p, itens: [item({ loja: '<script>alert(1)</script>' })] })
    expect(e.html).not.toContain('<script>')
    expect(e.html).toContain('&lt;script&gt;')
  })

  it('ensaio com aviso mostra o aviso no topo, em HTML (escapado) e em texto; extrato de verdade nunca mostra', () => {
    const aviso = 'Não foi ao cliente: sem e-mail para as respostas <responder_para>.'
    const e = montarExtratoCliente({ ...p, ensaio: true, iriaPara: ['ana@dpsp.com'], itens: [item()], aviso })
    expect(e.html).toContain('Não foi ao cliente: sem e-mail para as respostas &lt;responder_para&gt;.')
    expect(e.html).not.toContain('<responder_para>')
    // no topo: antes do aviso do ensaio e do corpo
    expect(e.html.indexOf('Não foi ao cliente')).toBeLessThan(e.html.indexOf('Ensaio: este extrato iria para'))
    expect(e.html.indexOf('Ensaio: este extrato iria para')).toBeLessThan(e.html.indexOf('Segue a relação'))
    expect(e.texto.split('\n').slice(0, 2)).toEqual([aviso, 'Ensaio: este extrato iria para ana@dpsp.com'])

    const real = montarExtratoCliente({ ...p, itens: [item()], aviso })
    expect(`${real.html} ${real.texto}`).not.toContain('Não foi ao cliente')
  })
})

describe('montarResumoGabriel', () => {
  it('resumo do Gabriel lista conferência vencida e cliente sem contato', () => {
    const e = montarResumoGabriel({
      hoje: '2026-12-02',
      mudancas: [{ os: '1001', texto: 'foi aprovada' }],
      paradas30: [item({ etapa: 'fecharOS', dias: 40 })],
      puladas: [{ os: '1003', etapa: 'Aprovar OS' }],
      conferenciasVencidas: [{ cliente: 'D1000', dias: 12 }],
      clientesSemContato: ['Cliente Sem Email'],
      ultimoExtrato: [{ cliente: 'DPSP', resultado: 'enviado', data: '2026-11-25' }],
    })
    expect(e.html).toContain('D1000')
    expect(e.html).toContain('Cliente Sem Email')
    expect(e.texto).toContain('D1000')
    expect(e.texto).toContain('Cliente Sem Email')
    expect(e.assunto).toContain('02/12')
  })
})

describe('montarResumoDiretoria', () => {
  const base = {
    inicio: '2026-11-25', fim: '2026-12-01',
    cobrancas: [{ cliente: 'DPSP', data: '2026-11-26', modo: 'automático' }],
    aprovadas: { qtd: 3, centavos: 300000 }, faturadas: { qtd: 2, centavos: 200000 },
    atual: { qtd: 10, centavos: 1000000 }, tempoMedioDias: 12,
    top5: [{ os: '1001', loja: 'Loja <b>', dias: 40, dono: 'Gabriel', proximoPasso: 'cobrar' }],
  }

  it('executivo compara com a semana anterior e diz "sem comparação" quando não há anterior', () => {
    const com = montarResumoDiretoria({ ...base, anterior: { qtd: 8, centavos: 800000 } })
    expect(com.texto).not.toContain('sem comparação')
    expect(com.texto).toContain('semana anterior')
    const sem = montarResumoDiretoria({ ...base, anterior: null })
    expect(sem.texto).toContain('sem comparação')
    expect(sem.html).toContain('sem comparação')
    expect(sem.html).not.toContain('<b>')
  })
})
