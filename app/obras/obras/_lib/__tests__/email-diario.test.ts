import { montarEmailDiario, type RdoCompleto } from '../email-diario'
import type { AvisoMaterial } from '../material'
import type { ImpedimentoRow, ObraGrande } from '../leitura'
import type { ObraRow } from '../../../_lib/tipos'

const imp = (over: Partial<ImpedimentoRow>): ImpedimentoRow => ({
  id: 'i', obraId: 'o1', categoria: 'impedimento', tipo: 'Área não liberada', responsavel: 'cliente',
  atividadeNumero: 12, descricao: 'Autorização de baixa das gôndolas', pessoaCliente: null, fotoPath: null,
  travaAtividade: true, impactoDias: null, exibirAoCliente: true, abertoEm: '2026-10-22', encerradoEm: null,
  rdoId: null, orientacaoId: null, criadoPor: null, criadoEm: '2026-10-22T10:00:00Z', ...over,
})

const IMPEDIMENTOS: ImpedimentoRow[] = [
  imp({ id: 'c1' }),
  imp({
    id: 'm1', tipo: 'Material Manfac', responsavel: 'manfac', descricao: 'Atraso na entrega do perfil',
    travaAtividade: false, impactoDias: 1, exibirAoCliente: true, abertoEm: '2026-10-28',
  }),
  imp({
    id: 'oculto', tipo: 'Equipe', responsavel: 'manfac', descricao: 'Pedreiro faltou sem avisar',
    travaAtividade: false, impactoDias: 0.5, exibirAoCliente: false, abertoEm: '2026-10-29',
  }),
  imp({ id: 'fechado', descricao: 'Já resolvido antes', travaAtividade: false, encerradoEm: '2026-10-27' }),
]

function obraGrande(over: Partial<ObraGrande> = {}): ObraGrande {
  const plano = Array.from({ length: 12 }, (_, i) => ({
    numero: i + 1, etapa: 'E', descricao: `Atividade ${i + 1}`, pred1: null, pred2: null, duracao: 5,
    bloqueiaPorTrava: i + 1 >= 11, pesoValor: 98765,
  }))
  plano[5].descricao = 'Escoramento da viga principal'
  plano[0].descricao = 'Levantamento topográfico'
  const exec = plano.map((p) => ({
    numero: p.numero, status: p.numero === 6 ? ('em_andamento' as const) : ('nao_iniciado' as const),
    percentual: p.numero === 6 ? 0.7 : 0, inicioReal: null, fimReal: null,
  }))
  return {
    obra: { id: 'o1', loja: 'DP Macaé 3', modalidade: 'obra', data_base: '2026-10-26', atividade_trava: 6, valor: 123456.78 } as unknown as ObraRow,
    versaoBase: { id: 'v1', numero: 1, salvaEm: '2026-10-26T12:00:00Z', motivo: null },
    versaoVigente: { id: 'v1', numero: 1, salvaEm: '2026-10-26T12:00:00Z', motivo: null },
    rascunho: null,
    plano,
    exec,
    impedimentos: IMPEDIMENTOS,
    feriados: new Set<string>(),
    criterioPeso: 'valor',
    calc: {
      atividades: [], previsto: 0.08, realizado: 0.06, desvioPP: -2,
      terminoPrevisto: '2027-02-12', terminoProjetado: '2027-02-12',
    },
    calcBase: null,
    etapas: [],
    hist: [],
    dadosAte: null,
    terminoBase: '2027-02-12',
    sinal: 'amarelo',
    atraso: { total: 0, cliente: 0, manfac: 0, terceiro: 0, clima: 0, semCausa: 0 },
    ...over,
  }
}

const rdo = (over: Partial<RdoCompleto> = {}): RdoCompleto => ({
  id: 'r1', data: '2026-10-29', semExecucao: false, motivoSemExecucao: null,
  programacaoAmanha: 'Concluir escoramento · iniciar estudo de solo',
  avancos: [
    { numero: 1, de: 0.4, para: 1, concluida: true },
    { numero: 6, de: 0.5, para: 0.7, concluida: false },
    { numero: 3, de: 0, para: 0, concluida: false },
  ],
  ...over,
})

