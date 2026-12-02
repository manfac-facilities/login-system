import { nomeDoResponsavel, responsavelDe } from '../_lib/responsavel'

const mapa = {
  YURI: { nome: 'Yuri Moreira', iniciais: 'YM' },
  ANA: { nome: 'Ana Souza', iniciais: null },
}

test('chave conhecida devolve nome e iniciais', () => {
  expect(responsavelDe('YURI', mapa)).toEqual({ nome: 'Yuri Moreira', iniciais: 'YM' })
})

test('chave em minúsculas e com espaço também acha', () => {
  expect(responsavelDe(' yuri ', mapa)?.nome).toBe('Yuri Moreira')
})

test('sem iniciais no cadastro, deriva do nome', () => {
  expect(responsavelDe('ANA', mapa)?.iniciais).toBe('AS')
})

test('chave desconhecida, vazia, nula ou sem mapa: null', () => {
  expect(responsavelDe('ZZZ', mapa)).toBeNull()
  expect(responsavelDe('', mapa)).toBeNull()
  expect(responsavelDe(null, mapa)).toBeNull()
  expect(responsavelDe('YURI')).toBeNull()
})

test('nomeDoResponsavel cai na chave quando não há cadastro', () => {
  expect(nomeDoResponsavel('YURI', mapa)).toBe('Yuri Moreira')
  expect(nomeDoResponsavel('ZZZ', mapa)).toBe('ZZZ')
  expect(nomeDoResponsavel('YURI', undefined)).toBe('YURI')
})
