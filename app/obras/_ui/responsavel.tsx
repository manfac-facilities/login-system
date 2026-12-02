import { responsavelDe, type MapaResp } from '../_lib/responsavel'

/** Círculo com as iniciais + nome curto. Chave fora do cadastro: a chave, sem círculo. */
export function Responsavel({ chave, mapa }: { chave: string; mapa?: MapaResp | null }) {
  const r = responsavelDe(chave, mapa)
  if (!r) return <>{chave}</>
  return (
    <span className="inline-flex items-center gap-[7px] whitespace-nowrap text-[13px]">
      <span
        aria-hidden="true"
        className="inline-grid h-6 w-6 place-items-center rounded-full border border-[#2b4c86] bg-[#16306b] text-[11px] font-bold tracking-[.02em] text-[#e8eef7]"
      >
        {r.iniciais}
      </span>
      {r.nome}
    </span>
  )
}
