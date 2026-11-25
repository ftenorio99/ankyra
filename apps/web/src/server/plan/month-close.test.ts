import {
  ASSET_CLASSES,
  type AssetClass,
  type SelicSeries,
  cycleState,
} from "@ankyra/core";
import { describe, expect, it } from "vitest";
import { buildMonthClose } from "./month-close";
import { DEFAULT_PLAN_PREFERENCE_VALUES } from "./preferences";
import {
  type PlanPosition,
  type PlanSimulationInput,
  buildPlanSimulation,
} from "./simulation";

const NOW = new Date("2026-11-23T15:00:00Z");
const FRESH = new Date("2026-11-20T15:00:00Z");
// Alta em setembro: o estado do ciclo tem mudança com data e variação (RN-24).
const OUTSIDE: SelicSeries = [
  { date: "2026-08-01", value: 14 },
  { date: "2026-09-17", value: 14.25 },
  { date: "2026-10-31", value: 14.25 },
];
const INSIDE: SelicSeries = [{ date: "2026-10-31", value: 14.5 }];

function position(
  code: string,
  assetClass: AssetClass | null,
  valueCents: number,
): PlanPosition {
  return {
    code,
    assetClass,
    mapping: assetClass === null ? "pending" : "automatic",
    valueCents,
    quantity: null,
    averagePriceCents: null,
    updatedAt: FRESH,
  };
}

/** Carteira de exemplo de docs/dominio/vetores-de-teste.md (472.000). */
const EXAMPLE: PlanPosition[] = [
  position("LCI Banco X", "CDI", 12_000_000),
  position("Tesouro Selic", "CDI", 6_000_000),
  position("B5P211", "IMAB5", 9_500_000),
  position("BOVA11", "IBOV", 4_000_000),
  position("IB5M11", "IMAB5P", 2_500_000),
  position("IRFM11", "IRFM", 2_200_000),
  position("WRLD11", "GLOBAL", 11_000_000),
];

function input(
  overrides: Partial<PlanSimulationInput> = {},
): PlanSimulationInput {
  return {
    positions: EXAMPLE,
    series: INSIDE,
    preferences: DEFAULT_PLAN_PREFERENCE_VALUES,
    now: NOW,
    contributionCents: 500_000,
    ...overrides,
  };
}

describe("fechamento do mês (núcleo do servidor)", () => {
  it("RN-24: grava os campos do registro, com as ordens e o sinal da simulação", () => {
    const series = OUTSIDE;
    const result = buildMonthClose(input({ series }));
    if (!("values" in result)) throw new Error("bloqueado");
    const { values } = result;

    const simulation = buildPlanSimulation(input({ series }));
    if (simulation.blocked !== undefined) throw new Error("bloqueado");
    const expectedExecutable = Object.fromEntries(
      ASSET_CLASSES.map((c) => [
        c,
        simulation.simulation.orders.find((o) => o.assetClass === c)
          ?.executableCents ?? 0,
      ]),
    );
    const expectedComputed = Object.fromEntries(
      ASSET_CLASSES.map((c) => [
        c,
        simulation.simulation.orders.find((o) => o.assetClass === c)
          ?.computedCents ?? 0,
      ]),
    );

    expect(values.competence).toBe("2026-11");
    expect(values.methodologyVersion).toBe("v1");
    expect(values.executableOrders).toEqual(expectedExecutable);
    expect(values.computedOrders).toEqual(expectedComputed);
    expect(Object.keys(values.executableOrders).sort()).toEqual(
      [...ASSET_CLASSES].sort(),
    );

    const cycle = cycleState(series, "2026-10");
    expect(values.signal).toEqual({
      state: cycle.state,
      lastChange: cycle.lastChange,
      changePp: cycle.changePp,
    });
    expect(values.signal.lastChange).toBe("2026-09-17");
    expect(values.signal.changePp).toBe(0.25);

    // Soma das posições com classe (472.000,00); a posição sem classe fica de fora.
    expect(values.valueBeforeCents).toBe(47_200_000);
    expect(values.positions.byClass.CDI).toBe(18_000_000);
    expect(values.positions.items).toHaveLength(EXAMPLE.length);
    expect(values.contributionCents).toBe(500_000);
    expect(values.preferences).toEqual({
      minOrderCents: 10_000,
      roundLotCents: 1_000,
    });
    expect(values.concludedAt).toEqual(NOW);
  });

  it("RN-24: posições pendentes ficam em positions.items, mas fora de valueBeforeCents e byClass", () => {
    const pending = position("CDB Banco Y", null, 50_000);
    const result = buildMonthClose(input({ positions: [...EXAMPLE, pending] }));
    if (!("values" in result)) throw new Error("bloqueado");
    const { values } = result;
    expect(values.valueBeforeCents).toBe(47_200_000);
    expect(values.positions.byClass.CDI).toBe(18_000_000);
    expect(values.positions.items).toHaveLength(EXAMPLE.length + 1);
    expect(values.positions.items.at(-1)).toEqual({
      code: "CDB Banco Y",
      assetClass: null,
      mapping: "pending",
      valueCents: 50_000,
    });
  });

  it("RN-10: modo diferente da regra grava outsideCalendar verdadeiro; o da regra, falso", () => {
    const rule = buildMonthClose(input());
    if (!("values" in rule)) throw new Error("bloqueado");
    expect(rule.values.planType).toBe("contribution");
    expect(rule.values.outsideCalendar).toBe(false);

    const chosen = buildMonthClose(input({ mode: "rebalance" }));
    if (!("values" in chosen)) throw new Error("bloqueado");
    expect(chosen.values.planType).toBe("rebalance");
    expect(chosen.values.outsideCalendar).toBe(true);
  });

  it("RN-23: sem posições, devolve o bloqueio e não monta fechamento", () => {
    const result = buildMonthClose(input({ positions: [] }));
    expect(result).toEqual({ blocked: ["no-positions"] });
  });

  it("RN-15 e RN-24: quantidade e preço médio não mudam o que o fechamento grava, sem campo de imposto", () => {
    const plain = buildMonthClose(input({ mode: "rebalance" }));
    const withData = buildMonthClose(
      input({
        mode: "rebalance",
        positions: EXAMPLE.map((p) => ({
          ...p,
          quantity: 100,
          averagePriceCents: 1,
        })),
      }),
    );
    if (!("values" in plain) || !("values" in withData)) {
      throw new Error("bloqueado");
    }
    expect(withData.values).toEqual(plain.values);
    expect(JSON.stringify(withData.values)).not.toMatch(
      /tax|quantity|averagePrice/i,
    );
  });
});
