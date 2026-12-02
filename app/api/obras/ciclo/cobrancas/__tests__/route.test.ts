/** @jest-environment node */
/**
 * Rota das cobranças agendadas do Ciclo do cliente (spec §6.5). Mockados: o
 * cliente admin do Supabase (tabelas em memória, com os filtros aplicados e os
 * inserts guardados), o `enviarEmail` e a data de São Paulo. O resto é o
 * código de verdade: leituras, decisão, montagem dos e-mails.
 */

type Linha = Record<string, unknown>
let tabelas: Record<string, Linha[]>
let errosDeLeitura: Record<string, string>
let inserts: { tabela: string; linha: Linha }[]
let faturadoPorObra: Record<string, number>
const createAdminClientMock = jest.fn()
const enviarEmailMock = jest.fn()

const valorEm = (l: Linha, coluna: string) =>
  coluna.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Linha)[k] : undefined), l)

/** Data/instante comparados como instante (o "-03:00" conta), o resto como texto. Vazio nunca passa num gte/lte. */
function comparar(a: unknown, b: unknown): number {
  const x = String(a ?? '')
  const y = String(b ?? '')
  const ehData = (s: string) => /^\d{4}-\d{2}-\d{2}/.test(s) && !Number.isNaN(Date.parse(s))
  if (ehData(x) && ehData(y)) return Date.parse(x) - Date.parse(y)
  return x < y ? -1 : x > y ? 1 : 0
}

function adminFalso() {
  return {
    from(tabela: string) {
      const filtros: ((l: Linha) => boolean)[] = []
      const ordens: { c: string; asc: boolean }[] = []
      let fatia: [number, number] | null = null
      let insercao: Linha | null = null
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.order = (c: string, o?: { ascending?: boolean }) => (ordens.push({ c, asc: o?.ascending !== false }), q)
      q.range = (de: number, ate: number) => ((fatia = [de, ate + 1]), q)
      q.limit = (n: number) => ((fatia = [0, n]), q)
      q.eq = (c: string, v: unknown) => (filtros.push((l) => valorEm(l, c) === v), q)
      q.in = (c: string, vs: unknown[]) => (filtros.push((l) => vs.includes(valorEm(l, c))), q)
      q.gte = (c: string, v: string) => (filtros.push((l) => valorEm(l, c) != null && comparar(valorEm(l, c), v) >= 0), q)
      q.lte = (c: string, v: string) => (filtros.push((l) => valorEm(l, c) != null && comparar(valorEm(l, c), v) <= 0), q)
      q.insert = (linha: Linha) => ((insercao = linha), q)
      q.then = (ok: (r: unknown) => unknown, ko: (e: unknown) => unknown) => {
        let r: unknown
        if (insercao) {
          inserts.push({ tabela, linha: insercao })
          ;(tabelas[tabela] ??= []).push(insercao)
          r = { data: null, error: null }
        } else if (errosDeLeitura[tabela]) {
          r = { data: null, error: { message: errosDeLeitura[tabela] } }
        } else {
          let linhas = (tabelas[tabela] ?? []).filter((l) => filtros.every((f) => f(l)))
          linhas = [...linhas].sort((a, b) => {
            for (const { c, asc } of ordens) {
              const d = comparar(valorEm(a, c), valorEm(b, c))
              if (d) return asc ? d : -d
            }
            return 0
          })
          r = { data: fatia ? linhas.slice(...fatia) : linhas, error: null }
        }
        return Promise.resolve(r).then(ok, ko)
      }
      return q
    },
    rpc: jest.fn(async (_nome: string, args: { p_obras: string[] }) => ({
      data: args.p_obras.filter((id) => id in faturadoPorObra).map((id) => ({ obra_id: id, faturado_centavos: faturadoPorObra[id] })),
      error: null,
    })),
  }
}

jest.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => createAdminClientMock() }))
jest.mock('@/app/obras/obras/_lib/enviar', () => ({ enviarEmail: (p: unknown) => enviarEmailMock(p) }))
jest.mock('@/app/obras/ciclo/_lib/hoje', () => ({ ...jest.requireActual('@/app/obras/ciclo/_lib/hoje'), hojeSaoPaulo: () => '2026-12-07' }))
jest.mock('@/app/obras/sincronizar/_execucao', () => ({
  prepararExecucao: jest.fn(),
  executarExecucaoPreparada: jest.fn(),
}))

