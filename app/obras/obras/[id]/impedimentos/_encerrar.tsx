'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { encerrarImpedimentoAction } from './_actions'

/**
 * Data da liberação + "Encerrar". `data` é a sugestão já resolvida (`dataEncerramento`): data do diário ou hoje,
 * nunca antes da abertura. A pessoa pode trocar pelo dia em que a equipe voltou, que já conta como trabalhado.
 */
export default function BotaoEncerrar({
  id,
  abertoEm,
  trava,
  data,
  hoje,
}: {
  id: string
  abertoEm: string
  trava: boolean
  data: string
  hoje: string
}) {
  const router = useRouter()
  const [quando, setQuando] = useState(data)
  const [erro, setErro] = useState<string | null>(null)
  const [indo, setIndo] = useState(false)
  const max = data > hoje ? data : hoje
  const valida = quando >= abertoEm && quando <= max
  async function encerrar() {
    setIndo(true)
    setErro(null)
    try {
      const r = await encerrarImpedimentoAction(id, quando)
      if (!r.ok) return setErro(r.erro)
      router.refresh()
    } catch {
      setErro('Não deu para encerrar. Confira a conexão e tente de novo.')
    } finally {
      setIndo(false)
    }
  }
  return (
    <span className="flex shrink-0 flex-col items-end gap-1">
      <label className="flex flex-col text-xs text-[#5a7380]">
        Liberado em
        <input
          type="date"
          value={quando}
          min={abertoEm}
          max={max}
          onChange={(e) => setQuando(e.target.value)}
          className="min-h-11 rounded-lg border border-[#dadad8] bg-white px-2 text-sm text-[#333336]"
        />
      </label>
      <button
        type="button"
        disabled={indo || !valida}
        onClick={encerrar}
        className="min-h-11 w-full rounded-lg border border-[#dadad8] bg-white px-3 text-sm text-[#333336] hover:border-[#b94606] disabled:opacity-45"
      >
        {indo ? 'encerrando…' : !valida ? 'Encerrar' : quando === hoje ? 'Encerrar hoje' : `Encerrar em ${quando.slice(8, 10)}/${quando.slice(5, 7)}`}
      </button>
      {trava && quando === abertoEm ? (
        <span className="max-w-36 text-right text-xs text-[#5a7380]">Mesmo dia da abertura: não conta dia parado.</span>
      ) : null}
      {erro ? <span role="alert" className="text-xs text-[#b23232]">{erro}</span> : null}
    </span>
  )
}
