/**
 * Testes de composição da Ficha (`../_ficha.tsx`).
 *
 * Diferente de `_blocos-editaveis.test.tsx` (testa cada bloco isolado),
 * este arquivo renderiza a `<Ficha>` inteira — é o único jeito de testar
 * como os pedaços se encaixam: a esteira (item 7 da revisão de 20/09) e a
 * ligação do histórico (item 1) só aparecem no encaixe, não em cada peça.
 *
 * Padrão de fixture de `app/obras/__tests__/tipos.test.ts` (`obraRow` +
 * `derivar`): a Ficha só aceita `Obra`, o tipo já derivado.
 */

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// `_ficha.tsx` importa as Server Actions de verdade de `./_actions` (R17 do
// header do arquivo: "as actions entram nos blocos por prop", e é esta tela
// que faz a ligação). Sem mocks aqui, `_actions.ts` puxa `next/cache`, que
// puxa internals do servidor Next que pedem `TextEncoder` — ausente no
// ambiente jsdom do Jest. Mesmo padrão de `app/obras/__tests__/ficha.test.ts`.
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/auth/systemAccess', () => ({ hasSystemAccess: jest.fn() }))

import Ficha from '../_ficha'
import { derivar, type ObraRow } from '../../../_lib/tipos'
import type { LinhaHistorico } from '../../../_lib/historico'

const HOJE = '2026-09-21'

function obraRow(over: Partial<ObraRow> = {}): ObraRow {
  return {
    id: 'o1',
    os: '0226-014989',
    loja: 'DP BAIRRO DE FATIMA',
    cliente: null,
    descricao: 'Forro do estoque caiu',
    tipo: 'TELHADO',
    valor: 28520.46,
    origem: 'Sistema DPSP',
    fonte: 'field',
    field_id: null,
    field_ausente_desde: null,
    field_ausente_em: null,
    modalidade: 'spot',
    data_base: null,
    engenheiro_email: null,
    atividade_trava: null,
    analista_cliente: 'LEANDRO',
    pcm: 'YURI',
    equipe: 'MANFAC-7',
    os_aprovada: true,
    liberado_por: 'LEANDRO',
    liberado_em: '2026-08-20',
    etapa: 'andamento',
    bloqueio: 'Sem bloqueio',
    mau_uso: false,
    prioridade: 'Normal',
    aprovacao: '2026-04-30',
    inicio_plan: '2026-08-19',
    inicio_real: '2026-08-19',
    duracao: 7,
    fim_real: null,
    desde_etapa: null,
    marco_exec_fim: null,
    marco_relatorio: null,
    marco_os_aprov: null,
    marco_fechou_os: null,
    marco_liberou_fat: null,
    marco_faturou: null,
    pendencia: null,
    pend_resp: null,
    pend_prazo: null,
    prox_acao: null,
    atualizacao: '2026-08-20',
    nao_andou_seguidos: 0,
    bloqueada_dias: 0,
    criado_por: null,
    created_at: '2026-08-01T00:00:00Z',
    updated_at: null,
    ...over,
  }
}

/** As props mínimas de `<Ficha>` — os blocos vazios (`[]`/`{}`) bastam para o
 * que este arquivo confere: a esteira e o bloco de histórico. */
function fichaProps(overObra: Partial<ObraRow> = {}, historico: LinhaHistorico[] = []) {
  return {
    obra: derivar(obraRow(overObra), HOJE),
    diario: [],
    remarcacoes: [],
    tarefas: [],
    pessoas: {},
    fotos: {},
    responsaveis: [],
    equipes: [],
    analistasCliente: [],
    motivos: [],
    hoje: HOJE,
    historico,
  }
}

