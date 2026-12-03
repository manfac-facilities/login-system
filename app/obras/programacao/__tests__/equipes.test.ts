import { compararEquipes, ehEquipeManfac, ehPrestadorSemNome, ehSemEquipe, equipeCanonica, equipesInativas } from '../_lib/equipes'

it('grafias Manfac viram "MANFAC - n" sem zero à esquerda', () => {
  for (const t of ['MANFAC-6', 'MANFAC- 6', 'MANFAC 6', 'MANFAC - 06', 'manfac  -  06 ', 'MANFAC–6']) expect(equipeCanonica(t)).toBe('MANFAC - 6')
  expect(equipeCanonica('Manfac - 3')).toBe('MANFAC - 3')
})
it('apelidos decididos pelo Jose em 02/12', () => {
  expect(equipeCanonica('YURI ALAN')).toBe('MANFAC - 20'); expect(equipeCanonica(' jean ')).toBe('MANFAC - 17')
  expect(equipeCanonica('Parceiro  Anderson')).toBe('ANDERSON CRUZ')
})
it('prestador aparece como está, em caixa alta e espaços normalizados', () => {
  expect(equipeCanonica('parceiro erli')).toBe('PARCEIRO ERLI'); expect(equipeCanonica('  gabriel   cardoso ')).toBe('GABRIEL CARDOSO')
  for (const v of [null, undefined, '', '   ']) expect(equipeCanonica(v)).toBe('')
})
it('sem equipe e prestador sem nome', () => {
  for (const t of ['', 'DEFINIR', 'PRESTADOR A CONTRATAR', 'OUTRO', 'PRESTADOR', 'PARCEIRO']) expect(ehSemEquipe(t)).toBe(true)
  // "MANFAC" sem número não diz qual equipe: genérico, como DEFINIR (não é equipe nem prestador sem nome)
  for (const t of ['MANFAC', ' manfac ']) {
    expect(ehSemEquipe(equipeCanonica(t))).toBe(true)
    expect(ehEquipeManfac(equipeCanonica(t))).toBe(false)
    expect(ehPrestadorSemNome(equipeCanonica(t))).toBe(false)
  }
  expect(ehSemEquipe('PARCEIRO ERLI')).toBe(false)
  expect(ehPrestadorSemNome('PARCEIRO')).toBe(true); expect(ehPrestadorSemNome('DEFINIR')).toBe(false)
  expect(ehEquipeManfac('MANFAC - 20')).toBe(true); expect(ehEquipeManfac('ANDERSON CRUZ')).toBe(false)
})
it('ordem: equipes pelo número, depois prestadores', () => {
  expect(['ANDERSON CRUZ', 'MANFAC - 20', 'MANFAC - 3'].sort(compararEquipes)).toEqual(['MANFAC - 3', 'MANFAC - 20', 'ANDERSON CRUZ'])
  expect(['ZE', 'ANA'].sort(compararEquipes)).toEqual(['ANA', 'ZE'])
})
it('inativas pelo código canonizado', () => {
  expect(equipesInativas([{ codigo: 'MANFAC-21', ativo: false }, { codigo: 'MANFAC - 5', ativo: true }, { codigo: null, ativo: false }])).toEqual(['MANFAC - 21'])
})
