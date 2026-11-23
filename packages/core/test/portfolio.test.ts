import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type Position,
  REFERENCE_RISK_V1,
  effectiveWeights,
  loadMethodology,
  riskConcentration,
  summarizePortfolio,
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
