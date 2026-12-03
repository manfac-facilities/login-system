import type { MapaResp } from '../../../_lib/responsavel'
import { montarOsSpot, type LinhaObraSpot, type OsSpot } from '../../_lib/classificacao'

export const HOJE = '2026-12-03'

let seq = 0

export function osDeTeste(
  over: Partial<LinhaObraSpot> & { remarcacoes?: number } = {},
  pessoas: MapaResp = {},
  hoje: string = HOJE,
): OsSpot {
  const { remarcacoes = 0, ...campos } = over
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
    ...campos,
  }
  return montarOsSpot(linha, remarcacoes, pessoas, hoje)
}
