'use client'

/**
 * A fila: filtros em memória sobre as OS já lidas pelo servidor. Só escreve no
 * registro da aprovação da D1000 (botão por linha).
 */
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { EstadoVazio, Pill } from '../../_ui/primitivos'
import type { OsCiclo } from '../_lib/tipos'
import { diasNaEtapa, faixaDeEspera, filtrarFila, type FiltrosFila } from '../_lib/painel'
import { vezDaOS, naoFaturadoCentavos, atualizaPor, estaPulada } from '../_lib/vez'
import { COR_FAIXA, NOME_ETAPA, brl, dataBR } from '../_lib/formato'
import { hojeSaoPaulo } from '../_lib/hoje'
import type { AjusteValor } from '../_lib/leitura'
import AjustesValor from './_ajustes'

export type LinhaFila = {
  os: OsCiclo
  contato: { nome: string; semEmail: boolean } | null
  ultimaCobranca: string | null
}

const GRUPOS: { chave: keyof FiltrosFila; rotulo: string; opcoes: [string, string][] }[] = [
  { chave: 'cliente', rotulo: 'Cliente', opcoes: [['todos', 'Todos'], ['DPSP', 'DPSP'], ['D1000', 'D1000']] },
  { chave: 'vez', rotulo: 'Quem age', opcoes: [['gabriel', 'Gabriel'], ['cop', 'COP'], ['todas', 'Todos']] },
  {
    chave: 'etapa',
    rotulo: 'Etapa',
    opcoes: [
      ['todas', 'Todas'],
      ['aprovarOS', 'Aprovar OS'],
      ['pendFat', 'Pendente faturamento'],
      ['fecharOS', 'Fechar OS no cliente'],
      ['relatorio', 'Relatório de entrega'],
    ],
  },
  { chave: 'espera', rotulo: 'Espera', opcoes: [['todas', 'Todas'], ['ate7', 'até 7 d'], ['de8a30', '8 a 30 d'], ['mais30', 'mais de 30 d']] },
]

