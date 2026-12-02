/** Data de hoje em São Paulo, AAAA-MM-DD (o servidor roda em UTC). */
export function hojeSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}
