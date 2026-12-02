/**
 * E-mails do Ciclo do cliente (spec §6.5): extrato ao cliente, resumo do Gabriel
 * e resumo da diretoria. O extrato ao cliente nunca leva margem nem custo —
 * só o valor da OS. Todo texto vindo do banco é escapado.
 */
import type { EmailSimples } from '../../obras/[id]/comunicacao/_email'
import { brl, dataBR, NOME_ETAPA } from './formato'
import type { Soma } from './painel'
import type { EtapaDoCiclo } from './tipos'

export type ItemExtrato = {
  obraId: string
  os: string
  loja: string
  etapa: EtapaDoCiclo
  dias: number | null
  centavos: number
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const dias = (d: number | null) => (d === null ? 'sem data' : `${d} ${d === 1 ? 'dia' : 'dias'}`)
const soma = (xs: { centavos: number }[]) => xs.reduce((a, x) => a + x.centavos, 0)

function moldura(p: { faixa: string; titulo: string; subtitulo: string; destaque?: string; corpo: string; rodape: string }) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.titulo)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:12px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<tr><td style="background:#0d2050;padding:16px 20px">
<div style="color:#f05a28;font-weight:700;font-size:12px;letter-spacing:.05em">${esc(p.faixa)}</div>
<div style="color:#ffffff;font-size:19px;font-weight:700;margin-top:3px">${esc(p.titulo)}</div>
<div style="color:#94a3b8;font-size:13px;margin-top:2px">${esc(p.subtitulo)}</div>
</td></tr>
${p.destaque ?? ''}
${p.corpo}
<tr><td style="padding:12px 20px;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8">${esc(p.rodape)}</td></tr>
</table></td></tr></table></body></html>`
}

/** `corpoHtml` já vem escapado por quem chama. */
const secao = (titulo: string, corpoHtml: string) =>
  `<tr><td style="padding:12px 20px;border-top:1px solid #e2e8f0">
