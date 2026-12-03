import type { OsSpot } from '../_lib/classificacao'

/** Equipe canônica; sem equipe ou prestador genérico ganha o selo laranja. */
export default function EquipeOs({ os }: { os: Pick<OsSpot, 'equipe' | 'semEquipe' | 'prestadorSemNome'> }) {
  if (!os.semEquipe) return <>{os.equipe}</>
  return (
    <>
      {os.prestadorSemNome ? `${os.equipe} ` : ''}
      <span className="rounded border border-[#7a3a24] bg-[#f05a2829] px-1.5 py-px text-xs font-semibold text-[#ff8a5c]">
        {os.prestadorSemNome ? 'prestador sem nome' : 'sem equipe'}
      </span>
    </>
  )
}
