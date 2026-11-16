import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type Competence,
  type SelicSeries,
  type SignalState,
  addMonths,
  cycleState,
  loadMethodology,
  nextRebalancing,
  planType,
  windowEnd,
  windowMonth,
} from "../src";

const methodology = loadMethodology(
  JSON.parse(
    readFileSync(
      resolve(__dirname, "../../../config/metodologia-v1.json"),
      "utf-8",
    ),
  ),
);

/**
 * Os vetores T1 a T6 dão os estados, não a série. Esta série hipotética os
 * produz: o corte de 17/09/2026 deixa o bloco Brasil dentro até dezembro, e a
 * alta de 14/01/2027 o tira de janeiro a março de 2027.
 */
const T_SERIES: SelicSeries = [
  { date: "2026-08-06", value: 15 },
  { date: "2026-09-17", value: 14.75 },
  { date: "2027-01-14", value: 15 },
];

function expectStates(
  series: SelicSeries,
  fim: Competence,
  previous: SignalState,
  current: SignalState,
): void {
  expect(cycleState(series, addMonths(fim, -1)).state).toBe(previous);
  expect(cycleState(series, fim).state).toBe(current);
}

describe("RN-06: tipo do plano, vetores T1 a T6 (CA1)", () => {
  it.each([
    ["T1", "2026-10", "inside", "inside"],
    ["T2", "2026-11", "inside", "inside"],
    ["T5", "2027-02", "outside", "outside"],
  ] as const)(
    "RN-06: %s, fim %s, %s → %s, plano de aporte",
    (_id, fim, previous, current) => {
      expectStates(T_SERIES, fim, previous, current);
      expect(planType(T_SERIES, fim)).toEqual({
        type: "contribution",
        reasons: [],
      });
    },
  );

  it.each([
    ["T3", "2026-12", "inside", "inside"],
    ["T6", "2027-03", "outside", "outside"],
  ] as const)(
    "RN-06: %s, fim %s, %s → %s, integral por calendário",
    (_id, fim, previous, current) => {
      expectStates(T_SERIES, fim, previous, current);
      expect(planType(T_SERIES, fim)).toEqual({
        type: "full-rebalancing",
        reasons: ["calendar"],
      });
    },
  );

  it("RN-06: T4, fim 2027-01, dentro → fora, integral por mudança de estado", () => {
    expectStates(T_SERIES, "2027-01", "inside", "outside");
    expect(planType(T_SERIES, "2027-01")).toEqual({
      type: "full-rebalancing",
      reasons: ["state-change"],
    });
  });
});

describe("RN-06: os dois motivos e a volta para dentro (CA2)", () => {
  it("RN-06: fim trimestral com mudança de estado tem os dois motivos", () => {
    const series: SelicSeries = [
      { date: "2026-08-06", value: 15 },
      { date: "2027-03-18", value: 15.25 },
    ];
    expectStates(series, "2027-03", "inside", "outside");
    expect(planType(series, "2027-03")).toEqual({
      type: "full-rebalancing",
      reasons: ["calendar", "state-change"],
    });
  });

  it("RN-06: fora → dentro também é mudança de estado", () => {
    // A alta de janeiro deixa fora até março; em abril o bloco volta.
    expectStates(T_SERIES, "2027-04", "outside", "inside");
    expect(planType(T_SERIES, "2027-04")).toEqual({
      type: "full-rebalancing",
      reasons: ["state-change"],
    });
  });

  it("RN-06: recusa fim inválido", () => {
    expect(() => planType(T_SERIES, "2026-13")).toThrow(RangeError);
  });
});

describe("próximo rebalanceamento (CA3)", () => {
  it.each([
    ["2026-10", "2026-12"],
    ["2026-11", "2026-12"],
    ["2026-12", "2027-03"],
    ["2027-01", "2027-03"],
    ["2027-06", "2027-09"],
  ])("RN-06: depois de %s vem %s", (fim, expected) => {
    expect(nextRebalancing(fim)).toBe(expected);
  });

  it("recusa fim inválido", () => {
    expect(() => nextRebalancing("2026-00")).toThrow(RangeError);
  });
});

describe("RN-18: janela de avaliação (CA4)", () => {
  it.each([
    ["2026-10", 1],
    ["2026-11", 2],
    ["2029-10", 36],
    ["2029-11", 36],
    ["2030-05", 36],
  ])("RN-18: último mês fechado %s dá mês %i da janela", (fim, expected) => {
    expect(windowMonth(methodology, fim)).toBe(expected);
  });

  it("RN-18: recusa mês fechado anterior a 2026-10", () => {
    expect(() => windowMonth(methodology, "2026-09")).toThrow(RangeError);
    expect(() => windowMonth(methodology, "2012-01")).toThrow(RangeError);
  });

  it("RN-18: recusa mês fechado inválido", () => {
    expect(() => windowMonth(methodology, "2026-13")).toThrow(RangeError);
  });

  it("RN-18: a janela da v1 termina em 2029-10", () => {
    expect(windowEnd(methodology)).toBe("2029-10");
  });
});
