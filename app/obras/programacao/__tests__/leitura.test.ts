import { COLUNAS_OBRA, lerAtividadesField, lerBaseSpot, lerEquipesCadastro } from '../_lib/leitura'
import { HOJE } from './fixtures/os'

type R = { data: unknown; error: { message: string } | null }

/**
 * Cliente falso encadeável (o de `app/obras/ciclo/__tests__/leitura.test.ts`, estendido): qualquer método devolve a
 * própria consulta e fica registrado em `chamadas[tabela]`; `await` resolve na resposta da tabela, com os `.eq()`
 * aplicados sobre as linhas que têm o campo, como o banco faria. Um cliente por papel (sessão e service role), para
 * provar qual tabela foi lida por qual.
 */
function fake(tabelas: Record<string, R>, rpcResp?: R) {
  const chamadas: Record<string, unknown[][]> = {}
  const rpcs: unknown[][] = []
  const sb = {
    rpc(nome: string, args: unknown) {
      rpcs.push([nome, args])
      return Promise.resolve(rpcResp ?? { data: [], error: null })
    },
    from(t: string) {
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'neq', 'in', 'not', 'gte', 'lt', 'ilike', 'order', 'range', 'limit']) {
        q[m] = (...a: unknown[]) => {
          ;(chamadas[t] ??= []).push([m, ...a])
          return q
        }
      }
      q.then = (ok: (r: R) => unknown, ko: (e: unknown) => unknown) => {
        let r = tabelas[t] ?? { data: [], error: null }
        if (Array.isArray(r.data)) {
          const eqs = (chamadas[t] ?? []).filter((f) => f[0] === 'eq')
          r = { ...r, data: r.data.filter((l: Record<string, unknown>) => eqs.every(([, c, v]) => !(String(c) in l) || l[String(c)] === v)) }
        }
        return Promise.resolve(r).then(ok, ko)
      }
      return q
    },
  }
  return { sb: sb as never, chamadas, rpcs }
}

const ok = (data: unknown): R => ({ data, error: null })
const falha: R = { data: null, error: { message: 'boom' } }

const obra = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  os: `OS-${id}`,
  loja: `LOJA ${id}`,
  cliente: 'DPSP',
  etapa: 'andamento',
  valor: '1500.50',
  equipe: 'MANFAC - 20',
  pcm: 'YURI',
  inicio_plan: '2026-12-01',
  duracao: 5,
  desde_etapa: '2026-11-30',
  modalidade: 'spot',
  fat_nfse: null,
  ...over,
})

const tabelasBase = (over: Record<string, R> = {}) => ({
  obras_obra: ok([obra('a'), obra('b')]),
  obras_remarcacao: ok([{ obra_id: 'a' }, { obra_id: 'a' }, { obra_id: 'z' }]),
  obras_pessoa: ok([{ chave: 'YURI', nome: 'Yuri Moreira', iniciais: 'YM' }]),
  ...over,
})

