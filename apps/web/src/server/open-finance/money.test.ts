import { describe, expect, it } from "vitest";
import {
  centsFrom,
  convertAccountMoney,
  convertInvestmentMoney,
  signedCentsFrom,
} from "./money";

describe("centsFrom (conversão decimal-exata)", () => {
  it("converte decimais comuns em centavos", () => {
    expect(centsFrom("10.00")).toEqual({ ok: true, cents: 1000 });
    expect(centsFrom("1359.39")).toEqual({ ok: true, cents: 135939 });
    expect(centsFrom(10)).toEqual({ ok: true, cents: 1000 });
    expect(centsFrom(0)).toEqual({ ok: true, cents: 0 });
  });

  it("arredonda a fração de centavo para longe de zero (vetores)", () => {
    expect(centsFrom("1.005")).toEqual({ ok: true, cents: 101 });
    expect(centsFrom("10.005")).toEqual({ ok: true, cents: 1001 });
    expect(centsFrom("10.004")).toEqual({ ok: true, cents: 1000 });
    expect(centsFrom(1.005)).toEqual({ ok: true, cents: 101 });
  });

  it("ausente volta null, não zero", () => {
    expect(centsFrom(null)).toEqual({ ok: true, cents: null });
    expect(centsFrom(undefined)).toEqual({ ok: true, cents: null });
    expect(centsFrom("")).toEqual({ ok: true, cents: null });
  });

  it("negativo é rejeitado (não convertido em silêncio)", () => {
    expect(centsFrom("-1.00")).toEqual({ ok: false, reason: "negative" });
  });

  it("overflow de centavos é rejeitado (não trunca nem omite)", () => {
    expect(centsFrom("99999999999999999")).toEqual({
      ok: false,
      reason: "overflow",
    });
  });

  it("texto não numérico é rejeitado", () => {
    expect(centsFrom("abc")).toEqual({ ok: false, reason: "invalid" });
  });

  it("malformados '-', '.' e '-.' são rejeitados, não tratados como ausentes", () => {
    expect(centsFrom("-")).toEqual({ ok: false, reason: "invalid" });
    expect(centsFrom(".")).toEqual({ ok: false, reason: "invalid" });
    expect(centsFrom("-.")).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("convertInvestmentMoney", () => {
  it("converte BRL", () => {
    expect(
      convertInvestmentMoney({
        balance: 1359.39,
        amountOriginal: 1000,
        currencyCode: "BRL",
      }),
    ).toEqual({
      balanceCents: 135939,
      amountOriginalCents: 100000,
      rejected: false,
    });
  });

  it("moeda ausente é rejeitada, não assumida como BRL", () => {
    expect(convertInvestmentMoney({ balance: 100 })).toEqual({
      balanceCents: null,
      amountOriginalCents: null,
      rejected: true,
    });
  });

  it("moeda inválida é rejeitada, não assumida como BRL", () => {
    expect(
      convertInvestmentMoney({ balance: 100, currencyCode: "XYZ1" }),
    ).toEqual({
      balanceCents: null,
      amountOriginalCents: null,
      rejected: true,
    });
    expect(
      convertInvestmentMoney({ balance: 100, currencyCode: "br" }),
    ).toEqual({
      balanceCents: null,
      amountOriginalCents: null,
      rejected: true,
    });
  });

  it("moeda estrangeira válida preserva o código sem converter", () => {
    expect(
      convertInvestmentMoney({ balance: 100, currencyCode: "USD" }),
    ).toEqual({
      balanceCents: null,
      amountOriginalCents: null,
      rejected: false,
    });
    expect(
      convertInvestmentMoney({ balance: 100, currencyCode: " eur " }),
    ).toEqual({
      balanceCents: null,
      amountOriginalCents: null,
      rejected: false,
    });
  });

  it("marca rejeição quando um valor presente não converte", () => {
    expect(
      convertInvestmentMoney({
        balance: "-1.00",
        amountOriginal: 100,
        currencyCode: "BRL",
      }),
    ).toEqual({
      balanceCents: null,
      amountOriginalCents: 10000,
      rejected: true,
    });
  });
});

describe("signedCentsFrom (SPEC-113 CA5)", () => {
  it("CA5: aceita sinal com arredondamento simétrico para longe de zero", () => {
    expect(signedCentsFrom("-10.005")).toEqual({ ok: true, cents: -1001 });
    expect(signedCentsFrom(-10.005)).toEqual({ ok: true, cents: -1001 });
    expect(signedCentsFrom("10.005")).toEqual({ ok: true, cents: 1001 });
    expect(signedCentsFrom("-200")).toEqual({ ok: true, cents: -20000 });
    expect(signedCentsFrom("-10.004")).toEqual({ ok: true, cents: -1000 });
  });

  it("CA5: -0 vira 0, ausente vira null", () => {
    const zero = signedCentsFrom("-0");
    expect(zero).toEqual({ ok: true, cents: 0 });
    expect(Object.is(zero.ok && zero.cents, -0)).toBe(false);
    expect(signedCentsFrom(null)).toEqual({ ok: true, cents: null });
    expect(signedCentsFrom("")).toEqual({ ok: true, cents: null });
  });

  it("CA5: malformado e overflow são rejeitados", () => {
    expect(signedCentsFrom("-")).toEqual({ ok: false, reason: "invalid" });
    expect(signedCentsFrom("1e5")).toEqual({ ok: false, reason: "invalid" });
    expect(signedCentsFrom("-99999999999999999")).toEqual({
      ok: false,
      reason: "overflow",
    });
  });

  it("centsFrom continua recusando qualquer negativo", () => {
    expect(centsFrom("-0")).toEqual({ ok: false, reason: "negative" });
    expect(centsFrom("-99999999999999999")).toEqual({
      ok: false,
      reason: "negative",
    });
  });
});

describe("convertAccountMoney (SPEC-113 CA5)", () => {
  it("CA5: converte BRL com saldo negativo, contábil e limite", () => {
    expect(
      convertAccountMoney(
        {
          balance: -200.5,
          currencyCode: "BRL",
          bankData: { closingBalance: -150 },
        },
        "deposit",
      ),
    ).toEqual({
      balanceCents: -20050,
      closingBalanceCents: -15000,
      creditLimitCents: null,
      rejected: false,
    });
    expect(
      convertAccountMoney(
        { balance: 10, currencyCode: "BRL", creditData: { creditLimit: 5000 } },
        "credit_card",
      ),
    ).toEqual({
      balanceCents: 1000,
      closingBalanceCents: null,
      creditLimitCents: 500000,
      rejected: false,
    });
  });

  it("CA5: só lê o campo do tipo da conta; o irrelevante malformado não rejeita", () => {
    expect(
      convertAccountMoney(
        {
          balance: 10,
          currencyCode: "BRL",
          creditData: { creditLimit: "abc" },
        },
        "deposit",
      ),
    ).toEqual({
      balanceCents: 1000,
      closingBalanceCents: null,
      creditLimitCents: null,
      rejected: false,
    });
    expect(
      convertAccountMoney(
        {
          balance: 10,
          currencyCode: "BRL",
          bankData: { closingBalance: "abc" },
        },
        "credit_card",
      ),
    ).toEqual({
      balanceCents: 1000,
      closingBalanceCents: null,
      creditLimitCents: null,
      rejected: false,
    });
  });

  it("CA5: moeda estrangeira válida fica com valores nulos, sem rejeitar", () => {
    expect(
      convertAccountMoney({ balance: 10, currencyCode: "USD" }, "deposit"),
    ).toEqual({
      balanceCents: null,
      closingBalanceCents: null,
      creditLimitCents: null,
      rejected: false,
    });
  });

  it("CA5: moeda ausente ou inválida rejeita", () => {
    expect(convertAccountMoney({ balance: 10 }, "deposit").rejected).toBe(true);
    expect(
      convertAccountMoney({ balance: 10, currencyCode: "R$" }, "deposit")
        .rejected,
    ).toBe(true);
  });

  it("CA5: limite negativo ou valor malformado rejeita", () => {
    expect(
      convertAccountMoney(
        { balance: 10, currencyCode: "BRL", creditData: { creditLimit: -1 } },
        "credit_card",
      ).rejected,
    ).toBe(true);
    expect(
      convertAccountMoney({ balance: "abc", currencyCode: "BRL" }, "deposit")
        .rejected,
    ).toBe(true);
  });
});
