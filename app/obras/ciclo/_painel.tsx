import Link from 'next/link'
import { Box, BoxB, BoxH, EstadoVazio, Pill } from '../_ui/primitivos'
import { SeloNotaPill } from '../_ui/selo-nota'
import { nomeEtapa } from '../_lib/tipos'
import type { SeloNota } from '../_lib/nota-selo'
import type { EtapaDoCiclo } from './_lib/tipos'
import type { Faixa, ItemNota, PainelCiclo } from './_lib/painel'
import { COR_FAIXA, NOME_ETAPA, NOME_FAIXA, brl } from './_lib/formato'

const ETAPAS: EtapaDoCiclo[] = ['aprovarOS', 'pendFat', 'fecharOS', 'relatorio']
const VEZ_DA_ETAPA: Record<EtapaDoCiclo, string> = {
  aprovarOS: 'Gabriel / COP',
  pendFat: 'Gabriel',
  fecharOS: 'COP',
  relatorio: 'COP',
}
const FAIXAS: Faixa[] = ['ate7', 'de8a30', 'mais30', 'semData']

const fila = (q: Record<string, string>) => '/obras/ciclo/fila?' + new URLSearchParams(q).toString()
const somaNota = (l: ItemNota[]) => l.reduce((a, i) => a + i.centavosNoQuadro, 0)

/** Uma OS com nota: número (link para a ficha), loja, selo e a etapa em que está. */
function LinhaNota({ item, tipo }: { item: ItemNota; tipo: SeloNota['tipo'] }) {
  const selo: SeloNota = {
    tipo,
    nfs: item.nfs,
    faltaCentavos: item.faltaCentavos,
    maiorCentavos: item.maiorCentavos,
    somaLida: true,
  }
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-[#1e3a5f]/60 py-1.5 last:border-b-0">
      <Link href={`/obras/obra/${item.id}`} className="font-semibold hover:text-[#f05a28]">
        {item.os ?? '(sem nº)'}
      </Link>
      <span>{item.loja ?? '—'}</span>
      <SeloNotaPill selo={selo} />
      <span className="ml-auto text-xs text-[#94a3b8]">{nomeEtapa(item.etapa)}</span>
    </li>
  )
}

