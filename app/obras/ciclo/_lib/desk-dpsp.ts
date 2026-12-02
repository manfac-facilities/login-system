import ExcelJS from "exceljs";

export type AcaoDesk = {
  chamado: string;
  sequencia: number;
  dataAcao: string | null;
  statusAcao: string;
  operador: string;
  valorCentavos: number | null;
};

export type ChamadoDesk = {
  chamado: string;
  acoes: AcaoDesk[];
  statusAtual: string;
  dataFinalizacao: string | null;
};

const ABA = "RELATORIO EFM ANALISE CUSTOS -";
const ERRO = "não parece o Relatório de Interações do desk";
const AGUARDANDO = "AGUARDANDO APROVACAO";
const APROVADO = "ORCAMENTO APROVADO";

const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toUpperCase();

function texto(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (typeof v === "object" && !(v instanceof Date)) {
    if ("result" in v) return texto(v.result as ExcelJS.CellValue);
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if ("text" in v) return String(v.text);
  }
  return String(v).trim();
}

function dataISO(v: ExcelJS.CellValue): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const t = texto(v);
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(t) ?? null;
  if (m) return m[1];
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(t);
  return br ? `${br[3]}-${br[2]}-${br[1]}` : null;
}

export function valorDoDesk(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) : null;
  if (typeof v !== "string") return null;
  const t = v.replace(/R\$/gi, "").replace(/\s/g, "");
  if (!/^[\d.]*(,\d+)?$/.test(t) || !/\d/.test(t)) return null;
  const n = Number(t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export async function lerDeskDpsp(
  buffer: ArrayBuffer,
): Promise<{ chamados: ChamadoDesk[]; lidas: number } | { error: string }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch {
    return { error: ERRO };
  }
  const ws = wb.getWorksheet(ABA);
  if (!ws) return { error: ERRO };

  let cab = 0;
  let cols: Record<string, number> = {};
  for (let i = 1; i <= 10 && !cab; i++) {
    const nomes: Record<string, number> = {};
    ws.getRow(i).eachCell((c, n) => {
      nomes[texto(c.value)] = n;
    });
    if (nomes["Nº Chamado"] && nomes["Sequência"]) {
      cab = i;
      cols = nomes;
    }
  }
  if (!cab) return { error: ERRO };

  const cel = (r: ExcelJS.Row, nome: string) => (cols[nome] ? r.getCell(cols[nome]).value : null);
  const mapa = new Map<string, ChamadoDesk>();
  const status = new Map<AcaoDesk, string>();
  const fim = new Map<AcaoDesk, string | null>();
  let lidas = 0;
  for (let i = cab + 1; i <= ws.rowCount; i++) {
    const r = ws.getRow(i);
    const chamado = texto(cel(r, "Nº Chamado"));
    if (!/^\d{4}-\d{6}$/.test(chamado)) continue;
    const seqTxt = texto(cel(r, "Sequência"));
    const sequencia = seqTxt === "" ? NaN : Number(seqTxt);
    if (!Number.isFinite(sequencia)) continue;
    lidas++;
    const bruto = cel(r, "VALOR TOTAL");
    const acao: AcaoDesk = {
      chamado,
      sequencia,
      dataAcao: dataISO(cel(r, "Data de Criação da Ação")),
      statusAcao: texto(cel(r, "Status da Ação - Nome")),
      operador: texto(cel(r, "Nome do Operador")),
      valorCentavos: valorDoDesk(typeof bruto === "number" ? bruto : texto(bruto)),
    };
    let c = mapa.get(chamado);
    if (!c) {
      c = { chamado, acoes: [], statusAtual: "", dataFinalizacao: null };
      mapa.set(chamado, c);
    }
    c.acoes.push(acao);
    status.set(acao, texto(cel(r, "Status Atual do Chamado - Nome")));
    fim.set(acao, dataISO(cel(r, "Data de Finalização do Chamado")));
  }
  const chamados = [...mapa.values()];
  for (const c of chamados) {
    c.acoes.sort((a, b) => a.sequencia - b.sequencia);
    // statusAtual e dataFinalizacao: da linha de maior Sequência que tenha o valor
    for (const a of [...c.acoes].reverse()) {
      if (!c.statusAtual && status.get(a)) c.statusAtual = status.get(a)!;
      if (!c.dataFinalizacao && fim.get(a)) c.dataFinalizacao = fim.get(a)!;
    }
  }
  return { chamados, lidas };
}

const doConjunto = (operadores: Set<string>, op: string) =>
  new Set([...operadores].map(norm)).has(norm(op));

export function aprovacaoValida(
  c: ChamadoDesk,
  operadores: Set<string>,
): { data: string; valorCentavos: number | null } | null {
  const acoes = [...c.acoes].sort((a, b) => a.sequencia - b.sequencia);
  const aprov = [...acoes].reverse().find((a) => norm(a.statusAcao) === APROVADO);
  if (!aprov || !aprov.dataAcao) return null;
  const ag = [...acoes]
    .reverse()
    .find((a) => a.sequencia < aprov.sequencia && norm(a.statusAcao) === AGUARDANDO);
  if (!ag || !doConjunto(operadores, ag.operador)) return null;
  return { data: aprov.dataAcao, valorCentavos: ag.valorCentavos };
}

export function chamadoNosso(c: ChamadoDesk, operadores: Set<string>): boolean {
  return c.acoes.some((a) => a.operador && doConjunto(operadores, a.operador));
}
