import { describe, expect, it } from "vitest";
import {
  type FinancialHealthInput,
  HEALTH_ALERT_ORDER,
  HIGH_CARD_USAGE_BASIS_POINTS,
  type HealthObligationInput,
  INSTALLMENTS_INFLOW_SHARE_BASIS_POINTS,
  financialHealth,
} from "../src";

/** Entrada estável: caixa cobre, nada incompleto, mês positivo. */
function input(
  overrides: Partial<FinancialHealthInput> = {},
): FinancialHealthInput {
  return {
    cash: { accounts: 1, totalCents: 1_000_000 },
    obligations: {
      considered: true,
      dueTotalCents: 0,
      incomplete: false,
      items: [],
    },
    cards: [],
    loans: { incompleteCount: 0, totalInstallmentCents: 0 },
    month: {
      competence: "2026-12",
      inflowCents: 800_000,
      outflowCents: 600_000,
      resultCents: 200_000,
      categoriesUnavailable: false,
    },
    ...overrides,
  };
}

function item(
  overrides: Partial<HealthObligationInput> = {},
): HealthObligationInput {
  return {
    source: "credit_card",
    state: "upcoming",
    dueDate: "2026-12-20",
    amountCents: 50_000,
    outdated: false,
    ...overrides,
  };
}

function codes(value: FinancialHealthInput): string[] {
  return financialHealth(value).alerts.map((alert) => alert.code);
}

function alertOf(value: FinancialHealthInput, code: string) {
  return financialHealth(value).alerts.find((alert) => alert.code === code);
}

describe("financialHealth: constantes (RN-30)", () => {
  it("RN-30: limites iniciais de 80% e 30% e a ordem da tabela", () => {
    expect(HIGH_CARD_USAGE_BASIS_POINTS).toBe(8000);
    expect(INSTALLMENTS_INFLOW_SHARE_BASIS_POINTS).toBe(3000);
    expect(HEALTH_ALERT_ORDER).toEqual([
      "cash_below_obligations",
      "liquidity_unknown",
      "outflow_exceeds_inflow",
      "high_card_usage",
      "installments_weigh_on_inflow",
      "loan_incomplete",
      "card_bill_due",
      "month_uncategorized",
    ]);
  });

  it("RN-30: sem nenhum alerta o estado é Estável", () => {
    expect(financialHealth(input())).toEqual({ state: "stable", alerts: [] });
  });
});

describe("Caixa não cobre as obrigações (CA1)", () => {
  const obligations = (dueTotalCents: number | null, incomplete = false) => ({
    considered: dueTotalCents !== null,
    dueTotalCents,
    incomplete,
    items: [],
  });

  it("RN-30: caixa de R$ 999,99 e obrigações de R$ 1.000,00 geram Caixa não cobre (alta)", () => {
    const value = input({
      cash: { accounts: 1, totalCents: 99_999 },
      obligations: obligations(100_000),
    });
    expect(alertOf(value, "cash_below_obligations")).toEqual({
      code: "cash_below_obligations",
      severity: "high",
      facts: {
        code: "cash_below_obligations",
        cashCents: 99_999,
        dueTotalCents: 100_000,
        shortfallCents: 1,
      },
    });
    expect(financialHealth(value).state).toBe("attention");
  });

  it("RN-30: caixa igual às obrigações não gera Caixa não cobre", () => {
    const value = input({
      cash: { accounts: 1, totalCents: 100_000 },
      obligations: obligations(100_000),
    });
    expect(codes(value)).not.toContain("cash_below_obligations");
  });

  it("RN-30: obrigações não consideradas ou sem conta de depósito não geram Caixa não cobre", () => {
    expect(
      codes(
        input({
          cash: { accounts: 1, totalCents: 0 },
          obligations: obligations(null),
        }),
      ),
    ).not.toContain("cash_below_obligations");
    expect(
      codes(
        input({
          cash: { accounts: 0, totalCents: 0 },
          obligations: obligations(100_000),
        }),
      ),
    ).not.toContain("cash_below_obligations");
  });

  it("RN-30: obrigações incompletas cujo total conhecido já passa do caixa geram Caixa não cobre", () => {
    const value = input({
      cash: { accounts: 1, totalCents: 50_000 },
      obligations: obligations(60_000, true),
    });
    expect(codes(value)).toEqual([
      "cash_below_obligations",
      "liquidity_unknown",
    ]);
  });
});