import { POST } from '../route'

const SEGREDO = 'segredo-falso-de-teste'
const GABRIEL = 'gabriel@manfac.test'

function requisicao(corpo: unknown, authorization: string | null = `Bearer ${SEGREDO}`) {
  const headers = new Headers({ 'content-type': 'application/json' })
  if (authorization) headers.set('authorization', authorization)
  return new Request('http://localhost/api/obras/ciclo/cobrancas', { method: 'POST', headers, body: JSON.stringify(corpo) })
}

const obra = (o: Linha): Linha => ({
  id: 'o1', os: '0526-000001', loja: 'Loja Centro', cliente: 'DPSP', etapa: 'aprovarOS', valor: 1000, aprovacao: null,
  desde_etapa: '2026-11-27', analista_cliente: null, fat_pedido: null, modalidade: 'spot', ...o,
})
const cliente = (o: Linha): Linha => ({
  cliente: 'DPSP', extrato: 'desligado', ensaio_ate: null, inclui_liberacao: true, responder_para: null, dias_aviso_conferencia: 7, ...o,
})
const envios = () => inserts.filter((i) => i.tabela === 'obras_ciclo_envio').map((i) => i.linha)

let consoleError: jest.SpyInstance

beforeEach(() => {
  jest.clearAllMocks()
  process.env.OBRAS_CRON_SECRET = SEGREDO
  inserts = []
  errosDeLeitura = {}
  faturadoPorObra = {}
  tabelas = {
    obras_ciclo_config: [{ id: 1, email_gabriel: GABRIEL, emails_diretoria: ['dir@manfac.test'], dias_parada_alerta: 30 }],
    obras_ciclo_cliente: [cliente({}), cliente({ cliente: 'D1000', inclui_liberacao: false, dias_aviso_conferencia: 30 })],
    obras_ciclo_contato: [
      { id: 'c1', cliente: 'DPSP', analista_cliente: null, nome: 'Ana', email: 'ana@dpsp.test', papeis: ['aprova'], ativo: true },
      { id: 'c2', cliente: 'DPSP', analista_cliente: null, nome: 'Caio', email: 'caio@dpsp.test', papeis: ['copia'], ativo: true },
    ],
    obras_obra: [obra({}), obra({ id: 'o2', os: '0526-000002', etapa: 'fecharOS' })],
    obras_ciclo_envio: [],
    obras_ciclo_conferencia: [],
    obras_historico: [],
  }
  createAdminClientMock.mockImplementation(adminFalso)
  enviarEmailMock.mockImplementation(async (p: { para: string[] }) => ({ ok: true, aceitos: p.para, falhas: [] }))
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  delete process.env.OBRAS_CRON_SECRET
  expect(consoleError.mock.calls.flat().map(String).join('\n')).not.toContain(SEGREDO)
  consoleError.mockRestore()
})

describe('autenticação e corpo', () => {
  it('sem segredo 401', async () => {
    for (const auth of [null, 'Bearer errado', SEGREDO]) {
      const r = await POST(requisicao({ tipo: 'extrato' }, auth))
      expect(r.status).toBe(401)
    }
    expect(createAdminClientMock).not.toHaveBeenCalled()
    expect(enviarEmailMock).not.toHaveBeenCalled()
  })

  it('sem OBRAS_CRON_SECRET no ambiente 503; tipo inválido 400', async () => {
    delete process.env.OBRAS_CRON_SECRET
    expect((await POST(requisicao({ tipo: 'extrato' }))).status).toBe(503)
    process.env.OBRAS_CRON_SECRET = SEGREDO
    expect((await POST(requisicao({ tipo: 'outro' }))).status).toBe(400)
    expect(createAdminClientMock).not.toHaveBeenCalled()
  })
})

