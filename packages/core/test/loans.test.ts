import { describe, expect, it } from "vitest";
import {
  type LoanInput,
  type NextInstallmentInput,
  isLoanIncomplete,
  isLoanSettled,
  loanMissingFields,
  nextInstallmentDueDate,
  summarizeLoans,
} from "../src";

function next(overrides: Partial<NextInstallmentInput> = {}) {
  return nextInstallmentDueDate({
    firstInstallmentDueDate: "2025-01-31",
    periodicity: "MONTHLY",
    paidInstallments: 1,
    totalInstallments: 24,
    totalInstallmentsType: "MONTH",
    maturityDate: "2026-12-31",
    ...overrides,
  });
}

describe("nextInstallmentDueDate (CA4)", () => {
  it("RN-28: 31/01 mais uma parcela mensal paga dá o último dia de fevereiro", () => {
    expect(next()).toBe("2025-02-28");
    expect(
      next({ firstInstallmentDueDate: "2028-01-31", maturityDate: null }),
    ).toBe("2028-02-29");
  });

  it("RN-28: sem parcela paga, a próxima é a primeira", () => {
    expect(next({ paidInstallments: 0 })).toBe("2025-01-31");
  });

  it("RN-28: trimestral com 2 pagas soma 6 meses", () => {
    expect(
      next({
        firstInstallmentDueDate: "2025-03-15",
        periodicity: "QUARTERLY",
        paidInstallments: 2,
      }),
    ).toBe("2025-09-15");
  });

  it.each([
    ["BIMONTHLY", "2025-05-10"],
    ["SEMESTERLY", "2026-01-10"],
    ["YEARLY", "2027-01-10"],
  ])("RN-28: periodicidade %s em meses", (periodicity, expected) => {
    expect(
      next({
        firstInstallmentDueDate: "2025-01-10",
        periodicity,
        paidInstallments: 2,
        maturityDate: "2030-01-01",
      }),
    ).toBe(expected);
  });

  it("RN-28: todas as parcelas pagas não têm próxima", () => {
    expect(next({ paidInstallments: 24 })).toBeNull();
    expect(next({ paidInstallments: 30 })).toBeNull();
  });

  it("RN-28: total sem unidade só conta parcelas quando a periodicidade é mensal", () => {
    expect(
      next({ paidInstallments: 24, totalInstallmentsType: null }),
    ).toBeNull();
    // Trimestral sem unidade: o total não é comparado; só o vencimento final limita.
    expect(
      next({
        firstInstallmentDueDate: "2025-01-10",
        periodicity: "QUARTERLY",
        paidInstallments: 4,
        totalInstallments: 4,
        totalInstallmentsType: null,
        maturityDate: "2030-01-01",
      }),
    ).toBe("2026-01-10");
  });

  it.each(["DAY", "WEEK", "YEAR", "WITHOUT_TOTAL_PERIOD"])(
    "RN-28: total em %s não é comparado com as parcelas pagas",
    (totalInstallmentsType) => {
      // Total igual às pagas, mas em outra unidade: segue projetando até o vencimento final.
      expect(
        next({
          paidInstallments: 2,
          totalInstallments: 2,
          totalInstallmentsType,
        }),
      ).toBe("2025-03-31");
      expect(
        next({
          paidInstallments: 2,
          totalInstallments: 2,
          totalInstallmentsType,
          maturityDate: "2025-03-30",
        }),
      ).toBeNull();
    },
  );

  it.each(["WEEKLY", "FORTNIGHTLY", "OTHERS", "WITHOUT_REGULAR_PERIODICITY"])(
    "RN-28: periodicidade %s não é projetada",
    (periodicity) => {
      expect(next({ periodicity })).toBeNull();
    },
  );

  it("RN-28: falta de dado dá null", () => {
    expect(next({ periodicity: null })).toBeNull();
    expect(next({ firstInstallmentDueDate: null })).toBeNull();
    expect(next({ paidInstallments: null })).toBeNull();
    expect(next({ paidInstallments: -1 })).toBeNull();
    expect(next({ paidInstallments: 1.5 })).toBeNull();
  });

  it("RN-28: sem total de parcelas nem vencimento final, projeta assim mesmo", () => {
    expect(next({ totalInstallments: null, maturityDate: null })).toBe(
      "2025-02-28",
    );
  });

  it("RN-28: data além do vencimento final dá null", () => {
    expect(next({ maturityDate: "2025-02-27" })).toBeNull();
    expect(next({ maturityDate: "2025-02-28" })).toBe("2025-02-28");
  });

  it("RN-28: parcelas em atraso deixam a próxima no passado", () => {
    // Sem relógio: a data é devolvida mesmo que já tenha passado.
    expect(next({ paidInstallments: 3 })).toBe("2025-04-30");
  });

  it("RN-28: data inválida lança RangeError", () => {
    expect(() => next({ firstInstallmentDueDate: "2025-02-30" })).toThrow(
      RangeError,
    );
    expect(() => next({ maturityDate: "31/12/2026" })).toThrow(RangeError);
  });
});

