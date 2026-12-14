import { describe, expect, it } from "vitest";
import * as core from "../src/index";
import {
  type SuggestedContributionInput,
  suggestedContribution,
} from "../src/suggested-contribution";

function input(
  overrides: Partial<SuggestedContributionInput> = {},
): SuggestedContributionInput {
  return {
    availableCashCents: 800_000,
    reserveCents: 200_000,
    dueObligationsCents: null,
    ...overrides,
  };
}

describe("suggestedContribution (CA1)", () => {
  it("RN-27: caixa 8.000 − reserva 2.000 − obrigações 1.500,50 sugere 4.499", () => {
    expect(
      suggestedContribution(input({ dueObligationsCents: 150_050 })),
    ).toEqual({ cents: 449_900, obligationsConsidered: true });
  });
});

describe("suggestedContribution: piso e arredondamento (CA2)", () => {
  it("RN-27: caixa menor que reserva mais obrigações sugere zero, nunca negativo", () => {
    const result = suggestedContribution(
      input({
        availableCashCents: 150_000,
        reserveCents: 200_000,
        dueObligationsCents: 10_000,
      }),
    );
    expect(result.cents).toBe(0);
    expect(Object.is(result.cents, -0)).toBe(false);
  });

  it("RN-27: arredonda para baixo ao real inteiro (100.099 → 100.000)", () => {
    expect(
      suggestedContribution(
        input({ availableCashCents: 100_099, reserveCents: 0 }),
      ).cents,
    ).toBe(100_000);
  });

  it("RN-27: menos de um real sugere zero (99 → 0)", () => {
    expect(
      suggestedContribution(input({ availableCashCents: 99, reserveCents: 0 }))
        .cents,
    ).toBe(0);
  });

  it("RN-27: a sugestão nunca passa do caixa", () => {
    for (const cash of [0, 1, 99, 100, 12_345, 800_000]) {
      const result = suggestedContribution(
        input({
          availableCashCents: cash,
          reserveCents: 0,
          dueObligationsCents: 0,
        }),
      );
      expect(result.cents).toBeLessThanOrEqual(cash);
      expect(result.cents % 100).toBe(0);
    }
  });

  it("RN-27: reserva maior que o caixa sugere zero", () => {
    expect(
      suggestedContribution(
        input({ availableCashCents: 150_000, reserveCents: 200_000 }),
      ).cents,
    ).toBe(0);
  });
});

describe("suggestedContribution: obrigações e validação (CA3)", () => {
  it("RN-27: obrigações nulas contam como zero e não são consideradas", () => {
    expect(suggestedContribution(input())).toEqual({
      cents: 600_000,
      obligationsConsidered: false,
    });
  });

  it("RN-27: obrigações zero são consideradas", () => {
    expect(suggestedContribution(input({ dueObligationsCents: 0 }))).toEqual({
      cents: 600_000,
      obligationsConsidered: true,
    });
  });

  it.each([
    ["availableCashCents", { availableCashCents: -1 }],
    ["reserveCents", { reserveCents: -1 }],
    ["dueObligationsCents", { dueObligationsCents: -1 }],
    ["availableCashCents", { availableCashCents: 10.5 }],
    ["reserveCents", { reserveCents: Number.NaN }],
    ["dueObligationsCents", { dueObligationsCents: 0.1 }],
  ] as const)(
    "RN-27: valor inválido em %s lança RangeError",
    (_field, overrides) => {
      expect(() => suggestedContribution(input(overrides))).toThrow(RangeError);
    },
  );
});

describe("exportação (CA4)", () => {
  it("RN-27: suggestedContribution sai pelo índice do núcleo", () => {
    expect(core.suggestedContribution).toBe(suggestedContribution);
  });
});