describe('extrato ao cliente', () => {
  it('segunda execução no mesmo dia não reenvia o extrato do mesmo cliente', async () => {
    tabelas.obras_ciclo_cliente[0] = cliente({ extrato: 'ativo', responder_para: 'respostas@manfac.test' })

    const r1 = await POST(requisicao({ tipo: 'extrato' }))
    expect(r1.status).toBe(200)
    expect(enviarEmailMock).toHaveBeenCalledTimes(1)
    const p = enviarEmailMock.mock.calls[0][0]
    expect(p.para).toEqual(['ana@dpsp.test', 'caio@dpsp.test'])
    expect(p.responderPara).toBe('respostas@manfac.test')
    expect(p.nomeRemetente).toBe('Gabriel · Manfac')
    expect(p.assunto).not.toContain('[ENSAIO]')
    expect(p.html).toContain('0526-000001')
    expect(p.html).not.toContain('0526-000002') // fecharOS é da Manfac, não vai ao cliente
    // D1000 desligado: nem envio, nem linha
    expect(envios()).toEqual([
      expect.objectContaining({
        tipo: 'extrato', cliente: 'DPSP', referencia: '2026-12-07', modo: 'ativo', resultado: 'ok',
        destinatarios_previstos: ['ana@dpsp.test', 'caio@dpsp.test'],
        destinatarios_efetivos: ['ana@dpsp.test', 'caio@dpsp.test'],
        itens: [{ obra_id: 'o1', os: '0526-000001', loja: 'Loja Centro', etapa: 'aprovarOS', dias: 10, centavos: 100000 }],
        totais: expect.objectContaining({ qtd: 1, centavos: 100000 }),
      }),
    ])

    const r2 = await POST(requisicao({ tipo: 'extrato' }))
    expect(r2.status).toBe(200)
    expect(enviarEmailMock).toHaveBeenCalledTimes(1)
    expect(envios()).toHaveLength(1)
  })

  it('erro de leitura grava nao_enviado e não chama enviarEmail', async () => {
    tabelas.obras_ciclo_cliente = [
      cliente({ extrato: 'ativo', responder_para: 'respostas@manfac.test' }),
      cliente({ cliente: 'D1000', extrato: 'ensaio', ensaio_ate: '2026-12-21' }),
      cliente({ cliente: 'OUTRO', extrato: 'desligado' }),
      cliente({ cliente: 'TERCEIRO', extrato: 'pausado' }), // valor desconhecido = desligado: sem linha
    ]
    errosDeLeitura.obras_obra = 'timeout'
    const r = await POST(requisicao({ tipo: 'extrato' }))
    expect(r.status).toBe(500)
    expect(enviarEmailMock).not.toHaveBeenCalled()
    expect(envios()).toEqual([ // ordem por cliente, como o banco devolve
      expect.objectContaining({ cliente: 'D1000', modo: 'ensaio', resultado: 'nao_enviado', detalhe: expect.stringContaining('timeout') }),
      expect.objectContaining({ cliente: 'DPSP', modo: 'ativo', resultado: 'nao_enviado', detalhe: expect.stringContaining('timeout') }),
    ])

    // sem a lista de clientes: uma linha só, sem cliente
    inserts = []
    errosDeLeitura = { obras_ciclo_cliente: 'permissão negada' }
    const r2 = await POST(requisicao({ tipo: 'extrato' }))
    expect(r2.status).toBe(500)
    expect(enviarEmailMock).not.toHaveBeenCalled()
    expect(envios()).toEqual([
      expect.objectContaining({ tipo: 'extrato', cliente: null, resultado: 'nao_enviado', detalhe: expect.stringContaining('permissão negada') }),
    ])
  })

  it('ensaio manda para o Gabriel com [ENSAIO]', async () => {
    tabelas.obras_ciclo_cliente[0] = cliente({ extrato: 'ensaio', ensaio_ate: '2026-12-21', responder_para: 'respostas@manfac.test' })
    const r = await POST(requisicao({ tipo: 'extrato' }))
    expect(r.status).toBe(200)
    expect(enviarEmailMock).toHaveBeenCalledTimes(1)
    const p = enviarEmailMock.mock.calls[0][0]
    expect(p.para).toEqual([GABRIEL])
    expect(p.assunto).toMatch(/^\[ENSAIO\] /)
    expect(p.html).toContain('iria para ana@dpsp.test, caio@dpsp.test')
    expect(p.responderPara).toBeUndefined()
    expect(envios()).toEqual([
      expect.objectContaining({
        cliente: 'DPSP', modo: 'ensaio', resultado: 'ok',
        destinatarios_previstos: ['ana@dpsp.test', 'caio@dpsp.test'], destinatarios_efetivos: [GABRIEL],
      }),
    ])
  })

  it('ensaio vencido sem responder_para: continua indo só ao Gabriel, com o aviso no topo do e-mail e na linha', async () => {
    tabelas.obras_ciclo_cliente[0] = cliente({ extrato: 'ensaio', ensaio_ate: '2026-12-01', responder_para: null })
    const r = await POST(requisicao({ tipo: 'extrato' }))
    expect(r.status).toBe(200)
    expect(enviarEmailMock).toHaveBeenCalledTimes(1)
    const p = enviarEmailMock.mock.calls[0][0]
    const aviso = 'Não foi ao cliente: sem e-mail para as respostas (responder_para).'
    expect(p.para).toEqual([GABRIEL])
    expect(p.assunto).toMatch(/^\[ENSAIO\] /)
    expect(p.html).toContain(aviso)
    expect(p.html.indexOf(aviso)).toBeLessThan(p.html.indexOf('Segue a relação'))
    expect(p.texto.split('\n')[0]).toBe(aviso)
    expect(p.responderPara).toBeUndefined()
    expect(envios()).toEqual([
      expect.objectContaining({ cliente: 'DPSP', modo: 'ensaio', resultado: 'ok', detalhe: expect.stringContaining(aviso) }),
    ])
  })

  it('ensaio sem e-mail do Gabriel: nada sai e a linha diz por quê', async () => {
    tabelas.obras_ciclo_config[0].email_gabriel = null
    tabelas.obras_ciclo_cliente[0] = cliente({ extrato: 'ensaio', ensaio_ate: '2026-12-21' })
    const r = await POST(requisicao({ tipo: 'extrato' }))
    expect(r.status).toBe(200)
    expect(enviarEmailMock).not.toHaveBeenCalled()
    expect(envios()).toEqual([
      expect.objectContaining({ cliente: 'DPSP', modo: 'ensaio', resultado: 'nao_enviado', detalhe: 'sem e-mail do Gabriel' }),
    ])
  })

  it('falha de SMTP: uma nova tentativa após 60 s só para quem falhou', async () => {
    tabelas.obras_ciclo_cliente[0] = cliente({ extrato: 'ativo', responder_para: 'respostas@manfac.test' })
    const espera = jest.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void) => {
      fn()
      return 0 as unknown as NodeJS.Timeout
    }) as typeof setTimeout)
    enviarEmailMock
      .mockResolvedValueOnce({ ok: false, aceitos: ['ana@dpsp.test'], falhas: [{ para: 'caio@dpsp.test', erro: 'EMESSAGE 451' }] })
      .mockResolvedValueOnce({ ok: false, aceitos: [], falhas: [{ para: 'caio@dpsp.test', erro: 'EMESSAGE 451' }] })
    const r = await POST(requisicao({ tipo: 'extrato' }))
    expect(espera).toHaveBeenCalledWith(expect.any(Function), 60_000)
    espera.mockRestore()
    expect(r.status).toBe(502)
    expect(enviarEmailMock.mock.calls[1][0].para).toEqual(['caio@dpsp.test'])
    expect(envios()).toEqual([
      expect.objectContaining({ resultado: 'parcial', destinatarios_efetivos: ['ana@dpsp.test'], detalhe: expect.stringContaining('EMESSAGE 451') }),
    ])
  })
})

