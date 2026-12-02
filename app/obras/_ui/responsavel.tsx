import { responsavelDe, type MapaResp } from '../_lib/responsavel'

/** Círculo com as iniciais + nome curto. Herda o tamanho da fonte do contexto (em 13px, círculo de ~24px). Chave fora do cadastro: a chave, sem círculo. */
export function Responsavel({ chave, mapa }: { chave: string; mapa?: MapaResp | null }) {
  const r = responsavelDe(chave, mapa)
  if (!r) return <>{chave}</>
  return (
    <span className="inline-flex items-center gap-[.55em] whitespace-nowrap">
      <span
        aria-hidden="true"
        className="inline-grid h-[2.31em] w-[2.31em] place-items-center rounded-full border border-[#2b4c86] bg-[#16306b] text-[.8em] font-bold tracking-[.02em] text-[#e8eef7]"
      >
        {r.iniciais}
      </span>
      {r.nome}
    </span>
  )
}