export default function Fila({
  linhas,
  inicial,
  hoje,
  ajustes = [],
}: {
  linhas: LinhaFila[]
  inicial: FiltrosFila
  hoje: string
  ajustes?: AjusteValor[] | { erro: string }
}) {
  const [f, setF] = useState<FiltrosFila>(inicial)

  const lista = useMemo(() => {
    const porId = new Map(linhas.map((l) => [l.os.id, l]))
    return filtrarFila(
      linhas.map((l) => l.os),
      f,
      hoje,
    ).map((o) => porId.get(o.id)!)
  }, [linhas, f, hoje])
  const total = lista.reduce((a, l) => a + naoFaturadoCentavos(l.os), 0)

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-[#e8eef7]">Fila do Gabriel</h1>
        <p className="mt-0.5 text-xs text-[#94a3b8]">
          O que está parado e com quem, para cobrar. As etapas se atualizam pela conferência com o cliente e pelo
          Financeiro.
        </p>
      </div>

      <AjustesValor ajustes={ajustes} />

      <div className="flex flex-col gap-2 rounded-lg border border-[#1e3a5f] bg-[#0d2050] p-3">
        {GRUPOS.map((g) => (
          <div key={g.chave} role="group" aria-label={g.rotulo} className="flex flex-wrap items-center gap-2">
            <span className="w-20 text-xs text-[#94a3b8]">{g.rotulo}</span>
            {g.opcoes.map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                aria-pressed={f[g.chave] === valor}
                onClick={() => setF({ ...f, [g.chave]: valor } as FiltrosFila)}
                className={
                  'rounded-md border px-2.5 py-1 text-xs transition ' +
                  (f[g.chave] === valor
                    ? 'border-[#f05a28] bg-[#f05a28] text-white'
                    : 'border-[#1e3a5f] text-[#94a3b8] hover:text-white')
                }
              >
                {rotulo}
              </button>
            ))}
          </div>
        ))}
      </div>

      <p className="text-sm text-[#94a3b8]">
        <b className="text-[#e8eef7]">{lista.length} OS</b> · <b className="text-[#e8eef7]">{brl(total)}</b> nesta seleção
      </p>

      {lista.length === 0 ? (
        <EstadoVazio>Nenhuma OS nesta seleção. Tente outro filtro.</EstadoVazio>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#1e3a5f]">
          <table className="w-full text-sm text-[#e8eef7]">
            <thead className="bg-[#0d2050] text-left text-[11px] uppercase text-[#94a3b8]">
              <tr>
                <th className="px-3 py-2">Loja</th>
                <th className="px-3 py-2">OS</th>
                <th className="px-3 py-2">Etapa</th>
                <th className="px-3 py-2 text-right">Valor</th>
                <th className="px-3 py-2 text-right">Espera</th>
                <th className="px-3 py-2">Contato do cliente</th>
                <th className="px-3 py-2">Última cobrança</th>
                <th className="px-3 py-2 text-right">Atualiza por</th>
                <th className="px-3 py-2 text-right"><span className="sr-only">Ação</span></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((l) => {
                const o = l.os
                const dias = diasNaEtapa(o, hoje)
                const cor = COR_FAIXA[faixaDeEspera(dias)]
                const v = vezDaOS(o)
                return (
                  <tr key={o.id} className="border-t border-[#1e3a5f]">
                    <td className="px-3 py-2">{o.loja ?? '—'}</td>
                    <td className="px-3 py-2 font-mono text-xs">{o.os ?? '—'}</td>
                    <td className="px-3 py-2">
                      {NOME_ETAPA[o.etapa]}
                      <div className="text-[11px] text-[#94a3b8]">{v.vez === 'gabriel' ? 'Gabriel' : 'COP'}</div>
                      {estaPulada(o) ? (
                        <div className="mt-1">
                          <Pill cor="#f5a524">nota emitida, OS fora de pendente faturamento</Pill>
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-right">{brl(naoFaturadoCentavos(o))}</td>
                    <td className="px-3 py-2 text-right font-semibold" style={{ color: cor }}>
                      {dias === null ? 'sem data' : `${dias} d`}
                    </td>
                    <td className="px-3 py-2">
                      {l.contato ? (
                        <>
                          {l.contato.nome}
                          {l.contato.semEmail ? <span className="ml-1 text-xs text-[#f5a524]">sem e-mail</span> : null}
                        </>
                      ) : v.vez === 'gabriel' ? (
                        <span className="text-[#f5a524]">sem contato cadastrado</span>
                      ) : (
                        <span className="text-[#94a3b8]">COP fecha no sistema do cliente</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {l.ultimaCobranca ? (
                        dataBR(l.ultimaCobranca.slice(0, 10))
                      ) : (
                        <span className="text-[#94a3b8]">nunca cobrada</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right text-xs text-[#94a3b8]">{atualizaPor(o)}</td>
                    <td className="px-3 py-2 text-right">{o.cliente?.toUpperCase() === 'D1000' && o.etapa === 'aprovarOS' && !o.aprovacao ? <RegistrarAprovacao obraId={o.id} /> : null}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

const ACEITOS = '.msg,.eml,.pdf,.png,.jpg,.jpeg'

function RegistrarAprovacao({ obraId }: { obraId: string }) {
  const router = useRouter()
  const [aberto, setAberto] = useState(false)
  const [data, setData] = useState('')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const hoje = hojeSaoPaulo()

  async function enviar() {
    setEnviando(true)
    setErro(null)
    try {
      const fd = new FormData()
      fd.set('obra_id', obraId)
      fd.set('data', data || hoje)
      if (arquivo) fd.set('arquivo', arquivo)
      const r = await fetch('/api/obras/ciclo/aprovacao', { method: 'POST', body: fd })
      const j = (await r.json().catch(() => ({}))) as { error?: string }
      if (!r.ok) {
        setErro(j.error ?? 'Não foi possível registrar a aprovação.')
        return
      }
      router.refresh()
    } catch {
      setErro('Falha de conexão. Tente de novo.')
    } finally {
      setEnviando(false)
    }
  }

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="rounded-md border border-[#1e3a5f] px-2 py-1 text-xs text-[#e8eef7] hover:border-[#f05a28]"
      >
        Registrar aprovação do e-mail da analista
      </button>
    )
  }
  return (
    <div className="flex flex-col items-end gap-1.5 text-xs">
      <label className="flex items-center gap-1 text-[#94a3b8]">
        Data da aprovação
        <input
          type="date"
          value={data || hoje}
          max={hoje}
          onChange={(e) => setData(e.target.value)}
          className="rounded border border-[#1e3a5f] bg-[#0a1628] px-1.5 py-1 text-[#e8eef7]"
        />
      </label>
      <label className="flex items-center gap-1 text-[#94a3b8]">
        Prova (opcional)
        <input
          type="file"
          accept={ACEITOS}
          onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
          className="max-w-[14rem] text-[#e8eef7]"
        />
      </label>
      {erro ? <p role="alert" className="max-w-[18rem] text-[#f5a524]">{erro}</p> : null}
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={enviando}
          onClick={() => { setAberto(false); setErro(null) }}
          className="rounded-md border border-[#1e3a5f] px-2 py-1 text-[#94a3b8] disabled:opacity-50"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={enviando}
          onClick={enviar}
          className="rounded-md bg-[#f05a28] px-2 py-1 text-white disabled:opacity-50"
        >
          {enviando ? 'Registrando…' : 'Registrar'}
        </button>
      </div>
    </div>
  )
}