describe('lerBaseSpot', () => {
  it('programação: só SPOT nas quatro etapas, só as colunas da spec, remarcações contadas por OS', async () => {
    const { sb, chamadas: filtros } = fake(tabelasBase())
    const r = await lerBaseSpot(sb, 'programacao', HOJE)
    expect(filtros.obras_obra).toContainEqual(['select', COLUNAS_OBRA])
    expect(filtros.obras_obra).toContainEqual(['eq', 'modalidade', 'spot'])
    expect(filtros.obras_obra).toContainEqual(['in', 'etapa', ['definir', 'levantamento', 'andamento', 'paralisado']])
    expect(filtros.obras_obra.filter((f) => f[0] === 'select')).toEqual([['select', COLUNAS_OBRA]])
    expect(COLUNAS_OBRA).toBe('id, os, loja, cliente, etapa, valor, equipe, pcm, inicio_plan, duracao, desde_etapa, modalidade, fat_nfse')
    expect(filtros.obras_remarcacao).toContainEqual(['select', 'obra_id'])
    expect(filtros.obras_pessoa).toEqual(expect.arrayContaining([['select', 'chave, nome, iniciais'], ['eq', 'area', 'Obras']]))
    expect('data' in r && r.data.oss.map((o) => o.id)).toEqual(['a', 'b'])
    expect('data' in r && r.data.oss.map((o) => o.remarcacoes)).toEqual([2, 0])
    expect('data' in r && r.data.oss[0].valor).toBe(1500.5)
    expect('data' in r && r.data.oss[0].coluna).toBe('execucao')
    expect('data' in r && r.data.pessoas.YURI.nome).toBe('Yuri Moreira')
  })

  it('batimento: carteira aberta (etapa fora de faturado e cancelado)', async () => {
    const { sb, chamadas: filtros } = fake(tabelasBase({ obras_obra: ok([obra('a', { etapa: 'pendFat' })]) }))
    const r = await lerBaseSpot(sb, 'batimento', HOJE)
    expect(filtros.obras_obra).toContainEqual(['not', 'etapa', 'in', '(faturado,cancelado)'])
    expect(filtros.obras_obra).toContainEqual(['eq', 'modalidade', 'spot'])
    expect(filtros.obras_obra).toContainEqual(['select', COLUNAS_OBRA])
    expect(filtros.obras_obra.some((f) => f[0] === 'in')).toBe(false)
    expect('data' in r && r.data.oss.map((o) => o.etapa)).toEqual(['pendFat'])
  })

  it('erro nas OS ou nas remarcações devolve erro, sem números; erro nas pessoas devolve mapa vazio e loga no servidor', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    const semOs = await lerBaseSpot(fake(tabelasBase({ obras_obra: falha })).sb, 'programacao', HOJE)
    expect(semOs).toEqual({ error: 'Falha ao ler as OS SPOT: boom' })
    expect('data' in semOs).toBe(false)

    const semRemarcacoes = await lerBaseSpot(fake(tabelasBase({ obras_remarcacao: falha })).sb, 'batimento', HOJE)
    expect(semRemarcacoes).toEqual({ error: 'Falha ao ler as remarcações: boom' })
    expect('data' in semRemarcacoes).toBe(false)

    const semPessoas = await lerBaseSpot(fake(tabelasBase({ obras_pessoa: falha })).sb, 'programacao', HOJE)
    expect('data' in semPessoas && semPessoas.data.pessoas).toEqual({})
    expect('data' in semPessoas && semPessoas.data.oss.map((o) => o.remarcacoes)).toEqual([2, 0])
    expect(log).toHaveBeenCalledWith('[obras/programacao] falha ao ler obras_pessoa:', 'boom')
    log.mockRestore()
  })
})

describe('lerBaseSpot — soma da nota', () => {
  it('lê a soma das OS com nota: o rpc recebe só os ids com fat_nfse; erro deixa null e a tela segue', async () => {
    const tabelas = tabelasBase({ obras_obra: ok([obra('a', { fat_nfse: '0000000001831, ,' }), obra('b'), obra('c', { fat_nfse: ' , ' })]) })
    const { sb, rpcs } = fake(tabelas, ok([{ obra_id: 'a', faturado_centavos: '150050' }]))
    const r = await lerBaseSpot(sb, 'programacao', HOJE)
    expect(rpcs).toEqual([['obras_ciclo_faturado_lote', { p_obras: ['a'] }]])
    expect('data' in r && r.data.oss.map((o) => o.faturadoCentavos)).toEqual([150050, 0, 0])
    expect('data' in r && r.data.oss[0].fatNfse).toBe('0000000001831, ,')

    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    const f = fake(tabelas, falha)
    const e = await lerBaseSpot(f.sb, 'programacao', HOJE)
    expect('data' in e && e.data.oss.map((o) => o.faturadoCentavos)).toEqual([null, 0, 0])
    expect('error' in e).toBe(false)
    expect(log).toHaveBeenCalled()
    log.mockRestore()
  })

  it('sem nota em nenhuma OS não chama o rpc', async () => {
    const { sb, rpcs } = fake(tabelasBase())
    await lerBaseSpot(sb, 'programacao', HOJE)
    expect(rpcs).toEqual([])
  })
})

describe('lerEquipesCadastro', () => {
  it('equipes ativas e inativas pelo service role, em nome canônico; erro devolve null', async () => {
    const admin = fake({ equipes: ok([{ codigo: 'MANFAC - 21', ativo: false }, { codigo: 'MANFAC-03', ativo: true }]) })
    expect(await lerEquipesCadastro(admin.sb)).toEqual({ ativas: ['MANFAC - 3'], inativas: ['MANFAC - 21'] })
    expect(admin.chamadas.equipes).toContainEqual(['select', 'codigo, ativo'])
    expect(Object.keys(admin.chamadas)).toEqual(['equipes'])

    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    expect(await lerEquipesCadastro(fake({ equipes: falha }).sb)).toBeNull()
    expect(log).toHaveBeenCalledWith('[obras/programacao] falha ao ler o cadastro de equipes:', 'boom')
    log.mockRestore()
  })
})

