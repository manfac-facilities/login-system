import { textoDoSelo, textoNotaMaior, type SeloNota } from '../_lib/nota-selo'

const BASE =
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-4 whitespace-nowrap'

/** O selo da nota e, ao lado, o aviso de nota maior. `null` não desenha nada. */
export function SeloNotaPill({ selo }: { selo: SeloNota | null }) {
  if (!selo) return null
  const maior = textoNotaMaior(selo)

  const cls =
    selo.tipo === 'cheia'
      ? 'border-white bg-white text-[#0a1628]'
      : selo.tipo === 'parte'
        ? 'border-dashed border-white bg-transparent text-white'
        : 'border-[#ff4d6d] bg-[#ff4d6d] text-[#2a0610]'

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={`${BASE} ${cls}`}>{textoDoSelo(selo)}</span>
      {maior && (
        <span className={`${BASE} border-[#f4b73f] bg-transparent text-[#f4b73f]`}>{maior}</span>
      )}
    </span>
  )
}
