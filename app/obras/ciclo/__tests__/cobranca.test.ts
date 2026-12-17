import { decidirExtrato, itensDoExtrato, type ConfigCliente } from '../_lib/cobranca'
import type { Contato } from '../_lib/leitura'
import type { OsCiclo } from '../_lib/tipos'

const HOJE = '2026-12-07'
const GABRIEL = 'gabriel@manfac.test'

const cfg = (o: Partial<ConfigCliente> = {}): ConfigCliente => ({
  cliente: 'DPSP', extrato: 'ensaio', ensaioAte: '2026-12-21', incluiLiberacao: true, responderPara: 'respostas@manfac.test', ...o,
})
const contato = (o: Partial<Contato>): Contato => ({
  id: 'c', cliente: 'DPSP', analistaCliente: null, nome: 'Ana', email: 'ana@dpsp.test', papeis: ['aprova'], ...o,
})
const CONTATOS: Contato[] = [
  contato({ id: '1' }),
  contato({ id: '2', nome: 'Bia', email: 'bia@dpsp.test', papeis: ['libera'] }),
  contato({ id: '3', nome: 'Caio', email: 'caio@dpsp.test', papeis: ['copia'] }),
  contato({ id: '4', cliente: 'D1000', nome: 'Duda', email: 'duda@d1000.test', papeis: ['aprova'] }),
]

describe('decidirExtrato', () => {
  it('desligado não envia', () => {
    expect(decidirExtrato(cfg({ extrato: 'desligado' }), CONTATOS, GABRIEL, HOJE)).toEqual({
      modo: 'nao_envia', motivo: expect.any(String),
    })
  })

  it('ensaio antes da data vai só ao Gabriel com iriaPara', () => {
    const d = decidirExtrato(cfg(), CONTATOS, GABRIEL, HOJE)
    expect(d).toEqual({ modo: 'ensaio', para: [GABRIEL], iriaPara: ['ana@dpsp.test', 'bia@dpsp.test', 'caio@dpsp.test'] })
  })

  it('ensaio vencido vira ativo com contatos e responder_para', () => {
    for (const ensaioAte of ['2026-12-07', '2026-12-01']) {
      expect(decidirExtrato(cfg({ ensaioAte }), CONTATOS, GABRIEL, HOJE)).toEqual({
        modo: 'ativo', para: ['ana@dpsp.test', 'bia@dpsp.test'], copia: ['caio@dpsp.test'], responderPara: 'respostas@manfac.test',
      })
    }
    // `ativo` também, e o contato de outro cliente nunca entra
    const d1000 = decidirExtrato(cfg({ cliente: 'D1000', extrato: 'ativo', ensaioAte: null }), CONTATOS, null, HOJE)
    expect(d1000).toEqual({ modo: 'ativo', para: ['duda@d1000.test'], copia: [], responderPara: 'respostas@manfac.test' })
  })

  it('ensaio vencido sem responder_para continua ensaio com aviso', () => {
    const d = decidirExtrato(cfg({ ensaioAte: '2026-12-01', responderPara: '  ' }), CONTATOS, GABRIEL, HOJE)
    expect(d).toMatchObject({ modo: 'ensaio', para: [GABRIEL] })
    expect(d.modo === 'ensaio' && d.aviso).toMatch(/respostas/)

    // ativo sem contato que aprova ou libera: só a cópia não basta
    const soCopia = decidirExtrato(cfg({ extrato: 'ativo', ensaioAte: null }), [contato({ papeis: ['copia'] })], GABRIEL, HOJE)
    expect(soCopia).toMatchObject({ modo: 'ensaio', para: [GABRIEL], iriaPara: ['ana@dpsp.test'] })
    expect(soCopia.modo === 'ensaio' && soCopia.aviso).toMatch(/aprova ou libera/)
  })

  it('responder_para inválido não libera o modo ativo', () => {
    for (const responderPara of ['gabriel@manfac', 'a@x.com; b@y.com']) {
      for (const c of [cfg({ ensaioAte: '2026-12-01', responderPara }), cfg({ extrato: 'ativo', ensaioAte: null, responderPara })]) {
        const d = decidirExtrato(c, CONTATOS, GABRIEL, HOJE)
        expect(d).toMatchObject({ modo: 'ensaio', para: [GABRIEL] })
        expect(d.modo === 'ensaio' && d.aviso).toContain('responder_para inválido')
      }
    }
    // com espaço em volta continua válido
    expect(decidirExtrato(cfg({ extrato: 'ativo', responderPara: ' respostas@manfac.test ' }), CONTATOS, GABRIEL, HOJE)).toMatchObject({
      modo: 'ativo', responderPara: 'respostas@manfac.test',
    })
  })

  it('só extrato ativo é ativo; valor desconhecido é desligado', () => {
    for (const extrato of ['pausado', 'ATIVO', '', null]) {
      expect(decidirExtrato(cfg({ extrato: extrato as never, ensaioAte: null }), CONTATOS, GABRIEL, HOJE)).toEqual({
        modo: 'nao_envia', motivo: 'extrato desligado',
      })
    }
  })

  it('sem e-mail do Gabriel não envia ensaio', () => {
    for (const email of [null, ' ']) {
      expect(decidirExtrato(cfg(), CONTATOS, email, HOJE)).toEqual({ modo: 'nao_envia', motivo: 'sem e-mail do Gabriel' })
      expect(decidirExtrato(cfg({ ensaioAte: '2026-12-01', responderPara: null }), CONTATOS, email, HOJE)).toEqual({
        modo: 'nao_envia', motivo: 'sem e-mail do Gabriel',
      })
    }
    // ensaio sem data de fim nunca vira envio ao cliente sozinho
    expect(decidirExtrato(cfg({ ensaioAte: null }), CONTATOS, GABRIEL, HOJE)).toMatchObject({ modo: 'ensaio' })
  })
})

