import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ASSET_CLASSES,
  type AssetClass,
  type Cents,
  type PlanKind,
  type SignalState,
  computePlan,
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

const sum = (values: Record<AssetClass, Cents>): Cents =>
  ASSET_CLASSES.reduce((total, c) => total + values[c], 0);

/** Até R$ 10 milhões por classe e R$ 1 milhão de aporte, em centavos. */
const scenario = fc.record({
  current: fc.record(
    Object.fromEntries(
      ASSET_CLASSES.map((c) => [c, fc.integer({ min: 0, max: 1_000_000_000 })]),
    ) as Record<AssetClass, fc.Arbitrary<number>>,
  ),
  contribution: fc.integer({ min: 0, max: 100_000_000 }),
  kind: fc.constantFrom<PlanKind>("contribution", "rebalance"),
  state: fc.constantFrom<SignalState>("inside", "outside"),
  preferences: fc.record({
    minimumOrder: fc.integer({ min: 0, max: 50_000 }),
    roundLot: fc.integer({ min: 1, max: 10_000 }),
  }),
});

type Scenario = {
  current: Record<AssetClass, Cents>;
  contribution: Cents;
  kind: PlanKind;
  state: SignalState;
  preferences: { minimumOrder: Cents; roundLot: Cents };
};

function run(input: Scenario) {
  return computePlan({
    current: input.current,
    contribution: input.contribution,
    weights: effectiveWeights(methodology, input.state),
    kind: input.kind,
    preferences: input.preferences,
  });
}

describe("propriedades do plano (RN-07, RN-08, RN-09)", () => {
  it("RN-07, RN-08, RN-09: a soma das calculadas e das executáveis é o aporte", () => {
    fc.assert(
      fc.property(scenario, (input) => {
        const result = run(input);
        expect(sum(result.computed)).toBe(input.contribution);
        expect(sum(result.executable)).toBe(input.contribution);
      }),
    );
  });

  it("RN-08, RN-09: no mês de aporte nenhuma ordem é negativa", () => {
    fc.assert(
      fc.property(scenario, (input) => {
        const result = run({ ...input, kind: "contribution" });
        for (const c of ASSET_CLASSES) {
          expect(result.computed[c]).toBeGreaterThanOrEqual(0);
          expect(result.executable[c]).toBeGreaterThanOrEqual(0);
        }
      }),
    );
  });

  it("RN-07: no rebalanceamento integral, atual + calculada = meta", () => {
    fc.assert(
      fc.property(scenario, (input) => {
        const result = run({ ...input, kind: "rebalance" });
        for (const c of ASSET_CLASSES) {
          expect(input.current[c] + result.computed[c]).toBe(result.target[c]);
        }
      }),
    );
  });

  it("RN-05, RN-07, RN-08: com o sinal fora, o bloco Brasil não recebe compra", () => {
    fc.assert(
      fc.property(scenario, (input) => {
        const result = run({ ...input, state: "outside" });
        for (const c of methodology.brazilBlock) {
          expect(result.computed[c]).toBeLessThanOrEqual(0);
          expect(result.executable[c]).toBeLessThanOrEqual(0);
        }
      }),
    );
  });

  it("RN-09: executáveis fora do CDI são múltiplos e, no aporte, 0 ou acima da mínima", () => {
    fc.assert(
      fc.property(scenario, (input) => {
        const result = run(input);
        const { minimumOrder, roundLot } = input.preferences;
        for (const c of ASSET_CLASSES) {
          if (c === "CDI") continue;
          const order = result.executable[c];
          expect(Math.abs(order) % roundLot).toBe(0);
          if (input.kind === "contribution" && order !== 0) {
            expect(order).toBeGreaterThanOrEqual(minimumOrder);
          }
        }
      }),
    );
  });
});
