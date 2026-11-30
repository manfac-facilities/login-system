/**
 * Testes do cliente: resolução do tipo de OS, paginação, varredura incremental
 * e normalização.
 *
 * A maioria dos casos injeta um `HttpField` de mentira, porque o assunto aqui é
 * a LÓGICA de varredura, não o transporte — esse já tem a suíte dele. O último
 * bloco fecha o circuito injetando o `fetch` em vez do http, para provar que a
 * varredura inteira (tipo de OS + páginas) respeita o 1 req/s de ponta a ponta.
 *
 * Nenhum teste desta pasta faz chamada real de rede.
 */

import { criarClienteField } from '../cliente'
import { ErroDaApiField, ErroDeTipoDeOs } from '../erros'
import type { HttpField, ParametrosDeBusca } from '../http'
import type { ListaField, OrdemField, TipoDeOsField } from '../tipos'

const CHAVE = 'chave-de-teste-sem-valor-real'

type Chamada = { caminho: string; parametros: ParametrosDeBusca }

/**
 * `HttpField` de mentira. `rotas` decide a resposta a partir do caminho e dos
 * parâmetros; `chamadas` guarda tudo, na ordem, para o teste conferir a query.
 */
function httpDeMentira(rotas: (caminho: string, parametros: ParametrosDeBusca) => unknown) {
  const chamadas: Chamada[] = []
  const http: HttpField = {
    get: async <T,>(caminho: string, parametros: ParametrosDeBusca = {}): Promise<T> => {
      chamadas.push({ caminho, parametros })
      return rotas(caminho, parametros) as T
    },
  }
  return { http, chamadas }
}

const TIPO_SPOT: TipoDeOsField = { id: 'MTox', name: 'Atividade Spot', archived: false }

function ordem(over: Partial<OrdemField> = {}): OrdemField {
  return {
    id: 'ord-1',
    identifier: '0226-014989',
    description: 'Forro do estoque caiu',
    customer: { id: 'cli-1' },
    location: { id: 'loc-1' },
    updatedAt: '2026-09-09T12:00:00Z',
    address: { street: 'Av. Paulista', number: '1000', city: 'São Paulo', state: 'SP' },
    ...over,
  }
}

/** Monta as rotas padrão: `/services` devolve o tipo Spot, `/orders` a lista dada. */
function rotasCom(ordens: OrdemField[], totalCount = ordens.length) {
  return (caminho: string, parametros: ParametrosDeBusca): unknown => {
    if (caminho === '/services') return { items: [TIPO_SPOT], totalCount: 1 }
    if (caminho === '/orders') {
      const offset = parametros.offset ?? 0
      const limit = parametros.limit ?? 100
      const pagina: ListaField<OrdemField> = { items: ordens.slice(offset, offset + limit), totalCount }
      return pagina
    }
    // Atividades alteradas (incremental): nenhuma, salvo quando o caso diz o contrário.
    if (caminho === '/tasks') return { items: [] }
    if (caminho.endsWith("/tasks")) {
      // Toda OS do teste tem uma atividade pendente, salvo quando o caso diz o contrario.
      return { items: [{ id: "t1", position: 1, status: "pending" }] }
    }
    throw new Error(`caminho inesperado no teste: ${caminho}`)
  }
}

