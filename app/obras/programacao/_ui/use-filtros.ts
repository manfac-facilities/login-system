'use client'

import { useMemo, useState } from 'react'
import type { OsSpot } from '../_lib/classificacao'
import { contarAtalhos, filtroAtivo, filtrosParaQuery, opcoesDosFiltros, passaNoFiltro, type Filtros } from '../_lib/filtros'

/** Estado dos filtros no navegador: filtra a lista já carregada e grava no link sem refazer a página (replaceState, não router.replace). */
export function useFiltros(oss: OsSpot[], iniciais: Filtros, hoje: string) {
  const [filtros, setFiltros] = useState(iniciais)
  const mudar = (f: Filtros) => {
    setFiltros(f)
    window.history.replaceState(null, '', window.location.pathname + filtrosParaQuery(f))
  }
  const passa = (o: OsSpot) => passaNoFiltro(o, filtros, hoje)
  const filtradas = useMemo(() => oss.filter((o) => passaNoFiltro(o, filtros, hoje)), [oss, filtros, hoje])
  const contagens = useMemo(() => contarAtalhos(oss, filtros, hoje), [oss, filtros, hoje])
  const opcoes = useMemo(() => opcoesDosFiltros(oss), [oss])
  return { filtros, mudar, passa, filtradas, contagens, opcoes, ativo: filtroAtivo(filtros) }
}
