/** Data de hoje em São Paulo, AAAA-MM-DD (o servidor roda em UTC). */
export function hojeSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

/** Data em São Paulo (AAAA-MM-DD) de um instante ISO, como `criado_em` (timestamptz). */
export function diaSaoPaulo(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso))
}
