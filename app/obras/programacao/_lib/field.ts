import { diaSaoPaulo } from '../../ciclo/_lib/hoje'
import { ehEquipeManfac, equipeCanonica } from './equipes'

export type LinhaAtividadeField = { order_id: string; scheduled_at: string; tecnico: string | null; identificador: string | null }
export type AtividadeField = { equipe: string; dia: string; tipo: 'manutencao' | 'obra' | 'spot'; os: string }

/**
 * Spec §9: ligada a OS SPOT do hub -> 'spot' (conta para "ociosa" em Equipes × obras; a Agenda não pinta);
 * a OBRA -> 'obra'; sem vínculo -> 'manutencao'. Fica só quem é equipe Manfac. Saída em ordem de horário agendado.
 * O filtro de status (só `canceled` fora) é da leitura, não desta função.
 */
export function mapearAtividadesField(
  linhas: LinhaAtividadeField[],
  modalidadePorFieldId: Map<string, 'spot' | 'obra'>,
): AtividadeField[] {
  const out: AtividadeField[] = []
  const ordenadas = [...linhas].sort((a, b) => (a.scheduled_at < b.scheduled_at ? -1 : a.scheduled_at > b.scheduled_at ? 1 : 0))
  for (const l of ordenadas) {
    const equipe = equipeCanonica(l.tecnico)
    if (!ehEquipeManfac(equipe)) continue
    const modalidade = modalidadePorFieldId.get(l.order_id)
    out.push({
      equipe,
      dia: diaSaoPaulo(l.scheduled_at),
      tipo: modalidade === 'spot' ? 'spot' : modalidade === 'obra' ? 'obra' : 'manutencao',
      os: l.identificador ?? '',
    })
  }
  return out
}

export function rotuloAtividade(a: Pick<AtividadeField, 'tipo' | 'os'>): string {
  if (a.tipo === 'spot') return `SPOT – OS ${a.os} no Field`
  return `${a.tipo === 'obra' ? 'Obra' : 'Manutenção'} – OS ${a.os}`
}

/** Atividades de uma equipe canônica num dia de São Paulo, na ordem recebida. */
export const atividadesDoDia = (atividades: AtividadeField[], equipe: string, dia: string): AtividadeField[] =>
  atividades.filter((a) => a.equipe === equipe && a.dia === dia)
