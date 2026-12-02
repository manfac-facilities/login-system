import { fonteDoMarco } from '../_lib/marcos'

const h = (campo: string, motivo: string | null, quem: string, created_at: string) => ({ campo, motivo, quem, created_at })

describe('fonteDoMarco', () => {
  it('fonte do desk vem do motivo', () => {
    const r = fonteDoMarco(
      [h('marco_fechou_os', 'Relatório do desk DPSP de 01/12/2026', 'a@manfac.com.br', '2026-12-01T10:00:00Z')],
      'marco_fechou_os'
    )
    expect(r).toEqual({ fonte: 'Relatório do desk DPSP de 01/12/2026', quem: 'a@manfac.com.br', em: '2026-12-01T10:00:00Z' })
  })

  it('sem motivo é manual com o e-mail', () => {
    const r = fonteDoMarco([h('os_aprovada_em', null, 'b@manfac.com.br', '2026-12-01T10:00:00Z')], 'os_aprovada_em')
    expect(r).toEqual({ fonte: 'manual', quem: 'b@manfac.com.br', em: '2026-12-01T10:00:00Z' })
  })

  it('pega a linha mais recente', () => {
    const r = fonteDoMarco(
      [
        h('marco_faturou', 'E-mail da analista D1000', 'x', '2026-11-01T10:00:00Z'),
        h('marco_faturou', 'NFS-e 1 · Pedido 2', 'y', '2026-12-01T10:00:00Z'),
        h('marco_fechou_os', 'outro', 'z', '2026-12-02T10:00:00Z'),
      ],
      'marco_faturou'
    )
    expect(r?.fonte).toBe('NFS-e 1 · Pedido 2')
  })

  it('sem linha do campo devolve null', () => {
    expect(fonteDoMarco([], 'marco_faturou')).toBeNull()
  })
})
