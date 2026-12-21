// __tests__/sql-sofia-cc-rateio.test.ts
// Conferência estática de sdd-sql-sofia-cc-rateio.sql. O comportamento (centavo, vigência,
// recusa do lote, RLS) é testado rodando: verificação 22/22 e sdd-sql-sofia-cc-rateio-teste.sql
// 23/23 em PGlite local; aqui só se trava o formato que já mordeu (seção 0, guarda "is not
// true", só inserção, view que só acrescenta coluna).
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const arquivo = join(process.cwd(), 'sdd-sql-sofia-cc-rateio.sql')
const teste = join(process.cwd(), 'sdd-sql-sofia-cc-rateio-teste.sql')
// CRLF do checkout no Windows (autocrlf) não pode mudar o resultado
const sql = existsSync(arquivo) ? readFileSync(arquivo, 'utf8').replace(/\r\n/g, '\n') : ''
const semComentarios = sql.replace(/--[^\n]*/g, ' ')
const transacao = semComentarios.slice(semComentarios.indexOf('begin;'), semComentarios.indexOf('commit;') + 7)

const COLUNAS_ANTIGAS =
  'l.id, l.plataforma, l.codigo_transacao, l.data_uso, l.hora_uso, l.identificador, l.placa, valor, l.servico, l.tipo_movimento, l.litros, l.valor_litro, l.hodometro, l.estabelecimento, l.cidade, l.envio_id, l.recebido_em, lg.equipe_id, equipe_codigo, centro_custo_codigo, centro_custo_nome, motivo_sem_centro_custo'

describe('sdd-sql-sofia-cc-rateio.sql', () => {
  it('existe, com o teste de comportamento ao lado, e diz no cabeçalho que foi aplicado (16/12/2026)', () => {
    expect(existsSync(arquivo)).toBe(true)
    expect(existsSync(teste)).toBe(true)
    expect(sql.slice(0, 200)).toMatch(/APLICADO EM PRODUÇÃO em 16\/12\/2026/)
  })

  it('tudo numa transação, com seção 0 que aborta antes de mexer', () => {
    expect(transacao.length).toBeGreaterThan(1000)
    const secao0 = transacao.indexOf('do $$')
    const primeiroAlter = transacao.indexOf('alter table')
    expect(secao0).toBeGreaterThan(0)
    expect(secao0).toBeLessThan(primeiroAlter)
    expect(transacao.slice(secao0, primeiroAlter)).toMatch(/raise exception 'ABORTADO/)
    // depende do d3 (ligação encerrada) e confere quem depende do que é recriado
    expect(transacao).toMatch(/sdd-sql-sofia-extratos-d3\.sql antes/)
    expect(transacao).toMatch(/pg_depend/)
  })

  it('colunas novas com default: o app antigo continua gravando', () => {
    expect(transacao).toMatch(/add column if not exists lote\s+uuid\s+not null default gen_random_uuid\(\)/)
    expect(transacao).toMatch(/add column if not exists ordem\s+smallint\s+not null default 1/)
    expect(transacao).toMatch(/add column if not exists percentual numeric\(5,2\) not null default 100/)
  })

  it('continua só inserção: nenhum grant de update/delete, nenhuma policy nova', () => {
    expect(transacao).not.toMatch(/grant[^;]*\b(update|delete|truncate)\b/i)
    expect(transacao).not.toMatch(/create policy/i)
    expect(transacao).not.toMatch(/disable trigger/i)
  })

  it('lote conferido por trigger AFTER INSERT por comando, com tabela de transição, definer de search_path fixo', () => {
    expect(transacao).toMatch(
      /create trigger sofia_equipe_cc_conferir_lote\s+after insert on public\.sofia_equipe_centro_custo\s+referencing new table as novas\s+for each statement/
    )
    const corpo = transacao.slice(transacao.indexOf('function public.sofia_equipe_cc_conferir_lote'), transacao.indexOf('drop trigger'))
    expect(corpo).toMatch(/security definer/)
    expect(corpo).toMatch(/set search_path = pg_catalog, public/)
    expect(corpo).toMatch(/v\.soma <> 100/)
    expect(corpo).toMatch(/errcode = 'SOF01'/)
    expect(transacao).toMatch(/revoke all on function public\.sofia_equipe_cc_conferir_lote\(\) from public, anon, authenticated, service_role/)
  })

  it('view do Frotas: create or replace com as 22 colunas antigas na mesma ordem e as novas no fim', () => {
    const i = transacao.indexOf('create or replace view public.sofia_extrato_consumo\n')
    expect(i).toBeGreaterThan(0)
    const select = transacao.slice(transacao.indexOf('select', i), transacao.indexOf('from public.sofia_extrato_linhas l', i))
    const colunas = select
      .slice(6)
      .split(',\n')
      .map((c) => c.trim().split(/\s+as\s+/i).pop()!.trim())
    const nomes = colunas
    expect(nomes.slice(0, 22).join(', ')).toBe(COLUNAS_ANTIGAS)
    expect(nomes.slice(22)).toEqual(['rateio_parte', 'rateio_partes', 'rateio_percentual', 'valor_transacao'])
    expect(transacao).toMatch(/with \(security_invoker = true\) as\s+select\s+l\.id/)
  })

  it('centavo: piso + maior resto (empate pela ordem) dentro de cada transação', () => {
    expect(transacao).toMatch(/floor\(l\.valor \* p\.percentual\)/)
    expect(transacao).toMatch(/row_number\(\) over \(order by x\.fracao desc, x\.ordem\)\s+<= x\.centavos - sum\(x\.base\) over \(\)/)
  })

  it('financeiro: função definer guardada por "sofia_extrato_pode_ler() is true", sem anon, view invoker', () => {
    const corpo = transacao.slice(transacao.indexOf('create function public.sofia_extrato_consumo_ler()'), transacao.indexOf('create view public.sofia_extrato_consumo_financeiro'))
    expect(corpo).toMatch(/security definer/)
    expect(corpo).toMatch(/set search_path = pg_catalog, public/)
    expect(corpo).toMatch(/where public\.sofia_extrato_pode_ler\(\) is true/)
    expect(corpo).toMatch(/revoke all on function public\.sofia_extrato_consumo_ler\(\) from public, anon/)
    expect(corpo).not.toMatch(/motorista|cpf|matricula/i)
    expect(transacao).toMatch(/create view public\.sofia_extrato_consumo_financeiro\s+with \(security_invoker = true\)/)
    expect(transacao).toMatch(/grant select on table public\.sofia_extrato_consumo_financeiro to authenticated;/)
  })

  it('verificação depois do commit com 22 linhas OK/FALHOU e rollback com trava de rateio', () => {
    const depois = sql.slice(sql.indexOf('commit;'))
    expect(depois).toMatch(/'OK' else '\*\*\* FALHOU \*\*\*'/)
    expect((depois.match(/^\s+\((\d+), '/gm) ?? []).length).toBe(22)
    expect(depois).toMatch(/ROLLBACK ABORTADO: há rateio cadastrado/)
  })
})
