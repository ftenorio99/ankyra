import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ASSET_CLASSES,
  type AssetClass,
  type Competence,
  type Covariance,
  type MonthlyReturns,
  type Position,
  REFERENCE_RISK_V1,
  RISK_WINDOW_START,
  addMonths,
  currentClassWeights,
  effectiveWeights,
  loadMethodology,
  riskBreakdown,
  riskConcentration,
  riskCovariance,
  summarizePortfolio,
} from "../src";
import { loadReturns } from "./fixtures/reference";

const methodology = loadMethodology(
  JSON.parse(
    readFileSync(
      resolve(__dirname, "../../../config/metodologia-v1.json"),
      "utf-8",
    ),
  ),
);
const INSIDE = effectiveWeights(methodology, "inside");

function position(overrides: Partial<Position>): Position {
  return {
    code: "BOVA11",
    assetClass: "IBOV",
    mapping: "automatic",
    valueCents: 100_000,
    updatedAt: "2026-11-10",
    ...overrides,
  };
}

/** Carteira de exemplo dos vetores (R$ 472.000), em centavos. */
const EXAMPLE: Position[] = [
  position({ code: "LCI", assetClass: "CDI", valueCents: 12_000_000 }),
  position({ code: "Tesouro Selic", assetClass: "CDI", valueCents: 6_000_000 }),
  position({ code: "B5P211", assetClass: "IMAB5", valueCents: 9_500_000 }),
  position({ code: "BOVA11", assetClass: "IBOV", valueCents: 4_000_000 }),
  position({ code: "IB5M11", assetClass: "IMAB5P", valueCents: 2_500_000 }),
  position({ code: "IRFM11", assetClass: "IRFM", valueCents: 2_200_000 }),
  position({ code: "WRLD11", assetClass: "GLOBAL", valueCents: 11_000_000 }),
];

const round1 = (value: number) => Math.round(value * 10) / 10;

describe("summarizePortfolio (RN-02, RN-11)", () => {
  it("RN-11: reproduz valores e desvios por bloco da carteira de exemplo", () => {
    const summary = summarizePortfolio(EXAMPLE, INSIDE, methodology);
    expect(summary.totalCents).toBe(47_200_000);
    expect(summary.blockValues).toEqual({
      anchor: 18_000_000,
      inflation: 9_500_000,
      brazil: 8_700_000,
      world: 11_000_000,
    });
    const { blocks } = summary.deviations!;
    expect(round1(blocks.anchor.currentWeight * 100)).toBe(38.1);
    expect(round1(blocks.anchor.deviationPp)).toBe(-1.9);
    expect(round1(blocks.inflation.currentWeight * 100)).toBe(20.1);
    expect(blocks.inflation.onTarget).toBe(true);
    expect(round1(blocks.brazil.currentWeight * 100)).toBe(18.4);
    expect(round1(blocks.brazil.deviationPp)).toBe(-1.6);
    expect(round1(blocks.world.currentWeight * 100)).toBe(23.3);
    expect(round1(blocks.world.deviationPp)).toBe(3.3);
  });
});

describe("summarizePortfolio (RN-13)", () => {
  it("RN-13: posições sem classe não entram no total, nos blocos nem nos pesos", () => {
    const outside = position({
      code: "CDB Banco Y",
      assetClass: null,
      mapping: "pending",
      valueCents: 99_000_000,
    });
    const summary = summarizePortfolio(
      [...EXAMPLE, outside],
      INSIDE,
      methodology,
    );
    expect(summary.totalCents).toBe(47_200_000);
    expect(summary.blockValues.anchor).toBe(18_000_000);
    expect(summary.positionWeights.at(-1)).toBeNull();
    expect(summary.positionWeights[0]).toBeCloseTo(12_000_000 / 47_200_000, 12);
  });

  it("RN-13: só posições fora da estratégia, ou lista vazia, dão total 0 e desvio nulo", () => {
    const outside = position({ assetClass: null, mapping: "manual" });
    for (const positions of [[], [outside]]) {
      const summary = summarizePortfolio(positions, INSIDE, methodology);
      expect(summary.totalCents).toBe(0);
      expect(summary.deviations).toBeNull();
      expect(summary.positionWeights.every((weight) => weight === null)).toBe(
        true,
      );
    }
  });

  it("RN-11: o peso de cada posição é sobre o total das classes", () => {
    const summary = summarizePortfolio(EXAMPLE, INSIDE, methodology);
    expect(summary.positionWeights[0]).toBeCloseTo(0.2542, 3);
    const sum = summary.positionWeights.reduce<number>(
      (acc, weight) => acc + (weight ?? 0),
      0,
    );
    expect(sum).toBeCloseTo(1, 12);
  });
});