describe("Liquidez não calculada (CA2)", () => {
  it("RN-30: sem conta de depósito gera Liquidez não calculada (média) por falta de saldo", () => {
    const value = input({ cash: { accounts: 0, totalCents: 0 } });
    expect(alertOf(value, "liquidity_unknown")).toEqual({
      code: "liquidity_unknown",
      severity: "medium",
      facts: {
        code: "liquidity_unknown",
        missingCash: true,
        missingObligationValue: false,
        outdatedObligations: false,
      },
    });
  });

  it("RN-30: obrigação próxima sem valor gera Liquidez não calculada por falta de valor", () => {
    const value = input({
      obligations: {
        considered: true,
        dueTotalCents: 0,
        incomplete: true,
        items: [item({ source: "loan", amountCents: null })],
      },
    });
    expect(alertOf(value, "liquidity_unknown")?.facts).toEqual({
      code: "liquidity_unknown",
      missingCash: false,
      missingObligationValue: true,
      outdatedObligations: false,
    });
  });

  it("RN-30: obrigação de recurso antigo gera Liquidez não calculada por dado desatualizado", () => {
    const value = input({
      obligations: {
        considered: true,
        dueTotalCents: 0,
        incomplete: true,
        items: [item({ outdated: true })],
      },
    });
    expect(alertOf(value, "liquidity_unknown")?.facts).toEqual({
      code: "liquidity_unknown",
      missingCash: false,
      missingObligationValue: false,
      outdatedObligations: true,
    });
  });

  it("RN-30: caixa e obrigações completas não geram Liquidez não calculada", () => {
    expect(codes(input())).not.toContain("liquidity_unknown");
  });
});

describe("Saídas maiores que entradas (CA3)", () => {
  function month(resultCents: number) {
    return {
      competence: "2026-12",
      inflowCents: 100_000,
      outflowCents: 100_000 - resultCents,
      resultCents,
      categoriesUnavailable: false,
    };
  }

  it("RN-30: resultado do mês de −1 centavo gera Saídas maiores que entradas", () => {
    const value = input({ month: month(-1) });
    expect(alertOf(value, "outflow_exceeds_inflow")).toEqual({
      code: "outflow_exceeds_inflow",
      severity: "medium",
      facts: {
        code: "outflow_exceeds_inflow",
        competence: "2026-12",
        resultCents: -1,
      },
    });
  });

  it("RN-30: resultado zero ou mês sem totais não geram Saídas maiores que entradas", () => {
    expect(codes(input({ month: month(0) }))).toEqual([]);
    expect(codes(input({ month: null }))).toEqual([]);
  });
});

describe("Cartão com uso alto (CA4)", () => {
  it("RN-30: cartão com uso de exatamente 80% gera Cartão com uso alto", () => {
    const value = input({
      cards: [{ usageBasisPoints: 8000 }, { usageBasisPoints: 1000 }],
    });
    expect(alertOf(value, "high_card_usage")).toEqual({
      code: "high_card_usage",
      severity: "medium",
      facts: { code: "high_card_usage", count: 1, highestBasisPoints: 8000 },
    });
  });

  it("RN-30: uso acima de 100% conta e é o maior uso", () => {
    const value = input({
      cards: [{ usageBasisPoints: 9000 }, { usageBasisPoints: 12_500 }],
    });
    expect(alertOf(value, "high_card_usage")?.facts).toEqual({
      code: "high_card_usage",
      count: 2,
      highestBasisPoints: 12_500,
    });
  });

  it("RN-30: uso de 79,99% ou não informado não gera Cartão com uso alto", () => {
    expect(
      codes(
        input({
          cards: [{ usageBasisPoints: 7999 }, { usageBasisPoints: null }],
        }),
      ),
    ).toEqual([]);
  });
});