describe('Caixa de atraso — último dia do prazo (decisão B8, 03/12/2026)', () => {
  // Sem aprovação e com liberação/entrada recentes: a obra não é crítica, e a caixa que aparece é a de atraso.
  const recente = { aprovacao: null, liberado_em: '2026-09-15', created_at: '2026-09-15T12:00:00Z' }

  test('no último dia do prazo não há caixa de atraso', () => {
    // 19/09 com 3 dias: último dia 21/09 = hoje
    render(<Ficha {...fichaProps({ ...recente, inicio_plan: '2026-09-19', inicio_real: '2026-09-19', duracao: 3 })} />)
    expect(screen.queryByText('Passou da duração planejada.')).not.toBeInTheDocument()
  })

  test('no dia seguinte: 1 dia além do prazo, "deveria ter terminado em" o último dia', () => {
    // 18/09 com 3 dias: último dia 20/09; hoje 21/09
    render(<Ficha {...fichaProps({ ...recente, inicio_plan: '2026-09-18', inicio_real: '2026-09-18', duracao: 3 })} />)
    expect(screen.getByText('Passou da duração planejada.')).toBeInTheDocument()
    expect(screen.getByText('dias além do prazo').previousSibling).toHaveTextContent('1')
    expect(screen.getByText(/deveria ter terminado em/).textContent).toContain('deveria ter terminado em 20/09/2026.')
  })
})

describe('Quadro "Pedir a partir desta OS" (spec 01/11/2026)', () => {
  it('obra ativa: os 4 links, em nova aba, com a obra', () => {
    const { container } = render(<Ficha {...fichaProps()} />)
    const esperado: Record<string, string> = {
      'Pedir material': '/compras/solicitacoes/nova?obra=o1',
      'Pedir pagamento': '/financeiro/solicitacoes/nova?obra=o1',
      'Pedir medição': '/fornecedores/medicoes/nova?obra=o1',
      'Nova locação': '/compras/solicitacoes/nova?obra=o1&tipo=locacao',
    }
    for (const [nome, href] of Object.entries(esperado)) {
      const link = screen.getByRole('link', { name: new RegExp(nome) })
      expect(link).toHaveAttribute('href', href)
      expect(link).toHaveAttribute('target', '_blank')
      expect(link.getAttribute('rel')).toContain('noopener')
    }
    expect(container).toHaveTextContent('Pedir a partir desta OS')
    expect(container).toHaveTextContent('Cada botão abre o outro sistema em nova aba, já com esta OS.')
  })

  it('obra cancelada: o link não existe', () => {
    render(
      <Ficha
        {...fichaProps({
          etapa: 'cancelado',
          cancelado_por: 'cliente',
          cancelado_obs: 'Loja suspendeu a reforma.',
          cancelado_em: '2026-09-23T13:42:00Z',
          cancelado_quem: 'rafael.souza@manfac.com.br',
          cancelado_etapa_anterior: 'andamento',
        })}
      />
    )
    expect(screen.queryByRole('link', { name: /Pedir material/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Nova locação/ })).not.toBeInTheDocument()
  })

  it('SPOT com financeiro: o bloco aparece, inclusive em OS cancelada; sem financeiro, não', () => {
    const { rerender } = render(<Ficha {...fichaProps()} />)
    expect(screen.queryByRole('region', { name: 'Financeiro da OS' })).not.toBeInTheDocument()
    rerender(<Ficha {...fichaProps({ etapa: 'cancelado', cancelado_por: 'cliente', cancelado_em: '2026-09-23T13:42:00Z', cancelado_etapa_anterior: 'andamento' })} financeiro={{ ok: false, motivo: 'leitura' }} />)
    expect(screen.getByRole('region', { name: 'Financeiro da OS' })).toBeInTheDocument()
  })
})

