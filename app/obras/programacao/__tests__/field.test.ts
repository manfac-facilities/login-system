import { atividadesDoDia, mapearAtividadesField, rotuloAtividade, type AtividadeField, type LinhaAtividadeField } from '../_lib/field'

const vinc = new Map<string, 'spot' | 'obra'>([['W-SPOT', 'spot'], ['W-OBRA', 'obra']])
const L = (o: Partial<LinhaAtividadeField> = {}): LinhaAtividadeField => ({ order_id: 'W-X', scheduled_at: '2026-12-03T12:00:00Z', tecnico: 'MANFAC-1', identificador: '3141859', ...o })
it('ligada a OS SPOT do hub vira "spot" com o identificador do Field e o rótulo "SPOT – OS XXX no Field"', () => {
  const r = mapearAtividadesField([L({ order_id: 'W-SPOT', identificador: '3318426' })], vinc)
  expect(r).toEqual([{ equipe: 'MANFAC - 1', dia: '2026-12-03', tipo: 'spot', os: '3318426' }])
  expect(rotuloAtividade(r[0])).toBe('SPOT – OS 3318426 no Field')
})
it('ligada a OBRA vira "obra"; sem vínculo vira "manutencao" com o identificador do Field', () => {
  expect(mapearAtividadesField([L({ order_id: 'W-OBRA', identificador: '777' })], vinc)).toEqual([{ equipe: 'MANFAC - 1', dia: '2026-12-03', tipo: 'obra', os: '777' }])
  expect(mapearAtividadesField([L()], vinc)).toEqual([{ equipe: 'MANFAC - 1', dia: '2026-12-03', tipo: 'manutencao', os: '3141859' }])
})
it('técnico que não é equipe Manfac fica de fora', () => expect(mapearAtividadesField([L({ tecnico: 'OPERACIONAL' }), L({ tecnico: null })], vinc)).toEqual([]))
it('o dia é o de São Paulo', () => {
  expect(mapearAtividadesField([L({ scheduled_at: '2026-12-04T02:30:00Z' })], vinc)[0].dia).toBe('2026-12-03')
  expect(mapearAtividadesField([L({ scheduled_at: '2026-12-04T03:00:00Z' })], vinc)[0].dia).toBe('2026-12-04')
})
it('em ordem de horário agendado e só com os quatro campos', () => {
  const r = mapearAtividadesField([L({ identificador: 'B', scheduled_at: '2026-12-03T15:00:00Z' }), L({ identificador: 'A', scheduled_at: '2026-12-03T11:00:00Z' })], vinc)
  expect(r.map((a) => a.os)).toEqual(['A', 'B']); expect(Object.keys(r[0]).sort()).toEqual(['dia', 'equipe', 'os', 'tipo'])
})
it('rótulos', () => { expect(rotuloAtividade({ tipo: 'manutencao', os: '3141859' })).toBe('Manutenção – OS 3141859'); expect(rotuloAtividade({ tipo: 'obra', os: '777' })).toBe('Obra – OS 777') })
it('atividadesDoDia devolve só as da equipe canônica naquele dia, na ordem recebida', () => {
  const a = (equipe: string, dia: string, os: string): AtividadeField => ({ equipe, dia, tipo: 'manutencao', os })
  const lista = [a('MANFAC - 1', '2026-12-03', 'A'), a('MANFAC - 2', '2026-12-03', 'X'), a('MANFAC - 1', '2026-12-04', 'Y'), a('MANFAC - 1', '2026-12-03', 'B')]
  expect(atividadesDoDia(lista, 'MANFAC - 1', '2026-12-03').map((x) => x.os)).toEqual(['A', 'B'])
  expect(atividadesDoDia(lista, 'MANFAC - 9', '2026-12-03')).toEqual([])
})