describe("Parcelas pesam nas entradas (CA5)", () => {
  function withInstallments(
    totalInstallmentCents: number | null,
    inflowCents: number | null,
  ): FinancialHealthInput {
    return input({
      loans: { incompleteCount: 0, totalInstallmentCents },
      month:
        inflowCents === null
          ? null
          : {
              competence: "2026-12",
              inflowCents,
              outflowCents: 0,
              resultCents: inflowCents,
              categoriesUnavailable: false,
            },
    });
  }

  it("RN-30: parcelas de exatamente 30% das entradas geram Parcelas pesam nas entradas", () => {
    expect(
      alertOf(
        withInstallments(90_000, 300_000),
        "installments_weigh_on_inflow",
      ),
    ).toEqual({
      code: "installments_weigh_on_inflow",
      severity: "medium",
      facts: {
        code: "installments_weigh_on_inflow",
        competence: "2026-12",
        installmentCents: 90_000,
        inflowCents: 300_000,
        shareBasisPoints: 3000,
      },
    });
  });

  it("RN-30: parcelas um centavo abaixo de 30% não geram Parcelas pesam nas entradas", () => {
    expect(codes(withInstallments(89_999, 300_000))).toEqual([]);
  });

  it("RN-30: parcelas nulas ou zero, mês nulo ou entradas zero não geram Parcelas pesam nas entradas", () => {
    expect(codes(withInstallments(null, 300_000))).toEqual([]);
    expect(codes(withInstallments(0, 0))).toEqual([]);
    expect(codes(withInstallments(90_000, null))).toEqual([]);
    expect(codes(withInstallments(90_000, 0))).toEqual([]);
  });

  it("RN-30: valores perto de Number.MAX_SAFE_INTEGER não perdem precisão", () => {
    const inflow = Number.MAX_SAFE_INTEGER - 1;
    // Menor parcela que alcança 30%: teto de entradas × 3000 ÷ 10000.
    const minimum = (BigInt(inflow) * 3000n + 9_999n) / 10_000n;
    const atLeast = Number(minimum);
    const below = Number(minimum - 1n);
    expect(codes(withInstallments(atLeast, inflow))).toContain(
      "installments_weigh_on_inflow",
    );
    expect(codes(withInstallments(below, inflow))).not.toContain(
      "installments_weigh_on_inflow",
    );
  });
});

describe("Empréstimo com dados incompletos (CA6)", () => {
  it("RN-30: empréstimo incompleto gera Empréstimo com dados incompletos com a contagem", () => {
    const value = input({
      loans: { incompleteCount: 2, totalInstallmentCents: null },
    });
    expect(alertOf(value, "loan_incomplete")).toEqual({
      code: "loan_incomplete",
      severity: "medium",
      facts: { code: "loan_incomplete", count: 2 },
    });
  });

  it("RN-30: sem empréstimo incompleto não gera o alerta", () => {
    expect(codes(input())).not.toContain("loan_incomplete");
  });
});

describe("Fatura a vencer (CA7)", () => {
  it("RN-30: fatura de cartão próxima gera Fatura a vencer (informativa) com a primeira data", () => {
    const value = input({
      obligations: {
        considered: true,
        dueTotalCents: 100_000,
        incomplete: false,
        items: [
          item({ dueDate: "2026-12-28" }),
          item({ dueDate: "2026-12-15" }),
        ],
      },
    });
    expect(financialHealth(value)).toEqual({
      state: "stable",
      alerts: [
        {
          code: "card_bill_due",
          severity: "info",
          facts: {
            code: "card_bill_due",
            count: 2,
            earliestDueDate: "2026-12-15",
          },
        },
      ],
    });
  });

  it("RN-30: fatura vencida, futura ou sem data e parcela de empréstimo próxima não geram Fatura a vencer", () => {
    const value = input({
      obligations: {
        considered: true,
        dueTotalCents: 50_000,
        incomplete: false,
        items: [
          item({ state: "overdue", dueDate: "2026-12-01" }),
          item({ state: "future", dueDate: "2027-02-01" }),
          item({ state: "no_date", dueDate: null }),
          item({ source: "loan" }),
        ],
      },
    });
    expect(codes(value)).not.toContain("card_bill_due");
  });
});

