import type { MapaResp } from '../../../_lib/responsavel'
import { montarOsSpot, type LinhaObraSpot, type OsSpot } from '../../_lib/classificacao'

export const HOJE = '2026-12-03'

let seq = 0

export function osDeTeste(
  over: Partial<LinhaObraSpot> & { remarcacoes?: number; faturadoCentavos?: number | null } = {},
  pessoas: MapaResp = {},
  hoje: string = HOJE,
): OsSpot {
  const { remarcacoes = 0, faturadoCentavos, ...campos } = over
  seq += 1
  const linha: LinhaObraSpot = {
    id: `id-${seq}`,
    os: `OS-${seq}`,
    loja: 'LOJA TESTE',
    cliente: 'DPSP',
    etapa: 'andamento',
    valor: 1000,
    equipe: 'MANFAC - 20',
    pcm: 'YURI',
    inicio_plan: '2026-12-03',
    duracao: 1,
    desde_etapa: null,
    modalidade: 'spot',
    fat_nfse: null,
    ...campos,
  }
  const os = montarOsSpot(linha, remarcacoes, pessoas, hoje)
  return faturadoCentavos === undefined ? os : { ...os, faturadoCentavos }
}
