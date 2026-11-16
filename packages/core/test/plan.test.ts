import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type AssetClass,
  type Cents,
  DEFAULT_PLAN_PREFERENCES,
  type PlanInput,
  computePlan,
  deviations,
  effectiveWeights,
  loadMethodology,
} from "../src";

const methodology = loadMethodology(
  JSON.parse(
    readFileSync(
      resolve(__dirname, "../../../config/metodologia-v1.json"),
      "utf-8",
    ),
  ),
);
const INSIDE = effectiveWeights(methodology, "inside");
const OUTSIDE = effectiveWeights(methodology, "outside");

type ByClass = Record<AssetClass, Cents>;

/** Reais → centavos, sem erro de ponto flutuante nos valores dos vetores. */
function cents(reais: Record<AssetClass, number>): ByClass {
  return Object.fromEntries(
    Object.entries(reais).map(([c, v]) => [c, Math.round(v * 100)]),
  ) as ByClass;
}

const EMPTY: ByClass = cents({
  CDI: 0,
  IMAB5: 0,
  IBOV: 0,
  IMAB5P: 0,
  IRFM: 0,
  GLOBAL: 0,
});

/** Carteira de exemplo dos vetores (R$ 472.000). */
const EXAMPLE: ByClass = cents({
  CDI: 180_000,
  IMAB5: 95_000,
  IBOV: 40_000,
  IMAB5P: 25_000,
  IRFM: 22_000,
  GLOBAL: 110_000,
});

function plan(overrides: Partial<PlanInput>): ReturnType<typeof computePlan> {
  return computePlan({
    current: EXAMPLE,
    contribution: 500_000,
    weights: INSIDE,
    kind: "contribution",
    preferences: DEFAULT_PLAN_PREFERENCES,
    ...overrides,
  });
}

describe("computePlan: vetores V1 a V6", () => {
  it("RN-08: V1 carteira vazia reparte o aporte pelos pesos", () => {
    const result = plan({ current: EMPTY });
    const expected = cents({
      CDI: 2_000,
      IMAB5: 1_000,
      IBOV: 500,
      IMAB5P: 250,
      IRFM: 250,
      GLOBAL: 1_000,
    });
    expect(result.computed).toEqual(expected);
    expect(result.executable).toEqual(expected);
  });

  it("RN-08, RN-09, RN-12: V2 reparte o aporte pelas faltas e explica", () => {
    const result = plan({});
    expect(result.computed).toEqual(
      cents({
        CDI: 2_602.41,
        IMAB5: 96.39,
        IBOV: 1_855.42,
        IMAB5P: 0,
        IRFM: 445.78,
        GLOBAL: 0,
      }),
    );
    expect(result.executable).toEqual(
      cents({
        CDI: 2_690,
        IMAB5: 0,
        IBOV: 1_860,
        IMAB5P: 0,
        IRFM: 450,
        GLOBAL: 0,
      }),
    );
    expect(result.explanation).toEqual({
      aboveTarget: ["IMAB5P", "GLOBAL"],
      zeroedByMinimum: ["IMAB5"],
      addedToAnchorCents: 8_759,
    });
  });

  it("RN-07, RN-09: V3 rebalanceamento integral volta aos pesos-alvo", () => {
    const result = plan({ kind: "rebalance" });
    const expected = cents({
      CDI: 10_800,
      IMAB5: 400,
      IBOV: 7_700,
      IMAB5P: -1_150,
      IRFM: 1_850,
      GLOBAL: -14_600,
    });
    expect(result.computed).toEqual(expected);
    expect(result.executable).toEqual(expected);
  });

  it("RN-07: V4 com o sinal fora leva o bloco Brasil para a Âncora", () => {
    const result = plan({ kind: "rebalance", weights: OUTSIDE });
    expect(result.computed).toEqual(
      cents({
        CDI: 106_200,
        IMAB5: 400,
        IBOV: -40_000,
        IMAB5P: -25_000,
        IRFM: -22_000,
        GLOBAL: -14_600,
      }),
    );
  });

  it("RN-08, RN-09: V5 com o sinal fora no mês de aporte", () => {
    const result = plan({ weights: OUTSIDE });
    expect(result.computed).toEqual(
      cents({
        CDI: 4_981.24,
        IMAB5: 18.76,
        IBOV: 0,
        IMAB5P: 0,
        IRFM: 0,
        GLOBAL: 0,
      }),
    );
    expect(result.executable).toEqual(
      cents({ CDI: 5_000, IMAB5: 0, IBOV: 0, IMAB5P: 0, IRFM: 0, GLOBAL: 0 }),
    );
  });

  it.each([
    ["carteira de exemplo", EXAMPLE],
    ["carteira vazia", EMPTY],
  ])("RN-08: V6 aporte zero com %s dá ordens zeradas", (_, current) => {
    const result = plan({ current, contribution: 0 });
    expect(result.computed).toEqual(EMPTY);
    expect(result.executable).toEqual(EMPTY);
  });
});

