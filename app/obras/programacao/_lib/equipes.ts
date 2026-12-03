/** Equipes e prestadores: nome canônico e ordem (só exibição). Spec §7. */

// 'MANFAC' sem número não diz qual equipe: conta como genérico, igual a DEFINIR (revisão final, 03/12).
const SEM_EQUIPE = ['DEFINIR', 'MANFAC', 'PRESTADOR A CONTRATAR', 'OUTRO', 'PRESTADOR', 'PARCEIRO']
const APELIDOS: Record<string, string> = {
  'YURI ALAN': 'MANFAC - 20',
  JEAN: 'MANFAC - 17',
  'PARCEIRO ANDERSON': 'ANDERSON CRUZ',
}

export function equipeCanonica(texto: string | null | undefined): string {
  const t = (texto ?? '').trim().toUpperCase().replace(/\s+/g, ' ')
  if (!t) return ''
  const m = /^MANFAC ?[-–]? ?0*(\d+)$/.exec(t)
  if (m) return `MANFAC - ${Number(m[1])}`
  return APELIDOS[t] ?? t
}

export const ehSemEquipe = (canonica: string): boolean => !canonica || SEM_EQUIPE.includes(canonica)
export const ehPrestadorSemNome = (canonica: string): boolean => canonica === 'PRESTADOR' || canonica === 'PARCEIRO'
export const ehEquipeManfac = (canonica: string): boolean => canonica.startsWith('MANFAC - ')

/** Equipes Manfac pelo número, depois prestadores em ordem alfabética. */
export function compararEquipes(a: string, b: string): number {
  const ma = ehEquipeManfac(a)
  const mb = ehEquipeManfac(b)
  if (ma && mb) return Number(a.slice(9)) - Number(b.slice(9))
  if (ma !== mb) return ma ? -1 : 1
  return a.localeCompare(b, 'pt-BR')
}

export function equipesAtivas(linhas: { codigo: string | null; ativo: boolean | null }[]): string[] {
  return linhas.filter((l) => l.ativo === true && l.codigo).map((l) => equipeCanonica(l.codigo))
}

export function equipesInativas(linhas: { codigo: string | null; ativo: boolean | null }[]): string[] {
  return linhas.filter((l) => l.ativo === false && l.codigo).map((l) => equipeCanonica(l.codigo))
}
