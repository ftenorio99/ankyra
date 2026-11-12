import { describe, expect, it } from "vitest";
import { formatBRL, formatCompetence, formatPercent } from "./format";

describe("formatBRL", () => {
  it("formata centavos em reais no padrão brasileiro", () => {
    expect(formatBRL(47_200_000)).toBe("R$ 472.000,00");
    expect(formatBRL(269_000)).toBe("R$ 2.690,00");
    expect(formatBRL(0)).toBe("R$ 0,00");
  });

  it("usa o sinal de menos tipográfico", () => {
    expect(formatBRL(-115_000)).toBe("−R$ 1.150,00");
  });

  it("recusa valor que não é centavo inteiro", () => {
    expect(() => formatBRL(10.5)).toThrow(RangeError);
    expect(() => formatBRL(Number.NaN)).toThrow(RangeError);
  });
});

describe("formatPercent", () => {
  it('formata com até uma casa e vírgula, sem ",0" no inteiro', () => {
    expect(formatPercent(38.1)).toBe("38,1%");
    expect(formatPercent(40)).toBe("40%");
    expect(formatPercent(20)).toBe("20%");
    expect(formatPercent(23.3)).toBe("23,3%");
    expect(formatPercent(-1.9)).toBe("−1,9%");
  });

  it("recusa valor não finito", () => {
    expect(() => formatPercent(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("formatCompetence", () => {
  it("formata AAAA-MM como mês abreviado e ano", () => {
    expect(formatCompetence("2026-11")).toBe("nov 2026");
    expect(formatCompetence("2029-01")).toBe("jan 2029");
  });

  it("recusa formato inválido", () => {
    expect(() => formatCompetence("2026-13")).toThrow(RangeError);
    expect(() => formatCompetence("11/2026")).toThrow(RangeError);
  });
});
