import Link from 'next/link'
import { Box, BoxB, BoxH, EstadoVazio, Pill } from '../_ui/primitivos'
import type { EtapaDoCiclo } from './_lib/tipos'
import type { Faixa, PainelCiclo } from './_lib/painel'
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

export default function PainelCicloView({ painel, erro }: { painel?: PainelCiclo; erro?: string }) {
  if (erro || !painel) {
    return <EstadoVazio>{erro ?? 'Não deu para carregar o painel.'}</EstadoVazio>
  }
  const { total, porVez, porEtapa, porCliente, faixasPendFat, conferencias, puladas } = painel
  const comData = FAIXAS.reduce((a, f) => a + faixasPendFat[f], 0)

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

      {puladas.length > 0 ? (
        <Box>
          <BoxH extra={`${puladas.length} OS`}>Para olhar</BoxH>
          <BoxB>
            <ul className="flex flex-col gap-1 text-sm text-[#e8eef7]">
              {puladas.map((o) => (
                <li key={o.id}>
                  <b>{o.os ?? '(sem nº)'}</b> · {o.loja ?? '—'} · {NOME_ETAPA[o.etapa]}:{' '}
                  <span className="text-[#f5a524]">nota emitida, OS fora de pendente faturamento</span>
                </li>
              ))}
            </ul>
          </BoxB>
        </Box>
      ) : null}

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