describe('resumos internos', () => {
  it('resumo do Gabriel vai ao e-mail configurado, com o que falta e as mudanças do dia', async () => {
    tabelas.obras_historico = [
      { id: 'h1', bloco: 'Esteira', campo: 'etapa', de: 'Fechar OS', para: 'Pendente faturamento', created_at: new Date().toISOString(),
        obras_obra: { os: '0526-000009', modalidade: 'spot' } },
    ]
    const r = await POST(requisicao({ tipo: 'gabriel' }))
    expect(r.status).toBe(200)
    expect(enviarEmailMock).toHaveBeenCalledTimes(1)
    const p = enviarEmailMock.mock.calls[0][0]
    expect(p.para).toEqual([GABRIEL])
    expect(p.texto).toContain('OS 0526-000009: Etapa: Fechar OS → Pendente faturamento')
    expect(p.texto).toContain('D1000: sem contato que aprova ou libera')
    expect(p.texto).toContain('DPSP: sem e-mail para as respostas')
    expect(envios()).toEqual([expect.objectContaining({ tipo: 'gabriel', cliente: null, modo: 'interno', resultado: 'ok' })])

    await POST(requisicao({ tipo: 'gabriel' }))
    expect(enviarEmailMock).toHaveBeenCalledTimes(1)
  })

  it('resumo do Gabriel sem e-mail configurado grava nao_enviado', async () => {
    tabelas.obras_ciclo_config[0].email_gabriel = null
    await POST(requisicao({ tipo: 'gabriel' }))
    expect(enviarEmailMock).not.toHaveBeenCalled()
    expect(envios()).toEqual([expect.objectContaining({ tipo: 'gabriel', modo: 'interno', resultado: 'nao_enviado' })])
  })

  it('executivo compara com os totais do último envio da diretoria', async () => {
    tabelas.obras_ciclo_envio = [
      { tipo: 'diretoria', cliente: null, referencia: '2026-11-30', modo: 'interno', resultado: 'ok', enviado_em: '2026-11-30T19:03:00Z',
        totais: { atual: { qtd: 5, centavos: 500000 } } },
    ]
    const r = await POST(requisicao({ tipo: 'diretoria' }))
    expect(r.status).toBe(200)
    const p = enviarEmailMock.mock.calls[0][0]
    expect(p.para).toEqual(['dir@manfac.test'])
    expect(p.texto).toContain('semana anterior: 5 OS')
    expect(p.texto).toContain('Em aberto hoje: 2 OS')
    expect(envios()).toEqual([
      expect.objectContaining({ tipo: 'diretoria', modo: 'interno', resultado: 'ok', totais: expect.objectContaining({ atual: { qtd: 2, centavos: 200000 } }) }),
    ])
  })
})

