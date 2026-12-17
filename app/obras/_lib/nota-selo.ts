import { moeda } from './tipos'

// Regra pura do selo "Faturada" de uma OS SPOT que já tem nota antes da etapa de faturamento.
// A nota nunca muda a etapa; o selo só informa. Leitura que falha nunca vira zero nem "coberta".

export type EntradaNota = {
  etapa: string
  valor: number | null
  fatNfse: string | null
  aprovacao: string | null
}

export type SeloNota = {
  tipo: 'cheia' | 'parte' | 'cancelada'
  nfs: string[]
  faltaCentavos: number | null
  maiorCentavos: number | null
  somaLida: boolean
}

export const ETAPAS_ANTES_DE_PENDFAT = [
  'definir',
  'levantamento',
  'andamento',
  'paralisado',
  'relatorio',
  'aprovarOS',
  'fecharOS',
] as const

// Só até Pendente faturamento: OS em Faturado não mostra "data a confirmar" (decisão do Jose,
// 17/12/2026, docs/cliente/2026-12-17-faturada-antes-da-etapa-decisoes.md).
const ETAPAS_COM_APROVACAO_DEVIDA = ['aprovarOS', 'fecharOS', 'pendFat']

/** `fat_nfse` vem como lista separada por vírgula, às vezes suja ('0000000001831, ,1874 '). */
export function numerosDaNota(fatNfse: string | null): string[] {
  if (!fatNfse) return []
  return fatNfse
    .split(',')
    .map((n) => n.trim())
    .filter((n) => n !== '')
    .map((n) => n.replace(/^0+(?=\d)/, ''))
}

export function seloDaNota(o: EntradaNota, faturadoCentavos: number | null): SeloNota | null {
  if (o.etapa === 'faturado') return null
  const nfs = numerosDaNota(o.fatNfse)

  if (faturadoCentavos === null) {
    if (nfs.length === 0) return null
    return {
      tipo: o.etapa === 'cancelado' ? 'cancelada' : 'cheia',
      nfs,
      faltaCentavos: null,
      maiorCentavos: null,
      somaLida: false,
    }
  }
  if (faturadoCentavos <= 0) return null

  const base = { nfs, faltaCentavos: null, maiorCentavos: null, somaLida: true }
  if (o.etapa === 'cancelado') return { ...base, tipo: 'cancelada' }
  if (o.valor === null) return { ...base, tipo: 'cheia' }

  const alvo = Math.round(o.valor * 100)
  if (faturadoCentavos < alvo) {
    return { ...base, tipo: 'parte', faltaCentavos: alvo - faturadoCentavos }
  }
  if (faturadoCentavos > alvo) return { ...base, tipo: 'cheia', maiorCentavos: faturadoCentavos }
  return { ...base, tipo: 'cheia' }
}

export function textoDoSelo(s: SeloNota): string {
  const lista = s.nfs.join(', ')
  if (s.tipo === 'cancelada') return `Cancelada com nota · NF ${lista}`
  if (s.tipo === 'parte') return `Faturada em parte · falta ${moeda((s.faltaCentavos ?? 0) / 100)}`
  return `Faturada · NF ${lista}`
}

export function textoNotaMaior(s: SeloNota): string | null {
  if (s.maiorCentavos === null) return null
  return `nota maior: ${moeda(s.maiorCentavos / 100)}`
}

export function aprovacaoAConfirmar(o: EntradaNota, faturadoCentavos: number | null): boolean {
  if (o.aprovacao) return false
  if (!ETAPAS_COM_APROVACAO_DEVIDA.includes(o.etapa)) return false
  if (faturadoCentavos !== null) return faturadoCentavos > 0
  return numerosDaNota(o.fatNfse).length > 0
}

/** Quais OS a tela manda para `obras_ciclo_faturado_lote`. */
export function precisaDaSoma(o: EntradaNota): boolean {
  return numerosDaNota(o.fatNfse).length > 0 && o.etapa !== 'faturado'
}

export function comPendencia(s: SeloNota | null): boolean {
  return s !== null && s.tipo !== 'cancelada'
}
