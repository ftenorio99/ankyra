import { describe, expect, it } from "vitest";
import { patchPreferencesSchema } from "./preferences";

const parse = (value: unknown) => patchPreferencesSchema.safeParse(value);

describe("patchPreferencesSchema (RN-09, SPEC-50 CA3)", () => {
  it("RN-09: ordem mínima 0 e múltiplo de 1 centavo são aceitos, com a regra desligada", () => {
    expect(parse({ minOrderCents: 0, roundLotCents: 1 }).success).toBe(true);
  });

  it("RN-09: múltiplo zero, mínimo negativo e valor fracionado são recusados", () => {
    expect(parse({ roundLotCents: 0 }).success).toBe(false);
    expect(parse({ minOrderCents: -1 }).success).toBe(false);
    expect(parse({ defaultContributionCents: 10.5 }).success).toBe(false);
  });

  it("RN-09: valor acima de R$ 999.999.999.999,99 é recusado", () => {
    expect(
      parse({ defaultContributionCents: 100_000_000_000_000 }).success,
    ).toBe(false);
    expect(
      parse({ defaultContributionCents: 99_999_999_999_999 }).success,
    ).toBe(true);
  });
});

describe("patchPreferencesSchema: formato do corpo (SPEC-50 CA4)", () => {
  it("corpo vazio é recusado", () => {
    expect(parse({}).success).toBe(false);
  });

  it("campo desconhecido é recusado", () => {
    expect(parse({ apelido: "x" }).success).toBe(false);
  });

  it("tema fora de system, light e dark é recusado", () => {
    expect(parse({ theme: "azul" }).success).toBe(false);
    expect(parse({ theme: "dark" }).success).toBe(true);
  });
});