describe('Histórico de alterações (item 1 da revisão de 20/09)', () => {
  it('a ficha renderiza o bloco de histórico com as linhas recebidas por prop', () => {
    const linhas: LinhaHistorico[] = [
      {
        id: 'h1',
        obra_id: 'o1',
        bloco: 'Cronograma',
        campo: 'prioridade',
        de: 'Normal',
        para: 'Urgente',
        motivo: null,
        quem: 'yuri@manfac.com.br',
        created_at: '2026-08-01T09:00:00Z',
      },
    ]
    render(<Ficha {...fichaProps({}, linhas)} />)
    const titulo = screen.getByText('Histórico de alterações')
    expect(titulo).toBeInTheDocument()
    // Escopado à seção do histórico: "Prioridade" e "Normal" também aparecem
    // no bloco Cronograma (rótulo do campo e valor atual da obra).
    const secao = titulo.closest('section') as HTMLElement
    expect(within(secao).getByText(/Prioridade/)).toBeInTheDocument()
    expect(within(secao).getByText('Urgente', { selector: 'b' })).toBeInTheDocument()
  })

  it('sem linhas, o bloco de histórico ainda aparece com a linha de entrada', () => {
    render(<Ficha {...fichaProps()} />)
    expect(screen.getByText('Histórico de alterações')).toBeInTheDocument()
    expect(screen.getByText(/nenhuma alteração/i)).toBeInTheDocument()
  })
})

describe('Esteira — faturamento (NFS-e, pedido e folhas)', () => {
  it('obra faturada mostra NFS-e, pedido e folhas do faturamento', () => {
    render(
      <Ficha
        {...fichaProps({
          etapa: 'faturado',
          marco_faturou: '2026-10-20',
          fat_nfse: '1481',
          fat_pedido: '4500742666',
          fat_folhas: '1000678401/1000678402',
        })}
      />,
    )
    expect(
      screen.getByText('NFS-e 1481 · Pedido 4500742666 · Folha(s) 1000678401/1000678402'),
    ).toBeInTheDocument()
  })

  it('obra sem faturamento não mostra a linha', () => {
    render(<Ficha {...fichaProps({ etapa: 'pendFat' })} />)
    expect(screen.queryByText(/NFS-e/)).not.toBeInTheDocument()
  })

  it('antes de o passo Faturado chegar, a NF não aparece crua (só "NF 1831 já emitida")', () => {
    render(<Ficha {...fichaProps({ etapa: 'andamento', fat_nfse: '0000000001831', fat_pedido: '4500742666' })} somaLote={2852046} />)
    expect(screen.queryByText(/NFS-e 0000000001831/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Pedido 4500742666/)).not.toBeInTheDocument()
    expect(screen.getByText('NF 1831 já emitida')).toBeInTheDocument()
  })
})

