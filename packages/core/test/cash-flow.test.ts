import { describe, expect, it } from "vitest";
import {
  type CashFlowTransaction,
  cashFlowByCompetence,
  countsInCashFlow,
  isOwnTransferCategory,
  monthCashFlow,
  monthCategoryCoverage,
} from "../src";

function tx(overrides: Partial<CashFlowTransaction> = {}): CashFlowTransaction {
  return {
    status: "POSTED",
    direction: "inflow",
    amountCents: 10_000,
    date: "2026-12-10",
    // "Groceries": qualquer categoria fora do grupo 04.
    categoryId: "10000000",
    ...overrides,
  };
}

describe("countsInCashFlow (CA1)", () => {
  it("RN-29: transação lançada conta", () => {
    expect(countsInCashFlow(tx())).toBe(true);
    expect(countsInCashFlow(tx({ direction: "outflow" }))).toBe(true);
  });

  it("RN-29: transação pendente não conta", () => {
    expect(countsInCashFlow(tx({ status: "PENDING" }))).toBe(false);
  });

  it("RN-29: cancelada, recusada e status desconhecido não contam", () => {
    for (const status of ["CANCELED", "DECLINED", "posted", "", "OTHER"]) {
      expect(countsInCashFlow(tx({ status }))).toBe(false);
    }
  });

  it("RN-29: transferência entre contas do próprio usuário (categoria 04 e filhas) não conta", () => {
    for (const categoryId of ["04000000", "04010000", "04020000", "04030000"]) {
      expect(countsInCashFlow(tx({ categoryId }))).toBe(false);
      expect(countsInCashFlow(tx({ categoryId, direction: "outflow" }))).toBe(
        false,
      );
    }
  });

  it("RN-29: pagamento de fatura de cartão (05100000) conta como saída", () => {
    expect(
      countsInCashFlow(tx({ categoryId: "05100000", direction: "outflow" })),
    ).toBe(true);
  });

  it("RN-29: transferências para terceiros e da mesma instituição contam", () => {
    for (const categoryId of [
      "05000000",
      "05060000",
      "05070000",
      "05090000",
      "05090004",
    ]) {
      expect(countsInCashFlow(tx({ categoryId }))).toBe(true);
    }
  });

  it("RN-29: sem categoria a transação conta (a transferência própria não é reconhecida)", () => {
    expect(countsInCashFlow(tx({ categoryId: null }))).toBe(true);
  });
});

describe("isOwnTransferCategory (RN-29)", () => {
  it("RN-29: só o grupo 04 de oito dígitos é transferência de mesma titularidade", () => {
    expect(isOwnTransferCategory("04000000")).toBe(true);
    expect(isOwnTransferCategory("04020000")).toBe(true);
    expect(isOwnTransferCategory(null)).toBe(false);
    expect(isOwnTransferCategory("")).toBe(false);
    expect(isOwnTransferCategory("04")).toBe(false);
    expect(isOwnTransferCategory("040000000")).toBe(false);
    expect(isOwnTransferCategory("200400000")).toBe(false);
    expect(isOwnTransferCategory("05100000")).toBe(false);
    expect(isOwnTransferCategory("Same person transfer")).toBe(false);
  });
});

describe("cashFlowByCompetence (CA2)", () => {
  it("RN-29: soma entradas e saídas por competência", () => {
    const result = cashFlowByCompetence(
      [
        tx({ amountCents: 500_000, date: "2026-12-05" }),
        tx({ direction: "outflow", amountCents: 120_050, date: "2026-12-06" }),
        tx({ direction: "outflow", amountCents: 30_000, date: "2026-12-20" }),
        tx({ amountCents: 400_000, date: "2026-11-05" }),
        tx({ direction: "outflow", amountCents: 1, date: "2026-11-30" }),
      ],
      ["2026-11", "2026-12"],
    );
    expect(result).toEqual({
      "2026-11": {
        inflowCents: 400_000,
        outflowCents: 1,
        postedCount: 2,
        uncategorizedCount: 0,
      },
      "2026-12": {
        inflowCents: 500_000,
        outflowCents: 150_050,
        postedCount: 3,
        uncategorizedCount: 0,
      },
    });
  });

  it("RN-29: transação de 31/12 conta em dezembro", () => {
    const result = cashFlowByCompetence(
      [tx({ amountCents: 7_000, date: "2026-12-31" })],
      ["2026-12", "2027-01"],
    );
    expect(result["2026-12"]).toMatchObject({
      inflowCents: 7_000,
      outflowCents: 0,
    });
    expect(result["2027-01"]).toMatchObject({
      inflowCents: 0,
      outflowCents: 0,
    });
  });

  it("RN-29: ignora pendentes, transferências próprias e competências não pedidas", () => {
    const result = cashFlowByCompetence(
      [
        tx({ status: "PENDING", amountCents: 1_000 }),
        tx({ categoryId: "04020000", amountCents: 2_000 }),
        tx({ amountCents: 3_000, date: "2026-10-31" }),
        tx({ amountCents: 4_000, date: "2027-01-01" }),
        tx({ amountCents: 5_000 }),
      ],
      ["2026-11", "2026-12"],
    );
    expect(result).toEqual({
      "2026-11": {
        inflowCents: 0,
        outflowCents: 0,
        postedCount: 0,
        uncategorizedCount: 0,
      },
      // A transferência própria é lançada: entra na contagem, não nos totais.
      "2026-12": {
        inflowCents: 5_000,
        outflowCents: 0,
        postedCount: 2,
        uncategorizedCount: 0,
      },
    });
  });

  it("RN-29: competência sem transação aparece com zeros", () => {
    expect(cashFlowByCompetence([], ["2026-12"])).toEqual({
      "2026-12": {
        inflowCents: 0,
        outflowCents: 0,
        postedCount: 0,
        uncategorizedCount: 0,
      },
    });
  });

  it("RN-29: conta as lançadas sem categoria por competência, sem contar as pendentes", () => {
    const result = cashFlowByCompetence(
      [
        tx({ categoryId: null }),
        tx({ categoryId: null, direction: "outflow", amountCents: 3_000 }),
        tx({ categoryId: null, status: "PENDING" }),
        tx({ categoryId: null, date: "2026-11-15" }),
        tx(),
      ],
      ["2026-11", "2026-12"],
    );
    expect(result["2026-12"]).toEqual({
      inflowCents: 20_000,
      outflowCents: 3_000,
      postedCount: 3,
      uncategorizedCount: 2,
    });
    expect(result["2026-11"]).toMatchObject({
      postedCount: 1,
      uncategorizedCount: 1,
    });
  });

  it("RN-29: valor zero é aceito", () => {
    expect(
      cashFlowByCompetence([tx({ amountCents: 0 })], ["2026-12"])["2026-12"],
    ).toMatchObject({ inflowCents: 0, outflowCents: 0 });
  });

  it("RN-29: valor negativo, não inteiro, data ou competência inválida lançam RangeError", () => {
    expect(() =>
      cashFlowByCompetence([tx({ amountCents: -1 })], ["2026-12"]),
    ).toThrow(RangeError);
    expect(() =>
      cashFlowByCompetence([tx({ amountCents: 1.5 })], ["2026-12"]),
    ).toThrow(RangeError);
    expect(() =>
      cashFlowByCompetence([tx({ date: "2026-02-30" })], ["2026-12"]),
    ).toThrow(RangeError);
    expect(() => cashFlowByCompetence([], ["2026-13"])).toThrow(RangeError);
  });
});

