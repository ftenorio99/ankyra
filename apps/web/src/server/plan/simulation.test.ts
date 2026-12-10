import type { AssetClass, SelicSeries } from "@ankyra/core";
import { describe, expect, it } from "vitest";
import { DEFAULT_PLAN_PREFERENCE_VALUES } from "./preferences";
import {
  type PlanPosition,
  type PlanSimulationInput,
  buildPlanSimulation,
} from "./simulation";

// Hoje: 23/11/2026; `fim` = 2026-10, mês de aporte (vetor T1).
const NOW = new Date("2026-11-23T15:00:00Z");
const FRESH = new Date("2026-11-20T15:00:00Z");

const INSIDE: SelicSeries = [{ date: "2026-10-31", value: 14.5 }];
// Alta em setembro: em 2026-10 o estado ainda é "fora" (n = 1), sem mudança de estado.
const OUTSIDE: SelicSeries = [
  { date: "2026-08-01", value: 14 },
  { date: "2026-09-17", value: 14.25 },
  { date: "2026-10-31", value: 14.25 },
];

function position(
  code: string,
  assetClass: AssetClass | null,
  valueCents: number,
  updatedAt = FRESH,
): PlanPosition {
  return {
    code,
    assetClass,
    mapping: assetClass === null ? "pending" : "automatic",
    valueCents,
    quantity: null,
    averagePriceCents: null,
    updatedAt,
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

function input(overrides: Partial<PlanSimulationInput> = {}) {
  return {
    positions: EXAMPLE,
    series: INSIDE,
    preferences: DEFAULT_PLAN_PREFERENCE_VALUES,
    now: NOW,
    contributionCents: 500_000,
    ...overrides,
  } satisfies PlanSimulationInput;
}

function simulate(overrides: Partial<PlanSimulationInput> = {}) {
  const result = buildPlanSimulation(input(overrides));
  if (result.blocked !== undefined) throw new Error("bloqueado");
  return result.simulation;
}

function executable(overrides: Partial<PlanSimulationInput> = {}) {
  const orders = Object.fromEntries(
    simulate(overrides).orders.map((o) => [o.assetClass, o.executableCents]),
  );
  return orders;
}

describe("simulação do plano", () => {
  it("RN-08 e RN-09: reproduz o vetor V2 no mês de aporte, com a explicação de RN-12", () => {
    const simulation = simulate();
    expect(simulation.planType).toBe("contribution");
    expect(simulation.orders.filter((o) => o.executableCents !== 0)).toEqual([
      {
        assetClass: "CDI",
        block: "anchor",
        computedCents: 260_241,
        executableCents: 269_000,
        tax: null,
      },
      {
        assetClass: "IBOV",
        block: "brazil",
        computedCents: 185_542,
        executableCents: 186_000,
        tax: null,
      },
      {
        assetClass: "IRFM",
        block: "brazil",
        computedCents: 44_578,
        executableCents: 45_000,
        tax: null,
      },
    ]);
    expect(
      simulation.orders.find((o) => o.assetClass === "IMAB5"),
    ).toMatchObject({ computedCents: 9_639, executableCents: 0 });
    expect(simulation.explanation).toEqual({
      aboveTarget: ["IMAB5P", "GLOBAL"],
      zeroedByMinimum: ["IMAB5"],
      addedToAnchorCents: 8_759,
    });
    expect(simulation.estimatedTaxCents).toBeNull();
    expect(simulation.competence).toBe("2026-11");
  });

  it("RN-07 e RN-09: com mode rebalance, reproduz o vetor V3", () => {
    const simulation = simulate({ mode: "rebalance" });
    expect(executable({ mode: "rebalance" })).toEqual({
      CDI: 1_080_000,
      IMAB5: 40_000,
      IBOV: 770_000,
      IMAB5P: -115_000,
      IRFM: 185_000,
      GLOBAL: -1_460_000,
    });
    expect(simulation.planType).toBe("rebalance");
  });

  it("RN-06: sem mode, o tipo é o indicado pela regra, com os motivos", () => {
    // Mês de aporte (fim 2026-10).
    expect(simulate()).toMatchObject({
      planType: "contribution",
      ruleIndicatedType: "contribution",
      ruleReasons: [],
    });
    // fim 2026-12 fecha trimestre.
    const calendar = simulate({
      now: new Date("2027-01-10T15:00:00Z"),
      series: [{ date: "2026-12-31", value: 14.5 }],
      positions: EXAMPLE.map((p) => ({
        ...p,
        updatedAt: new Date("2027-01-08T12:00:00Z"),
      })),
    });
    expect(calendar).toMatchObject({
      planType: "rebalance",
      ruleReasons: ["calendar"],
    });
    // fim 2027-01: alta em janeiro troca o estado de dentro para fora.
    const change = simulate({
      now: new Date("2027-02-10T15:00:00Z"),
      series: [
        { date: "2026-12-01", value: 14.5 },
        { date: "2027-01-21", value: 14.75 },
        { date: "2027-01-31", value: 14.75 },
      ],
      positions: EXAMPLE.map((p) => ({
        ...p,
        updatedAt: new Date("2027-02-08T12:00:00Z"),
      })),
    });
    expect(change).toMatchObject({
      planType: "rebalance",
      ruleReasons: ["state-change"],
      signalState: "outside",
    });
    // fim 2026-12 com troca de estado: os dois motivos.
    const both = simulate({
      now: new Date("2027-01-10T15:00:00Z"),
      series: [
        { date: "2026-11-01", value: 14.5 },
        { date: "2026-12-10", value: 14.75 },
        { date: "2026-12-31", value: 14.75 },
      ],
      positions: EXAMPLE.map((p) => ({
        ...p,
        updatedAt: new Date("2027-01-08T12:00:00Z"),
      })),
    });
    expect(both.ruleReasons).toEqual(["calendar", "state-change"]);
  });

  it("RN-10: modo diferente do da regra calcula pelo escolhido e marca outsideCalendar", () => {
    const rebalanceInContributionMonth = simulate({ mode: "rebalance" });
    expect(rebalanceInContributionMonth.outsideCalendar).toBe(true);
    expect(
      rebalanceInContributionMonth.orders.some((o) => o.executableCents < 0),
    ).toBe(true);

    const quarter = {
      now: new Date("2027-01-10T15:00:00Z"),
      series: [{ date: "2026-12-31", value: 14.5 }] as SelicSeries,
      positions: EXAMPLE.map((p) => ({
        ...p,
        updatedAt: new Date("2027-01-08T12:00:00Z"),
      })),
    };
    const contributionInQuarter = simulate({
      ...quarter,
      mode: "contribution",
    });
    expect(contributionInQuarter).toMatchObject({
      planType: "contribution",
      ruleIndicatedType: "rebalance",
      outsideCalendar: true,
    });
    expect(simulate({ ...quarter, mode: "rebalance" }).outsideCalendar).toBe(
      false,
    );
    expect(simulate({ mode: "contribution" }).outsideCalendar).toBe(false);
  });

  it("RN-05: com o sinal fora, o bloco Brasil zera e o valor vai para o CDI", () => {
    const simulation = simulate({ series: OUTSIDE });
    expect(simulation.signalState).toBe("outside");
    const orders = Object.fromEntries(
      simulation.orders.map((o) => [o.assetClass, o.executableCents]),
    );
    expect(orders.IBOV ?? 0).toBe(0);
    expect(orders.IMAB5P ?? 0).toBe(0);
    expect(orders.IRFM ?? 0).toBe(0);
    // V5: o aporte inteiro vai para o CDI.
    expect(orders.CDI).toBe(500_000);
  });

  it("RN-14: posições sem classe ficam fora de current, e a idade das posições gera aviso", () => {
    const onlyPending = [position("CDB Banco Y", null, 5_000_000)];
    const simulation = simulate({ positions: onlyPending });
    expect(simulation.warnings).toEqual(["pending-positions"]);
    // V1: carteira vazia, aporte de R$ 5.000, pesos-alvo.
    expect(executable({ positions: onlyPending })).toEqual({
      CDI: 200_000,
      IMAB5: 100_000,
      IBOV: 50_000,
      IMAB5P: 25_000,
      IRFM: 25_000,
      GLOBAL: 100_000,
    });

    const at = (iso: string) =>
      simulate({
        positions: [position("BOVA11", "IBOV", 100_000, new Date(iso))],
      }).warnings;
    // 15/11 é 8 dias antes de 23/11; 16/11, 7 dias.
    expect(at("2026-11-15T15:00:00Z")).toEqual(["stale-positions"]);
    expect(at("2026-11-16T15:00:00Z")).toEqual([]);
  });

  it("RN-08: aporte zero no mês de aporte não gera ordens; no rebalanceamento, as ordens somam zero", () => {
    expect(
      simulate({ contributionCents: 0 }).orders.filter(
        (o) => o.executableCents !== 0,
      ),
    ).toEqual([]);
    const rebalance = simulate({ contributionCents: 0, mode: "rebalance" });
    expect(
      rebalance.orders.reduce((sum, o) => sum + o.executableCents, 0),
    ).toBe(0);
  });

  it("RN-23: bloqueia sem posições e com a Selic desatualizada, e libera cobrindo o último dia de fim", () => {
    expect(
      buildPlanSimulation(input({ positions: [], series: [] })),
    ).toMatchObject({
      blocked: ["no-positions", "stale-selic"],
      end: "2026-10",
    });
    expect(
      buildPlanSimulation(
        input({ series: [{ date: "2026-10-30", value: 14.5 }] }),
      ),
    ).toMatchObject({ blocked: ["stale-selic"] });
    expect(buildPlanSimulation(input()).blocked).toBeUndefined();
  });

  it("RN-09: recusa uma soma que o núcleo não aceita", () => {
    expect(() =>
      buildPlanSimulation(
        input({ contributionCents: Number.MAX_SAFE_INTEGER }),
      ),
    ).toThrow(RangeError);
  });
});

/** A carteira de exemplo com quantidade e preço médio em algumas posições. */
function withCostData(
  data: Record<string, [quantity: number, averagePriceCents: number]>,
): PlanPosition[] {
  return EXAMPLE.map((p) => {
    const found = data[p.code];
    return found === undefined
      ? p
      : { ...p, quantity: found[0], averagePriceCents: found[1] };
  });
}

// Ganho de 20% sobre o preço atual nas duas classes que o vetor V3 vende.
const WITH_GAIN = withCostData({
  WRLD11: [1_000, 8_800],
  IB5M11: [100, 20_000],
});

describe("imposto estimado na simulação (CA10, CA11)", () => {
  it("RN-15: cada venda traz tax, as compras trazem null e o total soma as vendas", () => {
    const simulation = simulate({ positions: WITH_GAIN, mode: "rebalance" });
    for (const order of simulation.orders) {
      if (order.executableCents >= 0) expect(order.tax).toBeNull();
    }
    const taxOf = (assetClass: AssetClass) =>
      simulation.orders.find((o) => o.assetClass === assetClass)?.tax;
    expect(taxOf("GLOBAL")).toEqual({
      estimatedCents: 43_800,
      exemptCents: 0,
      notCalculatedCents: 0,
      missingData: [],
    });
    expect(taxOf("IMAB5P")?.estimatedCents).toBe(3_450);
    expect(simulation.estimatedTaxCents).toBe(47_250);
  });

  it("RN-15: o total ignora as vendas sem estimativa", () => {
    const simulation = simulate({
      positions: withCostData({ WRLD11: [1_000, 8_800] }),
      mode: "rebalance",
    });
    expect(
      simulation.orders.find((o) => o.assetClass === "IMAB5P")?.tax,
    ).toMatchObject({
      estimatedCents: null,
      missingData: [{ code: "IB5M11", missing: ["quantity", "averagePrice"] }],
    });
    expect(simulation.estimatedTaxCents).toBe(43_800);
  });

  it("RN-15: sem nenhuma venda estimada, o total é null", () => {
    expect(simulate({ mode: "rebalance" }).estimatedTaxCents).toBeNull();
  });

  it("RN-15: no modo aporte não há venda nem imposto", () => {
    const simulation = simulate({
      positions: WITH_GAIN,
      mode: "contribution",
    });
    expect(simulation.orders.every((o) => o.tax === null)).toBe(true);
    expect(simulation.estimatedTaxCents).toBeNull();
  });

  it("RN-15: quantidade e preço médio não mudam ordens nem explicação", () => {
    for (const mode of ["rebalance", "contribution"] as const) {
      const plain = simulate({ mode });
      const withData = simulate({ positions: WITH_GAIN, mode });
      const values = (s: typeof plain) =>
        s.orders.map((o) => [o.assetClass, o.computedCents, o.executableCents]);
      expect(values(withData)).toEqual(values(plain));
      expect(withData.explanation).toEqual(plain.explanation);
    }
  });

  it("SPEC-86 CA6: ETF open_finance com quantidade da instituição e sem preço médio acusa missingData e passa a estimar após complemento", () => {
    const withInstQtyOnly = simulate({
      mode: "rebalance",
      positions: [
        {
          code: "BOVA11",
          assetClass: "IBOV",
          mapping: "automatic",
          valueCents: 100_000,
          quantity: 10,
          averagePriceCents: null,
          updatedAt: FRESH,
        },
        {
          code: "LCI",
          assetClass: "CDI",
          mapping: "automatic",
          valueCents: 100_000,
          quantity: null,
          averagePriceCents: null,
          updatedAt: FRESH,
        },
      ],
    });
    const ibovSaleMissing = withInstQtyOnly.orders.find(
      (o) => o.assetClass === "IBOV",
    );
    expect(ibovSaleMissing?.tax?.missingData).toEqual([
      { code: "BOVA11", missing: ["averagePrice"] },
    ]);

    const withManualAvgPrice = simulate({
      mode: "rebalance",
      positions: [
        {
          code: "BOVA11",
          assetClass: "IBOV",
          mapping: "automatic",
          valueCents: 100_000,
          quantity: 10,
          averagePriceCents: 8_000,
          updatedAt: FRESH,
        },
        {
          code: "LCI",
          assetClass: "CDI",
          mapping: "automatic",
          valueCents: 100_000,
          quantity: null,
          averagePriceCents: null,
          updatedAt: FRESH,
        },
      ],
    });
    const ibovSaleEstimated = withManualAvgPrice.orders.find(
      (o) => o.assetClass === "IBOV",
    );
    expect(ibovSaleEstimated?.tax?.missingData).toEqual([]);
    expect(ibovSaleEstimated?.tax?.estimatedCents).toBeGreaterThan(0);
  });
});
