'use client'

/**
 * Cobranças do agente: os três envios, o estado do extrato de cada cliente, a prévia (HTML num
 * iframe sandbox, sem scripts), o histórico e os contatos. Controles de administrador só
 * aparecem para admin; a Server Action recusa de qualquer jeito.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { ConfigCliente, DecisaoExtrato } from '../_lib/cobranca'
import type { Contato } from '../_lib/leitura'
import {
  adiarEnsaioAction,
  desativarContatoAction,
  desligarExtratoAction,
  iniciarEnsaioAction,
  salvarConfigClienteAction,
  salvarConfigGeralAction,
  salvarContatoAction,
} from './_actions'

type Cliente = 'DPSP' | 'D1000'
type Papel = 'aprova' | 'libera' | 'copia'

export type ClienteLinha = {
  config: ConfigCliente
  decisao: DecisaoExtrato
  qtdItens: number
  assunto: string
  html: string
  existe: boolean
}
export type EnvioLinha = {
  id: string
  tipo: 'extrato' | 'gabriel' | 'diretoria'
  cliente: string | null
  modo: string
  para: string[]
  resultado: string
  detalhe: string | null
  enviadoEm: string
}

const NOME_PAPEL: Record<Papel, string> = { aprova: 'Aprova OS', libera: 'Libera para faturar', copia: 'Cópia' }
const NOME_TIPO = { extrato: 'Extrato ao cliente', gabriel: 'Resumo ao Gabriel', diretoria: 'Resumo à Diretoria' } as const
const NOME_RESULTADO: Record<string, string> = { ok: 'Enviado', parcial: 'Parcial', falha: 'Falhou', nao_enviado: 'Não enviado' }

const botao =
  'min-h-11 rounded-lg border border-[#1e3a5f] px-3 text-sm font-medium text-[#e8eef7] transition-colors hover:border-[#f05a28] disabled:opacity-50'
const campo = 'min-h-11 rounded-lg border border-[#1e3a5f] bg-[#0a1628] px-3 text-sm text-[#e8eef7]'
const painel = 'flex flex-col gap-2 rounded-lg border border-[#1e3a5f] bg-[#0d2050] p-3'

const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const quando = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000)

function estado(c: ConfigCliente, hoje: string): { texto: string; cor: string } {
  if (c.extrato === 'desligado') return { texto: 'Desligado', cor: 'bg-[#1e3a5f] text-[#94a3b8]' }
  if (c.extrato === 'ensaio') {
    const ate = c.ensaioAte
    if (ate && hoje >= ate) return { texto: `Ensaio terminou em ${dataBR(ate)}`, cor: 'bg-[#22c55e]/20 text-[#4ade80]' }
    return { texto: ate ? `Em ensaio até ${dataBR(ate)}` : 'Em ensaio (sem data de fim)', cor: 'bg-[#f59e0b]/20 text-[#fbbf24]' }
  }
  return { texto: 'Ativo', cor: 'bg-[#22c55e]/20 text-[#4ade80]' }
}

function descreverModo(d: DecisaoExtrato): string {
  if (d.modo === 'nao_envia') return `Hoje não enviaria nada: ${d.motivo}.`
  if (d.modo === 'ensaio') {
    return `Hoje iria só para o Gabriel (${d.para.join(', ')}); ao cliente iria para ${d.iriaPara.join(', ') || 'ninguém (sem contatos)'}.${d.aviso ? ' ' + d.aviso : ''}`
  }
  return `Hoje iria ao cliente: ${d.para.join(', ')}${d.copia.length ? `, com cópia para ${d.copia.join(', ')}` : ''}. Respostas para ${d.responderPara}.`
}

function useAcao() {
  const router = useRouter()
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  async function rodar(f: () => Promise<{ ok: true } | { error: string }>, aposOk?: () => void) {
    setOcupado(true)
    setErro(null)
    try {
      const r = await f()
      if ('error' in r) setErro(r.error)
      else {
        aposOk?.()
        router.refresh()
      }
    } catch {
      setErro('Falha de conexão. Recarregue antes de tentar de novo.')
    } finally {
      setOcupado(false)
    }
  }
  return { ocupado, erro, rodar }
}

function CartaoCliente({ c, admin, hoje }: { c: ClienteLinha; admin: boolean; hoje: string }) {
  const cliente = c.config.cliente as Cliente
  const { ocupado, erro, rodar } = useAcao()
  const [incluiLib, setIncluiLib] = useState(c.config.incluiLiberacao)
  const [resposta, setResposta] = useState(c.config.responderPara ?? '')
  const [novaData, setNovaData] = useState('')
  const [verPrevia, setVerPrevia] = useState(false)
  const st = estado(c.config, hoje)
  const emEnsaio = c.config.extrato === 'ensaio' && c.config.ensaioAte
  const progresso = emEnsaio && c.config.ensaioAte ? 14 - Math.max(0, diasEntre(hoje, c.config.ensaioAte)) : null

  return (
    <div className={painel}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-[#e8eef7]">Extrato semanal · {cliente}</h3>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cor}`}>{st.texto}</span>
      </div>
      {progresso !== null ? <p className="text-xs text-[#94a3b8]">Dia {Math.min(progresso, 14)} de 14 do ensaio.</p> : null}
      <p className="text-xs text-[#94a3b8]">{descreverModo(c.decisao)}</p>
      {!c.existe ? <p className="text-xs text-[#f87171]">Configuração deste cliente não encontrada no banco.</p> : null}

      <button type="button" className={botao} onClick={() => setVerPrevia((v) => !v)}>
        {verPrevia ? 'Esconder a prévia' : `Ver prévia de hoje (${c.qtdItens} OS)`}
      </button>
      {verPrevia ? (
        <div className="flex flex-col gap-1">
          <p className="text-xs text-[#94a3b8]">Assunto: {c.assunto}. Prévia com os dados de hoje; nada é enviado.</p>
          <iframe
            title={`Prévia do extrato ${cliente}`}
            sandbox=""
            srcDoc={c.html}
            className="h-[480px] w-full rounded-lg border border-[#1e3a5f] bg-white"
          />
        </div>
      ) : null}

      {admin ? (
        <div className="flex flex-col gap-2 border-t border-[#1e3a5f] pt-2">
          <div className="flex flex-wrap gap-2">
            {c.config.extrato === 'desligado' ? (
              <button type="button" className={botao} disabled={ocupado} onClick={() => rodar(() => iniciarEnsaioAction(cliente))}>
                Iniciar ensaio de 14 dias
              </button>
            ) : (
              <button type="button" className={botao} disabled={ocupado} onClick={() => rodar(() => desligarExtratoAction(cliente))}>
                Desligar o extrato
              </button>
            )}
          </div>
          {c.config.extrato === 'ensaio' ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label={`Nova data do ensaio ${cliente}`}
                value={novaData}
                min={hoje}
                onChange={(e) => setNovaData(e.target.value)}
                className={campo}
              />
              <button
                type="button"
                className={botao}
                disabled={ocupado || !novaData}
                onClick={() => rodar(() => adiarEnsaioAction(cliente, novaData), () => setNovaData(''))}
              >
                Adiar o fim do ensaio
              </button>
            </div>
          ) : null}
          <label className="flex items-center gap-2 text-sm text-[#e8eef7]">
            <input type="checkbox" checked={incluiLib} onChange={(e) => setIncluiLib(e.target.checked)} />
            Cobrar também a liberação para faturar
          </label>
          <label className="flex flex-col gap-1 text-xs text-[#94a3b8]">
            Respostas vão para (responder_para)
            <input type="email" value={resposta} onChange={(e) => setResposta(e.target.value)} className={campo} />
          </label>
          <button
            type="button"
            className={botao}
            disabled={ocupado}
            onClick={() => rodar(() => salvarConfigClienteAction(cliente, { incluiLiberacao: incluiLib, responderPara: resposta }))}
          >
            Salvar configuração
          </button>
        </div>
      ) : null}
      {erro ? <p role="alert" className="text-xs text-[#f87171]">{erro}</p> : null}
    </div>
  )
}

function ConfigGeral({ emailGabriel, emailsDiretoria }: { emailGabriel: string | null; emailsDiretoria: string[] }) {
  const { ocupado, erro, rodar } = useAcao()
  const [gabriel, setGabriel] = useState(emailGabriel ?? '')
  const [diretoria, setDiretoria] = useState(emailsDiretoria.join(', '))
  return (
    <div className={painel}>
      <h3 className="text-base font-semibold text-[#e8eef7]">Quem recebe os resumos</h3>
      <label className="flex flex-col gap-1 text-xs text-[#94a3b8]">
        E-mail do Gabriel
        <input type="email" value={gabriel} onChange={(e) => setGabriel(e.target.value)} className={campo} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-[#94a3b8]">
        E-mails da Diretoria (separados por vírgula)
        <input value={diretoria} onChange={(e) => setDiretoria(e.target.value)} className={campo} />
      </label>
      <button
        type="button"
        className={botao}
        disabled={ocupado}
        onClick={() =>
          rodar(() =>
            salvarConfigGeralAction({
              emailGabriel: gabriel,
              emailsDiretoria: diretoria.split(',').map((e) => e.trim()).filter(Boolean),
            }),
          )
        }
      >
        Salvar
      </button>
      {erro ? <p role="alert" className="text-xs text-[#f87171]">{erro}</p> : null}
    </div>
  )
}

function LinhaContato({ c }: { c: Contato }) {
  const { ocupado, erro, rodar } = useAcao()
  const [editando, setEditando] = useState(false)
  const [nome, setNome] = useState(c.nome)
  const [email, setEmail] = useState(c.email)
  const [papeis, setPapeis] = useState<Papel[]>(c.papeis)
  const alternar = (p: Papel) => setPapeis((xs) => (xs.includes(p) ? xs.filter((x) => x !== p) : [...xs, p]))

  if (!editando) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1e3a5f] py-2 text-sm text-[#e8eef7]">
        <span>
          <strong>{c.nome}</strong> · {c.email} · {c.papeis.map((p) => NOME_PAPEL[p]).join(', ')}
          {c.analistaCliente ? <span className="text-[#94a3b8]"> · analista {c.analistaCliente}</span> : null}
        </span>
        <span className="flex gap-2">
          <button type="button" className={botao} onClick={() => setEditando(true)}>Editar</button>
          <button type="button" className={botao} disabled={ocupado} onClick={() => rodar(() => desativarContatoAction(c.id))}>
            Desativar
          </button>
          {erro ? <span role="alert" className="text-xs text-[#f87171]">{erro}</span> : null}
        </span>
      </li>
    )
  }
  return (
    <li className="flex flex-col gap-2 border-t border-[#1e3a5f] py-2">
      <div className="flex flex-wrap gap-2">
        <input aria-label="Nome" value={nome} onChange={(e) => setNome(e.target.value)} className={campo} />
        <input aria-label="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={campo} />
      </div>
      <div className="flex flex-wrap gap-3 text-sm text-[#e8eef7]">
        {(Object.keys(NOME_PAPEL) as Papel[]).map((p) => (
          <label key={p} className="flex items-center gap-1">
            <input type="checkbox" checked={papeis.includes(p)} onChange={() => alternar(p)} />
            {NOME_PAPEL[p]}
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          className={botao}
          disabled={ocupado}
          onClick={() =>
            rodar(
              () =>
                salvarContatoAction({
                  id: c.id,
                  cliente: c.cliente as Cliente,
                  analistaCliente: c.analistaCliente ?? undefined,
                  nome,
                  email,
                  papeis,
                }),
              () => setEditando(false),
            )
          }
        >
          Salvar
        </button>
        <button type="button" className={botao} onClick={() => setEditando(false)}>Cancelar</button>
      </div>
      {erro ? <p role="alert" className="text-xs text-[#f87171]">{erro}</p> : null}
    </li>
  )
}

function NovoContato({ cliente }: { cliente: Cliente }) {
  const { ocupado, erro, rodar } = useAcao()
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [papel, setPapel] = useState<Papel>('aprova')
  return (
    <div className="flex flex-col gap-2 border-t border-[#1e3a5f] pt-2">
      <div className="flex flex-wrap items-end gap-2">
        <input aria-label={`Nome do novo contato ${cliente}`} placeholder="Nome" value={nome} onChange={(e) => setNome(e.target.value)} className={campo} />
        <input aria-label={`E-mail do novo contato ${cliente}`} type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} className={campo} />
        <select aria-label={`Papel do novo contato ${cliente}`} value={papel} onChange={(e) => setPapel(e.target.value as Papel)} className={campo}>
          {(Object.keys(NOME_PAPEL) as Papel[]).map((p) => (
            <option key={p} value={p}>{NOME_PAPEL[p]}</option>
          ))}
        </select>
        <button
          type="button"
          className={botao}
          disabled={ocupado}
          onClick={() =>
            rodar(() => salvarContatoAction({ cliente, nome, email, papeis: [papel] }), () => {
              setNome('')
              setEmail('')
            })
          }
        >
          Adicionar contato
        </button>
      </div>
      {erro ? <p role="alert" className="text-xs text-[#f87171]">{erro}</p> : null}
    </div>
  )
}

export default function Cobrancas({
  admin,
  hoje,
  emailGabriel,
  emailsDiretoria,
  clientes,
  contatos,
  historico,
}: {
  admin: boolean
  hoje: string
  emailGabriel: string | null
  emailsDiretoria: string[]
  clientes: ClienteLinha[]
  contatos: Contato[]
  historico: EnvioLinha[]
}) {
  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-lg font-semibold text-[#e8eef7]">Cobranças do agente</h1>
        <p className="text-sm text-[#94a3b8]">
          Três e-mails automáticos: o agente cobra o cliente, avisa o Gabriel e resume a semana para a Diretoria.
        </p>
      </header>

      <section aria-label="Os três envios" className="grid gap-3 md:grid-cols-3">
        <div className={painel}>
          <h2 className="text-base font-semibold text-[#e8eef7]">Extrato semanal ao cliente</h2>
          <p className="text-xs text-[#94a3b8]">
            Um por cliente: o que espera aprovação ou liberação, com dias e valor de cada OS. Sem margem nem custo interno.
          </p>
          <p className="text-xs text-[#94a3b8]">Para: contatos que aprovam, liberam ou recebem cópia (no ensaio, só o Gabriel). Quando: segunda, cerca de 8h.</p>
        </div>
        <div className={painel}>
          <h2 className="text-base font-semibold text-[#e8eef7]">Resumo diário ao Gabriel</h2>
          <p className="text-xs text-[#94a3b8]">O que mudou, o que passou do prazo, quem não respondeu e conferências vencidas.</p>
          <p className="text-xs text-[#94a3b8]">Para: {emailGabriel ?? 'ninguém (e-mail não configurado)'}. Quando: dias úteis, cerca de 7h30.</p>
        </div>
        <div className={painel}>
          <h2 className="text-base font-semibold text-[#e8eef7]">Resumo executivo à Diretoria</h2>
          <p className="text-xs text-[#94a3b8]">O que foi cobrado, aprovado e faturado na semana e as OS paradas há mais tempo.</p>
          <p className="text-xs text-[#94a3b8]">Para: {emailsDiretoria.join(', ') || 'ninguém (lista vazia)'}. Quando: sexta, cerca de 16h.</p>
        </div>
      </section>

      <section aria-label="Extrato por cliente" className="grid gap-3 md:grid-cols-2">
        {clientes.map((c) => (
          <CartaoCliente key={c.config.cliente} c={c} admin={admin} hoje={hoje} />
        ))}
      </section>

      {admin ? <ConfigGeral emailGabriel={emailGabriel} emailsDiretoria={emailsDiretoria} /> : null}

      <section aria-label="Histórico de envios" className={painel}>
        <h2 className="text-base font-semibold text-[#e8eef7]">Histórico de envios (últimos 30)</h2>
        {historico.length === 0 ? (
          <p className="text-sm text-[#94a3b8]">Nenhum envio ainda.</p>
        ) : (
          <ul className="flex flex-col text-xs text-[#e8eef7]">
            {historico.map((e) => (
              <li key={e.id} className="border-t border-[#1e3a5f] py-1.5">
                <strong>{quando(e.enviadoEm)}</strong> · {NOME_TIPO[e.tipo]}
                {e.cliente ? ` · ${e.cliente}` : ''} · {e.modo} · {NOME_RESULTADO[e.resultado] ?? e.resultado}
                {e.para.length ? <span className="text-[#94a3b8]"> · {e.para.join(', ')}</span> : null}
                {e.detalhe ? <span className="text-[#94a3b8]"> · {e.detalhe}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Contatos do cliente" className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-[#e8eef7]">Contatos do cliente</h2>
        <p className="text-sm text-[#94a3b8]">Sem e-mail e papel, o contato não recebe o extrato.</p>
        {(['DPSP', 'D1000'] as const).map((cl) => {
          const doCliente = contatos.filter((c) => c.cliente === cl)
          return (
            <div key={cl} className={painel}>
              <h3 className="text-sm font-semibold text-[#e8eef7]">{cl}</h3>
              {doCliente.length === 0 ? <p className="text-sm text-[#94a3b8]">Nenhum contato.</p> : null}
              <ul>{doCliente.map((c) => <LinhaContato key={c.id} c={c} />)}</ul>
              <NovoContato cliente={cl} />
            </div>
          )
        })}
      </section>
    </div>
  )
}
