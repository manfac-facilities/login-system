'use client'

import { useState, useTransition } from 'react'
import { abrirProvaAction } from '../../ciclo/_actions-prova'

export default function LinkProva({ provaId, nome }: { provaId: string; nome: string }) {
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <>
      <button
        type="button"
        disabled={pendente}
        title={nome}
        className="text-[#f05a28] underline disabled:opacity-50"
        onClick={() =>
          iniciar(async () => {
            const r = await abrirProvaAction(provaId)
            if ('url' in r) {
              setErro(null)
              window.open(r.url, '_blank', 'noopener')
            } else setErro(r.error)
          })
        }
      >
        prova
      </button>
      {erro ? <span className="ml-1 text-[#ff4d6d]">{erro}</span> : null}
    </>
  )
}
