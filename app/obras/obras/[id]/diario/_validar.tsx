'use client'

/**
 * "Validar e enviar" do diário (Task 9b; responsáveis da obra, 02/12/2026).
 * Aparece para os responsáveis da obra (engenheiro, coordenador, controle
 * operacional) e admin; as actions conferem de novo no servidor. Em rascunho,
 * só o validador (engenheiro ou admin) tem "Validar" (sem enviar) e "Validar e
 * enviar"; os demais veem a prévia e quem falta validar. Validado: qualquer
 * responsável envia. "Ver prévia" mostra o e-mail do lado cliente num iframe
 * isolado, montado com o que está salvo.
 *
 * Item 10 da reunião de 31/10: em rascunho, "Validar" e "Validar e enviar"
 * primeiro gravam o que está na tela (`salvarAntes`, a mesma action do
 * rascunho, com a mesma validação) — nunca validam dado velho.
 *
 * Impedimento aberto (José, 08/12/2026): antes de validar, cada um precisa de resposta — "Ainda permanece" ou
 * encerrar com a data da liberação. A resposta não é gravada: vale para esta validação, e o servidor confere.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import BotaoEncerrar from '../impedimentos/_encerrar'
import { dataEncerramento } from '../impedimentos/_tipos'
import { validarDiarioAction, validarEEnviarAction } from './_actions'
import type { EstadoRdo, ImpedimentoAberto } from './_tipos'

export default function ValidarDiario({
  obraId,
  data,
  estado,
  previaHtml,
  pendentes = null,
  salvarAntes,
  podeValidar,
  podeEnviar,
  engenheiroEmail,
  impedimentosAbertos = [],
  hoje = data,
}: {
  obraId: string
  data: string
  estado: EstadoRdo
  /** Sem RDO gravado ainda não há prévia. */
  previaHtml: string | null
  /** Grava o formulário atual; `false` = não gravou (o erro já aparece no formulário). */
  salvarAntes?: () => Promise<boolean>
  /** Já enviado: quantos destinatários ainda não receberam. */
  pendentes?: number | null
  /** Engenheiro da obra ou admin. */
  podeValidar: boolean
  /** Qualquer responsável da obra ou admin. */
  podeEnviar: boolean
  /** Para "Aguardando a validação do engenheiro (…)"; null = obra sem engenheiro. */
  engenheiroEmail: string | null
  /** Abertos até a data do diário: cada um precisa de resposta para validar. */
  impedimentosAbertos?: ImpedimentoAberto[]
  hoje?: string
}) {
  const router = useRouter()
  const [previa, setPrevia] = useState(false)
  const [ocupado, setOcupado] = useState<'validar' | 'enviar' | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [permanecem, setPermanecem] = useState<string[]>([])

  async function executar(acao: 'validar' | 'enviar') {
    setErro(null)
    setAviso(null)
    if (estado === 'rascunho' && impedimentosAbertos.some((i) => !permanecem.includes(i.id))) {
      setErro('Responda acima se cada impedimento aberto ainda permanece ou já foi liberado.')
      return
    }
    setOcupado(acao)
    try {
      if (estado === 'rascunho' && salvarAntes && !(await salvarAntes())) {
        setErro(
          `O diário não foi salvo — corrija o que aparece acima e tente de novo. Nada foi ${acao === 'validar' ? 'validado' : 'enviado'}.`,
        )
        return
      }
      if (acao === 'validar') {
        const r = await validarDiarioAction(obraId, data, permanecem)
        if (r.ok) setAviso('Diário validado. O avanço do dia foi para o cronograma; falta enviar.')
        else setErro(r.erro)
      } else {
        const r = await validarEEnviarAction(obraId, data, permanecem)
        if (r.ok) {
          setAviso(r.enviados ? `Diário enviado para ${r.enviados} destinatário(s).` : 'Nada pendente: todos os destinatários já receberam.')
        } else setErro(r.erro)
      }
      router.refresh()
    } catch {
      setErro(`Não deu para ${acao === 'validar' ? 'validar' : 'enviar'}. Confira a conexão e tente de novo.`)
    } finally {
      setOcupado(null)
    }
  }

  const botao =
    'flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold disabled:opacity-50'
  const rascunho = estado === 'rascunho'
  const aguardando = `${
    engenheiroEmail
      ? `Aguardando a validação do engenheiro (${engenheiroEmail}).`
      : 'Aguardando a validação de um administrador (a obra não tem engenheiro).'
  } Depois de validado, o botão Enviar aparece aqui.`

  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-3 rounded-xl border border-[#dadad8] bg-[#f6f6f5] p-3">
      <div>
        <h3 className="font-bold text-[#00345e]">{!rascunho ? 'Enviar' : podeValidar ? 'Validar e enviar' : 'Validação'}</h3>
        <p className="text-sm text-[#5a7380]">
          {estado === 'enviado'
            ? `Diário enviado, mas ${pendentes ?? 0} destinatário(s) ainda não receberam. Enviar de novo manda só para eles.`
            : estado === 'validado'
            ? 'Diário validado. Enviar manda o e-mail só para quem ainda não recebeu.'
            : podeValidar
            ? 'Ao validar, o avanço do dia vai para o cronograma e o diário não pode mais ser alterado. O que está na tela é salvo antes.'
            : aguardando}
        </p>
      </div>
      {rascunho && podeValidar && impedimentosAbertos.length ? (
        <fieldset className="flex flex-col gap-3 rounded-lg border border-[#efd77a] bg-[#fdf6d8] p-3 text-sm text-[#333336]">
          <legend className="sr-only">Impedimentos abertos</legend>
          <p className="font-semibold">Antes de validar: o impedimento ainda permanece ou já foi liberado?</p>
          {impedimentosAbertos.map((i) => {
            const permanece = permanecem.includes(i.id)
            return (
              <div key={i.id} className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <p>
                    {i.responsavel}, desde {i.abertoEm.slice(8, 10)}/{i.abertoEm.slice(5, 7)}: {i.descricao}
                  </p>
                  <label className="flex min-h-11 items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={permanece}
                      onChange={(e) => setPermanecem((v) => (e.target.checked ? [...v, i.id] : v.filter((x) => x !== i.id)))}
                      className="h-5 w-5 accent-[#b94606]"
                    />
                    Ainda permanece
                  </label>
                </div>
                {permanece ? null : (
                  <BotaoEncerrar id={i.id} abertoEm={i.abertoEm} trava={i.trava} data={dataEncerramento(i.abertoEm, data)} hoje={hoje} />
                )}
              </div>
            )
          })}
        </fieldset>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {previaHtml !== null ? (
          <button
            type="button"
            onClick={() => setPrevia((v) => !v)}
            className={`${botao} border border-[#dadad8] text-[#333336] hover:border-[#b94606]`}
          >
            {previa ? 'Fechar prévia' : 'Ver prévia'}
          </button>
        ) : null}
        {rascunho && podeValidar ? (
          <>
            <button
              type="button"
              onClick={() => executar('validar')}
              disabled={ocupado !== null}
              className={`${botao} border border-(--obra-orange-texto) text-(--obra-orange-texto)`}
            >
              {ocupado === 'validar' ? 'Validando…' : 'Validar'}
            </button>
            <button
              type="button"
              onClick={() => executar('enviar')}
              disabled={ocupado !== null}
              className={`${botao} bg-[#b94606] text-white`}
            >
              {ocupado === 'enviar' ? 'Enviando…' : 'Validar e enviar'}
            </button>
          </>
        ) : null}
        {!rascunho && podeEnviar ? (
          <button
            type="button"
            onClick={() => executar('enviar')}
            disabled={ocupado !== null}
            className={`${botao} bg-[#b94606] text-white`}
          >
            {ocupado === 'enviar' ? 'Enviando…' : estado === 'validado' ? 'Enviar' : 'Enviar de novo'}
          </button>
        ) : null}
      </div>
      {erro ? (
        <p role="alert" className="rounded-lg border border-[#b23232] bg-[#b232321a] px-3 py-2 text-sm text-[#b23232]">
          {erro}
        </p>
      ) : null}
      {aviso ? (
        <p className="rounded-lg border border-[#136c38] bg-[#1f9d551a] px-3 py-2 text-sm text-[#333336]">{aviso}</p>
      ) : null}
      {previa && previaHtml !== null ? (
        <div className="flex flex-col gap-1">
          <p className="text-xs text-[#5a7380]">
            {rascunho
              ? 'Prévia do e-mail do cliente com o que está salvo. Os percentuais e a entrega já incluem o que foi marcado neste diário.'
              : 'Prévia de como o e-mail sai agora. Os percentuais são os do cronograma no momento do envio.'}
          </p>
          <iframe
            title="Prévia do e-mail do cliente"
            srcDoc={previaHtml}
            sandbox=""
            className="h-[640px] w-full rounded-lg border border-[#dadad8] bg-white"
          />
        </div>
      ) : null}
    </section>
  )
}