describe("summarizePortfolio: limite de RN-11", () => {
  /** Carteira de R$ 10.000 com a Âncora em `anchorCents` e o resto no Mundo. */
  function withAnchor(anchorCents: number) {
    return summarizePortfolio(
      [
        position({ code: "A", assetClass: "CDI", valueCents: anchorCents }),
        position({
          code: "B",
          assetClass: "IMAB5",
          valueCents: 200_000,
        }),
        position({ code: "C", assetClass: "IBOV", valueCents: 200_000 }),
        position({
          code: "D",
          assetClass: "GLOBAL",
          valueCents: 1_000_000 - anchorCents - 400_000,
        }),
      ],
      INSIDE,
      methodology,
    ).deviations!.blocks.anchor;
  }

  it("RN-11: desvio de −0,49 pp é 'no alvo'; de ±0,5 pp não é", () => {
    expect(withAnchor(395_100).onTarget).toBe(true); // 39,51% → −0,49 pp
    expect(withAnchor(395_000).onTarget).toBe(false); // −0,5 pp exatos
    expect(withAnchor(395_000).deviationPp).toBeCloseTo(-0.5, 9);
    expect(withAnchor(405_000).onTarget).toBe(false); // +0,5 pp exatos
    expect(withAnchor(405_000).deviationPp).toBeCloseTo(0.5, 9);
  });
});

describe("riskConcentration (RN-19)", () => {
  it("RN-19: avisa só acima de 70%; 70% exatos não avisa", () => {
    expect(
      riskConcentration({ anchorInflation: 0.06, brazil: 0.71, world: 0.23 }),
    ).toEqual(["brazil"]);
    expect(
      riskConcentration({ anchorInflation: 0.3, brazil: 0, world: 0.7 }),
    ).toEqual([]);
  });

  it("RN-19: os valores de referência da v1 não avisam", () => {
    expect(riskConcentration(REFERENCE_RISK_V1.shares)).toEqual([]);
    expect(REFERENCE_RISK_V1.shares).toEqual({
      anchorInflation: 0.06,
      brazil: 0.43,
      world: 0.52,
    });
    expect(REFERENCE_RISK_V1.volatility).toBe(0.037);
  });
});

const REFERENCE_RETURNS = loadReturns();
const zeros = () =>
  Object.fromEntries(ASSET_CLASSES.map((c) => [c, 0])) as Record<
    AssetClass,
    number
  >;
const weightsOf = (values: Partial<Record<AssetClass, number>>) => ({
  ...zeros(),
  ...values,
});

/** `count` competências sintéticas a partir de `2012-01`, com retornos variando. */
function syntheticReturns(
  count: number,
): Record<Competence, Record<AssetClass, number>> {
  return Object.fromEntries(
    Array.from({ length: count }, (_, month) => [
      addMonths(RISK_WINDOW_START, month),
      Object.fromEntries(
        ASSET_CLASSES.map((c, i) => [c, ((month * (i + 2)) % 7) / 100]),
      ) as Record<AssetClass, number>,
    ]),
  );
}

/** Covariância sintética: só as entradas dadas (simétricas) são não nulas. */
function covarianceOf(
  entries: readonly [AssetClass, AssetClass, number][],
): Covariance {
  const matrix = ASSET_CLASSES.map(() => ASSET_CLASSES.map(() => 0));
  for (const [a, b, value] of entries) {
    const i = ASSET_CLASSES.indexOf(a);
    const j = ASSET_CLASSES.indexOf(b);
    matrix[i]![j] = value;
    matrix[j]![i] = value;
  }
  return { matrix, from: "2012-01", to: "2012-02", months: 2 };
}

const sumOf = (values: Readonly<Record<string, number>>) =>
  Object.values(values).reduce((sum, value) => sum + value, 0);

