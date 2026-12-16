/**
 * O aviso das canceladas na Base (spec-cancelamento-obra-2026-09-23 §7.3).
 */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { derivar, type ObraRow } from '../../_lib/tipos'
import VisaoBase from '../_visao'
import { baixarExcelObras } from '../_exportar'

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('../_exportar', () => ({ baixarExcelObras: jest.fn(() => Promise.resolve()) }))

function linha(over: Partial<ObraRow> = {}): ObraRow {
  return {
    id: Math.random().toString(36).slice(2),
    os: '0226-000001',
    loja: 'DP TESTE',
    cliente: null,
    descricao: null,
    tipo: 'CIVIL',
    valor: null,
    origem: null,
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
    liberado_por: null,
    liberado_em: null,
    etapa: 'andamento',
    bloqueio: 'Sem bloqueio',
    mau_uso: false,
    prioridade: null,
    aprovacao: '2026-08-20',
    inicio_plan: '2026-08-21',
    inicio_real: null,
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
    atualizacao: '2026-08-30',
    nao_andou_seguidos: 0,
    bloqueada_dias: 0,
    criado_por: null,
    created_at: '2026-08-20T00:00:00Z',
    updated_at: null,
    ...over,
  }
}

const HOJE = '2026-08-31'
const ativa = (loja: string) => derivar(linha({ loja }), HOJE)
const canc = (loja: string, por: 'cliente' | 'manfac') =>
  derivar(
    linha({
      loja,
      etapa: 'cancelado',
      cancelado_por: por,
      cancelado_etapa_anterior: 'andamento',
      cancelado_em: '2026-08-30T12:00:00Z',
      cancelado_quem: 'a@manfac.com.br',
    }),
    HOJE
  )

const presente = (loja: string) => screen.queryAllByText(loja).length > 0

test('em "Todas", avisa quantas canceladas ficaram fora, e "ver canceladas" troca o filtro', async () => {
  const u = userEvent.setup()
  render(
    <VisaoBase
      somas={{}}
      obras={[ativa('LOJA A1'), ativa('LOJA A2'), ativa('LOJA A3'), canc('LOJA C1', 'cliente'), canc('LOJA C2', 'manfac')]}
    />
  )
  expect(['LOJA A1', 'LOJA A2', 'LOJA A3'].every(presente)).toBe(true)
  expect(presente('LOJA C1') || presente('LOJA C2')).toBe(false)
  expect(screen.getByText(/2 obras canceladas/)).toBeInTheDocument()
  expect(screen.getByText(/fora desta lista/)).toBeInTheDocument()

  await u.click(screen.getByRole('button', { name: 'ver canceladas' }))

  expect(presente('LOJA C1') && presente('LOJA C2')).toBe(true)
  expect(presente('LOJA A1')).toBe(false)
  expect(
    screen.getByText(
      'Canceladas não contam dias, não aparecem no Kanban e não entram em nenhum indicador acima. Abrir a obra mostra quem cancelou, quando e por quê.'
    )
  ).toBeInTheDocument()
  expect(screen.queryByText(/fora desta lista/)).not.toBeInTheDocument()
})

test('singular com 1 cancelada; nada quando não há cancelada', () => {
  const { unmount } = render(<VisaoBase somas={{}} obras={[ativa('LOJA A1'), canc('LOJA C1', 'cliente')]} />)
  expect(screen.getByText(/1 obra cancelada/)).toBeInTheDocument()
  unmount()
  render(<VisaoBase somas={{}} obras={[ativa('LOJA A1')]} />)
  expect(screen.queryByText(/fora desta lista/)).not.toBeInTheDocument()
})

