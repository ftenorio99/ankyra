import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { irr, loadMethodology, simulate } from "@ankyra/core";
import { describe, expect, it } from "vitest";
import {
  loadReturns,
  loadSelicSeries,
} from "../../../../../../packages/core/test/fixtures/reference";
import { BACKTEST_RESULTS } from "./backtest-results";

const methodology = loadMethodology(
  JSON.parse(
    readFileSync(
      resolve(__dirname, "../../../../../../config/metodologia-v1.json"),
      "utf-8",
    ),
  ),
);

describe("BACKTEST_RESULTS (SPEC-54, CA12)", () => {
  it.each([
    ["since2012", 12.7],
    ["sinceMay2022", 13.5],
  ] as const)(
    "RN-16: o bruto de %s é a TIR da fixture de referência",
    (period, expected) => {
      const { start, portfolio } = BACKTEST_RESULTS[period];
      const { cashFlows } = simulate({
        returns: loadReturns(),
        selicSeries: loadSelicSeries(),
        start,
        end: "2026-10",
        initial: 100_000,
        contribution: 5_000,
        methodology,
      });
      expect(portfolio.gross).toBe(expected);
      expect(portfolio.gross).toBe(Number((100 * irr(cashFlows)).toFixed(1)));
    },
  );
});
