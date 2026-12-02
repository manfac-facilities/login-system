import { papelNaObra } from '../responsaveis'

const obra = {
  engenheiro_email: 'eng@manfac.com.br',
  coordenador_email: 'coord@manfac.com.br',
  controle_operacional_email: 'co@manfac.com.br',
}
const falso = {
  engenheiro: false,
  coordenador: false,
  controleOperacional: false,
  responsavel: false,
  validador: false,
}

describe('papelNaObra', () => {
  it('cada papel casa só com o próprio e-mail', () => {
    expect(papelNaObra(obra, 'eng@manfac.com.br', false)).toEqual({
      ...falso, engenheiro: true, responsavel: true, validador: true,
    })
    expect(papelNaObra(obra, 'coord@manfac.com.br', false)).toEqual({
      ...falso, coordenador: true, responsavel: true,
    })
    expect(papelNaObra(obra, 'co@manfac.com.br', false)).toEqual({
      ...falso, controleOperacional: true, responsavel: true,
    })
  })

  it('admin é responsável e validador sem estar em nenhum papel', () => {
    expect(papelNaObra({}, 'x@y', true)).toEqual({ ...falso, responsavel: true, validador: true })
  })

  it('maiúsculas e espaços', () => {
    const o = { controle_operacional_email: '  Matheus.Oliveira@Manfac.com.br ' }
    expect(papelNaObra(o, 'matheus.oliveira@manfac.com.br', false).controleOperacional).toBe(true)
  })

  it('mesma pessoa em dois papéis vale como engenheiro', () => {
    const o = { engenheiro_email: 'a@b', controle_operacional_email: 'a@b' }
    expect(papelNaObra(o, 'a@b', false).validador).toBe(true)
  })

  it('vazio nunca casa', () => {
    const o = { engenheiro_email: null, coordenador_email: '', controle_operacional_email: '   ' }
    for (const s of ['', null, undefined, '  ']) {
      expect(papelNaObra(o, s, false)).toEqual(falso)
    }
  })

  it('sem papel e sem admin', () => {
    expect(papelNaObra(obra, 'outro@x', false)).toEqual(falso)
  })
})
