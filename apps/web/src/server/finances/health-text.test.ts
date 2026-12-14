import { type HealthAlertFacts, financialHealth } from "@ankyra/core";
import { describe, expect, it } from "vitest";
import { alertMessage } from "./health-text";

/** Palavras de recomendação ou imperativo proibidas nos textos (CA11). */
const FORBIDDEN_WORDS = [
  "pague",
  "quite",
  "reduza",
  "evite",
  "deveria",
  "recomend",
  "sugerimos",
  "considere",
  "corte",
];

function message(facts: HealthAlertFacts): string {
  return alertMessage({ code: facts.code, severity: "medium", facts });
}

const CASES: [HealthAlertFacts, string][] = [
  [
    {
      code: "cash_below_obligations",
      cashCents: 100_000,
      dueTotalCents: 540_000,
      shortfallCents: 440_000,
    },
    "O caixa disponível não cobre as obrigações vencidas e próximas: faltam R$ 4.400,00.",
  ],
  [
    {
      code: "liquidity_unknown",
      missingCash: true,
      missingObligationValue: true,
      outdatedObligations: true,
    },
    "Liquidez não calculada: nenhuma conta de depósito sincronizada.",
  ],
  [
    {
      code: "liquidity_unknown",
      missingCash: false,
      missingObligationValue: true,
      outdatedObligations: true,
    },
    "Liquidez não calculada: falta o valor de alguma obrigação vencida ou próxima.",
  ],
  [
    {
      code: "liquidity_unknown",
      missingCash: false,
      missingObligationValue: false,
      outdatedObligations: true,
    },
    "Liquidez não calculada: alguma obrigação vencida ou próxima vem de dados antigos ou não atualizados.",
  ],
  [
    {
      code: "outflow_exceeds_inflow",
      competence: "2026-12",
      resultCents: -100_000,
    },
    "As saídas de dez 2026 passam as entradas em R$ 1.000,00.",
  ],
  [
    { code: "high_card_usage", count: 1, highestBasisPoints: 9000 },
    "1 cartão usa 80% ou mais do limite.",
  ],
  [
    { code: "high_card_usage", count: 2, highestBasisPoints: 12_000 },
    "2 cartões usam 80% ou mais do limite.",
  ],
  [
    {
      code: "installments_weigh_on_inflow",
      competence: "2026-12",
      installmentCents: 90_000,
      inflowCents: 300_000,
      shareBasisPoints: 3099,
    },
    "As parcelas dos empréstimos somam 30% das entradas de dez 2026.",
  ],
  [
    { code: "loan_incomplete", count: 1 },
    "1 empréstimo com dados incompletos.",
  ],
  [
    { code: "loan_incomplete", count: 3 },
    "3 empréstimos com dados incompletos.",
  ],
  [
    { code: "card_bill_due", count: 1, earliestDueDate: "2026-12-18" },
    "Fatura de cartão a vencer em 18/12.",
  ],
  [
    { code: "card_bill_due", count: 2, earliestDueDate: "2027-01-05" },
    "2 faturas de cartão a vencer; a primeira em 05/01.",
  ],
  [
    { code: "month_uncategorized", competence: "2026-12" },
    "As transações de dez 2026 vieram sem categoria: transferências entre contas próprias podem estar somadas nas entradas e saídas.",
  ],
];

describe("alertMessage (SPEC-118 CA11)", () => {
  it.each(CASES)("RN-30: frase do alerta %j", (facts, expected) => {
    expect(message(facts)).toBe(expected);
  });

  it("RN-30: nenhuma frase de alerta recomenda ou usa imperativo", () => {
    for (const [facts] of CASES) {
      const text = message(facts).toLowerCase();
      for (const word of FORBIDDEN_WORDS) expect(text).not.toContain(word);
    }
  });

  it("RN-30: a frase sai dos fatos que o núcleo calcula", () => {
    const health = financialHealth({
      cash: { accounts: 0, totalCents: 0 },
      obligations: {
        considered: false,
        dueTotalCents: null,
        incomplete: false,
        items: [],
      },
      cards: [],
      loans: { incompleteCount: 0, totalInstallmentCents: 0 },
      month: null,
    });
    expect(health.alerts.map(alertMessage)).toEqual([
      "Liquidez não calculada: nenhuma conta de depósito sincronizada.",
    ]);
  });
});
