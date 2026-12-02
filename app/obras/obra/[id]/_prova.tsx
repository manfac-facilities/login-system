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
        onClick={() => {
          // Aba aberta de forma síncrona no clique: depois do await o navegador a bloquearia.
          const w = window.open('', '_blank')
          // A aba da prova não ganha acesso a esta (sem noopener o window.open devolveria null).
          if (w) w.opener = null
          iniciar(async () => {
            const r = await abrirProvaAction(provaId)
            if ('url' in r) {
              setErro(null)
              if (w) w.location.href = r.url
              else window.location.assign(r.url)
            } else {
              w?.close()
              setErro(r.error)
            }
          })
        }}
      >
        prova
      </button>
      {erro ? <span className="ml-1 text-[#ff4d6d]">{erro}</span> : null}
    </>
  )
}
