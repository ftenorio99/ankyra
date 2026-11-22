import { describe, expect, it } from "vitest";
import {
  RETURN_SERIES,
  closedWindow,
  globalReturnInBrl,
  returnsFromLevels,
  returnsFromMonthlyPercent,
} from "../src/market-returns";

describe("returnsFromLevels (CA3)", () => {
  it("três níveis seguidos dão dois retornos", () => {
    const returns = returnsFromLevels([
      { competence: "2026-07", level: 100 },
      { competence: "2026-08", level: 110 },
      { competence: "2026-09", level: 99 },
    ]);
    expect(returns).toHaveLength(2);
    expect(returns[0]?.competence).toBe("2026-08");
    expect(returns[0]?.value).toBeCloseTo(0.1, 12);
    expect(returns[1]?.competence).toBe("2026-09");
    expect(returns[1]?.value).toBeCloseTo(-0.1, 12);
  });

  it("nível de m − 1 ausente omite m (buraco em julho)", () => {
    const returns = returnsFromLevels([
      { competence: "2026-07", level: 100 },
      { competence: "2026-09", level: 105 },
    ]);
    expect(returns).toEqual([]);
  });

  it("nível zero, negativo ou não finito lança RangeError", () => {
    for (const level of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        returnsFromLevels([
          { competence: "2026-07", level: 100 },
          { competence: "2026-08", level },
        ]),
      ).toThrow(RangeError);
    }
  });

  it("competência repetida lança RangeError", () => {
    expect(() =>
      returnsFromLevels([
        { competence: "2026-08", level: 100 },
        { competence: "2026-08", level: 101 },
      ]),
    ).toThrow(RangeError);
  });

  it("retorno negativo é devolvido", () => {
    const [only] = returnsFromLevels([
      { competence: "2026-01", level: 200 },
      { competence: "2026-02", level: 150 },
    ]);
    expect(only?.value).toBeCloseTo(-0.25, 12);
  });
});

describe("returnsFromMonthlyPercent e globalReturnInBrl (CA4)", () => {
  it("converte 1.07 em 0.0107", () => {
    const [point] = returnsFromMonthlyPercent([
      { competence: "2026-10", percent: 1.07 },
    ]);
    expect(Math.abs((point?.value ?? NaN) - 0.0107)).toBeLessThanOrEqual(1e-15);
  });

  it("lança RangeError para -100 e para valor não finito", () => {
    expect(() =>
      returnsFromMonthlyPercent([{ competence: "2026-10", percent: -100 }]),
    ).toThrow(RangeError);
    expect(() =>
      returnsFromMonthlyPercent([
        { competence: "2026-10", percent: Number.NaN },
      ]),
    ).toThrow(RangeError);
  });

  it("globalReturnInBrl(0.05, -0.02) = 0.029", () => {
    expect(
      Math.abs(globalReturnInBrl(0.05, -0.02) - 0.029),
    ).toBeLessThanOrEqual(1e-15);
  });
});

describe("closedWindow (CA5)", () => {
  it("2026-11-22 com 12 meses vai de 2025-11 a 2026-10", () => {
    const window = closedWindow("2026-11-22", 12);
    expect(window[0]).toBe("2025-11");
    expect(window.at(-1)).toBe("2026-10");
    expect(window).toHaveLength(12);
  });

  it("2026-12-01 já conta novembro como fechado", () => {
    const window = closedWindow("2026-12-01", 12);
    expect(window[0]).toBe("2025-12");
    expect(window.at(-1)).toBe("2026-11");
  });

  it("2027-01-31 termina em 2026-12", () => {
    expect(closedWindow("2027-01-31", 12).at(-1)).toBe("2026-12");
  });

  it("recusa quantidade de meses inválida", () => {
    expect(() => closedWindow("2026-11-22", 0)).toThrow(RangeError);
  });
});

describe("RETURN_SERIES", () => {
  it("são as seis classes da metodologia mais o dólar", () => {
    expect(RETURN_SERIES).toHaveLength(7);
    expect(RETURN_SERIES).toContain("USD");
    expect(RETURN_SERIES).toContain("GLOBAL");
  });
});