describe('criarClienteField — resolver o tipo de OS por nome', () => {
  it('busca o id em /services e usa como service_id no filtro de /orders', async () => {
    const rede = httpDeMentira(rotasCom([ordem()]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await cliente.listarOsNormalizadas()

    expect(rede.chamadas[0].caminho).toBe('/services')
    expect(rede.chamadas[0].parametros.q).toBe('name:"Atividade Spot"')
    expect(rede.chamadas[1].caminho).toBe('/orders')
    expect(rede.chamadas[1].parametros.q).toContain('service_id:"MTox"')
  })

  it('guarda o id em cache: a segunda varredura não repete /services', async () => {
    const rede = httpDeMentira(rotasCom([ordem()]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await cliente.listarOsNormalizadas()
    await cliente.listarOsNormalizadas()

    expect(rede.chamadas.filter((c) => c.caminho === '/services')).toHaveLength(1)
  })

  it('aceita outro nome de tipo por configuração', async () => {
    const rede = httpDeMentira((caminho) => {
      if (caminho === '/services') return { items: [{ id: 'X', name: 'Manutenção' }], totalCount: 1 }
      return { items: [], totalCount: 0 }
    })
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http, nomeDoTipoDeOs: 'Manutenção' })

    await cliente.listarOsNormalizadas()

    expect(rede.chamadas[0].parametros.q).toBe('name:"Manutenção"')
  })

  it('lança ErroDeTipoDeOs quando nenhum tipo volta', async () => {
    const rede = httpDeMentira(() => ({ items: [], totalCount: 0 }))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await expect(cliente.listarOsNormalizadas()).rejects.toBeInstanceOf(ErroDeTipoDeOs)
  })

  it('aceita o único resultado mesmo sem casar byte a byte — a doc não promete match exato', async () => {
    const rede = httpDeMentira((caminho) => {
      if (caminho === '/services') return { items: [{ id: 'Y', name: 'atividade spot ' }], totalCount: 1 }
      return { items: [], totalCount: 0 }
    })
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await expect(cliente.resolverIdDoTipoDeOs()).resolves.toBe('Y')
  })

  it('escolhe o nome exato quando o filtro devolve vizinhos parecidos', async () => {
    const rede = httpDeMentira(() => ({
      items: [
        { id: 'A', name: 'Atividade Spot Emergencial' },
        { id: 'B', name: 'Atividade Spot' },
      ],
      totalCount: 2,
    }))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await expect(cliente.resolverIdDoTipoDeOs()).resolves.toBe('B')
  })

  it('prefere o tipo não arquivado quando dois têm o mesmo nome', async () => {
    const rede = httpDeMentira(() => ({
      items: [
        { id: 'VELHO', name: 'Atividade Spot', archived: true },
        { id: 'NOVO', name: 'Atividade Spot', archived: false },
      ],
      totalCount: 2,
    }))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await expect(cliente.resolverIdDoTipoDeOs()).resolves.toBe('NOVO')
  })

  it('para com ErroDeTipoDeOs quando a ambiguidade não tem desempate', async () => {
    const rede = httpDeMentira(() => ({
      items: [
        { id: 'A', name: 'Atividade Spot' },
        { id: 'B', name: 'Atividade Spot' },
      ],
      totalCount: 2,
    }))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const erro = await cliente.resolverIdDoTipoDeOs().catch((e: unknown) => e)

    expect(erro).toBeInstanceOf(ErroDeTipoDeOs)
    expect((erro as ErroDeTipoDeOs).candidatos).toEqual(['A', 'B'])
  })
})

describe('criarClienteField — paginação', () => {
  it('resolve uma página única sem pedir a segunda', async () => {
    const rede = httpDeMentira(rotasCom([ordem({ identifier: 'A' }), ordem({ identifier: 'B' })]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const os = await cliente.listarOsNormalizadas()

    expect(os.map((o) => o.os)).toEqual(['A', 'B'])
    expect(rede.chamadas.filter((c) => c.caminho === '/orders')).toHaveLength(1)
  })

  it('varre várias páginas e devolve tudo concatenado, na ordem', async () => {
    const ordens = Array.from({ length: 250 }, (_, i) => ordem({ id: `o${i}`, identifier: `OS-${i}` }))
    const rede = httpDeMentira(rotasCom(ordens))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const os = await cliente.listarOsNormalizadas()

    const paginas = rede.chamadas.filter((c) => c.caminho === '/orders')
    expect(paginas.map((c) => c.parametros.offset)).toEqual([0, 100, 200])
    expect(paginas.every((c) => c.parametros.limit === 100)).toBe(true)
    expect(os).toHaveLength(250)
    expect(os[0].os).toBe('OS-0')
    expect(os[249].os).toBe('OS-249')
  })

  it('não para por totalCount defasado quando a página ainda vem cheia', async () => {
    const ordens = Array.from({ length: 250 }, (_, i) =>
      ordem({ id: `o${i}`, identifier: `OS-${i}` }),
    )
    const rede = httpDeMentira(rotasCom(ordens, 200))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const os = await cliente.listarOsNormalizadas()

    expect(os).toHaveLength(250)
    expect(rede.chamadas.filter((c) => c.caminho === '/orders')).toHaveLength(3)
  })

  it('pede ordenação estável em toda página — sem sort, varredura longa pula ou repete registro', async () => {
    const ordens = Array.from({ length: 150 }, (_, i) => ordem({ id: `o${i}`, identifier: `OS-${i}` }))
    const rede = httpDeMentira(rotasCom(ordens))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await cliente.listarOsNormalizadas()

    const paginas = rede.chamadas.filter((c) => c.caminho === '/orders')
    expect(paginas.map((c) => c.parametros.sort)).toEqual(['id', 'id'])
  })

  it('devolve lista vazia sem pedir página nenhuma além da primeira', async () => {
    const rede = httpDeMentira(rotasCom([], 0))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await expect(cliente.listarOsNormalizadas()).resolves.toEqual([])
    expect(rede.chamadas.filter((c) => c.caminho === '/orders')).toHaveLength(1)
  })

  it('para quando a página vem incompleta, mesmo que totalCount prometa mais', async () => {
    const rede = httpDeMentira((caminho) => {
      if (caminho === '/services') return { items: [TIPO_SPOT], totalCount: 1 }
      return { items: [ordem()], totalCount: 9999 }
    })
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const os = await cliente.listarOsNormalizadas()

    expect(os).toHaveLength(1)
    expect(rede.chamadas.filter((c) => c.caminho === '/orders')).toHaveLength(1)
  })

  it('trata corpo sem items como erro de leitura, nunca como lista vazia', async () => {
    const rede = httpDeMentira((caminho) => {
      if (caminho === '/services') return { items: [TIPO_SPOT], totalCount: 1 }
      return { totalCount: 0 }
    })
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await expect(cliente.listarOsNormalizadas()).rejects.toThrow(/sem a lista items/i)
  })

  it('interrompe cedo quando a API ignora o offset e repete uma página cheia', async () => {
    const pagina = Array.from({ length: 10 }, (_, i) =>
      ordem({ id: `o${i}`, identifier: `OS-${i}` }),
    )
    const rede = httpDeMentira((caminho) => {
      if (caminho === '/services') return { items: [TIPO_SPOT], totalCount: 1 }
      return { items: pagina, totalCount: 999 }
    })
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http, tamanhoDaPagina: 10 })

    await expect(cliente.listarOsNormalizadas()).rejects.toThrow(/repetiu a página/i)
    expect(rede.chamadas.filter((c) => c.caminho === '/orders')).toHaveLength(2)
  })

  it('para com erro alto quando a varredura passa do teto de offset documentado', async () => {
    const ordens = Array.from({ length: 40 }, (_, i) => ordem({ id: `o${i}`, identifier: `OS-${i}` }))
    const rede = httpDeMentira(rotasCom(ordens))
    const cliente = criarClienteField({
      chaveApi: CHAVE,
      http: rede.http,
      tamanhoDaPagina: 10,
      offsetMaximo: 20,
    })

    await expect(cliente.listarOsNormalizadas()).rejects.toThrow(/offset/i)
  })
})

describe('criarClienteField — varredura incremental', () => {
  it('traduz "desde" no filtro updated_at>=, junto do service_id', async () => {
    const rede = httpDeMentira(rotasCom([ordem()]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await cliente.listarOsNormalizadas({ desde: '2026-09-01' })

    const pagina = rede.chamadas.find((c) => c.caminho === '/orders')
    expect(pagina?.parametros.q).toBe('service_id:"MTox" updated_at>=:2026-09-01')
  })

  it('aceita Date e manda ISO, para quem guardou a marca d\'água como objeto', async () => {
    const rede = httpDeMentira(rotasCom([ordem()]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await cliente.listarOsNormalizadas({ desde: new Date('2026-09-01T03:04:05.000Z') })

    const pagina = rede.chamadas.find((c) => c.caminho === '/orders')
    expect(pagina?.parametros.q).toContain('updated_at>=:2026-09-01T03:04:05.000Z')
  })

  it('sem "desde", não manda filtro de data nenhum', async () => {
    const rede = httpDeMentira(rotasCom([ordem()]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await cliente.listarOsNormalizadas()

    const paginas = rede.chamadas.filter((c) => c.caminho === '/orders')
    expect(paginas.map((c) => c.parametros.q)).toEqual(['service_id:"MTox"'])
  })

  /**
   * Bug de 21/09/2026 (docs/cliente/2026-09-21-os-cadastradas-no-field-nao-subiram.md):
   * OS recém-criada e nunca editada tem `updatedAt = null` no Field e não casa
   * com `updated_at>=`. A incremental precisa perguntar também por `created_at>=`.
   */
  function rotasPorFiltro(porUpdated: OrdemField[], porCreated: OrdemField[]) {
    return (caminho: string, parametros: ParametrosDeBusca): unknown => {
      if (caminho === '/orders') {
        const lista = (parametros.q ?? '').includes('created_at>=') ? porCreated : porUpdated
        const offset = parametros.offset ?? 0
        const limit = parametros.limit ?? 100
        return { items: lista.slice(offset, offset + limit), totalCount: lista.length }
      }
      return rotasCom([])(caminho, parametros)
    }
  }

  it('com "desde", também busca created_at>= e traz a OS nova com updatedAt null', async () => {
    const nova = ordem({
      id: 'ord-nova',
      identifier: '0926-013146',
      createdAt: '2026-09-21T13:48:02Z',
      updatedAt: null,
    })
    const rede = httpDeMentira(rotasPorFiltro([], [nova]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const os = await cliente.listarOsNormalizadas({ desde: '2026-09-21T13:00:00Z' })

    const qs = rede.chamadas.filter((c) => c.caminho === '/orders').map((c) => c.parametros.q)
    expect(qs).toEqual([
      'service_id:"MTox" updated_at>=:2026-09-21T13:00:00Z',
      'service_id:"MTox" created_at>=:2026-09-21T13:00:00Z',
    ])
    expect(os.map((o) => o.os)).toEqual(['0926-013146'])
    expect(os[0].atualizadoEm).toBeNull()
    expect(os[0].criadoEm).toBe('2026-09-21T13:48:02Z')
  })

  it('OS que casa nos dois filtros entra uma vez só', async () => {
    const editada = ordem({ id: 'ord-a', identifier: 'A', createdAt: '2026-09-21T14:01:02Z', updatedAt: '2026-09-21T14:02:03Z' })
    const antiga = ordem({ id: 'ord-b', identifier: 'B', createdAt: '2026-08-26T17:03:31Z', updatedAt: '2026-09-21T18:40:14Z' })
    const nova = ordem({ id: 'ord-c', identifier: 'C', createdAt: '2026-09-21T13:48:02Z', updatedAt: null })
    const rede = httpDeMentira(rotasPorFiltro([antiga, editada], [editada, nova]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const os = await cliente.listarOsNormalizadas({ desde: '2026-09-21T13:00:00Z' })

    expect(os.map((o) => o.idField)).toEqual(['ord-b', 'ord-a', 'ord-c'])
    // A situação é lida uma vez por OS, não uma por aparição.
    expect(rede.chamadas.filter((c) => c.caminho.startsWith('/orders/') && c.caminho.endsWith('/tasks'))).toHaveLength(3)
  })
})

/**
 * Bug de 30/11/2026 (OS 3318426): o Field não mexe no `updatedAt` da OS quando
 * só a ATIVIDADE muda, e é na atividade que mora a situação do critério de
 * entrada. A incremental precisa perguntar também por /tasks alteradas e reler
 * as OS delas.
 */
describe('criarClienteField — incremental relê OS cuja atividade mudou', () => {
  const AGORA = Date.parse('2026-11-30T14:00:00Z')

  function rotasComAtividades(opcoes: {
    porOrders?: OrdemField[]
    atividadesAlteradas: { id: string; order?: { id?: string | null } | null }[]
    avulsas: Record<string, OrdemField>
  }) {
    return (caminho: string, parametros: ParametrosDeBusca): unknown => {
      if (caminho === '/tasks') {
        const offset = parametros.offset ?? 0
        const limit = parametros.limit ?? 100
        return { items: opcoes.atividadesAlteradas.slice(offset, offset + limit) }
      }
      if (caminho.startsWith('/orders/') && !caminho.endsWith('/tasks')) {
        const id = decodeURIComponent(caminho.slice('/orders/'.length))
        return opcoes.avulsas[id] ?? null
      }
      return rotasCom(opcoes.porOrders ?? [])(caminho, parametros)
    }
  }

  it('traz a OS Spot cuja atividade mudou sem a OS mudar', async () => {
    const parada = ordem({ id: 'ord-9', identifier: '3318426', service: { id: 'MTox' }, updatedAt: '2026-11-30T12:18:02Z' })
    const rede = httpDeMentira(
      rotasComAtividades({ atividadesAlteradas: [{ id: 't9', order: { id: 'ord-9' } }], avulsas: { 'ord-9': parada } }),
    )
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http, agora: () => AGORA })

    const os = await cliente.listarOsNormalizadas({ desde: '2026-11-30T13:55:00Z' })

    expect(os.map((o) => o.os)).toEqual(['3318426'])
    expect(os[0].situacao).toBe('pending')
    // A marca d'água não pode andar pela atividade: a OS chega com o updatedAt dela.
    expect(os[0].atualizadoEm).toBe('2026-11-30T12:18:02Z')
  })

  it('descarta a OS de outro tipo: /tasks não filtra por tipo de OS', async () => {
    const manutencao = ordem({ id: 'ord-m', identifier: '1126-014587', service: { id: 'OUTRO' } })
    const rede = httpDeMentira(
      rotasComAtividades({ atividadesAlteradas: [{ id: 'tm', order: { id: 'ord-m' } }], avulsas: { 'ord-m': manutencao } }),
    )
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http, agora: () => AGORA })

    const os = await cliente.listarOsNormalizadas({ desde: '2026-11-30T13:55:00Z' })

    expect(os).toEqual([])
    // Descartada antes da normalização: nem a situação dela é lida.
    expect(rede.chamadas.some((c) => c.caminho === '/orders/ord-m/tasks')).toBe(false)
  })

  it('descarta a OS arquivada: ela travaria a herança da OS reaberta com o mesmo número', async () => {
    const arquivada = ordem({ id: 'ord-a', service: { id: 'MTox' }, archived: true })
    const rede = httpDeMentira(
      rotasComAtividades({ atividadesAlteradas: [{ id: 'ta', order: { id: 'ord-a' } }], avulsas: { 'ord-a': arquivada } }),
    )
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http, agora: () => AGORA })

    await expect(cliente.listarOsNormalizadas({ desde: '2026-11-30T13:55:00Z' })).resolves.toEqual([])
  })

  it('erro ao ler a OS da atividade derruba a varredura, como qualquer leitura do Field', async () => {
    const rede = httpDeMentira((caminho, parametros) => {
      if (caminho === '/orders/ord-x') throw new ErroDaApiField(422, 'id inválido', caminho)
      return rotasComAtividades({ atividadesAlteradas: [{ id: 'tx', order: { id: 'ord-x' } }], avulsas: {} })(
        caminho,
        parametros,
      )
    })
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http, agora: () => AGORA })

    await expect(cliente.listarOsNormalizadas({ desde: '2026-11-30T13:55:00Z' })).rejects.toBeInstanceOf(ErroDaApiField)
  })

  it('não relê a OS que já veio pelo filtro de /orders, nem a mesma OS duas vezes', async () => {
    const jaVeio = ordem({ id: 'ord-1', service: { id: 'MTox' } })
    const outra = ordem({ id: 'ord-2', identifier: '1126-018534', service: { id: 'MTox' } })
    const rede = httpDeMentira(
      rotasComAtividades({
        porOrders: [jaVeio],
        atividadesAlteradas: [
          { id: 'ta', order: { id: 'ord-1' } },
          { id: 'tb', order: { id: 'ord-2' } },
          { id: 'tc', order: { id: 'ord-2' } },
          { id: 'td', order: null },
        ],
        avulsas: { 'ord-2': outra },
      }),
    )
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http, agora: () => AGORA })

    const os = await cliente.listarOsNormalizadas({ desde: '2026-11-30T13:55:00Z' })

    expect(os.map((o) => o.idField)).toEqual(['ord-1', 'ord-2'])
    expect(rede.chamadas.filter((c) => c.caminho === '/orders/ord-1')).toHaveLength(0)
    expect(rede.chamadas.filter((c) => c.caminho === '/orders/ord-2')).toHaveLength(1)
  })

  it('a janela das atividades volta no máximo 15 minutos, mesmo com a marca d\'água parada há horas', async () => {
    const rede = httpDeMentira(rotasComAtividades({ atividadesAlteradas: [], avulsas: {} }))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http, agora: () => AGORA })

    await cliente.listarOsNormalizadas({ desde: '2026-11-29T21:26:59Z' })

    const tasks = rede.chamadas.filter((c) => c.caminho === '/tasks')
    expect(tasks.map((c) => c.parametros.q)).toEqual(['updated_at>=:2026-11-30T13:45:00.000Z'])
  })

  it('com a marca d\'água recente, a janela das atividades começa nela', async () => {
    const rede = httpDeMentira(rotasComAtividades({ atividadesAlteradas: [], avulsas: {} }))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http, agora: () => AGORA })

    await cliente.listarOsNormalizadas({ desde: '2026-11-30T13:55:00Z' })

    const tasks = rede.chamadas.filter((c) => c.caminho === '/tasks')
    expect(tasks.map((c) => c.parametros.q)).toEqual(['updated_at>=:2026-11-30T13:55:00Z'])
  })

  it('a varredura completa não consulta /tasks: ela já lê todas as OS do tipo', async () => {
    const rede = httpDeMentira(rotasComAtividades({ porOrders: [ordem()], atividadesAlteradas: [], avulsas: {} }))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http, agora: () => AGORA })

    await cliente.listarOsNormalizadas()

    expect(rede.chamadas.some((c) => c.caminho === '/tasks')).toBe(false)
  })
})

