/** Fonte de um marco do ciclo, lida da linha mais recente do histórico. Sem motivo = lançado à mão. */
export type CampoMarco = 'os_aprovada_em' | 'marco_fechou_os' | 'marco_faturou'

export function fonteDoMarco(
  historico: { campo: string; motivo?: string | null; quem: string; created_at: string }[],
  campo: CampoMarco
): { fonte: string; quem: string; em: string } | null {
  let melhor: (typeof historico)[number] | null = null
  for (const l of historico) {
    if (l.campo !== campo) continue
    if (!melhor || l.created_at > melhor.created_at) melhor = l
  }
  if (!melhor) return null
  return { fonte: melhor.motivo?.trim() || 'manual', quem: melhor.quem, em: melhor.created_at }
}