export default function PainelCicloView({ painel, erro }: { painel?: PainelCiclo; erro?: string }) {
  if (erro || !painel) {
    return <EstadoVazio>{erro ?? 'Não deu para carregar o painel.'}</EstadoVazio>
  }
  const { total, porVez, porEtapa, porCliente, faixasPendFat, conferencias, paraOlhar } = painel
  const comData = FAIXAS.reduce((a, f) => a + faixasPendFat[f], 0)
  const { esperando, emParte, canceladas, naoVirou } = paraOlhar
  const grupos: [string, ItemNota[]][] = [
    ['executar', esperando.executar],
    ['fechar a OS (aprovadas pela nota, data a confirmar)', esperando.aprovadaPelaNota],
    ['fechar OS', esperando.fechar],
  ]
  const qtdEsperando = grupos.reduce((a, [, l]) => a + l.length, 0)

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-[#e8eef7]">
          {brl(total.centavos)} produzidos e não faturados
        </h1>
        <p className="mt-0.5 text-xs text-[#94a3b8]">
          {total.qtd} OS de SPOT entre o relatório e a liberação de faturamento
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            ['gabriel', 'Com o Gabriel', 'aprovar OS e liberar para faturar'],
            ['cop', 'Com a COP', 'fechar OS no cliente'],
          ] as const
        ).map(([vez, titulo, desc]) => (
          <Link
            key={vez}
            href={fila({ vez })}
            className="rounded-lg border border-[#1e3a5f] bg-[#0d2050] px-4 py-3 transition-colors hover:border-[#f05a28]"
          >
            <div className="text-xs text-[#94a3b8]">{titulo}</div>
            <div className="text-2xl font-semibold text-[#e8eef7]">{brl(porVez[vez].centavos)}</div>
            <div className="text-xs text-[#94a3b8]">
              {porVez[vez].qtd} OS · {desc}
            </div>
          </Link>
        ))}
      </div>

      <Box>
        <BoxH>Conferências com o cliente</BoxH>
        <BoxB className="flex flex-wrap gap-3 text-sm text-[#e8eef7]">
          {conferencias.map((c) => (
            <span key={c.cliente} className="flex items-center gap-2">
              {c.cliente}: {c.dias === null ? 'nunca conferida' : `última há ${c.dias} dia${c.dias === 1 ? '' : 's'}`}
              {c.vencida ? <Pill cor="#ef4444">conferência vencida</Pill> : <Pill cor="#22c55e">em dia</Pill>}
            </span>
          ))}
        </BoxB>
      </Box>

      <h2 className="text-sm font-semibold text-[#e8eef7]">Onde está parado, etapa por etapa</h2>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {ETAPAS.map((e) => {
          const p = porEtapa[e]
          return (
            <Link
              key={e}
              href={fila({ vez: 'todas', etapa: e })}
              className="rounded-lg border border-[#1e3a5f] bg-[#0d2050] px-4 py-3 transition-colors hover:border-[#f05a28]"
            >
              <div className="text-[11px] text-[#94a3b8]">{VEZ_DA_ETAPA[e]}</div>
              <div className="text-sm font-semibold text-[#e8eef7]">{NOME_ETAPA[e]}</div>
              <div className="text-xl font-semibold text-[#e8eef7]">{brl(p.centavos)}</div>
              <div className="text-xs text-[#94a3b8]">
                {p.qtd} OS{p.esperaMedia !== null ? ` · espera média ~${p.esperaMedia} dias` : ''}
              </div>
              <div className="mt-1 text-[11px] text-[#94a3b8]">
                DPSP {p.porCliente.DPSP.qtd} · D1000 {p.porCliente.D1000.qtd}
              </div>
            </Link>
          )
        })}
      </div>

      {qtdEsperando > 0 ? (
        <Box>
          <BoxH extra={`${qtdEsperando} OS · ${brl(esperando.centavos)}`}>Já faturadas, esperando a etapa</BoxH>
          <BoxB className="flex flex-col gap-3">
            {grupos
              .filter(([, l]) => l.length > 0)
              .map(([texto, l]) => (
                <div key={texto}>
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#e8eef7]">
                    <span className="rounded-full border border-[#3d6db3] px-2 text-xs text-[#a9c9ff]">COP</span>
                    <span>{texto}</span>
                    <span className="ml-auto text-xs font-normal text-[#94a3b8]">
                      {l.length} OS · {brl(somaNota(l))}
                    </span>
                  </div>
                  <ul className="mt-1 flex flex-col text-sm text-[#e8eef7]">
                    {l.map((i) => (
                      <LinhaNota key={i.id} item={i} tipo="cheia" />
                    ))}
                  </ul>
                </div>
              ))}
          </BoxB>
        </Box>
      ) : null}

      {emParte.length > 0 ? (
        <Box>
          <BoxH extra="você decide a diferença">Faturadas em parte</BoxH>
          <BoxB>
            <ul className="flex flex-col text-sm text-[#e8eef7]">
              {emParte.map((i) => (
                <LinhaNota key={i.id} item={i} tipo="parte" />
              ))}
            </ul>
          </BoxB>
        </Box>
      ) : null}

      {canceladas.length > 0 ? (
        <section className="overflow-hidden rounded-lg border border-[#ff4d6d] bg-[#0d2050]">
          <BoxH extra="alguém precisa decidir">
            <span className="text-[#ff4d6d]">Canceladas com nota</span>
          </BoxH>
          <BoxB>
            <ul className="flex flex-col text-sm text-[#e8eef7]">
              {canceladas.map((i) => (
                <LinhaNota key={i.id} item={i} tipo="cancelada" />
              ))}
            </ul>
          </BoxB>
        </section>
      ) : null}

      {naoVirou.length > 0 ? (
        <section className="rounded-lg border border-[#ff4d6d] bg-[#0d2050] px-4 py-3">
          <p className="text-sm font-semibold text-[#ff4d6d]">nota cobre o valor, mas a OS não virou Faturado</p>
          <ul className="mt-1 flex flex-col text-sm text-[#e8eef7]">
            {naoVirou.map((i) => (
              <LinhaNota key={i.id} item={i} tipo="cheia" />
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Box>
          <BoxH>Por cliente</BoxH>
          <BoxB>
            <ul className="flex flex-col gap-1 text-sm text-[#e8eef7]">
              {(['DPSP', 'D1000'] as const).map((c) => (
                <li key={c}>
                  <Link href={fila({ vez: 'todas', cliente: c })} className="hover:text-[#f05a28]">
                    <b>{c}</b> · {brl(porCliente[c].centavos)} · {porCliente[c].qtd} OS
                  </Link>
                </li>
              ))}
              {porCliente.outros.qtd > 0 ? (
                <li className="text-[#94a3b8]">
                  Outros · {brl(porCliente.outros.centavos)} · {porCliente.outros.qtd} OS
                </li>
              ) : null}
            </ul>
          </BoxB>
        </Box>
        <Box>
          <BoxH extra={`${comData} OS`}>Pendente faturamento: quanto tempo esperam</BoxH>
          <BoxB>
            <ul className="flex flex-col gap-1 text-sm">
              {FAIXAS.map((f) => (
                <li key={f} className="flex justify-between gap-3">
                  {f === 'semData' ? (
                    <span style={{ color: COR_FAIXA[f] }}>{NOME_FAIXA[f]}</span>
                  ) : (
                    <Link
                      href={fila({ vez: 'todas', etapa: 'pendFat', espera: f })}
                      style={{ color: COR_FAIXA[f] }}
                      className="hover:underline"
                    >
                      {NOME_FAIXA[f]}
                    </Link>
                  )}
                  <b className="text-[#e8eef7]">{faixasPendFat[f]} OS</b>
                </li>
              ))}
            </ul>
          </BoxB>
        </Box>
      </div>
    </div>
  )
}
