/** Responsáveis da obra, só leitura (quem edita é o admin, em Configurações). */
export default function ResponsaveisLeitura({
  engenheiro,
  coordenador,
  controleOperacional,
}: {
  engenheiro: string | null
  coordenador: string | null
  controleOperacional: string | null
}) {
  const linhas = [
    ['Engenheiro', engenheiro],
    ['Coordenador', coordenador],
    ['Controle operacional', controleOperacional],
  ] as const
  return (
    <section className="rounded-xl border border-(--obra-border) bg-(--obra-card) p-4">
      <h3 className="mb-2 text-[15px] font-semibold text-(--obra-ink)">Responsáveis da obra</h3>
      <dl className="flex flex-col gap-1 text-[14px] text-(--obra-text)">
        {linhas.map(([rotulo, email]) => (
          <div key={rotulo} className="flex flex-wrap gap-x-2">
            <dt className="font-semibold text-(--obra-ink)">{rotulo}</dt>
            <dd>{email || 'não definido'}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