const os = (o: Partial<OsCiclo>): OsCiclo => ({
  id: 'x', os: '1000', loja: 'Loja', cliente: 'D1000', etapa: 'aprovarOS', valor: 100, aprovacao: null,
  desdeEtapa: '2026-11-27', analistaCliente: null, fatPedido: null, fatNfse: null, faturadoCentavos: 0, ...o,
})

describe('itensDoExtrato', () => {
  it('D1000 com incluiLiberacao false não lista pendFat', () => {
    const oss = [
      os({ id: 'a', os: '1001' }),
      os({ id: 'b', os: '1002', etapa: 'pendFat' }),
      os({ id: 'c', os: '1003', aprovacao: '2026-11-30' }),
      os({ id: 'd', os: '1004', etapa: 'fecharOS' }),
      os({ id: 'e', os: '1005', cliente: 'DPSP' }),
    ]
    const d1000 = cfg({ cliente: 'D1000', incluiLiberacao: false })
    expect(itensDoExtrato(oss, d1000, HOJE)).toEqual([
      { obraId: 'a', os: '1001', loja: 'Loja', etapa: 'aprovarOS', dias: 10, centavos: 10000 },
    ])
    // com a liberação ligada, entra o pendFat pelo não faturado
    const comLib = itensDoExtrato([...oss, os({ id: 'f', os: '1006', etapa: 'pendFat', valor: 300, faturadoCentavos: 10000, desdeEtapa: null })], { ...d1000, incluiLiberacao: true }, HOJE)
    expect(comLib.map((i) => [i.os, i.dias, i.centavos])).toEqual([['1001', 10, 10000], ['1002', 10, 10000], ['1006', null, 20000]])
  })

  it('pendFat sem nada a faturar fica fora (não pede liberação de R$ 0,00)', () => {
    const oss = [
      os({ id: 'a', os: '1001', etapa: 'pendFat', valor: 100, faturadoCentavos: 10000 }),
      os({ id: 'b', os: '1002', etapa: 'pendFat', valor: 100, faturadoCentavos: 20000 }),
      os({ id: 'c', os: '1003', etapa: 'pendFat', valor: null }),
      os({ id: 'd', os: '1004', etapa: 'pendFat', valor: 100, faturadoCentavos: 9999 }),
    ]
    expect(itensDoExtrato(oss, cfg({ cliente: 'D1000' }), HOJE).map((i) => [i.os, i.centavos])).toEqual([['1004', 1]])
  })

  it('OS pulada fica fora do extrato', () => {
    const oss = [os({ id: 'a', os: '1001' }), os({ id: 'b', os: '1002', faturadoCentavos: 5000 })]
    expect(itensDoExtrato(oss, cfg({ cliente: 'D1000' }), HOJE).map((i) => i.os)).toEqual(['1001'])
  })
})