describe('Esteira — selo "a obra está aqui" (item 7 da revisão de 20/09)', () => {
  // As duas obras destes testes já saíram de campo (`marco_exec_fim`
  // preenchido): isola a contagem no PASSO ZERO ("Execução em campo", que é
  // 'atual' sempre que `marco_exec_fim` falta, fora do laço de `ESTEIRA`) do
  // que o laço de `ESTEIRA` (relatório → aprovarOS → fecharOS → pendFat →
  // faturado) decide sozinho.
  const POS_CAMPO = { marco_exec_fim: '2026-08-24', marco_relatorio: '2026-08-25' }

  it('etapa parada em aprovarOS com OS já aprovada ainda marca ESSE passo como atual', () => {
    // Combinação que disparava o bug: `_etapa.tsx` troca a etapa livremente
    // (sem trava por papel), então uma obra pode ficar PARADA em `aprovarOS`
    // com `os_aprovada = true` mas `marco_os_aprov` ainda não preenchido (o
    // satélite não sincronizou — R7 espera os três juntos, mas nada no banco
    // IMPEDE o descompasso). Antes do fix, isso caía sempre no ramo do
    // desvio "pulado" e NENHUM passo da esteira recebia o selo.
    render(
      <Ficha
        {...fichaProps({
          ...POS_CAMPO,
          etapa: 'aprovarOS',
          os_aprovada: true,
          aprovacao: '2026-08-20',
          marco_os_aprov: null,
        })}
      />
    )
    expect(screen.getAllByText('a obra está aqui')).toHaveLength(1)
  })

  it('etapa parada em aprovarOS com marco_os_aprov JÁ preenchido continua marcada como atual', () => {
    // Bug da revisão independente de 21/09: `estado` calculava `data ?
    // 'feito' : etapa === k ? 'atual' : 'futuro'` — se o marco do passo em
    // que a obra ESTÁ já tem data (o satélite marco_os_aprov sincronizou
    // antes da troca de etapa, ou foi preenchido por outro caminho), o passo
    // vira 'feito' e nenhum recebe o selo "a obra está aqui". A etapa atual
    // tem que ganhar prioridade sobre o marco preenchido.
    render(
      <Ficha
        {...fichaProps({
          ...POS_CAMPO,
          etapa: 'aprovarOS',
          os_aprovada: true,
          aprovacao: '2026-08-20',
          marco_os_aprov: '2026-08-21',
        })}
      />
    )
    expect(screen.getAllByText('a obra está aqui')).toHaveLength(1)
  })

  it('o desvio "Executado - pendente aprovação OS" continua desenhado, apagado, quando a etapa já passou dele', () => {
    // Regressão: o caminho ORIGINAL do desvio (obra que pulou aprovarOS de
    // verdade, porque a OS já estava aprovada antes do relatório) continua
    // funcionando depois do fix.
    render(
      <Ficha
        {...fichaProps({
          ...POS_CAMPO,
          etapa: 'fecharOS',
          os_aprovada: true,
          aprovacao: '2026-08-20',
          marco_os_aprov: '2026-08-20',
        })}
      />
    )
    expect(screen.getByText(/Desvio não usado/)).toBeInTheDocument()
    expect(screen.getAllByText('a obra está aqui')).toHaveLength(1)
  })
})

describe('Nome do desvio e "Fechar OS sempre existe" (ajuste 1, 23/09)', () => {
  const POS_CAMPO = { marco_exec_fim: '2026-08-24', marco_relatorio: '2026-08-25' }
  const DIRETO = {
    ...POS_CAMPO,
    etapa: 'fecharOS' as const,
    os_aprovada: true,
    aprovacao: '2026-08-20',
    marco_os_aprov: '2026-08-20',
  }

  it('o nome antigo "Pendente fechamento" não aparece em lugar nenhum da ficha', () => {
    render(<Ficha {...fichaProps({ ...POS_CAMPO, etapa: 'aprovarOS' })} />)
    expect(screen.queryByText(/Pendente fechamento/)).not.toBeInTheDocument()
    expect(screen.getAllByText(/Executado - pendente aprovação OS/).length).toBeGreaterThan(0)
  })
  it('caminho direto: o desvio pulado usa o nome novo', () => {
    render(<Ficha {...fichaProps(DIRETO)} />)
    expect(screen.getByText(/Desvio não usado/)).toBeInTheDocument()
    expect(screen.queryByText(/Pendente fechamento/)).not.toBeInTheDocument()
  })
  it('"Fechar OS" leva o selo "sempre existe" nos dois caminhos', () => {
    const { unmount } = render(<Ficha {...fichaProps({ ...POS_CAMPO, etapa: 'aprovarOS' })} />)
    expect(screen.getByText('sempre existe')).toBeInTheDocument()
    unmount()
    render(<Ficha {...fichaProps(DIRETO)} />)
    expect(screen.getByText('sempre existe')).toBeInTheDocument()
  })
  it('caminho direto parado em Fechar OS explica que o passo nunca é pulado', () => {
    render(<Ficha {...fichaProps(DIRETO)} />)
    expect(screen.getByText(/nunca é pulado/)).toBeInTheDocument()
  })
})