describe("monthCashFlow (CA3)", () => {
  it("RN-29: soma várias contas e calcula o resultado", () => {
    expect(
      monthCashFlow([
        { inflowCents: 500_000, outflowCents: 200_000 },
        { inflowCents: 100_000, outflowCents: 50_000 },
      ]),
    ).toEqual({
      inflowCents: 600_000,
      outflowCents: 250_000,
      resultCents: 350_000,
    });
  });

  it("RN-29: resultado negativo quando as saídas são maiores", () => {
    expect(
      monthCashFlow([{ inflowCents: 100_000, outflowCents: 180_000 }]),
    ).toEqual({
      inflowCents: 100_000,
      outflowCents: 180_000,
      resultCents: -80_000,
    });
  });

  it("RN-29: lista vazia dá zeros", () => {
    expect(monthCashFlow([])).toEqual({
      inflowCents: 0,
      outflowCents: 0,
      resultCents: 0,
    });
  });

  it("RN-29: total negativo ou não inteiro lança RangeError", () => {
    expect(() => monthCashFlow([{ inflowCents: -1, outflowCents: 0 }])).toThrow(
      RangeError,
    );
    expect(() =>
      monthCashFlow([{ inflowCents: 0, outflowCents: 0.5 }]),
    ).toThrow(RangeError);
  });
});

describe("monthCategoryCoverage (RN-29)", () => {
  it("RN-29: soma as contas e marca categorias indisponíveis quando a maioria vem sem categoria", () => {
    expect(
      monthCategoryCoverage([
        { postedCount: 10, uncategorizedCount: 6 },
        { postedCount: 4, uncategorizedCount: 2 },
      ]),
    ).toEqual({
      postedCount: 14,
      uncategorizedCount: 8,
      categoriesUnavailable: true,
    });
  });

  it("RN-29: todas sem categoria são indisponíveis; metade ou menos não", () => {
    expect(
      monthCategoryCoverage([{ postedCount: 3, uncategorizedCount: 3 }])
        .categoriesUnavailable,
    ).toBe(true);
    expect(
      monthCategoryCoverage([{ postedCount: 4, uncategorizedCount: 2 }])
        .categoriesUnavailable,
    ).toBe(false);
    expect(
      monthCategoryCoverage([{ postedCount: 4, uncategorizedCount: 0 }])
        .categoriesUnavailable,
    ).toBe(false);
  });

  it("RN-29: sem lançadas não há indicador; lista vazia dá zeros", () => {
    expect(monthCategoryCoverage([])).toEqual({
      postedCount: 0,
      uncategorizedCount: 0,
      categoriesUnavailable: false,
    });
    expect(
      monthCategoryCoverage([{ postedCount: 0, uncategorizedCount: 0 }])
        .categoriesUnavailable,
    ).toBe(false);
  });

  it("RN-29: contagem negativa, não inteira ou maior que as lançadas lança RangeError", () => {
    expect(() =>
      monthCategoryCoverage([{ postedCount: -1, uncategorizedCount: 0 }]),
    ).toThrow(RangeError);
    expect(() =>
      monthCategoryCoverage([{ postedCount: 1.5, uncategorizedCount: 0 }]),
    ).toThrow(RangeError);
    expect(() =>
      monthCategoryCoverage([{ postedCount: 1, uncategorizedCount: 2 }]),
    ).toThrow(RangeError);
  });
});
