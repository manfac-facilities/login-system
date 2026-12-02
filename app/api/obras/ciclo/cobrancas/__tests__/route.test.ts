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
const createAdminClientMock = jest.fn()
const enviarEmailMock = jest.fn()

const valorEm = (l: Linha, coluna: string) =>
  coluna.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Linha)[k] : undefined), l)

function adminFalso() {
  return {
    from(tabela: string) {
      const filtros: ((l: Linha) => boolean)[] = []
      let insercao: Linha | null = null
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.order = () => q
      q.range = () => q
      q.limit = () => q
      q.eq = (c: string, v: unknown) => (filtros.push((l) => valorEm(l, c) === v), q)
      q.in = (c: string, vs: unknown[]) => (filtros.push((l) => vs.includes(valorEm(l, c))), q)
      q.gte = (c: string, v: string) => (filtros.push((l) => String(valorEm(l, c) ?? '') >= v), q)
      q.lte = (c: string, v: string) => (filtros.push((l) => String(valorEm(l, c) ?? '') <= v), q)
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
          r = { data: (tabelas[tabela] ?? []).filter((l) => filtros.every((f) => f(l))), error: null }
        }
        return Promise.resolve(r).then(ok, ko)
      }
      return q
    },
    rpc: jest.fn(async () => ({ data: [], error: null })),
  }
}

jest.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => createAdminClientMock() }))
jest.mock('@/app/obras/obras/_lib/enviar', () => ({ enviarEmail: (p: unknown) => enviarEmailMock(p) }))
jest.mock('@/app/obras/ciclo/_lib/hoje', () => ({ hojeSaoPaulo: () => '2026-12-07' }))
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
    ]
    errosDeLeitura.obras_obra = 'timeout'
    const r = await POST(requisicao({ tipo: 'extrato' }))
    expect(r.status).toBe(500)
    expect(enviarEmailMock).not.toHaveBeenCalled()
    expect(envios()).toEqual([
      expect.objectContaining({ cliente: 'DPSP', modo: 'ativo', resultado: 'nao_enviado', detalhe: expect.stringContaining('timeout') }),
      expect.objectContaining({ cliente: 'D1000', modo: 'ensaio', resultado: 'nao_enviado', detalhe: expect.stringContaining('timeout') }),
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