describe('Data de fechamento da OS na ficha (ajuste 2, 23/09)', () => {
  const POS_CAMPO = { marco_exec_fim: '2026-08-24', marco_relatorio: '2026-08-25' }

  it('Fechar OS concluído mostra a data e "corrigir data"', () => {
    render(
      <Ficha
        {...fichaProps({
          ...POS_CAMPO,
          etapa: 'pendFat',
          marco_relatorio: '2026-09-15',
          marco_fechou_os: '2026-09-19',
        })}
      />
    )
    expect(screen.getByText(/Fechada no sistema do cliente em/)).toHaveTextContent('19/09/2026')
    expect(screen.getByRole('button', { name: 'corrigir data' })).toBeInTheDocument()
  })
  it('Fechar OS atual ou futuro não oferece "corrigir data"', () => {
    render(<Ficha {...fichaProps({ ...POS_CAMPO, etapa: 'fecharOS' })} />)
    expect(screen.queryByRole('button', { name: 'corrigir data' })).not.toBeInTheDocument()
  })
  it('o seletor de etapa recebe hoje e a referência (campo aparece em Fechar OS → Pendente faturamento)', async () => {
    const u = userEvent.setup()
    render(<Ficha {...fichaProps({ ...POS_CAMPO, etapa: 'fecharOS' })} />)
    await u.selectOptions(screen.getByLabelText('Mudar a etapa desta obra'), 'pendFat')
    expect(screen.getByLabelText('Data de fechamento da OS')).toHaveValue(HOJE)
  }, 20000)
})