describe('contas do resumo executivo', () => {
  // hoje = 2026-12-07 → semana de 2026-12-01 a 2026-12-07; 30 dias = 2026-11-08 a 2026-12-07
  const hist = (o: Linha): Linha => ({ id: 'h', bloco: 'Autorização', campo: 'os_aprovada_em', de: null, para: '01/12/2026', ...o })
  const spot = (valor: number) => ({ valor, modalidade: 'spot' })
  const faturada = (o: Linha): Linha => obra({ etapa: 'faturado', desde_etapa: null, ...o })

  beforeEach(() => {
    tabelas.obras_obra = [
      obra({ id: 'c1', os: 'C1', etapa: 'aprovarOS', desde_etapa: '2026-11-27' }), // 10 dias, Gabriel
      obra({ id: 'c2', os: 'C2', etapa: 'fecharOS', desde_etapa: '2026-11-01' }), // 36, COP
      obra({ id: 'c3', os: 'C3', etapa: 'pendFat', desde_etapa: '2026-10-08' }), // 60, Gabriel
      obra({ id: 'c4', os: 'C4', etapa: 'relatorio', desde_etapa: null }), // sem data: fora do top 5
      obra({ id: 'c5', os: 'C5', etapa: 'aprovarOS', aprovacao: '2026-11-20', desde_etapa: '2026-11-17' }), // 20, COP (atrasada)
      obra({ id: 'c6', os: 'C6', etapa: 'pendFat', desde_etapa: '2026-12-06' }), // 1
      obra({ id: 'c7', os: 'C7', etapa: 'fecharOS', desde_etapa: '2026-12-07' }), // 0: sexto, fica fora
      faturada({ id: 'f1', valor: 200, marco_faturou: '2026-12-01', marco_exec_fim: '2026-11-21' }), // na semana, 10 dias
      faturada({ id: 'f2', valor: 300, marco_faturou: '2026-11-30', marco_exec_fim: '2026-11-25' }), // fora da semana, 5 dias
      faturada({ id: 'f3', valor: 400, marco_faturou: '2026-11-25', marco_exec_fim: null }), // sem execução: fora do tempo
      faturada({ id: 'f4', valor: 500, marco_faturou: '2026-11-07', marco_exec_fim: '2026-10-01' }), // fora dos 30 dias
      faturada({ id: 'f5', valor: 600, marco_faturou: '2026-12-04', marco_exec_fim: '2026-12-01', modalidade: 'obra' }), // não é SPOT
    ]
    tabelas.obras_historico = [
      hist({ id: 'h1', obra_id: 'A', created_at: '2026-12-02T12:00:00Z', obras_obra: spot(100) }),
      hist({ id: 'h2', obra_id: 'A', para: '02/12/2026', created_at: '2026-12-03T12:00:00Z', obras_obra: spot(100) }), // mesma OS
      hist({ id: 'h3', obra_id: 'B', para: null, created_at: '2026-12-04T12:00:00Z', obras_obra: spot(999) }), // aprovação apagada
      hist({ id: 'h4', obra_id: 'C', created_at: '2026-12-04T12:00:00Z', obras_obra: { valor: 777, modalidade: 'obra' } }),
      hist({ id: 'h5', obra_id: 'D', created_at: '2026-12-01T02:59:00Z', obras_obra: spot(555) }), // 23:59 BRT de 30/11
      hist({ id: 'h6', obra_id: 'E', created_at: '2026-12-01T03:00:00Z', obras_obra: spot(20) }), // 00:00 BRT de 01/12
      hist({ id: 'h7', obra_id: 'F', bloco: 'Esteira', campo: 'etapa', para: 'Fechar OS', created_at: '2026-12-05T12:00:00Z', obras_obra: spot(333) }),
    ]
    const dir = (o: Linha): Linha => ({ tipo: 'diretoria', cliente: null, modo: 'interno', resultado: 'ok', ...o })
    tabelas.obras_ciclo_envio = [
      dir({ referencia: '2026-11-23', enviado_em: '2026-11-23T19:03:00Z', totais: { atual: { qtd: 9, centavos: 900000 } } }),
      dir({ referencia: '2026-12-01', enviado_em: '2026-12-01T19:03:00Z', resultado: 'falha', totais: { atual: { qtd: 1, centavos: 100 } } }),
      dir({ referencia: '2026-11-30', enviado_em: '2026-11-30T19:03:00Z', totais: { atual: { qtd: 5, centavos: 500000 } } }),
      { tipo: 'extrato', cliente: 'DPSP', referencia: '2026-12-01', modo: 'ativo', resultado: 'ok', destinatarios_efetivos: ['ana@dpsp.test'] },
      { tipo: 'extrato', cliente: 'D1000', referencia: '2026-11-30', modo: 'ativo', resultado: 'ok', destinatarios_efetivos: ['x@d1000.test'] },
      { tipo: 'extrato', cliente: 'D1000', referencia: '2026-12-02', modo: 'ensaio', resultado: 'nao_enviado', destinatarios_efetivos: [] },
    ]
  })

  it('aprovadas, faturadas, tempo médio, top 5 e a semana anterior mais recente', async () => {
    const r = await POST(requisicao({ tipo: 'diretoria' }))
    expect(r.status).toBe(200)
    const linha = envios()[0]
    expect(linha.totais).toEqual({
      atual: { qtd: 7, centavos: 700000 },
      aprovadas: { qtd: 2, centavos: 12000 }, // A uma vez (100) + E (20); sem B (nulo), C (OBRA), D (antes de 00:00 BRT)
      faturadas: { qtd: 1, centavos: 20000 }, // só f1 na semana
      tempoMedioDias: 8, // (10 + 5) / 2 = 7,5 → 8; f3 sem execução, f4 e f5 fora
    })
    expect((linha.itens as Linha[]).map((i) => [i.obra_id, i.dias, i.dono, i.proximoPasso])).toEqual([
      ['c3', 60, 'Gabriel', 'liberação de faturamento'],
      ['c2', 36, 'COP', 'fechar a OS no sistema do cliente'],
      ['c5', 20, 'COP', 'fechar OS'],
      ['c1', 10, 'Gabriel', 'aprovação do cliente'],
      ['c6', 1, 'Gabriel', 'liberação de faturamento'],
    ])
    const p = enviarEmailMock.mock.calls[0][0]
    expect(p.texto).toContain('semana anterior: 5 OS')
    expect(p.texto).not.toContain('9 OS')
    expect(p.texto).toContain('Tempo médio de espera: 8 dias')
    expect(p.texto).toContain('DPSP · 01/12/2026 · ao cliente: ana@dpsp.test')
    expect(p.texto).not.toContain('D1000 ·')
  })
})