const montar = (lado: 'cliente' | 'interno', o: Partial<ObraGrande> = {}, r: Partial<RdoCompleto> = {}) =>
  montarEmailDiario({
    lado, obra: obraGrande(o), rdo: rdo(r), validadoPor: 'eng.fulano@manfac.com.br',
    validadoEm: '2026-10-29T21:40:00Z', diaN: 4, fotosCid: [{ cid: 'foto1@rdo', legenda: 'ponto 1' }],
  })

describe('montarEmailDiario', () => {
  it('assunto: loja, dia N e data', () => {
    expect(montar('cliente').assunto).toBe('Diário de obra · DP Macaé 3 · dia 4 · 29/10/2026')
  })

  it('html do cliente não contém impedimento oculto nem R$ nem peso', () => {
    const { html, texto } = montar('cliente')
    for (const s of [html, texto]) {
      expect(s).not.toContain('Pedreiro faltou')
      expect(s).not.toContain('R$')
      expect(s).not.toContain('98765')
      expect(s).not.toContain('98.765')
      expect(s).not.toContain('123456')
      expect(s).not.toContain('Já resolvido antes')
    }
  })

  it('impedimento cita o código exibido da atividade, nunca o numero interno', () => {
    // numero 12 é a 2ª atividade da etapa B: código 2.2. Sem cálculo da atividade: "fora da versão vigente".
    const at = (numero: number, etapa: string) =>
      ({ numero, etapa, peso: 1, duracao: 5, percentual: 0, inicioPrevisto: '2026-10-26', fimPrevisto: '2026-10-30',
         inicioProjetado: '2026-10-26', fimProjetado: '2026-10-30' }) as unknown as NonNullable<ObraGrande['calc']>['atividades'][number]
    const base = obraGrande().calc!
    const { html, texto } = montar('cliente', { calc: { ...base, atividades: [at(1, 'A'), at(11, 'B'), at(12, 'B')] } })
    for (const s of [html, texto]) {
      expect(s).toContain('trava a atividade 2.2 (Atividade 12)')
      expect(s).not.toContain('atividade 12 (')
    }
    expect(montar('cliente').texto).toContain('trava uma atividade fora da versão vigente')
  })

  it('impedimento da Manfac aparece ao cliente como "Manfac", sem o tipo interno', () => {
    const { html } = montar('cliente')
    expect(html).toContain('Atraso na entrega do perfil')
    expect(html).toContain('Manfac')
    expect(html).not.toContain('Material Manfac')
    expect(html).not.toContain('Equipe')
  })

  it('html interno contém o impedimento oculto, com o responsável e o tipo reais', () => {
    const { html } = montar('interno')
    expect(html).toContain('Pedreiro faltou sem avisar')
    expect(html).toContain('Material Manfac')
    expect(html).toContain('Não foi ao cliente')
  })

  describe('dias de impacto só de impedimentos visíveis ao cliente (M1)', () => {
    const impactos = [
      imp({ id: 'v', responsavel: 'cliente', descricao: 'Visível', travaAtividade: false, impactoDias: 2, exibirAoCliente: true, abertoEm: '2026-10-27' }),
      imp({ id: 'h', responsavel: 'cliente', descricao: 'Escondido', travaAtividade: false, impactoDias: 3, exibirAoCliente: false, abertoEm: '2026-10-27' }),
    ]
    const extra = {
      impedimentos: impactos,
      calc: { atividades: [], previsto: 0.08, realizado: 0.06, desvioPP: -2, terminoPrevisto: '2027-02-12', terminoProjetado: '2027-02-19' },
      atraso: { total: 5, cliente: 5, manfac: 0, terceiro: 0, clima: 0, semCausa: 0 },
    } as Partial<ObraGrande>

    it('cliente: números e quebra não incluem o impedimento oculto', () => {
      const { html } = montar('cliente', extra)
      expect(html).toContain('>2 d<')
      expect(html).not.toContain('>5 d<')
      expect(html).toContain('2 do cliente')
      expect(html).not.toContain('5 do cliente')
    })

    it('cliente: dias de impedimento oculto do cliente vão para "outros fatores", não para a Manfac', () => {
      const { html, texto } = montar('cliente', extra)
      for (const t of [html, texto]) {
        expect(t).toContain('2 do cliente, 3 em outros fatores')
        expect(t).not.toContain('da Manfac')
      }
    })

    it('interno: conta todos os impedimentos', () => {
      const { html } = montar('interno', extra)
      expect(html).toContain('>5 d<')
      expect(html).toContain('5 do cliente')
    })
  })

  it('cabeçalho com validado por e hora de Brasília', () => {
    const { html } = montar('cliente')
    expect(html).toContain('MANFAC · DIÁRIO DE OBRA')
    expect(html).toContain('DP Macaé 3 — dia 4')
    expect(html).toContain('validado por eng.fulano@manfac.com.br às 18:40')
  })

  it('três números: previsto, realizado e dias de impacto do cliente', () => {
    const { html } = montar('cliente')
    expect(html).toContain('8%')
    expect(html).toContain('6%')
    // c1 trava a atividade: dias úteis de 22/10 a 29/10 = 6
    expect(html).toMatch(/6 d<\/b>/)
  })

  it('sinal vermelho mostra "Atrasado" e a quebra do atraso por responsável', () => {
    const { html, texto } = montar('cliente', {
      sinal: 'vermelho',
      impedimentos: [imp({ id: 'x', travaAtividade: false, impactoDias: 4, abertoEm: '2026-10-27' })],
      atraso: { total: 5, cliente: 4, manfac: 1, terceiro: 0, clima: 0, semCausa: 0 },
      calc: { atividades: [], previsto: 0.2, realizado: 0.1, desvioPP: -10, terminoPrevisto: '2027-02-12', terminoProjetado: '2027-02-19' },
    })
    expect(html).toContain('Atrasado')
    expect(html).toContain('19/02/2027')
    expect(html).toContain('+5 dias: 4 do cliente, 1 da Manfac')
    expect(texto).toContain('+5 dias: 4 do cliente, 1 da Manfac')
  })

  it('dias sem causa registrada nunca viram "da Manfac": "em apuração" ao cliente, "sem causa registrada" no interno', () => {
    const over = {
      sinal: 'vermelho' as const,
      impedimentos: [imp({ id: 'x', travaAtividade: false, impactoDias: 1, abertoEm: '2026-10-27' })],
      atraso: { total: 5, cliente: 1, manfac: 0, terceiro: 0, clima: 0, semCausa: 4 },
    }
    expect(montar('cliente', over).texto).toContain('(+5 dias: 1 do cliente, 4 em apuração)')
    expect(montar('interno', over).texto).toContain('(+5 dias: 1 do cliente, 4 sem causa registrada)')
  })

  it('"Amanhã": uma atividade por linha, sem o número interno dos diários antigos; o código do cronograma fica', () => {
    const { html, texto } = montar('cliente', {}, { programacaoAmanha: '70 · Isolamento da área\n3.2 · Abertura do piso\n2 equipes no local' })
    expect(html).toContain('Isolamento da área<br>3.2 · Abertura do piso<br>2 equipes no local')
    expect(html).not.toContain('70 ·')
    expect(texto).toContain('AMANHÃ\nIsolamento da área\n3.2 · Abertura do piso\n2 equipes no local')
  })

  describe('faixa do topo com a entrega mantida (José, 08/12/2026)', () => {
    const at = (numero: number, percentualPrevisto: number, percentual = 0) =>
      ({ numero, etapa: 'E', peso: 1, duracao: 1, percentual, percentualPrevisto, inicioPrevisto: '2026-10-29', fimPrevisto: '2026-10-29',
         inicioProjetado: '2026-10-29', fimProjetado: '2026-10-29' }) as unknown as NonNullable<ObraGrande['calc']>['atividades'][number]
    const atrasadas = (over: Partial<ObraGrande> = {}): Partial<ObraGrande> => ({
      sinal: 'vermelho', impedimentos: [imp({ id: 'c1' })],
      calc: { ...obraGrande().calc!, desvioPP: -21.2, atividades: [at(1, 1, 1), at(2, 1), at(3, 1), at(4, 0)] }, ...over,
    })
    const nao = (numero: number, causa: 'cliente' | 'equipe' | 'outro') => ({ numero, de: 0, para: 0, concluida: false, causa })
    const tudoCliente = { avancos: [nao(2, 'cliente'), nao(3, 'cliente'), nao(4, 'outro')] }

    it('tudo o que está atrás tem causa do cliente e há impedimento dele: diz que é responsabilidade do cliente', () => {
      for (const s of [montar('cliente', atrasadas(), tudoCliente).texto, montar('interno', atrasadas(), tudoCliente).texto]) {
        expect(s).toContain('Avanço abaixo do previsto por responsabilidade do cliente, entrega mantida — 21,2 p.p. de diferença.')
        expect(s).not.toContain('Atrasado')
      }
    })

    it('uma atividade atrás por outra causa, sem causa ou sem impedimento do cliente no dia: não culpa o cliente', () => {
      const semCulpa = 'Avanço abaixo do previsto, entrega mantida — 21,2 p.p. de diferença.'
      expect(montar('cliente', atrasadas(), { avancos: [nao(2, 'cliente'), nao(3, 'equipe')] }).texto).toContain(semCulpa)
      expect(montar('cliente', atrasadas(), { avancos: [nao(2, 'cliente')] }).texto).toContain(semCulpa)
      expect(montar('cliente', atrasadas({ impedimentos: [] }), tudoCliente).texto).toContain(semCulpa)
      expect(montar('cliente', atrasadas({ impedimentos: [imp({ encerradoEm: '2026-10-28' })] }), tudoCliente).texto).toContain(semCulpa)
    })

    it('amarelo com a entrega mantida usa a mesma frase', () => {
      const { html, texto } = montar('cliente', atrasadas({ sinal: 'amarelo', calc: { ...atrasadas().calc!, desvioPP: -5 } }), tudoCliente)
      expect(texto).toContain('Avanço abaixo do previsto por responsabilidade do cliente, entrega mantida — 5 p.p. de diferença.')
      expect(html).toContain('#fef3c7')
    })

    it('com a entrega adiada continua "Atrasado", com a responsabilidade do cliente no avanço', () => {
      const atraso = { total: 1, cliente: 1, manfac: 0, terceiro: 0, clima: 0, semCausa: 0 }
      expect(montar('cliente', atrasadas({ atraso }), tudoCliente).texto).toContain(
        'Atrasado — 21,2 p.p. abaixo do previsto, por responsabilidade do cliente.',
      )
    })
  })

  it('impedimento encerrado no dia do diário continua em "onde está travado", com a data; no dia seguinte sai', () => {
    const com = (encerradoEm: string) => montar('cliente', { impedimentos: [imp({ abertoEm: '2026-10-28', encerradoEm })] }).texto
    expect(com('2026-10-29')).toContain('Autorização de baixa das gôndolas')
    expect(com('2026-10-29')).toContain('encerrado em 29/10/2026')
    expect(com('2026-10-29')).toMatch(/CLIENTE · ficou parado \d+ di/)
    expect(com('2026-10-29')).toContain('travou uma atividade')
    expect(com('2026-10-30')).not.toContain('encerrado em')
    expect(com('2026-10-28')).not.toContain('Autorização de baixa das gôndolas')
  })

  it('equipe do dia aparece no e-mail; sem equipe, sem a seção', () => {
    const { html, texto } = montar('cliente', {}, { efetivo: 5, equipeTexto: '3 equipes de sondagem' })
    expect(html).toContain('5 pessoas · 3 equipes de sondagem')
    expect(texto).toContain('Equipe: 5 pessoas · 3 equipes de sondagem')
    expect(montar('cliente').texto).not.toContain('Equipe:')
  })

  it('trava técnica aparece como item próprio enquanto a atividade da trava não termina', () => {
    expect(montar('cliente').html).toContain('Escoramento da viga principal (70%)')
    const exec = obraGrande().exec.map((e) => (e.numero === 6 ? { ...e, status: 'concluido' as const, percentual: 1 } : e))
    expect(montar('cliente', { exec }).html).not.toContain('trava de segurança')
  })

  it('o que a Manfac fez hoje: concluídas, de→para e fotos por CID', () => {
    const { html } = montar('cliente')
    expect(html).toContain('Levantamento topográfico — concluída')
    expect(html).toContain('Escoramento da viga principal: 50% → 70%')
    expect(html).not.toContain('Atividade 3')
    expect(html).toContain('src="cid:foto1@rdo"')
    expect(html).toContain('Concluir escoramento')
  })

  describe('não avançou hoje (item 12)', () => {
    const avancos = [
      { numero: 6, de: 0.5, para: 0.5, concluida: false, causa: 'cliente' as const },
      { numero: 2, de: 0.2, para: 0.2, concluida: false, causa: 'material' as const },
      { numero: 4, de: 0, para: 0, concluida: false, causa: 'projeto' as const },
      { numero: 3, de: 0, para: 0, concluida: false, causa: null },
      { numero: 1, de: 0.4, para: 1, concluida: true, causa: null },
    ]

    it('cliente: bloco com atividade e causa; causa interna da Manfac aparece só como "Manfac"', () => {
      const { html, texto } = montar('cliente', {}, { avancos })
      for (const t of [html, texto]) {
        expect(t).toMatch(/n[ãÃ]o avan[çÇ]ou hoje/i)
        expect(t).toContain('Escoramento da viga principal (50%) — causa: Cliente / loja · responsável: Cliente')
        expect(t).toContain('Atividade 2 (20%) — responsável: Manfac')
        expect(t).toContain('Atividade 4 (0%) — causa: Projeto · responsável: Cliente')
        expect(t).not.toContain('Material')
        expect(t).not.toContain('Atividade 3 (')
      }
    })

    it('interno: mostra a causa detalhada', () => {
      const { texto } = montar('interno', {}, { avancos })
      expect(texto).toContain('Atividade 2 (20%) — causa: Material · responsável: Manfac')
    })

    describe('motivo do "Outro" (José, 10/12/2026)', () => {
      const outro = (causaTexto?: string) => [{ numero: 4, de: 0, para: 0, concluida: false, causa: 'outro' as const, causaTexto }]

      it('"Outro" com motivo: cliente e interno mostram o texto', () => {
        for (const lado of ['cliente', 'interno'] as const) {
          const { html, texto } = montar(lado, {}, { avancos: outro('falta de tempo') })
          for (const t of [html, texto]) expect(t).toContain('Atividade 4 (0%) — causa: Outro — falta de tempo')
        }
      })

      it('"Outro" sem motivo (diário antigo) continua "causa: Outro"', () => {
        const { texto } = montar('cliente', {}, { avancos: outro() })
        expect(texto).toContain('Atividade 4 (0%) — causa: Outro')
        expect(texto).not.toContain('Outro —')
      })

      it('motivo com HTML sai escapado', () => {
        const { html } = montar('cliente', {}, { avancos: outro('<b>x</b>') })
        expect(html).toContain('&lt;b&gt;x&lt;/b&gt;')
        expect(html).not.toContain('<b>x</b>')
      })
    })

    it('sem causa informada ou dia sem execução: sem bloco', () => {
      expect(montar('cliente').texto).not.toMatch(/não avançou hoje/i)
      expect(montar('cliente', {}, { semExecucao: true, motivoSemExecucao: 'x', avancos }).texto).not.toMatch(/não avançou hoje/i)
    })
  })

  describe('ordem do cronograma, não o numero interno (José, 10/12/2026)', () => {
    // Macaé 3: atividades incluídas depois têm numero alto, mas ficam no meio da etapa.
    const plano = (
      [
        [1, 'Isolamento'], [4, 'Ponto 1'], [97, 'Ponto 2'], [5, 'Fechamento'],
        [70, 'Abertura da 2ª'], [99, 'Ponto 5'], [84, 'Desmobilização geral'],
      ] as const
    ).map(([numero, descricao]) => ({
      numero, etapa: 'E', descricao, pred1: null, pred2: null, duracao: 1, bloqueiaPorTrava: false, pesoValor: 0,
    }))
    const avancos = [
      { numero: 5, de: 0, para: 1, concluida: true, causa: null },
      { numero: 97, de: 0, para: 1, concluida: true, causa: null },
      { numero: 4, de: 0, para: 1, concluida: true, causa: null },
      { numero: 500, de: 0, para: 1, concluida: true, causa: null },
      { numero: 84, de: 0, para: 0, concluida: false, causa: 'outro' as const },
      { numero: 99, de: 0, para: 0, concluida: false, causa: 'outro' as const },
      { numero: 70, de: 0, para: 0, concluida: false, causa: 'outro' as const },
    ]

    it('"o que a Manfac fez" e "não avançou" seguem o cronograma; fora da versão vai para o fim', () => {
      const { html, texto } = montar('interno', { plano }, { avancos })
      for (const t of [html, texto]) {
        const ordem = (...s: string[]) => s.map((x) => t.indexOf(x))
        const feitos = ordem('Ponto 1 — concluída', 'Ponto 2 — concluída', 'Fechamento — concluída', 'Atividade fora da versão vigente — concluída')
        expect(feitos.every((p) => p >= 0)).toBe(true)
        expect(feitos).toEqual([...feitos].sort((a, b) => a - b))
        const nao = ordem('Abertura da 2ª (0%)', 'Ponto 5 (0%)', 'Desmobilização geral (0%)')
        expect(nao.every((p) => p >= 0)).toBe(true)
        expect(nao).toEqual([...nao].sort((a, b) => a - b))
      }
    })
  })

  it('dia sem execução mostra a frase no lugar dos avanços', () => {
    const { html, texto } = montar('cliente', {}, { semExecucao: true, motivoSemExecucao: 'Área não liberada pela loja', avancos: [] })
    expect(html).toContain('Sem execução hoje — Área não liberada pela loja')
    expect(texto).toContain('Sem execução hoje — Área não liberada pela loja')
  })

  it('escapa HTML do texto digitado', () => {
    const { html } = montar('cliente', {}, { programacaoAmanha: '<script>x</script>' })
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('fotos omitidas por tamanho aparecem no texto', () => {
    const r = montarEmailDiario({
      lado: 'cliente', obra: obraGrande(), rdo: rdo(), validadoPor: 'x', validadoEm: '2026-10-29T21:40:00Z',
      diaN: 4, fotosCid: [], fotosOmitidas: 2,
    })
    expect(r.texto).toContain('2 fotos omitidas')
    expect(r.html).toContain('2 fotos omitidas')
  })
  it('orientações à loja do dia: cliente vê as exibíveis, interno vê todas', () => {
    const impedimentos = [
      ...IMPEDIMENTOS,
      imp({ id: 'o1', categoria: 'orientacao', tipo: null, responsavel: null, atividadeNumero: null,
        descricao: 'Não molhar o piso por 72h', pessoaCliente: 'Carla (gerente)', exibirAoCliente: true,
        abertoEm: '2026-10-29', criadoEm: '2026-10-29T17:15:00Z' }),
      imp({ id: 'o2', categoria: 'orientacao', tipo: null, responsavel: null, atividadeNumero: null,
        descricao: 'Orientação interna da equipe', exibirAoCliente: false, abertoEm: '2026-10-29' }),
      imp({ id: 'o3', categoria: 'orientacao', tipo: null, responsavel: null, atividadeNumero: null,
        descricao: 'Orientação de ontem', exibirAoCliente: true, abertoEm: '2026-10-28' }),
    ]
    const cli = montar('cliente', { impedimentos })
    expect(cli.html).toContain('Orientações à loja')
    expect(cli.html).toContain('Não molhar o piso por 72h — recebida por Carla (gerente) às 14:15')
    expect(cli.texto).toContain('Não molhar o piso por 72h')
    expect(cli.html).not.toContain('Orientação interna da equipe')
    expect(cli.html).not.toContain('Orientação de ontem')
    const int = montar('interno', { impedimentos })
    expect(int.html).toContain('Orientação interna da equipe (não foi ao cliente)')
    expect(int.html).not.toContain('Orientação de ontem')
    expect(montar('cliente').html).not.toContain('Orientações à loja')
  })
})

describe('clima no e-mail', () => {
  const base = { lado: 'cliente' as const, obra: obraGrande(), validadoPor: 'Ana', validadoEm: '2026-10-29T20:00:00Z', diaN: 4, fotosCid: [] }

  it('mostra manhã e tarde, no HTML e no texto', () => {
    const m = montarEmailDiario({ ...base, rdo: rdo({ climaManha: 'sol', climaTarde: 'chuva' }) })
    expect(m.texto).toContain('Manhã: Sol · Tarde: Chuva')
    expect(m.html).toContain('Manhã')
    expect(m.html).toContain('Chuva')
  })

  it('clima legado sem turnos ainda aparece', () => {
    const m = montarEmailDiario({ ...base, rdo: rdo({ clima: 'nublado' }) })
    expect(m.texto).toContain('Clima: Nublado')
    expect(m.html).toContain('Nublado')
  })

  it('sem nenhum clima, não há linha de clima', () => {
    const m = montarEmailDiario({ ...base, rdo: rdo() })
    expect(m.texto).not.toMatch(/Clima:|Manhã:/)
  })
})

describe('link "Ver a obra completa" no diário', () => {
  const LINK = 'https://hub.exemplo.test/portal-obra'
  const com = (lado: 'cliente' | 'interno') =>
    montarEmailDiario({
      lado, obra: obraGrande(), rdo: rdo(), validadoPor: 'x', validadoEm: '2026-10-29T21:40:00Z',
      diaN: 4, fotosCid: [], linkObra: LINK,
    })
  it('só no cliente; sem link a saída não muda', () => {
    const c = com('cliente')
    expect(c.html).toContain(`href="${LINK}"`)
    expect(c.texto).toContain(`Ver a obra completa: ${LINK}`)
    const i = com('interno')
    expect(i.html + i.texto).not.toContain('portal-obra')
    const base = { lado: 'cliente' as const, obra: obraGrande(), rdo: rdo(), validadoPor: 'x', validadoEm: '2026-10-29T21:40:00Z', diaN: 4, fotosCid: [] }
    expect(montarEmailDiario({ ...base, linkObra: null })).toEqual(montarEmailDiario(base))
  })
})

describe('seção "Materiais" (material antecipado)', () => {
  const avisos: AvisoMaterial[] = [
    {
      tipo: 'pedir', nivel: 'vermelho', atividade: 15, inicio: '2026-11-12', titulo: 'Pedir hoje: Brita 1 e pó de pedra',
      cadeia: ['Atividade 15 começa 12/11/2026', 'Brita 1 e pó de pedra', 'Ainda sem solicitação no Compras'],
      destino: 'compras', restricaoId: 'r15',
    },
  ]
  const comMateriais = (lado: 'cliente' | 'interno', materiais?: AvisoMaterial[]) =>
    montarEmailDiario({
      lado, obra: obraGrande(), rdo: rdo(), validadoPor: 'x', validadoEm: '2026-10-29T21:40:00Z', diaN: 4, fotosCid: [], materiais,
    })

  it('interno com avisos: html e texto têm "Materiais", o título e a cadeia', () => {
    const { html, texto } = comMateriais('interno', avisos)
    for (const s of [html, texto]) {
      expect(s).toMatch(/Materiais/i)
      expect(s).toContain('Pedir hoje: Brita 1 e pó de pedra')
    }
    expect(texto).toContain('Atividade 15 começa 12/11/2026 ← Brita 1 e pó de pedra ← Ainda sem solicitação no Compras')
  })

  it('interno: sem_resposta vira uma linha só com os números das atividades', () => {
    const sem = (atividade: number): AvisoMaterial => ({
      tipo: 'sem_resposta', nivel: 'vermelho', atividade, inicio: '2026-11-10', titulo: 'Ninguém respondeu e o prazo para pedir vence hoje',
      cadeia: [`Atividade ${atividade} começa 10/11/2026`, 'Material sem resposta'], destino: 'diario', restricaoId: null,
    })
    const { html, texto } = comMateriais('interno', [sem(16), sem(18), ...avisos])
    const linha = '2 atividade(s) sem resposta sobre material com prazo de pedir vencido — atividades 16, 18'
    for (const s of [html, texto]) {
      expect(s.split(linha)).toHaveLength(2)
      expect(s).not.toContain('Ninguém respondeu')
      expect(s).toContain('Pedir hoje: Brita 1 e pó de pedra')
    }
  })

  it('cliente com os mesmos avisos: nada de material', () => {
    const { html, texto } = comMateriais('cliente', avisos)
    for (const s of [html, texto]) {
      expect(s).not.toMatch(/Materiais/i)
      expect(s).not.toContain('Brita 1')
      expect(s).not.toContain('R$')
    }
  })

  it('interno sem avisos: sem a seção', () => {
    for (const m of [[], undefined]) {
      const { html, texto } = comMateriais('interno', m)
      expect(html + texto).not.toMatch(/Materiais/i)
    }
  })
})