describe('busca — vazio com texto buscado (spec-busca-base-2026-09-24 §5)', () => {
  test('sem busca, o vazio de sempre continua igual', async () => {
    render(<VisaoBase somas={{}} obras={[]} />)
    expect(screen.getByText('Nenhuma obra nesta visão. Troque os filtros acima.')).toBeInTheDocument()
  })

  test('com busca sem resultado, mostra o texto da spec e o botão "Limpar busca"', async () => {
    const u = userEvent.setup()
    render(<VisaoBase somas={{}} obras={[ativa('LOJA A1')]} />)

    const campo = screen.getByLabelText('Buscar loja ou OS')
    await u.type(campo, 'nao existe nenhuma loja assim')

    expect(
      screen.getByText('Nenhuma obra com "nao existe nenhuma loja assim" na loja, no Nº da OS ou na descrição.')
    ).toBeInTheDocument()
    // Há dois controles com o nome acessível "Limpar busca" quando a busca não
    // acha nada: o "×" do campo (aria-label) e o link do vazio (texto visível).
    // O do vazio é o que tem texto próprio "Limpar busca".
    expect(screen.getByText('Limpar busca').tagName).toBe('BUTTON')
  })

  test('"Limpar busca" (do vazio) zera q e a obra volta a aparecer', async () => {
    const u = userEvent.setup()
    render(<VisaoBase somas={{}} obras={[ativa('LOJA A1')]} />)

    const campo = screen.getByLabelText('Buscar loja ou OS')
    await u.type(campo, 'nao existe nenhuma loja assim')
    await u.click(screen.getByText('Limpar busca'))

    expect(presente('LOJA A1')).toBe(true)
    expect(campo).toHaveValue('')
  })
})

describe('exportar para Excel', () => {
  test('exporta só as obras da visão, na ordem da tela', async () => {
    const u = userEvent.setup()
    render(<VisaoBase somas={{}} obras={[ativa('LOJA A1'), ativa('LOJA B2'), canc('LOJA C1', 'cliente')]} />)

    await u.type(screen.getByLabelText('Buscar loja ou OS'), 'b2')
    await u.click(screen.getByRole('button', { name: 'Exportar Excel' }))

    const mock = baixarExcelObras as jest.Mock
    expect(mock).toHaveBeenCalledTimes(1)
    expect(mock.mock.calls[0][0].map((o: { loja: string }) => o.loja)).toEqual(['LOJA B2'])
  })

  test('desabilitado quando a visão está vazia', () => {
    render(<VisaoBase somas={{}} obras={[]} />)
    expect(screen.getByRole('button', { name: 'Exportar Excel' })).toBeDisabled()
  })
})

describe('nomes dos responsáveis (02/12/2026)', () => {
  const pessoas = { YURI: { nome: 'Yuri Moreira', iniciais: 'YM' } }

  test('a linha da tabela mostra nome e iniciais quando o mapa vem', () => {
    render(<VisaoBase somas={{}} obras={[ativa('LOJA N1')]} pessoas={pessoas} />)
    expect(screen.getAllByText('Yuri Moreira').length).toBeGreaterThan(0)
    expect(screen.getAllByText('YM').length).toBeGreaterThan(0)
  })

  test('sem o mapa, a chave aparece como antes e sem círculo', () => {
    render(<VisaoBase somas={{}} obras={[ativa('LOJA N2')]} />)
    expect(screen.getAllByText('YURI').length).toBeGreaterThan(0)
    expect(screen.queryByText('YM')).not.toBeInTheDocument()
  })

  test('o filtro mostra o nome e guarda a chave no value', () => {
    render(<VisaoBase somas={{}} obras={[ativa('LOJA N3')]} pessoas={pessoas} />)
    const opcao = screen.getByRole('option', { name: 'Yuri Moreira' }) as HTMLOptionElement
    expect(opcao.value).toBe('YURI')
  })
})

test('selo na linha: a OS em andamento com nota mostra Faturada · NF 1831', () => {
  const o = derivar(linha({ loja: 'LOJA NOTA', valor: 1000, fat_nfse: '0000000001831' }), HOJE)
  render(<VisaoBase obras={[o]} somas={{ [o.id]: 100000 }} />)
  expect(screen.getAllByText('Faturada · NF 1831').length).toBeGreaterThan(0)
})