describe('contas do resumo do Gabriel', () => {
  const agoraMenos = (horas: number) => new Date(Date.now() - horas * 3_600_000).toISOString()
  const mud = (o: Linha): Linha => ({ id: 'm', bloco: 'Esteira', campo: 'etapa', de: 'Fechar OS', para: 'Pendente faturamento', ...o })

  beforeEach(() => {
    tabelas.obras_ciclo_config[0].dias_parada_alerta = 35
    tabelas.obras_obra = [
      obra({ id: 'p1', os: 'P1', etapa: 'aprovarOS', desde_etapa: '2026-11-02' }), // 35 dias: no limite, fora
      obra({ id: 'p2', os: 'P2', etapa: 'pendFat', desde_etapa: '2026-11-01' }), // 36: dentro
      obra({ id: 'p3', os: 'P3', etapa: 'fecharOS', desde_etapa: '2026-10-08' }), // 60: dentro, primeiro
      obra({ id: 'p4', os: 'P4', etapa: 'aprovarOS', desde_etapa: '2026-10-01' }), // 67, mas pulada
      obra({ id: 'p5', os: 'P5', etapa: 'relatorio', desde_etapa: null }),
      obra({ id: 'p6', os: 'P6', etapa: 'aprovarOS', desde_etapa: '2026-11-06' }), // 31: entraria com 30 fixo
    ]
    faturadoPorObra = { p4: 5000 }
    tabelas.obras_historico = [
      mud({ id: 'm1', created_at: agoraMenos(1), obras_obra: { os: 'S1', modalidade: 'spot' } }),
      mud({ id: 'm2', bloco: 'Autorização', campo: 'os_aprovada_em', de: null, para: '05/12/2026', created_at: agoraMenos(23),
        obras_obra: { os: 'S2', modalidade: 'spot' } }),
      mud({ id: 'm3', created_at: agoraMenos(25), obras_obra: { os: 'S3', modalidade: 'spot' } }), // fora das 24 h
      mud({ id: 'm4', created_at: agoraMenos(2), obras_obra: { os: 'B4', modalidade: 'obra' } }), // não é SPOT
      mud({ id: 'm5', bloco: 'Cronograma', campo: 'inicio_plan', created_at: agoraMenos(1), obras_obra: { os: 'S5', modalidade: 'spot' } }),
    ]
    tabelas.obras_ciclo_conferencia = [
      { cliente: 'DPSP', criado_em: '2026-12-04T10:00:00Z' }, // 3 dias, aviso 7: em dia
      { cliente: 'D1000', criado_em: '2026-10-28T10:00:00Z' }, // 40 dias, aviso 30: vencida
    ]
  })

  it('mudanças de 24 h só de SPOT, paradas pelo limite da config, puladas e conferências vencidas', async () => {
    const r = await POST(requisicao({ tipo: 'gabriel' }))
    expect(r.status).toBe(200)
    const p = enviarEmailMock.mock.calls[0][0]
    const linha = envios()[0]

    expect(p.texto).toContain('OS S2: OS aprovada em: — → 05/12/2026\n- OS S1: Etapa: Fechar OS → Pendente faturamento')
    for (const fora of ['OS S3', 'OS B4', 'OS S5']) expect(p.texto).not.toContain(fora)

    expect((linha.itens as Linha[]).map((i) => i.obra_id)).toEqual(['p3', 'p2'])
    expect(p.texto).toContain('OS P4 · Aprovar OS') // pulada, e fora das paradas

    expect(p.texto).toContain('D1000 · última conferência há 40 dias')
    expect(p.texto).not.toContain('DPSP · última conferência')

    expect(linha.totais).toEqual({ mudancas: 2, paradas30: 2, puladas: 1, conferenciasVencidas: 1, clientesComFalta: 2 })
  })
})
