export type PapelNaObra = {
  engenheiro: boolean
  coordenador: boolean
  controleOperacional: boolean
  /** Engenheiro, coordenador, controle operacional ou admin. */
  responsavel: boolean
  /** Só engenheiro ou admin. */
  validador: boolean
}

export type ObraComResponsaveis = {
  engenheiro_email?: string | null
  coordenador_email?: string | null
  controle_operacional_email?: string | null
}

/** Para os `select` que alimentam papelNaObra. */
export const COLUNAS_RESPONSAVEIS = 'engenheiro_email, coordenador_email, controle_operacional_email'

// Mesma regra do banco: lower(trim()) dos dois lados; vazio nunca casa.
function casa(coluna: string | null | undefined, sessao: string): boolean {
  const c = (coluna ?? '').trim().toLowerCase()
  return c !== '' && sessao !== '' && c === sessao
}

export function papelNaObra(
  obra: ObraComResponsaveis,
  email: string | null | undefined,
  admin: boolean,
): PapelNaObra {
  const s = (email ?? '').trim().toLowerCase()
  const engenheiro = casa(obra.engenheiro_email, s)
  const coordenador = casa(obra.coordenador_email, s)
  const controleOperacional = casa(obra.controle_operacional_email, s)
  return {
    engenheiro,
    coordenador,
    controleOperacional,
    responsavel: admin || engenheiro || coordenador || controleOperacional,
    validador: admin || engenheiro,
  }
}