function referenceBreakdown(weights: Record<AssetClass, number>) {
  const covariance = riskCovariance(REFERENCE_RETURNS, "2026-10")!;
  return riskBreakdown(weights, covariance, methodology)!;
}

describe("currentClassWeights (RN-13)", () => {
  it("RN-13: divide cada classe pelo total das posições com classe", () => {
    const weights = currentClassWeights([
      ...EXAMPLE,
      position({
        code: "Cripto",
        assetClass: null,
        mapping: "manual",
        valueCents: 5_000_000,
      }),
    ])!;
    expect(weights.CDI).toBeCloseTo(180 / 472, 12);
    expect(weights.IMAB5).toBeCloseTo(95 / 472, 12);
    expect(weights.IBOV).toBeCloseTo(40 / 472, 12);
    expect(weights.IMAB5P).toBeCloseTo(25 / 472, 12);
    expect(weights.IRFM).toBeCloseTo(22 / 472, 12);
    expect(weights.GLOBAL).toBeCloseTo(110 / 472, 12);
    expect(sumOf(weights)).toBeCloseTo(1, 12);
  });

  it("RN-13: sem posição com classe é null", () => {
    expect(currentClassWeights([])).toBeNull();
    expect(
      currentClassWeights([position({ assetClass: null, mapping: "pending" })]),
    ).toBeNull();
  });
});

describe("riskCovariance: janela (RN-19)", () => {
  it("RN-19: usa de 2012-01 até fim, com os 178 meses da referência", () => {
    const covariance = riskCovariance(REFERENCE_RETURNS, "2026-10")!;
    expect(covariance.from).toBe("2012-01");
    expect(covariance.to).toBe("2026-10");
    expect(covariance.months).toBe(178);
  });

  it("RN-19: calcula a covariância amostral, com divisor n − 1", () => {
    const returns = syntheticReturns(2);
    returns["2012-01"]!.CDI = 0.01;
    returns["2012-02"]!.CDI = 0.03;
    const { matrix } = riskCovariance(returns, "2012-02")!;
    expect(matrix[0]![0]).toBeCloseTo(0.0002, 15);
  });

  it("RN-19: ignora competências antes de 2012-01 e depois de fim", () => {
    const base = syntheticReturns(4);
    const wild = Object.fromEntries(ASSET_CLASSES.map((c) => [c, 9])) as Record<
      AssetClass,
      number
    >;
    const covariance = riskCovariance(
      { ...base, "2011-12": wild, "2012-05": wild },
      "2012-04",
    );
    expect(covariance).toEqual(riskCovariance(base, "2012-04"));
    expect(covariance!.to).toBe("2012-04");
  });

  it("RN-19: série parada antes de fim termina no último mês", () => {
    expect(riskCovariance(syntheticReturns(3), "2026-10")!.to).toBe("2012-03");
  });

  it("RN-19: o último mês sem uma classe fica fora", () => {
    const returns: Record<
      string,
      Partial<Record<AssetClass, number>>
    > = syntheticReturns(4);
    delete returns["2012-04"]!.GLOBAL;
    const covariance = riskCovariance(returns as MonthlyReturns, "2012-04")!;
    expect(covariance.to).toBe("2012-03");
    expect(covariance.months).toBe(3);
  });

  it("RN-19: sem 2012-01 não há cálculo", () => {
    const returns = syntheticReturns(4);
    delete returns["2012-01"];
    expect(riskCovariance(returns, "2012-04")).toBeNull();
  });

  it("RN-19: mês faltando no meio não tem cálculo", () => {
    const returns = { ...REFERENCE_RETURNS };
    delete (returns as Record<string, unknown>)["2015-06"];
    expect(riskCovariance(returns, "2026-10")).toBeNull();
  });

  it("RN-19: classe faltando num mês do meio não tem cálculo", () => {
    const returns: Record<
      string,
      Partial<Record<AssetClass, number>>
    > = syntheticReturns(4);
    delete returns["2012-02"]!.IRFM;
    expect(riskCovariance(returns as MonthlyReturns, "2012-04")).toBeNull();
  });

  it("RN-19: janela de um só mês, ou sem mês até fim, não tem cálculo", () => {
    expect(riskCovariance(syntheticReturns(1), "2012-01")).toBeNull();
    expect(riskCovariance(syntheticReturns(4), "2011-12")).toBeNull();
    expect(riskCovariance({}, "2026-10")).toBeNull();
  });

  it("RN-19: retorno não finito na janela lança RangeError", () => {
    const returns = syntheticReturns(3);
    returns["2012-02"]!.IBOV = Number.NaN;
    expect(() => riskCovariance(returns, "2012-03")).toThrow(RangeError);
  });
});