describe("computePlan: ordens executáveis (RN-09)", () => {
  const OFF = { minimumOrder: 0, roundLot: 1 };

  it.each(["contribution", "rebalance"] as const)(
    "RN-09: desligado (mínimo 0, múltiplo 1 centavo) mantém as calculadas em %s",
    (kind) => {
      const result = plan({ kind, preferences: OFF });
      expect(result.executable).toEqual(result.computed);
      expect(result.explanation.addedToAnchorCents).toBe(0);
    },
  );

  it("RN-09: resíduo negativo do CDI tira um múltiplo da classe que mais subiu", () => {
    const result = plan({
      current: cents({
        CDI: 49_000,
        IMAB5: 20_000,
        IBOV: 4_950,
        IMAB5P: 5_000,
        IRFM: 50,
        GLOBAL: 20_000,
      }),
      contribution: 100_000,
    });
    expect(result.computed).toEqual(
      cents({ CDI: 0, IMAB5: 0, IBOV: 505, IMAB5P: 0, IRFM: 495, GLOBAL: 0 }),
    );
    expect(result.executable).toEqual(
      cents({ CDI: 0, IMAB5: 0, IBOV: 500, IMAB5P: 0, IRFM: 500, GLOBAL: 0 }),
    );
    expect(result.explanation.aboveTarget).toEqual(["CDI"]);
  });

  it("RN-09: resíduo negativo zera a classe que cai abaixo da ordem mínima", () => {
    const result = plan({
      current: cents({
        CDI: 41_790,
        IMAB5: 20_000,
        IBOV: 9_000,
        IMAB5P: 5_000,
        IRFM: 4_000,
        GLOBAL: 20_000,
      }),
      contribution: 21_000,
      preferences: { minimumOrder: 10_500, roundLot: 1_000 },
    });
    expect(result.computed).toEqual(
      cents({ CDI: 0, IMAB5: 0, IBOV: 105, IMAB5P: 0, IRFM: 105, GLOBAL: 0 }),
    );
    // O arredondamento daria IBOV 110, IRFM 110 e CDI −10; o IBOV (empate,
    // primeiro em ASSET_CLASSES) perde um múltiplo, fica com 100 < 105 e zera.
    expect(result.executable).toEqual(
      cents({ CDI: 100, IMAB5: 0, IBOV: 0, IMAB5P: 0, IRFM: 110, GLOBAL: 0 }),
    );
    expect(result.explanation.zeroedByMinimum).toEqual(["IBOV"]);
  });

  it("RN-09: ordem que o arredondamento leva abaixo da mínima também é zerada", () => {
    // Mínima R$ 245 fora do múltiplo de R$ 30. IMAB5P e IRFM (R$ 250) passam
    // pela mínima, mas arredondam para R$ 240 e são zerados; IBOV (R$ 500 →
    // R$ 510), IMAB5 e GLOBAL (R$ 1.000 → R$ 990) ficam.
    const result = plan({
      current: EMPTY,
      preferences: { minimumOrder: 24_500, roundLot: 3_000 },
    });
    expect(result.computed.IMAB5P).toBe(25_000);
    expect(result.executable.IMAB5P).toBe(0);
    expect(result.executable.IRFM).toBe(0);
    expect(result.explanation.zeroedByMinimum).toEqual(["IMAB5P", "IRFM"]);
    expect(Object.values(result.executable).reduce((a, b) => a + b, 0)).toBe(
      500_000,
    );
  });
});

