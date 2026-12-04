import { describe, expect, it } from "vitest";
import { convertInvestmentMoney, toCents } from "./money";

describe("toCents (conversão decimal-exata)", () => {
  it("converte decimais comuns em centavos", () => {
    expect(toCents("10.00")).toBe(1000);
    expect(toCents("1359.39")).toBe(135939);
    expect(toCents(10)).toBe(1000);
    expect(toCents(0)).toBe(0);
  });

  it("arredonda a fração de centavo para longe de zero (vetores)", () => {
    expect(toCents("1.005")).toBe(101);
    expect(toCents("10.005")).toBe(1001);
    expect(toCents("10.004")).toBe(1000);
    expect(toCents(1.005)).toBe(101);
  });

  it("ausente e não numérico voltam null (não zero)", () => {
    expect(toCents(null)).toBeNull();
    expect(toCents(undefined)).toBeNull();
    expect(toCents("")).toBeNull();
    expect(toCents("abc")).toBeNull();
  });

  it("preserva o sinal (negativo volta negativo, para o chamador rejeitar)", () => {
    expect(toCents("-1.00")).toBe(-100);
  });

  it("overflow de centavos volta null (não trunca)", () => {
    expect(toCents("99999999999999999")).toBeNull();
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
    ).toEqual({ balanceCents: 135939, amountOriginalCents: 100000 });
  });

  it("moeda ausente é assumida BRL", () => {
    expect(convertInvestmentMoney({ balance: 100 })).toEqual({
      balanceCents: 10000,
      amountOriginalCents: null,
    });
  });

  it("moeda não-BRL fica com os valores nulos", () => {
    expect(
      convertInvestmentMoney({ balance: 100, currencyCode: "USD" }),
    ).toEqual({ balanceCents: null, amountOriginalCents: null });
  });
});