<div style="margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:#64748b;font-weight:700">${esc(titulo)}</div>
<div style="font-size:14px;color:#0f172a">${corpoHtml}</div></td></tr>`

const aviso = (t: string) =>
  `<tr><td style="padding:10px 20px;background:#fff7ed;border-top:1px solid #fed7aa;font-size:13px;color:#9a3412"><strong>${esc(t)}</strong></td></tr>`

const lista = (linhas: string[]) =>
  linhas.length ? `<ul style="margin:0;padding-left:20px">${linhas.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : 'Nada a registrar.'
const listaTxt = (linhas: string[]) => (linhas.length ? linhas.map((l) => `- ${l}`).join('\n') : 'Nada a registrar.')

function tabela(cab: string[], linhas: string[][]) {
  const th = cab.map((c) => `<th align="left" style="padding:4px 8px 4px 0;font-size:12px;color:#64748b">${esc(c)}</th>`).join('')
  const tr = linhas
    .map((l) => `<tr>${l.map((c) => `<td style="padding:4px 8px 4px 0;font-size:13px;border-top:1px solid #f1f5f9">${esc(c)}</td>`).join('')}</tr>`)
    .join('')
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>${th}</tr>${tr}</table>`
}

/**
 * `aviso` (por que não foi ao cliente) é interno: só aparece no ensaio, que vai ao Gabriel,
 * nunca no extrato de verdade.
 */
export function montarExtratoCliente(p: {
  cliente: string
  itens: ItemExtrato[]
  ensaio: boolean
  iriaPara: string[]
  hoje: string
  aviso?: string
}): EmailSimples {
  const assunto = `${p.ensaio ? '[ENSAIO] ' : ''}OS de SPOT aguardando aprovação ou liberação · ${p.cliente} · ${ddmm(p.hoje)}`
  const grupos = [
    { titulo: 'Aguardando aprovação', itens: p.itens.filter((i) => i.etapa === 'aprovarOS') },
    { titulo: 'Aguardando liberação de faturamento', itens: p.itens.filter((i) => i.etapa === 'pendFat') },
  ].filter((g) => g.itens.length)
  const total = soma(grupos.flatMap((g) => g.itens))
  const qtd = grupos.reduce((a, g) => a + g.itens.length, 0)
  const avisoEnsaio = `Ensaio: este extrato iria para ${p.iriaPara.join(', ') || 'ninguém (sem destinatários)'}`
  const avisos = p.ensaio ? [...(p.aviso ? [p.aviso] : []), avisoEnsaio] : []

  const corpo = [
    `<tr><td style="padding:12px 20px;font-size:14px">Segue a relação das OS de SPOT que estão com vocês. Por favor, responda este e-mail com os números das OS aprovadas ou liberadas para faturamento.</td></tr>`,
    ...grupos.map((g) =>
      secao(
        `${g.titulo} · ${g.itens.length} · ${brl(soma(g.itens))}`,
        tabela(['OS', 'Loja', 'Espera', 'Valor'], g.itens.map((i) => [i.os, i.loja, dias(i.dias), brl(i.centavos)])),
      ),
    ),
    secao('Total', esc(`${qtd} OS · ${brl(total)}`)),
  ].join('\n')
  const html = moldura({
    faixa: 'MANFAC · SPOTS',
    titulo: 'OS de SPOT aguardando aprovação ou liberação',
    subtitulo: `${p.cliente} · ${dataBR(p.hoje)}`,
    destaque: avisos.map(aviso).join('\n'),
    corpo,
    rodape: 'Responda este e-mail com os números das OS aprovadas ou liberadas.',
  })
  const texto = [
    ...(avisos.length ? [...avisos, ''] : []),
    `OS de SPOT aguardando aprovação ou liberação · ${p.cliente} · ${dataBR(p.hoje)}`,
    '',
    'Por favor, responda este e-mail com os números das OS aprovadas ou liberadas para faturamento.',
    ...grupos.flatMap((g) => [
      '',
      `${g.titulo} (${g.itens.length} · ${brl(soma(g.itens))})`,
      ...g.itens.map((i) => `- OS ${i.os} · ${i.loja} · ${dias(i.dias)} · ${brl(i.centavos)}`),
    ]),
    '',
    `Total: ${qtd} OS · ${brl(total)}`,
  ].join('\n')
  return { assunto, html, texto }
}

export function montarResumoGabriel(p: {
  hoje: string
  mudancas: { os: string; texto: string }[]
  paradas30: ItemExtrato[]
  puladas: { os: string; etapa: string }[]
  conferenciasVencidas: { cliente: string; dias: number | null }[]
  clientesSemContato: string[]
  ultimoExtrato: { cliente: string; resultado: string; data: string }[]
}): EmailSimples {
  const secoes: [string, string[]][] = [
    ['O que mudou', p.mudancas.map((m) => `OS ${m.os}: ${m.texto}`)],
    [
      'OS paradas há mais de 30 dias',
      p.paradas30.map((i) => `OS ${i.os} · ${i.loja} · ${NOME_ETAPA[i.etapa]} · ${dias(i.dias)} · ${brl(i.centavos)}`),
    ],
    ['OS puladas', p.puladas.map((x) => `OS ${x.os} · ${x.etapa}`)],
    [
      'Conferências vencidas',
      p.conferenciasVencidas.map((c) => `${c.cliente} · ${c.dias === null ? 'nunca conferido' : `última conferência há ${dias(c.dias)}`}`),
    ],
    ['Clientes sem contato cadastrado', p.clientesSemContato],
    ['Último extrato ao cliente', p.ultimoExtrato.map((u) => `${u.cliente} · ${u.resultado} · ${dataBR(u.data)}`)],
  ]
  const assunto = `Resumo do ciclo de SPOTs · ${ddmm(p.hoje)}`
  const html = moldura({
    faixa: 'MANFAC · CICLO DE SPOTS',
    titulo: 'Resumo para o Gabriel',
    subtitulo: dataBR(p.hoje),
    corpo: secoes.map(([t, l]) => secao(t, lista(l))).join('\n'),
    rodape: 'Resumo automático do ciclo de SPOTs.',
  })
  const texto = [assunto, ...secoes.flatMap(([t, l]) => ['', t, listaTxt(l)])].join('\n')
  return { assunto, html, texto }
}

export function montarResumoDiretoria(p: {
  inicio: string
  fim: string
  cobrancas: { cliente: string; data: string; modo: string }[]
  aprovadas: Soma
  faturadas: Soma
  atual: Soma
  anterior: Soma | null
  tempoMedioDias: number | null
  top5: { os: string; loja: string; dias: number; dono: string; proximoPasso: string }[]
}): EmailSimples {
  const periodo = `${dataBR(p.inicio)} a ${dataBR(p.fim)}`
  const s = (x: Soma) => `${x.qtd} OS · ${brl(x.centavos)}`
  const dif = p.anterior ? p.atual.centavos - p.anterior.centavos : 0
  const comp = p.anterior
    ? `semana anterior: ${s(p.anterior)} (${dif >= 0 ? '+' : '-'}${brl(Math.abs(dif))})`
    : 'sem comparação (não há registro da semana anterior)'
  const linhas: string[][] = [
    ['Aprovadas na semana', s(p.aprovadas)],
    ['Faturadas na semana', s(p.faturadas)],
    ['Em aberto hoje', s(p.atual)],
    ['Comparação', comp],
    ['Tempo médio de espera', p.tempoMedioDias === null ? 'sem dados' : `${p.tempoMedioDias} dias`],
  ]
  const cob = p.cobrancas.map((c) => `${c.cliente} · ${dataBR(c.data)} · ${c.modo}`)
  const top = p.top5.map((t) => [t.os, t.loja, dias(t.dias), t.dono, t.proximoPasso])
  const assunto = `Ciclo de SPOTs · semana de ${ddmm(p.inicio)} a ${ddmm(p.fim)}`
  const html = moldura({
    faixa: 'MANFAC · CICLO DE SPOTS',
    titulo: 'Resumo semanal da diretoria',
    subtitulo: periodo,
    corpo: [
      secao('Números da semana', tabela(['Indicador', 'Valor'], linhas)),
      secao('Cobranças feitas', lista(cob)),
      secao('Cinco OS que mais esperam', top.length ? tabela(['OS', 'Loja', 'Espera', 'Dono', 'Próximo passo'], top) : 'Nada a registrar.'),
    ].join('\n'),
    rodape: 'Resumo automático do ciclo de SPOTs.',
  })
  const texto = [
    `Ciclo de SPOTs · ${periodo}`,
    '',
    ...linhas.map(([k, v]) => `${k}: ${v}`),
    '',
    'Cobranças feitas',
    listaTxt(cob),
    '',
    'Cinco OS que mais esperam',
    listaTxt(p.top5.map((t) => `OS ${t.os} · ${t.loja} · ${dias(t.dias)} · ${t.dono} · ${t.proximoPasso}`)),
  ].join('\n')
  return { assunto, html, texto }
}
