'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { salvarResponsaveisAction } from './_actions'
import type { Responsaveis } from './_tipos'

const PAPEIS = [
  { chave: 'engenheiroEmail', rotulo: 'Engenheiro', ajuda: 'Cronograma; valida o diário e os relatórios; envia.' },
  { chave: 'coordenadorEmail', rotulo: 'Coordenador', ajuda: 'Cronograma; envia relatórios, ata e comunicação; faseamento.' },
  { chave: 'controleOperacionalEmail', rotulo: 'Controle operacional', ajuda: 'Cronograma; envia relatórios, ata e comunicação.' },
] as const

const norm = (s: string) => s.trim().toLowerCase()

export default function ResponsaveisForm({ obraId, inicial }: { obraId: string; inicial: Responsaveis }) {
  const router = useRouter()
  const [salvo, setSalvo] = useState<Responsaveis>(inicial)
  const [v, setV] = useState({
    engenheiroEmail: inicial.engenheiroEmail ?? '',
    coordenadorEmail: inicial.coordenadorEmail ?? '',
    controleOperacionalEmail: inicial.controleOperacionalEmail ?? '',
  })
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState(false)
  const [indo, setIndo] = useState(false)
  const mudou = PAPEIS.some((p) => norm(v[p.chave]) !== norm(salvo[p.chave] ?? ''))

  async function salvar() {
    setIndo(true)
    setErro(null)
    setOk(false)
    const novo: Responsaveis = {
      engenheiroEmail: norm(v.engenheiroEmail) || null,
      coordenadorEmail: norm(v.coordenadorEmail) || null,
      controleOperacionalEmail: norm(v.controleOperacionalEmail) || null,
    }
    const r = await salvarResponsaveisAction(obraId, novo)
    setIndo(false)
    if (!r.ok) return setErro(r.erro)
    setSalvo(novo)
    setV({
      engenheiroEmail: novo.engenheiroEmail ?? '',
      coordenadorEmail: novo.coordenadorEmail ?? '',
      controleOperacionalEmail: novo.controleOperacionalEmail ?? '',
    })
    setOk(true)
    router.refresh()
  }

  return (
    <section aria-label="Responsáveis da obra" className="flex flex-col gap-3 rounded-xl border border-(--obra-border) bg-(--obra-card) p-4">
      <h2 className="text-lg font-bold text-(--obra-ink)">Responsáveis da obra</h2>
      <p className="text-[13px] text-(--obra-muted-texto)">Só administrador altera. Cada campo é opcional; a pessoa precisa ter acesso ao Gestão de Obras.</p>
      {PAPEIS.map((p) => (
        <label key={p.chave} className="flex flex-col gap-1 text-[14px] text-(--obra-text)">
          <span className="font-semibold">{p.rotulo}</span>
          <span className="text-[12px] text-(--obra-muted-texto)">{p.ajuda}</span>
          <input
            type="email"
            inputMode="email"
            placeholder="nome@manfac.com.br"
            className="min-h-11 rounded-lg border border-(--obra-border) bg-white px-3 text-[16px] text-(--obra-text)"
            value={v[p.chave]}
            onChange={(e) => {
              setOk(false)
              setV({ ...v, [p.chave]: e.target.value })
            }}
          />
        </label>
      ))}
      {erro ? <p role="alert" className="text-xs text-(--obra-vermelho-texto)">{erro}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!mudou || indo}
          onClick={salvar}
          className="min-h-11 rounded-lg bg-(--obra-orange-texto) px-4 text-sm font-semibold text-white disabled:opacity-45"
        >
          {indo ? 'salvando…' : 'Salvar responsáveis'}
        </button>
        {ok ? <p role="status" className="text-xs text-(--obra-verde-texto)">Responsáveis salvos.</p> : null}
      </div>
    </section>
  )
}