describe('lerAtividadesField', () => {
  const atividade = (id: string, order_id: string, os: string, scheduled_at = '2026-12-03T12:00:00Z') => ({
    id,
    order_id,
    scheduled_at,
    technicians: { name: 'MANFAC-1' },
    work_orders: { field_identifier: os },
  })

  it('Field: janela de 14 dias de São Paulo, sem arquivadas nem canceladas, só técnicos MANFAC, só as colunas necessárias', async () => {
    const admin = fake({ activities: ok([]) })
    const sessao = fake({ obras_obra: ok([]) })
    const chamadasAdmin = admin.chamadas
    const chamadasSessao = sessao.chamadas
    await lerAtividadesField(admin.sb, sessao.sb, HOJE)
    expect(chamadasAdmin.activities).toEqual(
      expect.arrayContaining([
        ['select', 'id, order_id, scheduled_at, technicians!inner(name), work_orders(field_identifier)'],
        ['eq', 'archived', false],
        ['neq', 'status', 'canceled'],
        ['ilike', 'technicians.name', 'MANFAC%'],
        ['gte', 'scheduled_at', '2026-12-03T00:00:00-03:00'],
        ['lt', 'scheduled_at', '2026-12-17T00:00:00-03:00'],
      ]),
    )
    expect(chamadasAdmin.activities.filter((f) => f[0] === 'select')).toHaveLength(1)
    expect(chamadasSessao.obras_obra).toEqual(expect.arrayContaining([['select', 'field_id, modalidade'], ['not', 'field_id', 'is', null]]))
    expect(chamadasSessao.obras_obra.filter((f) => f[0] === 'select')).toHaveLength(1)
    expect(Object.keys(chamadasAdmin)).toEqual(['activities'])
    expect(Object.keys(chamadasSessao)).toEqual(['obras_obra'])
  })

  it('Field: atividade de OS SPOT do hub vira "spot", de OBRA vira "obra", sem vínculo vira "manutencao"', async () => {
    const admin = fake({
      activities: ok([
        atividade('1', 'W1', '111'),
        atividade('2', 'W2', '222', '2026-12-03T13:00:00Z'),
        atividade('3', 'W3', '333', '2026-12-04T02:30:00Z'),
      ]),
    })
    const sessao = fake({ obras_obra: ok([{ field_id: 'W1', modalidade: 'spot' }, { field_id: 'W2', modalidade: 'obra' }]) })
    const r = await lerAtividadesField(admin.sb, sessao.sb, HOJE)
    expect(r).toEqual([
      { equipe: 'MANFAC - 1', dia: '2026-12-03', tipo: 'spot', os: '111' },
      { equipe: 'MANFAC - 1', dia: '2026-12-03', tipo: 'obra', os: '222' },
      { equipe: 'MANFAC - 1', dia: '2026-12-03', tipo: 'manutencao', os: '333' },
    ])
    expect(r!.map((a) => Object.keys(a).sort())).toEqual([
      ['dia', 'equipe', 'os', 'tipo'],
      ['dia', 'equipe', 'os', 'tipo'],
      ['dia', 'equipe', 'os', 'tipo'],
    ])
  })

  it('Field: técnico e OS embutidos como lista são lidos pelo primeiro item', async () => {
    const admin = fake({
      activities: ok([
        { id: '1', order_id: 'W9', scheduled_at: '2026-12-05T12:00:00Z', technicians: [{ name: 'manfac 06' }], work_orders: [{ field_identifier: '999' }] },
      ]),
    })
    const r = await lerAtividadesField(admin.sb, fake({ obras_obra: ok([]) }).sb, HOJE)
    expect(r).toEqual([{ equipe: 'MANFAC - 6', dia: '2026-12-05', tipo: 'manutencao', os: '999' }])
  })

  it('Field: erro em activities ou no vínculo devolve null (nunca lista vazia) e loga no servidor', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    const vinculo = fake({ obras_obra: ok([]) })
    expect(await lerAtividadesField(fake({ activities: falha }).sb, vinculo.sb, HOJE)).toBeNull()

    const atividades = fake({ activities: ok([atividade('1', 'W1', '111')]) })
    expect(await lerAtividadesField(atividades.sb, fake({ obras_obra: falha }).sb, HOJE)).toBeNull()
    expect(log).toHaveBeenCalledTimes(2)
    expect(log).toHaveBeenCalledWith('[obras/programacao] falha ao ler as atividades do Field (ou o vínculo field_id):', 'boom')
    log.mockRestore()
  })
})