const loan = (overrides: Partial<LoanInput> = {}): LoanInput => ({
  outstandingBalanceCents: 1_000_000,
  installmentCents: 50_000,
  nextDueDate: "2027-01-05",
  ...overrides,
});

describe("empréstimo incompleto (CA5)", () => {
  it("RN-30: empréstimo com todos os campos não é incompleto", () => {
    expect(loanMissingFields(loan())).toEqual([]);
    expect(isLoanIncomplete(loan())).toBe(false);
  });

  it("RN-30: empréstimo sem parcela é incompleto", () => {
    expect(loanMissingFields(loan({ installmentCents: null }))).toEqual([
      "installment",
    ]);
    expect(isLoanIncomplete(loan({ installmentCents: null }))).toBe(true);
  });

  it("RN-30: empréstimo sem saldo devedor ou sem vencimento é incompleto, na ordem fixa", () => {
    expect(
      loanMissingFields({
        outstandingBalanceCents: null,
        installmentCents: null,
        nextDueDate: null,
      }),
    ).toEqual(["outstanding_balance", "installment", "next_due_date"]);
    expect(isLoanIncomplete(loan({ nextDueDate: null }))).toBe(true);
    expect(isLoanIncomplete(loan({ outstandingBalanceCents: null }))).toBe(
      true,
    );
  });

  it("RN-30: empréstimo quitado não é incompleto", () => {
    const settled = loan({
      outstandingBalanceCents: 0,
      installmentCents: null,
      nextDueDate: null,
    });
    expect(isLoanSettled(settled)).toBe(true);
    expect(isLoanIncomplete(settled)).toBe(false);
  });

  it.each([1.5, Number.NaN, -1])("RN-30: valor %j lança RangeError", (v) => {
    expect(() => isLoanIncomplete(loan({ installmentCents: v }))).toThrow(
      RangeError,
    );
    expect(() =>
      summarizeLoans([loan({ outstandingBalanceCents: v })]),
    ).toThrow(RangeError);
  });

  it("RN-30: vencimento inválido lança RangeError", () => {
    expect(() => isLoanIncomplete(loan({ nextDueDate: "2027-02-30" }))).toThrow(
      RangeError,
    );
  });
});

describe("summarizeLoans (CA5)", () => {
  it("RN-30: sem empréstimos, os totais são zero", () => {
    expect(summarizeLoans([])).toEqual({
      count: 0,
      incompleteCount: 0,
      totalOutstandingCents: 0,
      totalInstallmentCents: 0,
    });
  });

  it("RN-30: soma saldos e parcelas quando todos têm", () => {
    expect(
      summarizeLoans([
        loan(),
        loan({ outstandingBalanceCents: 200_000, installmentCents: 10_000 }),
      ]),
    ).toEqual({
      count: 2,
      incompleteCount: 0,
      totalOutstandingCents: 1_200_000,
      totalInstallmentCents: 60_000,
    });
  });

  it("RN-30: o total devedor só é somado quando todos têm saldo", () => {
    const summary = summarizeLoans([
      loan(),
      loan({ outstandingBalanceCents: null }),
    ]);
    expect(summary.totalOutstandingCents).toBeNull();
    expect(summary.totalInstallmentCents).toBe(100_000);
    expect(summary.incompleteCount).toBe(1);
  });

  it("RN-30: o total das parcelas ignora os quitados e é null se falta parcela", () => {
    expect(
      summarizeLoans([
        loan(),
        loan({ outstandingBalanceCents: 0, installmentCents: null }),
      ]).totalInstallmentCents,
    ).toBe(50_000);
    expect(
      summarizeLoans([loan(), loan({ installmentCents: null })])
        .totalInstallmentCents,
    ).toBeNull();
  });
});
