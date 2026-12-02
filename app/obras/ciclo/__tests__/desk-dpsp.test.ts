import ExcelJS from "exceljs";
import {
  aprovacaoValida,
  chamadoNosso,
  lerDeskDpsp,
  valorDoDesk,
  type ChamadoDesk,
} from "../_lib/desk-dpsp";

const ABA = "RELATORIO EFM ANALISE CUSTOS -";
const CAB = [
  "Nº Chamado",
  "Data de Criação da Ação",
  "Data de Finalização do Chamado",
  "Sequência",
  "VALOR TOTAL",
  "Status Atual do Chamado - Nome",
  "Nome do Operador",
  "Status da Ação - Nome",
];

type L = [string, string | null, number, unknown, string, string | null, string];

async function planilha(linhas: L[], aba = ABA): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(aba);
  ws.addRow([]);
  ws.addRow(["RELATORIO FICTICIO"]);
  ws.addRow([]);
  ws.addRow(CAB);
  for (const [ch, data, seq, valor, status, op, statusAcao] of linhas) {
    ws.addRow([ch, data ? new Date(data + "T00:00:00Z") : null, null, seq, valor, status, op, statusAcao]);
  }
  ws.addRow(["Total de registros: 3"]);
  ws.addRow(["Emitido em 02/12/2026"]);
  const buf = await wb.xlsx.writeBuffer();
  return buf as ArrayBuffer;
}

const mk = (acoes: Array<[number, string, string, number | null]>): ChamadoDesk => ({
  chamado: "1126-000001",
  statusAtual: "Orçamento Aprovado",
  dataFinalizacao: null,
  acoes: acoes.map(([sequencia, statusAcao, operador, valorCentavos]) => ({
    chamado: "1126-000001",
    sequencia,
    dataAcao: "2026-11-27",
    statusAcao,
    operador,
    valorCentavos,
  })),
});

describe("desk-dpsp", () => {
  it("acha o cabeçalho na linha 4 e ignora as duas linhas de rodapé", async () => {
    const buf = await planilha([
      ["1126-000001", "2026-11-27", 1, "1.000,00", "Aguardando Aprovação", "EFM TEC X", "Aguardando Aprovação"],
      ["1126-000002", "2026-11-26", 1, "2.000,00", "Aguardando Aprovação", "EFM TEC X", "Aguardando Aprovação"],
    ]);
    const r = await lerDeskDpsp(buf);
    if ("error" in r) throw new Error(r.error);
    expect(r.lidas).toBe(2);
    expect(r.chamados.map((c) => c.chamado).sort()).toEqual(["1126-000001", "1126-000002"]);
    expect(r.chamados[0].acoes[0].dataAcao).toMatch(/^2026-11-2\d$/);
  });

  it("ordena pela Sequência mesmo com linhas fora de ordem e mesma data", async () => {
    const buf = await planilha([
      ["1126-000001", "2026-11-27", 3, "3.000,00", "Orçamento Aprovado", null, "Orçamento Aprovado"],
      ["1126-000001", "2026-11-27", 1, "1.000,00", "Orçamento Aprovado", "EFM TEC X", "Aguardando Aprovação"],
      ["1126-000001", "2026-11-27", 2, "2.000,00", "Orçamento Aprovado", "EFM TEC X", "Aguardando Aprovação"],
    ]);
    const r = await lerDeskDpsp(buf);
    if ("error" in r) throw new Error(r.error);
    expect(r.chamados).toHaveLength(1);
    expect(r.chamados[0].acoes.map((a) => a.sequencia)).toEqual([1, 2, 3]);
    expect(r.chamados[0].acoes[1].valorCentavos).toBe(200000);
    expect(r.chamados[0].statusAtual).toBe("Orçamento Aprovado");
  });

  it('valorDoDesk: "1.234,56"→123456, ".175,66"→17566, "R$ 2.210,02"→221002, ""→null, "abc"→null', () => {
    expect(valorDoDesk("1.234,56")).toBe(123456);
    expect(valorDoDesk(".175,66")).toBe(17566);
    expect(valorDoDesk("R$ 2.210,02")).toBe(221002);
    expect(valorDoDesk(10.5)).toBe(1050);
    expect(valorDoDesk("")).toBeNull();
    expect(valorDoDesk("abc")).toBeNull();
  });

  it("aprovação com operador vazio vale quando o aguardando anterior é de operador nosso", () => {
    const c = mk([
      [1, "Aguardando Aprovação", "EFM TEC BARRA", 100000],
      [2, "Aguardando Aprovação", "EFM TEC BARRA", 150000],
      [3, "Orçamento Aprovado", "", null],
    ]);
    expect(aprovacaoValida(c, new Set(["EFM TÉC BARRA"]))).toEqual({ data: "2026-11-27", valorCentavos: 150000 });
    expect(chamadoNosso(c, new Set(["efm tec barra"]))).toBe(true);
  });

  it("aprovação não vale quando o aguardando anterior é de outra empresa", () => {
    const c = mk([
      [1, "Aguardando Aprovação", "EFM TEC BARRA", 100000],
      [2, "Aguardando Aprovação", "OUTRA EMPRESA", 150000],
      [3, "Orçamento Aprovado", "", null],
    ]);
    expect(aprovacaoValida(c, new Set(["EFM TEC BARRA"]))).toBeNull();
  });

  it('arquivo sem a aba devolve erro "não parece o Relatório de Interações do desk"', async () => {
    const r = await lerDeskDpsp(await planilha([], "Outra"));
    expect(r).toEqual({ error: "não parece o Relatório de Interações do desk" });
  });
});