describe("deviations (RN-11)", () => {
  it("RN-11: desvios da carteira de exemplo conferem com a tabela dos vetores", () => {
    const { blocks, classes } = deviations(EXAMPLE, INSIDE, methodology);
    const rounded = (pp: number): number => Number(pp.toFixed(2));
    expect(rounded(blocks.anchor.deviationPp)).toBe(-1.86);
    expect(rounded(blocks.inflation.deviationPp)).toBe(0.13);
    expect(rounded(blocks.brazil.deviationPp)).toBe(-1.57);
    expect(rounded(blocks.world.deviationPp)).toBe(3.31);
    expect(Number(blocks.anchor.deviationPp.toFixed(1))).toBe(-1.9);
    expect(Number(blocks.brazil.deviationPp.toFixed(1))).toBe(-1.6);
    expect(Number(blocks.world.deviationPp.toFixed(1))).toBe(3.3);
    expect(blocks.inflation.onTarget).toBe(true);
    expect(blocks.anchor.onTarget).toBe(false);
    expect(blocks.brazil.onTarget).toBe(false);
    expect(blocks.world.onTarget).toBe(false);
    const expectedClasses: [AssetClass, number, boolean][] = [
      ["CDI", -1.86, false],
      ["IMAB5", 0.13, true],
      ["IBOV", -1.53, false],
      ["IMAB5P", 0.3, true],
      ["IRFM", -0.34, true],
      ["GLOBAL", 3.31, false],
    ];
    for (const [assetClass, pp, onTarget] of expectedClasses) {
      expect(rounded(classes[assetClass].deviationPp), assetClass).toBe(pp);
      expect(classes[assetClass].onTarget, assetClass).toBe(onTarget);
    }
    expect(blocks.brazil.targetWeight).toBeCloseTo(0.2, 12);
    expect(classes.IBOV.currentWeight).toBeCloseTo(40_000 / 472_000, 12);
    expect(classes.IBOV.targetWeight).toBe(0.1);
    expect(classes.GLOBAL.deviationPp).toBeCloseTo(
      blocks.world.deviationPp,
      12,
    );
  });

  it("RN-11: exatamente 0,5 pp não está no alvo; 0,49 pp está", () => {
    const atLimit = deviations(
      cents({
        CDI: 40,
        IMAB5: 20.5,
        IBOV: 10,
        IMAB5P: 5,
        IRFM: 5,
        GLOBAL: 19.5,
      }),
      INSIDE,
      methodology,
    );
    expect(atLimit.classes.IMAB5.onTarget).toBe(false);
    expect(atLimit.classes.GLOBAL.onTarget).toBe(false);
    const below = deviations(
      cents({
        CDI: 40,
        IMAB5: 20.49,
        IBOV: 10,
        IMAB5P: 5,
        IRFM: 5,
        GLOBAL: 19.51,
      }),
      INSIDE,
      methodology,
    );
    expect(below.classes.IMAB5.onTarget).toBe(true);
    expect(below.classes.GLOBAL.onTarget).toBe(true);
  });
});

describe("entradas recusadas", () => {
  it.each<[string, Partial<PlanInput>]>([
    ["aporte negativo", { contribution: -1 }],
    ["aporte não inteiro", { contribution: 10.5 }],
    ["valor atual negativo", { current: { ...EXAMPLE, IBOV: -100 } }],
    ["valor atual não inteiro", { current: { ...EXAMPLE, IBOV: 1.5 } }],
    [
      "classe ausente na carteira",
      { current: { ...EXAMPLE, IBOV: undefined } as unknown as ByClass },
    ],
    ["pesos com soma 0,9", { weights: { ...INSIDE, CDI: 0.3 } }],
    [
      "peso ausente",
      {
        weights: { ...INSIDE, IBOV: undefined } as unknown as typeof INSIDE,
      },
    ],
    ["peso não finito", { weights: { ...INSIDE, IBOV: Number.NaN } }],
    ["peso negativo", { weights: { ...INSIDE, IBOV: -0.1, CDI: 0.6 } }],
    ["tipo desconhecido", { kind: "integral" as never }],
    [
      "ordem mínima negativa",
      { preferences: { minimumOrder: -1, roundLot: 1_000 } },
    ],
    [
      "ordem mínima não inteira",
      { preferences: { minimumOrder: 1.5, roundLot: 1_000 } },
    ],
    ["múltiplo zero", { preferences: { minimumOrder: 0, roundLot: 0 } }],
    [
      "múltiplo não inteiro",
      { preferences: { minimumOrder: 0, roundLot: 1.5 } },
    ],
  ])("RN-07, RN-08: %s lança RangeError", (_, overrides) => {
    expect(() => plan(overrides)).toThrow(RangeError);
  });

  it("RN-11: desvio da carteira vazia lança RangeError", () => {
    expect(() => deviations(EMPTY, INSIDE, methodology)).toThrow(RangeError);
  });
});