describe('criarClienteField — normalização', () => {
  it('mapeia identifier→os, description→descricao e guarda id, updatedAt e archived', async () => {
    const rede = httpDeMentira(rotasCom([ordem()]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http, estrategiaDeLoja: 'endereco' })

    const [os] = await cliente.listarOsNormalizadas()

    expect(os).toEqual({
      os: '0226-014989',
      descricao: 'Forro do estoque caiu',
      loja: 'Av. Paulista, 1000 - São Paulo/SP',
      cliente: null,
      idField: 'ord-1',
      atualizadoEm: '2026-09-09T12:00:00Z',
      criadoEm: null,
      archived: null,
      situacao: 'pending',
      osCliente: null,
    })
  })

  it('lê o campo personalizado "OS Cliente" de customFields pelo nome, não pela posição', async () => {
    const rede = httpDeMentira(
      rotasCom([
        ordem({
          customFields: [
            { name: 'Outro campo', type: 'question', value: 'nada a ver' },
            { name: 'OS Cliente - preencher se foi aberto sem OS', type: 'question', value: '0926-017378' },
          ],
        }),
      ]),
    )
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const [os] = await cliente.listarOsNormalizadas()

    expect(os.osCliente).toBe('0926-017378')
  })

  it('reconhece o nome do campo sem diferenciar maiúscula', async () => {
    const rede = httpDeMentira(
      rotasCom([ordem({ customFields: [{ name: 'os cliente - preencher se foi aberto sem os', value: 'X-1' }] })]),
    )
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const [os] = await cliente.listarOsNormalizadas()

    expect(os.osCliente).toBe('X-1')
  })

  it('"OS Cliente" vazio, só espaços, ausente ou não-texto vira null; preenchido vem sem as bordas', async () => {
    const rede = httpDeMentira(
      rotasCom([
        ordem({ id: 'a', identifier: 'A', customFields: [{ name: 'OS Cliente', value: '' }] }),
        ordem({ id: 'b', identifier: 'B', customFields: [{ name: 'OS Cliente', value: '   ' }] }),
        ordem({ id: 'c', identifier: 'C', customFields: [] }),
        ordem({ id: 'd', identifier: 'D' }),
        ordem({ id: 'e', identifier: 'E', customFields: [{ name: 'OS Cliente', value: 123 as never }] }),
        ordem({ id: 'f', identifier: 'F', customFields: [{ name: 'OS Cliente', value: '  0926-1  ' }] }),
      ]),
    )
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const os = await cliente.listarOsNormalizadas()

    expect(os.map((o) => o.osCliente)).toEqual([null, null, null, null, null, '0926-1'])
  })

  it('leva archived booleano da listagem até a OS normalizada', async () => {
    const rede = httpDeMentira(rotasCom([ordem({ archived: true })]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const [os] = await cliente.listarOsNormalizadas()

    expect(os.archived).toBe(true)
  })

  it('description null vira descricao null', async () => {
    const rede = httpDeMentira(rotasCom([ordem({ description: null })]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const [os] = await cliente.listarOsNormalizadas()

    expect(os.descricao).toBeNull()
  })

  it('description ausente do corpo também vira null, não undefined', async () => {
    const semDescricao: OrdemField = { id: 'ord-9', identifier: 'OS-9' }
    const rede = httpDeMentira(rotasCom([semDescricao]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const [os] = await cliente.listarOsNormalizadas()

    expect(os.descricao).toBeNull()
    expect('descricao' in os).toBe(true)
  })

  it('com a estratégia "endereco", address null vira loja null, sem quebrar a varredura', async () => {
    const rede = httpDeMentira(rotasCom([ordem({ address: null })]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http, estrategiaDeLoja: 'endereco' })

    const [os] = await cliente.listarOsNormalizadas()

    expect(os.loja).toBeNull()
  })

  it('updatedAt ausente vira null', async () => {
    const rede = httpDeMentira(rotasCom([ordem({ updatedAt: undefined })]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const [os] = await cliente.listarOsNormalizadas()

    expect(os.atualizadoEm).toBeNull()
  })

  it('sem configurar nada, a loja é o nome da localização, não o endereço (cliente, 16/09/2026)', async () => {
    const rede = httpDeMentira((caminho, parametros) => {
      if (caminho === '/customers/cli-1/locations/loc-1') return { id: 'loc-1', name: 'DP LEBLON 6' }
      return rotasCom([ordem()])(caminho, parametros)
    })
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const [os] = await cliente.listarOsNormalizadas()

    expect(os.loja).toBe('DP LEBLON 6')
  })

  it('o cliente vem do name de /customers/:id, com UM GET por cliente distinto (spec 29/09/2026)', async () => {
    const ordens = [
      ordem({ id: 'o1', identifier: 'OS-1', customer: { id: 'cli-1' } }),
      ordem({ id: 'o2', identifier: 'OS-2', customer: { id: 'cli-2' } }),
      ordem({ id: 'o3', identifier: 'OS-3', customer: { id: 'cli-1' } }),
      ordem({ id: 'o4', identifier: 'OS-4', customer: null }),
    ]
    const rede = httpDeMentira((caminho, parametros) => {
      if (caminho === '/customers/cli-1') return { id: 'cli-1', name: 'DPSP' }
      if (caminho === '/customers/cli-2') return { id: 'cli-2', name: 'D1000' }
      if (caminho.includes('/locations/')) return { name: 'LOJA' }
      return rotasCom(ordens)(caminho, parametros)
    })
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const os = await cliente.listarOsNormalizadas()

    expect(os.map((o) => o.cliente)).toEqual(['DPSP', 'D1000', 'DPSP', null])
    expect(rede.chamadas.filter((c) => /^\/customers\/[^/]+$/.test(c.caminho)).map((c) => c.caminho)).toEqual([
      '/customers/cli-1',
      '/customers/cli-2',
    ])
  })

  it('com a estratégia "localizacao", a loja vem do nome da localização', async () => {
    const rede = httpDeMentira((caminho, parametros) => {
      if (caminho === '/customers/cli-1/locations/loc-1') return { id: 'loc-1', name: 'DP BAIRRO DE FATIMA' }
      return rotasCom([ordem()])(caminho, parametros)
    })
    const cliente = criarClienteField({
      chaveApi: CHAVE,
      http: rede.http,
      estrategiaDeLoja: 'localizacao',
    })

    const [os] = await cliente.listarOsNormalizadas()

    expect(os.loja).toBe('DP BAIRRO DE FATIMA')
  })
})

describe('criarClienteField — o circuito fechado, com fetch injetado', () => {
  it('a varredura inteira respeita 1 req/s, contando /services e cada página', async () => {
    let t = 0
    const instantes: number[] = []
    const ordens = Array.from({ length: 3 }, (_, i) => ordem({ id: `o${i}`, identifier: `OS-${i}` }))

    const buscar = async (url: string) => {
      instantes.push(t)
      const alvo = new URL(url)
      const corpo = alvo.pathname.endsWith('/tasks')
        ? { items: [{ id: 't1', position: 1, status: 'pending' }] }
        : alvo.pathname.startsWith('/services')
        ? { items: [TIPO_SPOT], totalCount: 1 }
        : {
            items: ordens.slice(Number(alvo.searchParams.get('offset') ?? 0), Number(alvo.searchParams.get('offset') ?? 0) + 2),
            totalCount: 3,
          }
      return {
        status: 200,
        headers: { get: () => null },
        json: async () => corpo,
        text: async () => JSON.stringify(corpo),
      }
    }

    const cliente = criarClienteField({
      chaveApi: CHAVE,
      buscar,
      tamanhoDaPagina: 2,
      agora: () => t,
      dormir: async (ms: number) => {
        t += ms
      },
    })

    const os = await cliente.listarOsNormalizadas()

    expect(os).toHaveLength(3)
    // /services, página 1, página 2, UMA localização e UM cliente (as 3 OS são
    // da mesma loja e do mesmo cliente, o cache segura as outras duas) e a
    // situação de cada uma das 3 OS — um segundo entre cada, sem exceção: o
    // limitador vale para tudo.
    expect(instantes).toEqual([0, 1000, 2000, 3000, 4000, 5000, 6000, 7000])
  })
})

describe('criarClienteField — o cache do tipo de OS não memoriza fracasso', () => {
  it('depois de um erro em /services, a varredura seguinte pergunta de novo', async () => {
    let vaiFalhar = true
    const rede = httpDeMentira((caminho, parametros) => {
      if (caminho === '/services' && vaiFalhar) {
        vaiFalhar = false
        throw new ErroDaApiField(500, null, '/services')
      }
      return rotasCom([ordem()])(caminho, parametros)
    })
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await expect(cliente.resolverIdDoTipoDeOs()).rejects.toBeInstanceOf(ErroDaApiField)
    // Se a promessa falha ficasse no cache, um 429 na primeira tentativa
    // condenaria o processo inteiro a nunca mais resolver o tipo de OS.
    await expect(cliente.resolverIdDoTipoDeOs()).resolves.toBe('MTox')
  })
})


describe("criarClienteField - situacao da ultima atividade", () => {
  it("preenche a situacao lendo as atividades da OS", async () => {
    const rede = httpDeMentira((caminho, parametros) => {
      if (caminho.endsWith("/tasks")) {
        return { items: [{ id: "t1", position: 1, status: "done" }, { id: "t2", position: 2, status: "scheduled" }] }
      }
      return rotasCom([ordem()])(caminho, parametros)
    })
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    const os = await cliente.listarOsNormalizadas()

    expect(os[0].situacao).toBe("scheduled")
  })

  it("pergunta as atividades de cada OS, uma vez por OS", async () => {
    const rede = httpDeMentira(rotasCom([ordem({ id: "a" }), ordem({ id: "b", identifier: "OS-B" })]))
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await cliente.listarOsNormalizadas()

    const tasks = rede.chamadas.filter((c) => c.caminho.endsWith("/tasks"))
    expect(tasks).toHaveLength(2)
    expect(tasks[0].caminho).toContain("a")
    expect(tasks[1].caminho).toContain("b")
  })

  it("falha ao ler as atividades interrompe a varredura antes de devolver OS parciais", async () => {
    const rede = httpDeMentira((caminho, parametros) => {
      if (caminho === '/orders/b/tasks') throw new Error('429 Too Many Requests')
      return rotasCom([ordem({ id: 'a' }), ordem({ id: 'b', identifier: 'OS-B' })])(caminho, parametros)
    })
    const cliente = criarClienteField({ chaveApi: CHAVE, http: rede.http })

    await expect(cliente.listarOsNormalizadas()).rejects.toThrow(/b.*429/)
    expect(rede.chamadas.filter((c) => c.caminho.endsWith('/tasks'))).toHaveLength(2)
  })
})
