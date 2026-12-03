import { ddmm as ddmmIso } from '../../_lib/agendamento'

/** Sem acento, maiúsculas, só A-Z e 0-9 (chave de busca). */
export function normalizarBusca(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

/** `AAAA-MM-DD` -> `DD/MM`; '—' quando nulo. */
export function ddmm(iso: string | null): string {
  return iso ? ddmmIso(iso) : '—'
}

export function intervaloTxt(inicio: string | null, fim: string | null): string {
  if (!inicio || !fim) return 'sem data'
  return `${ddmm(inicio)} – ${ddmm(fim)}`
}

export const plural = (n: number, um: string, varios: string = um + 's'): string => `${n} ${n === 1 ? um : varios}`
