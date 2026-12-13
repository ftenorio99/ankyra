import { describe, expect, it } from "vitest";
import {
  type CreditCard,
  creditCardObligation,
  summarizeCreditCard,
} from "../src";

const TODAY = "2026-12-13";

function card(overrides: Partial<CreditCard> = {}): CreditCard {
  return {
    balanceCents: 80_000,
    creditLimitCents: 100_000,
    dueDate: "2026-12-20",
    ...overrides,
  };
}

describe("summarizeCreditCard (CA4)", () => {
  it("RN-28: fatura aberta é o saldo devedor, com estado pelo vencimento", () => {
    expect(summarizeCreditCard(card(), TODAY)).toEqual({
      openBillCents: 80_000,
      creditLimitCents: 100_000,
      usageBasisPoints: 8_000,
      dueDate: "2026-12-20",
      state: "upcoming",
    });
  });

  it("RN-28: saldo negativo (pago a mais) dá fatura 0 e não vira dívida", () => {
    const summary = summarizeCreditCard(
      card({ balanceCents: -5_000, dueDate: "2026-12-10" }),
      TODAY,
    );
    expect(summary.openBillCents).toBe(0);
    expect(summary.usageBasisPoints).toBe(0);
    expect(summary.state).toBe("settled");
  });

  it("uso pode passar de 100% e é arredondado para baixo", () => {
    expect(
      summarizeCreditCard(card({ balanceCents: 105_000 }), TODAY)
        .usageBasisPoints,
    ).toBe(10_500);
    // 79,999...% não vira 80%.
    expect(
      summarizeCreditCard(
        card({ balanceCents: 79_999, creditLimitCents: 100_000 }),
        TODAY,
      ).usageBasisPoints,
    ).toBe(7_999);
    expect(
      summarizeCreditCard(
        card({ balanceCents: 1, creditLimitCents: 300 }),
        TODAY,
      ).usageBasisPoints,
    ).toBe(33);
  });

  it("calcula o uso sem perder precisão em valores grandes", () => {
    const big = Number.MAX_SAFE_INTEGER;
    expect(
      summarizeCreditCard(
        card({ balanceCents: big, creditLimitCents: big }),
        TODAY,
      ).usageBasisPoints,
    ).toBe(10_000);
  });

  it("uso não informado sem limite ou com limite zero", () => {
    expect(
      summarizeCreditCard(card({ creditLimitCents: null }), TODAY)
        .usageBasisPoints,
    ).toBeNull();
    expect(
      summarizeCreditCard(card({ creditLimitCents: 0 }), TODAY)
        .usageBasisPoints,
    ).toBeNull();
  });

  it("RN-28: saldo nulo deixa fatura e uso não informados, com estado pela data", () => {
    const summary = summarizeCreditCard(
      card({
        balanceCents: null,
        creditLimitCents: null,
        dueDate: "2026-12-12",
      }),
      TODAY,
    );
    expect(summary).toEqual({
      openBillCents: null,
      creditLimitCents: null,
      usageBasisPoints: null,
      dueDate: "2026-12-12",
      state: "overdue",
    });
  });

  it("RN-28: sem vencimento fica sem data", () => {
    expect(summarizeCreditCard(card({ dueDate: null }), TODAY).state).toBe(
      "no_date",
    );
  });

  it("recusa limite negativo ou valores não inteiros", () => {
    expect(() =>
      summarizeCreditCard(card({ creditLimitCents: -1 }), TODAY),
    ).toThrow(RangeError);
    expect(() =>
      summarizeCreditCard(card({ balanceCents: 1.5 }), TODAY),
    ).toThrow(RangeError);
    expect(() => summarizeCreditCard(card(), "2026-02-30")).toThrow(RangeError);
  });
});

describe("creditCardObligation (CA4)", () => {
  it("RN-28: fatura zerada não é obrigação", () => {
    expect(creditCardObligation(card({ balanceCents: 0 }))).toBeNull();
    expect(creditCardObligation(card({ balanceCents: -100 }))).toBeNull();
  });

  it("RN-28: fatura não informada é obrigação sem valor", () => {
    expect(creditCardObligation(card({ balanceCents: null }))).toEqual({
      source: "credit_card",
      amountCents: null,
      dueDate: "2026-12-20",
    });
  });

  it("RN-28: fatura aberta vira obrigação com o vencimento", () => {
    expect(creditCardObligation(card())).toEqual({
      source: "credit_card",
      amountCents: 80_000,
      dueDate: "2026-12-20",
    });
  });
});