describe("riskBreakdown (RN-19)", () => {
  it("RN-19: reproduz a referência com os pesos-alvo da v1", () => {
    const { shares, volatility } = referenceBreakdown(INSIDE);
    expect(Math.abs(shares.anchorInflation - 0.0562)).toBeLessThan(0.0005);
    expect(Math.abs(shares.brazil - 0.4246)).toBeLessThan(0.0005);
    expect(Math.abs(shares.world - 0.5192)).toBeLessThan(0.0005);
    expect(Math.abs(volatility - 0.0369)).toBeLessThan(0.0005);
    expect(Math.round(shares.anchorInflation * 100)).toBe(6);
    expect(Math.round(shares.brazil * 100)).toBe(43);
    expect(Math.round(shares.world * 100)).toBe(52);
    expect(Math.round(volatility * 1000)).toBe(37);
  });

  it.each([
    ["os pesos-alvo da v1", INSIDE],
    ["a carteira de exemplo", currentClassWeights(EXAMPLE)!],
  ])(
    "RN-19: com %s, as partes somam 1 e as contribuições somam a volatilidade",
    (_name, weights) => {
      const result = referenceBreakdown(weights);
      expect(Math.abs(sumOf(result.classShares) - 1)).toBeLessThan(1e-9);
      expect(Math.abs(sumOf(result.shares) - 1)).toBeLessThan(1e-9);
      expect(
        Math.abs(sumOf(result.contributions) - result.volatility),
      ).toBeLessThan(1e-9);
      expect(result.contributions.brazil).toBeCloseTo(
        result.shares.brazil * result.volatility,
        12,
      );
    },
  );

  it("RN-19: agrupa Âncora com Inflação, o bloco Brasil e o Mundo", () => {
    const { classShares, shares } = referenceBreakdown(
      currentClassWeights(EXAMPLE)!,
    );
    expect(shares.anchorInflation).toBeCloseTo(
      classShares.CDI + classShares.IMAB5,
      12,
    );
    expect(shares.brazil).toBeCloseTo(
      classShares.IBOV + classShares.IMAB5P + classShares.IRFM,
      12,
    );
    expect(shares.world).toBeCloseTo(classShares.GLOBAL, 12);
  });

  it("RN-19: sem oscilação na janela não há divisão", () => {
    expect(riskBreakdown(INSIDE, covarianceOf([]), methodology)).toBeNull();
  });

  it.each([
    ["peso negativo", weightsOf({ CDI: -0.1, GLOBAL: 1.1 })],
    ["peso não finito", weightsOf({ CDI: Number.NaN, GLOBAL: 1 })],
    ["peso infinito", weightsOf({ CDI: Number.POSITIVE_INFINITY })],
    ["soma menor que 1", weightsOf({ GLOBAL: 1 - 2e-9 })],
    ["soma maior que 1", weightsOf({ CDI: 0.5, GLOBAL: 0.6 })],
  ])("RN-19: %s lança RangeError", (_name, weights) => {
    expect(() => riskBreakdown(weights, covarianceOf([]), methodology)).toThrow(
      RangeError,
    );
  });

  it("RN-19: parte negativa fica negativa e as partes somam 1", () => {
    const covariance = covarianceOf([
      ["CDI", "CDI", 0.0001],
      ["GLOBAL", "GLOBAL", 0.002],
      ["CDI", "GLOBAL", -0.0003],
    ]);
    const { shares } = riskBreakdown(
      weightsOf({ CDI: 0.05, GLOBAL: 0.95 }),
      covariance,
      methodology,
    )!;
    expect(shares.anchorInflation).toBeLessThan(0);
    expect(shares.world).toBeGreaterThan(1);
    expect(Math.abs(sumOf(shares) - 1)).toBeLessThan(1e-9);
  });
});
