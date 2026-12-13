import { describe, expect, it } from "vitest";
import {
  formatCivilDayMonth,
  formatBRL,
  formatBRLShort,
  formatCivilDate,
  formatCompetence,
  formatDayMonth,
  formatInstantDate,
  formatPercent,
  formatPp,
  formatSelicRate,
  monthAbbreviation,
  parseBRL,
} from "./format";

describe("formatBRLShort (RN-25)", () => {
  it("sem centavos quando o valor é inteiro em reais; com centavos, completo", () => {
    expect(formatBRLShort(500_000)).toBe("R$ 5.000");
    expect(formatBRLShort(500_050)).toBe("R$ 5.000,50");
    expect(formatBRLShort(0)).toBe("R$ 0");
  });

  it("recusa valor que não é centavos inteiros", () => {
    expect(() => formatBRLShort(12.5)).toThrow(RangeError);
  });
});

describe("monthAbbreviation", () => {
  it("abrevia o mês de 1 a 12 e recusa o que está fora", () => {
    expect(monthAbbreviation(3)).toBe("mar");
    expect(monthAbbreviation(12)).toBe("dez");
    expect(() => monthAbbreviation(13)).toThrow(RangeError);
  });
});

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

describe("formatCivilDate (CA14)", () => {
  it("formata a data civil com o mês abreviado", () => {
    expect(formatCivilDate("2026-11-22")).toBe("22 de nov 2026");
    expect(formatCivilDate("2027-01-05")).toBe("5 de jan 2027");
  });

  it("formatInstantDate usa a data de America/Sao_Paulo", () => {
    expect(formatInstantDate("2026-11-23T02:30:00.000Z")).toBe(
      "22 de nov 2026",
    );
    expect(formatInstantDate("2026-11-22T15:00:00.000Z")).toBe(
      "22 de nov 2026",
    );
  });

  it("recusa texto fora do formato AAAA-MM-DD", () => {
    expect(() => formatCivilDate("2026-13-01")).toThrow(RangeError);
    expect(() => formatCivilDate("22/11/2026")).toThrow(RangeError);
  });
});

describe("parseBRL (CA14)", () => {
  it.each([
    ["1.234,56", 123_456],
    ["1234,5", 123_450],
    ["1234", 123_400],
    ["0", 0],
    [" 1.000,00 ", 100_000],
    ["999.999.999.999,99", 99_999_999_999_999],
  ])("converte %j em %d centavos", (text, cents) => {
    expect(parseBRL(text)).toBe(cents);
  });

  it.each([
    "",
    "-1",
    "1,234",
    "12,345",
    "abc",
    "1.2.3,00",
    "1000000000000",
    "999.999.999.999,991",
  ])("recusa %j", (text) => {
    expect(parseBRL(text)).toBeNull();
  });
});

describe("formatPp e formatSelicRate (SPEC-49)", () => {
  it("variação em pp com duas casas e vírgula", () => {
    expect(formatPp(0.25)).toBe("0,25");
    expect(formatPp(-0.5)).toBe("-0,50");
    expect(() => formatPp(Number.NaN)).toThrow(RangeError);
  });

  it("taxa Selic em % com duas casas", () => {
    expect(formatSelicRate(14.75)).toBe("14,75%");
    expect(formatSelicRate(14.5)).toBe("14,50%");
  });
});

describe("formatDayMonth (SPEC-113 CA14)", () => {
  const NOW = new Date("2026-12-13T15:00:00.000Z");

  it("CA14: DD/MM no fuso de São Paulo", () => {
    expect(formatDayMonth("2026-12-12T15:00:00.000Z", NOW)).toBe("12/12");
    // 02:30 UTC do dia 3 ainda é dia 2 em São Paulo.
    expect(formatDayMonth("2026-12-03T02:30:00.000Z", NOW)).toBe("02/12");
  });

  it("CA14: com o ano quando difere do ano de now", () => {
    expect(formatDayMonth("2025-12-30T15:00:00.000Z", NOW)).toBe("30/12/2025");
    // Virada do ano: o ano de now também é o de São Paulo.
    expect(
      formatDayMonth(
        "2026-12-31T15:00:00.000Z",
        new Date("2027-01-01T01:00:00.000Z"),
      ),
    ).toBe("31/12");
  });

  it("instante inválido lança RangeError", () => {
    expect(() => formatDayMonth("x", NOW)).toThrow(RangeError);
  });
});

describe("formatCivilDayMonth (SPEC-118)", () => {
  it("data civil vira DD/MM, com o ano quando difere do de hoje", () => {
    expect(formatCivilDayMonth("2026-12-05")).toBe("05/12");
    expect(formatCivilDayMonth("2026-12-05", "2026-12-13")).toBe("05/12");
    expect(formatCivilDayMonth("2027-01-05", "2026-12-13")).toBe("05/01/2027");
    expect(() => formatCivilDayMonth("2026-13-01")).toThrow(RangeError);
  });
});
