import { describe, expect, it } from "vitest";
import {
  type CashFlowTransaction,
  cashFlowByCompetence,
  countsInCashFlow,
  monthCashFlow,
} from "../src";

function tx(overrides: Partial<CashFlowTransaction> = {}): CashFlowTransaction {
  return {
    status: "POSTED",
    direction: "inflow",
    amountCents: 10_000,
    date: "2026-12-10",
    ownTransfer: false,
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

  it("RN-29: transferência entre contas do próprio usuário não conta", () => {
    expect(countsInCashFlow(tx({ ownTransfer: true }))).toBe(false);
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
      "2026-11": { inflowCents: 400_000, outflowCents: 1 },
      "2026-12": { inflowCents: 500_000, outflowCents: 150_050 },
    });
  });

  it("RN-29: transação de 31/12 conta em dezembro", () => {
    const result = cashFlowByCompetence(
      [tx({ amountCents: 7_000, date: "2026-12-31" })],
      ["2026-12", "2027-01"],
    );
    expect(result["2026-12"]).toEqual({ inflowCents: 7_000, outflowCents: 0 });
    expect(result["2027-01"]).toEqual({ inflowCents: 0, outflowCents: 0 });
  });

  it("RN-29: ignora pendentes, transferências próprias e competências não pedidas", () => {
    const result = cashFlowByCompetence(
      [
        tx({ status: "PENDING", amountCents: 1_000 }),
        tx({ ownTransfer: true, amountCents: 2_000 }),
        tx({ amountCents: 3_000, date: "2026-10-31" }),
        tx({ amountCents: 4_000, date: "2027-01-01" }),
        tx({ amountCents: 5_000 }),
      ],
      ["2026-11", "2026-12"],
    );
    expect(result).toEqual({
      "2026-11": { inflowCents: 0, outflowCents: 0 },
      "2026-12": { inflowCents: 5_000, outflowCents: 0 },
    });
  });

  it("RN-29: competência sem transação aparece com zeros", () => {
    expect(cashFlowByCompetence([], ["2026-12"])).toEqual({
      "2026-12": { inflowCents: 0, outflowCents: 0 },
    });
  });

  it("RN-29: valor zero é aceito", () => {
    expect(
      cashFlowByCompetence([tx({ amountCents: 0 })], ["2026-12"])["2026-12"],
    ).toEqual({ inflowCents: 0, outflowCents: 0 });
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
