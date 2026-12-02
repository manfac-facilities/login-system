/** Quem pode aparecer como responsável, por chave (`obras_pessoa`). */
export type MapaResp = Record<string, { nome: string; iniciais?: string | null }>

/** Nome e iniciais do responsável pela chave (`obras_obra.pcm`); null se a chave não está no cadastro. */
export function responsavelDe(chave: string | null | undefined, mapa?: MapaResp | null) {
  const k = (chave ?? '').trim().toUpperCase()
  const p = k && mapa ? mapa[k] : undefined
  if (!p) return null
  const iniciais =
    p.iniciais?.trim() ||
    p.nome
      .split(/\s+/)
      .map((s) => s[0])
      .join('')
      .slice(0, 2)
      .toUpperCase()
  return { nome: p.nome, iniciais }
}

/** O texto que a tela mostra no lugar da chave: o nome, ou a própria chave se não houver cadastro. */
export function nomeDoResponsavel(chave: string, mapa?: MapaResp | null): string {
  return responsavelDe(chave, mapa)?.nome ?? chave
}