describe("Mês sem categorias (informativo)", () => {
  it("RN-30: mês com categorias indisponíveis gera o alerta informativo, sem mudar o estado", () => {
    const value = input({
      month: {
        competence: "2026-12",
        inflowCents: 100,
        outflowCents: 0,
        resultCents: 100,
        categoriesUnavailable: true,
      },
    });
    expect(financialHealth(value)).toEqual({
      state: "stable",
      alerts: [
        {
          code: "month_uncategorized",
          severity: "info",
          facts: { code: "month_uncategorized", competence: "2026-12" },
        },
      ],
    });
  });
});

describe("estado e ordem (CA8)", () => {
  it("RN-30: sem conta de depósito o estado é Incompleto, mesmo com alertas médios", () => {
    const value = input({
      cash: { accounts: 0, totalCents: 0 },
      cards: [{ usageBasisPoints: 9000 }],
    });
    expect(financialHealth(value).state).toBe("incomplete");
  });

  it("RN-30: alerta médio sozinho dá Atenção", () => {
    expect(
      financialHealth(
        input({ loans: { incompleteCount: 1, totalInstallmentCents: null } }),
      ).state,
    ).toBe("attention");
  });

  it("RN-30: alertas ordenados por gravidade e, empatados, pela ordem da tabela", () => {
    const value = input({
      cash: { accounts: 1, totalCents: 100_000 },
      obligations: {
        considered: true,
        dueTotalCents: 540_000,
        incomplete: false,
        items: [
          item({ amountCents: 450_000 }),
          item({
            source: "loan",
            amountCents: 90_000,
            state: "overdue",
            dueDate: "2026-12-10",
          }),
        ],
      },
      cards: [{ usageBasisPoints: 9000 }],
      loans: { incompleteCount: 0, totalInstallmentCents: 90_000 },
      month: {
        competence: "2026-12",
        inflowCents: 300_000,
        outflowCents: 400_000,
        resultCents: -100_000,
        categoriesUnavailable: false,
      },
    });
    const result = financialHealth(value);
    expect(result.state).toBe("attention");
    expect(result.alerts.map((alert) => [alert.code, alert.severity])).toEqual([
      ["cash_below_obligations", "high"],
      ["outflow_exceeds_inflow", "medium"],
      ["high_card_usage", "medium"],
      ["installments_weigh_on_inflow", "medium"],
      ["card_bill_due", "info"],
    ]);
  });

  it("RN-30: entradas inválidas lançam RangeError", () => {
    expect(() =>
      financialHealth(input({ cards: [{ usageBasisPoints: -1 }] })),
    ).toThrow(RangeError);
    expect(() =>
      financialHealth(input({ cards: [{ usageBasisPoints: 1.5 }] })),
    ).toThrow(RangeError);
    expect(() =>
      financialHealth(
        input({ loans: { incompleteCount: -1, totalInstallmentCents: 0 } }),
      ),
    ).toThrow(RangeError);
    expect(() =>
      financialHealth(input({ cash: { accounts: 1.2, totalCents: 0 } })),
    ).toThrow(RangeError);
    expect(() =>
      financialHealth(
        input({
          obligations: {
            considered: true,
            dueTotalCents: 0,
            incomplete: false,
            items: [item({ dueDate: "2026-02-30" })],
          },
        }),
      ),
    ).toThrow(RangeError);
    expect(() =>
      financialHealth(input({ cash: { accounts: 1, totalCents: 0.5 } })),
    ).toThrow(RangeError);
  });
});