describe('Cancelamento na ficha (spec-cancelamento §6.2, §6.3)', () => {
  const CANC: Partial<ObraRow> = {
    etapa: 'cancelado',
    cancelado_por: 'cliente',
    cancelado_obs: 'Loja suspendeu a reforma.',
    cancelado_em: '2026-09-23T13:42:00Z',
    cancelado_quem: 'rafael.souza@manfac.com.br',
    cancelado_etapa_anterior: 'andamento',
  }
  const FRASE_EXECUTADA =
    'Esta obra já foi executada em campo e não pode ser cancelada. Ela segue até faturar o que foi feito (decisão do cliente, 14/09).'

  test.each(['levantamento', 'andamento', 'paralisado'] as const)(
    '%s: faixa "Encerrar sem executar" no Ciclo de vida, com a legenda do seletor',
    (etapa) => {
      render(<Ficha {...fichaProps({ etapa })} />)
      expect(screen.getByText('Encerrar sem executar')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Cancelar obra' })).toBeInTheDocument()
      expect(
        screen.getByText(/"Cancelada" não aparece nesta lista — só se chega nela pelo botão abaixo, que pede o motivo\./)
      ).toBeInTheDocument()
    }
  )

  test.each(['relatorio', 'fecharOS', 'faturado'] as const)(
    '%s: sem botão, com a linha "já foi executada em campo"',
    (etapa) => {
      const { container } = render(
        <Ficha {...fichaProps({ etapa, marco_exec_fim: '2026-09-01', desde_etapa: '2026-09-10' })} />
      )
      expect(screen.queryByRole('button', { name: 'Cancelar obra' })).not.toBeInTheDocument()
      expect(container).toHaveTextContent(FRASE_EXECUTADA)
      // Divergência 2 da spec (§10): a frase das Pendências sai.
      expect(container).not.toHaveTextContent('registre isso em Pendências')
    }
  )

  test('cancelada: selo, sem seletor de etapa, sem faixa, sem Editar nos três blocos', () => {
    render(<Ficha {...fichaProps(CANC)} />)
    expect(screen.getByText('Cancelado pelo Cliente')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desfazer cancelamento' })).toBeInTheDocument()
    expect(screen.getAllByText('Cancelada · Cliente').length).toBeGreaterThan(0)
    expect(screen.queryByLabelText('Mudar a etapa desta obra')).not.toBeInTheDocument()
    expect(screen.queryByText('Encerrar sem executar')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar obra' })).not.toBeInTheDocument()
    for (const t of ['Autorização', 'Identificação', 'Cronograma']) {
      expect(screen.queryByRole('button', { name: `Editar ${t}` })).not.toBeInTheDocument()
    }
  })

  test('cancelada: sem caixa "Sem OS aprovada" nem caixa de alerta', () => {
    render(
      <Ficha
        {...fichaProps({
          ...CANC,
          os_aprovada: false,
          liberado_por: null,
          aprovacao: null,
          inicio_plan: '2026-01-02',
          duracao: 5,
          created_at: '2026-01-01T00:00:00Z',
        })}
      />
    )
    expect(screen.queryByText('Sem OS aprovada')).not.toBeInTheDocument()
    expect(screen.queryByText('Sem cobertura')).not.toBeInTheDocument()
    expect(screen.queryByText('Passou da duração planejada.')).not.toBeInTheDocument()
    expect(screen.queryByText(/e ainda não concluída\./)).not.toBeInTheDocument()
  })

  test('cancelada: esteira com "cancelada aqui" e os passos "não se aplica"', () => {
    const { container } = render(<Ficha {...fichaProps(CANC)} />)
    expect(screen.getByText('congelado desde o cancelamento')).toBeInTheDocument()
    expect(screen.getByText('cancelada aqui')).toBeInTheDocument()
    expect(screen.queryByText('a obra está aqui')).not.toBeInTheDocument()
    expect(screen.getByText('Execução em campo')).toBeInTheDocument()
    expect(container).toHaveTextContent('Parou aqui. O diário e as fotos continuam abaixo, só leitura.')
    expect(screen.getAllByText('não se aplica')).toHaveLength(5)
    expect(screen.getByText('23/09/2026')).toBeInTheDocument()
  })

  test('cancelada vinda da triagem: passo zero "Triagem" com "Nunca foi liberada para o diário"', () => {
    const { container } = render(
      <Ficha {...fichaProps({ ...CANC, cancelado_por: 'manfac', cancelado_etapa_anterior: 'definir' })} />
    )
    // `span`: "Triagem" também é um botão de filtro do Histórico de alterações.
    expect(screen.getByText('Triagem', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByText('Analista Manfac')).toBeInTheDocument()
    expect(container).toHaveTextContent('Nunca foi liberada para o diário: não há registros de campo.')
    expect(screen.queryByText('Execução em campo')).not.toBeInTheDocument()
  })

  test('cancelada: as fotos e o diário continuam na ficha, só leitura (review B1)', () => {
    const diario = [
      {
        id: 'd1', obra_id: 'o1', data: '2026-09-20', andou: true, motivo: null, item: 'Não faltou',
        obs: null, foto_path: 'o1/2026-09-20.jpg', registrado_por: null, created_at: '2026-09-20T12:00:00Z',
      },
    ]
    render(
      <Ficha
        {...fichaProps(CANC)}
        diario={diario}
        fotos={{ 'o1/2026-09-20.jpg': 'https://exemplo/foto.jpg' }}
      />
    )
    expect(screen.getByText('Evolução em fotos')).toBeInTheDocument()
    expect(screen.getByAltText('Foto da obra em 20/09/2026')).toBeInTheDocument()
    expect(screen.getByText('Foto da evolução recebida em 20/09')).toBeInTheDocument()
  })

  test('cancelada sem OS e sem liberação: Autorização não diz que está sendo executada nem conta dias (review B2)', () => {
    const { container } = render(
      <Ficha
        {...fichaProps({
          ...CANC,
          cancelado_por: 'manfac',
          cancelado_etapa_anterior: 'definir',
          os_aprovada: false,
          aprovacao: null,
          liberado_por: null,
          liberado_em: null,
          inicio_plan: '2026-08-01',
        })}
      />
    )
    expect(screen.getByText('OS ainda não aprovada')).toBeInTheDocument()
    expect(container).not.toHaveTextContent('Nem uma coisa nem outra')
    expect(container).not.toHaveTextContent('esperando a aprovação da OS há')
  })

  test('cancelada: a frase "Obra cancelada não muda de etapa…"', () => {
    const { container } = render(<Ficha {...fichaProps(CANC)} />)
    expect(container).toHaveTextContent(
      'Obra cancelada não muda de etapa. Para voltar a trabalhar nela, use Desfazer cancelamento.'
    )
  })
})

describe('Nota já emitida antes da etapa (SPOT)', () => {
  const comNota = { etapa: 'andamento', fat_nfse: '0000000001831', aprovacao: null } as Partial<ObraRow>
  const finOk = (faturado: number, falta: number | null = 0, externas: { nfse: string; emitidaEm: string; valorCentavos: number }[] = [], pct = 100) =>
    ({
      ok: true,
      lidoEm: '2026-09-21T12:00:00Z',
      fin: {
        semLancamentos: false,
        resumo: { ok: false },
        pendencias: { comprasSemEntrega: 0, medicoesFornecedorAtrasadas: { quantidade: 0, maisDias: 0 }, caixinhaSemObra: 0, locacoes: null },
        faturamento: {
          ok: true,
          dados: [
            { chave: 'n1', os: 'x', numero: '0000000001831', tomador: null, situacao: 'Autorizada', parcelaCentavos: faturado, totalCentavos: faturado, emitidaEm: '2026-12-15T22:30:00-03:00', contaNaReceita: true },
          ],
        },
      },
      resumo: { faturadoCentavos: faturado, foraDoSistema: false, faturadoPct: pct, faltaCentavos: falta, valorCentavos: 2852046, custo: { comprometido: 0, realizado: 0, pago: 0 }, notas: 1, acimaDoValorCentavos: null, margemPrevistaCentavos: null, margemPrevistaPct: null, margemRealizadaCentavos: 0, margemRealizadaPct: null },
      locacoes: [],
      externas: externas,
    }) as unknown as NonNullable<React.ComponentProps<typeof Ficha>['financeiro']>

  it('OS em andamento com nota mostra o selo e o bloco', () => {
    render(<Ficha {...fichaProps(comNota)} financeiro={finOk(2852046)} somaLote={2852046} />)
    expect(screen.getAllByText('Faturada · NF 1831').length).toBeGreaterThan(0)
    expect(screen.getByText('Nota já emitida')).toBeInTheDocument()
    expect(screen.getByText('NF 1831 já emitida')).toBeInTheDocument()
    const bloco = screen.getByRole('region', { name: 'Nota já emitida' })
    // 22:30 de 15/12 em São Paulo: a linha mostra 15/12, não 16/12.
    expect(bloco).toHaveTextContent(/NFS-e 1831 · 15\/12 · R\$\s28\.520,46/)
    expect(bloco).toHaveTextContent(/Total R\$\s28\.520,46 · 100% do valor · falta R\$\s0,00/)
  })

  it('nota externa ganha a própria linha e a falta aparece no caso em parte', () => {
    render(
      <Ficha
        {...fichaProps(comNota)}
        financeiro={finOk(2000000, 852046, [{ nfse: '0000000000735', emitidaEm: '2026-10-05', valorCentavos: 500000 }], 70.1)}
        somaLote={2500000}
      />,
    )
    const bloco = screen.getByRole('region', { name: 'Nota já emitida' })
    expect(bloco).toHaveTextContent(/NFS-e 1831 · 15\/12 · R\$\s20\.000,00/)
    expect(bloco).toHaveTextContent(/NFS-e 735 · 05\/10 · R\$\s5\.000,00/)
    // O total e a falta vêm da soma do lote (a mesma da Base), não do resumo do financeiro.
    expect(bloco).toHaveTextContent(/Total R\$\s25\.000,00 · 87,7% do valor · falta R\$\s3\.520,46/)
    expect(screen.getByText(/^Faturada em parte · falta R\$\s3\.520,46$/)).toBeInTheDocument()
  })

  it('sem permissão de valores, com a soma do lote: em parte, total e falta, sem as linhas por nota', () => {
    render(<Ficha {...fichaProps(comNota)} financeiro={{ ok: false, motivo: 'sem-permissao' }} somaLote={2000000} />)
    expect(screen.getByText(/^Faturada em parte · falta R\$\s8\.520,46$/)).toBeInTheDocument()
    const bloco = screen.getByRole('region', { name: 'Nota já emitida' })
    expect(bloco).toHaveTextContent(/NF 1831 · Total R\$\s20\.000,00 · 70,1% do valor · falta R\$\s8\.520,46/)
    expect(bloco).not.toHaveTextContent(/NFS-e/)
  })

  it('com as linhas por nota mas sem a soma do lote: soma indisponível, selo pela lista', () => {
    render(<Ficha {...fichaProps(comNota)} financeiro={finOk(2000000, 852046)} somaLote={null} />)
    const bloco = screen.getByRole('region', { name: 'Nota já emitida' })
    expect(bloco).toHaveTextContent(/NFS-e 1831 · 15\/12/)
    expect(bloco).toHaveTextContent(/soma indisponível/)
    expect(screen.getAllByText('Faturada · NF 1831').length).toBeGreaterThan(0)
    expect(screen.queryByText(/em parte/)).not.toBeInTheDocument()
  })

  it('aprovarOS sem aprovação com nota: aprovada pela nota, sem "OS ainda não aprovada"', () => {
    render(<Ficha {...fichaProps({ ...comNota, etapa: 'aprovarOS' })} financeiro={finOk(2852046)} somaLote={2852046} />)
    expect(screen.getByText(/aprovada pela nota · data a confirmar/)).toBeInTheDocument()
    expect(screen.queryByText('OS ainda não aprovada')).not.toBeInTheDocument()
  })

  it('valor ajustado: a conferir, conferido e erro', () => {
    const base = { valorAntes: 100, valorDepois: 90, ajustadoEm: '2026-12-15T15:00:00Z' }
    const { rerender } = render(<Ficha {...fichaProps(comNota)} financeiro={finOk(100)} ajusteValor={{ ...base, conferidoPor: null, conferidoEm: null }} />)
    expect(screen.getByText(/valor ajustado pela nota em 15\/12 · a conferir/)).toBeInTheDocument()
    rerender(<Ficha {...fichaProps(comNota)} financeiro={finOk(100)} ajusteValor={{ ...base, conferidoPor: 'gabriel@manfac.com.br', conferidoEm: '2026-12-16T15:00:00Z' }} />)
    expect(screen.getByText(/· valor ajustado pela nota em 15\/12 · conferido por gabriel@manfac\.com\.br em 16\/12/)).toBeInTheDocument()
    rerender(<Ficha {...fichaProps(comNota)} financeiro={finOk(100)} ajusteValor="erro" />)
    expect(screen.getByText(/não foi possível ler o ajuste de valor/)).toBeInTheDocument()
  })

  it('erro de leitura do ajuste sem nota na OS: o texto não aparece', () => {
    render(<Ficha {...fichaProps({ fat_nfse: null })} ajusteValor="erro" />)
    expect(screen.queryByText(/não foi possível ler o ajuste de valor/)).not.toBeInTheDocument()
  })

  it('soma do lote sem leitura e financeiro sem leitura: selo pela lista e valores indisponíveis, sem "em parte"', () => {
    render(<Ficha {...fichaProps(comNota)} financeiro={{ ok: false, motivo: 'leitura' }} somaLote={null} />)
    expect(screen.getAllByText('Faturada · NF 1831').length).toBeGreaterThan(0)
    expect(screen.getByText(/valores indisponíveis/)).toBeInTheDocument()
    expect(screen.queryByText(/em parte/)).not.toBeInTheDocument()
  })

  it('OBRA: nada disso aparece', () => {
    render(<Ficha {...fichaProps({ ...comNota, modalidade: 'obra' })} ajusteValor="erro" />)
    expect(screen.queryByText(/Faturada/)).not.toBeInTheDocument()
    expect(screen.queryByText('Nota já emitida')).not.toBeInTheDocument()
    expect(screen.queryByText(/ajuste de valor/)).not.toBeInTheDocument()
  })
})
