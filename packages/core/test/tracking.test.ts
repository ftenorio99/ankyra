import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ASSET_CLASSES,
  type AssetClass,
  type MonthlyReturns,
  type SelicSeries,
  type SimulationInput,
  type RealQuotaClose,
  base100,
  irr,
  loadMethodology,
  realQuota,
  simulate,
} from "../src";
import {
  FIXTURES_DIR,
  loadReferenceQuota,
  loadReturns,
  loadSelicSeries,
} from "./fixtures/reference";

const methodology = loadMethodology(
  JSON.parse(
    readFileSync(
      resolve(__dirname, "../../../config/metodologia-v1.json"),
      "utf-8",
    ),
  ),
);

const returns = loadReturns();
const selicSeries = loadSelicSeries();
const reference = loadReferenceQuota();

const SCENARIOS = [
  {
    start: "2012-01",
    months: 178,
    outside: 59,
    irrPercent: 12.6929,
    rounded: 12.7,
  },
  {
    start: "2022-05",
    months: 54,
    outside: 18,
    irrPercent: 13.5389,
    rounded: 13.5,
  },
] as const;

function simulateReference(start: string) {
  return simulate({
    returns,
    selicSeries,
    start,
    end: "2026-10",
    initial: 100_000,
    contribution: 5_000,
    methodology,
  });
}

describe("fixtures da referência (CA1)", () => {
  it("os três CSVs têm o SHA-256 registrado no LEIAME", () => {
    const readme = readFileSync(resolve(FIXTURES_DIR, "LEIAME.md"), "utf-8");
    for (const file of [
      "dados_v1.csv",
      "selic_meta_diaria.csv",
      "cota_referencia.csv",
    ]) {
      const listed = new RegExp(
        `([0-9a-f]{64})  ${file.replace(".", "\\.")}`,
      ).exec(readme)?.[1];
      const actual = createHash("sha256")
        .update(readFileSync(resolve(FIXTURES_DIR, file)))
        .digest("hex");
      expect(listed, file).toBeDefined();
      expect(actual, file).toBe(listed);
    }
  });
});

describe.each(SCENARIOS)(
  "simulate desde $start contra a referência",
  (scenario) => {
    const simulation = simulateReference(scenario.start);
    const expected = reference.filter((row) => row.start === scenario.start);

    it("RN-16: a cota coincide em todos os meses (1e-9)", () => {
      expect(expected).toHaveLength(scenario.months);
      expect(simulation.months).toHaveLength(scenario.months);
      simulation.months.forEach((month, index) => {
        const row = expected[index]!;
        expect(month.month).toBe(row.month);
        expect(
          Math.abs(month.quota - row.quota),
          row.month,
        ).toBeLessThanOrEqual(1e-9);
      });
    });

    it("RN-04, RN-06: os meses com o bloco Brasil fora coincidem", () => {
      simulation.months.forEach((month, index) => {
        expect(month.brazilOutside, month.month).toBe(
          expected[index]!.brazilOutside,
        );
      });
      expect(simulation.months.filter((m) => m.brazilOutside)).toHaveLength(
        scenario.outside,
      );
    });

    it("RN-16: o patrimônio coincide (1e-9 relativo)", () => {
      simulation.months.forEach((month, index) => {
        const row = expected[index]!;
        expect(
          Math.abs(month.wealth - row.wealth) / row.wealth,
          row.month,
        ).toBeLessThanOrEqual(1e-9);
      });
    });

    it("a TIR confere com a da referência", () => {
      const percent = 100 * irr(simulation.cashFlows);
      expect(Number(percent.toFixed(1))).toBe(scenario.rounded);
      expect(Math.abs(percent - scenario.irrPercent)).toBeLessThanOrEqual(1e-4);
    });
  },
);

describe("base100 e irr com contas fechadas", () => {
  it("RN-16: base100 do CDI e da LCI 92%", () => {
    const cdi = base100([0.01, 0.02]);
    const lci = base100([0.01, 0.02], 0.92);
    expect(cdi[0]).toBeCloseTo(101, 9);
    expect(cdi[1]).toBeCloseTo(103.02, 9);
    expect(lci[0]).toBeCloseTo(100.92, 9);
    expect(lci[1]).toBeCloseTo(102.776928, 9);
  });

  it("irr de [−100, 110] é (1,1)^12 − 1", () => {
    expect(irr([-100, 110])).toBeCloseTo(1.1 ** 12 - 1, 9);
  });
});

describe("rebalanceamento na simulação (RN-06)", () => {
  /** Selic sem mudança: o bloco Brasil fica dentro o tempo todo. */
  const FLAT_SELIC: SelicSeries = [{ date: "2025-01-01", value: 15 }];

  function monthReturns(
    entries: Record<string, Partial<Record<AssetClass, number>>>,
  ): MonthlyReturns {
    return Object.fromEntries(
      Object.entries(entries).map(([month, overrides]) => [
        month,
        Object.fromEntries(ASSET_CLASSES.map((c) => [c, overrides[c] ?? 0])),
      ]),
    ) as MonthlyReturns;
  }

  function run(
    start: string,
    end: string,
    entries: Record<string, Partial<Record<AssetClass, number>>>,
    series: SelicSeries = FLAT_SELIC,
  ) {
    return simulate({
      returns: monthReturns(entries),
      selicSeries: series,
      start,
      end,
      initial: 100,
      contribution: 0,
      methodology,
    }).months;
  }

  it("RN-06: mês de aporte comum não rebalanceia", () => {
    // IBOV dobra em janeiro (10 → 20 de 110); sem rebalanceamento, a queda de
    // 50% em fevereiro tira 10 e a cota volta a 1.
    const months = run("2026-01", "2026-02", {
      "2026-01": { IBOV: 1 },
      "2026-02": { IBOV: -0.5 },
    });
    expect(months[0]!.quota).toBeCloseTo(1.1, 12);
    expect(months[1]!.quota).toBeCloseTo(1, 12);
  });

  it("RN-06: fechamento de trimestre volta aos pesos efetivos", () => {
    // Em março a carteira volta a 10% de IBOV (11 de 110): a queda de 50% em
    // abril tira só 5,5.
    const months = run("2026-01", "2026-04", {
      "2026-01": { IBOV: 1 },
      "2026-02": {},
      "2026-03": {},
      "2026-04": { IBOV: -0.5 },
    });
    expect(months[3]!.quota).toBeCloseTo((1.1 * 104.5) / 110, 12);
  });

  it("RN-06: mudança de estado leva o bloco Brasil para a Âncora", () => {
    // Alta em 10/05/2026: maio fica fora e rebalanceia com o bloco Brasil em 0;
    // a queda de 50% do IBOV em junho não muda a cota.
    const hike: SelicSeries = [
      { date: "2026-01-01", value: 15 },
      { date: "2026-05-10", value: 15.25 },
    ];
    const months = run(
      "2026-04",
      "2026-06",
      { "2026-04": { IBOV: 1 }, "2026-05": {}, "2026-06": { IBOV: -0.5 } },
      hike,
    );
    expect(months.map((m) => m.brazilOutside)).toEqual([false, true, true]);
    expect(months[2]!.quota).toBeCloseTo(1.1, 12);
  });
});

describe("entradas recusadas", () => {
  const valid: SimulationInput = {
    returns,
    selicSeries,
    start: "2026-01",
    end: "2026-10",
    initial: 100_000,
    contribution: 5_000,
    methodology,
  };
  const withoutMarch = Object.fromEntries(
    Object.entries(returns).filter(([month]) => month !== "2015-03"),
  ) as MonthlyReturns;

  it.each<[string, Partial<SimulationInput>]>([
    ["início depois do fim", { start: "2026-10", end: "2026-09" }],
    ["competência inválida", { start: "2026-13" }],
    [
      "mês sem retorno",
      { returns: withoutMarch, start: "2015-01", end: "2015-06" },
    ],
    [
      "retorno não finito",
      {
        returns: {
          ...returns,
          "2026-02": { ...returns["2026-02"]!, IBOV: Number.NaN },
        },
      },
    ],
    ["patrimônio inicial zero", { initial: 0 }],
    ["patrimônio inicial não finito", { initial: Number.POSITIVE_INFINITY }],
    ["aporte negativo", { contribution: -5_000 }],
    ["aporte não finito", { contribution: Number.NaN }],
  ])("RN-16: simulate com %s lança RangeError", (_, overrides) => {
    expect(() => simulate({ ...valid, ...overrides })).toThrow(RangeError);
  });

  it.each([
    ["só negativos", [-100, -5]],
    ["só positivos", [100, 5]],
    ["um fluxo só", [-100]],
    ["fluxo não finito", [-100, Number.NaN]],
    ["taxa fora do intervalo", [-1, 1_000_000]],
  ])("irr com %s lança RangeError", (_, flows) => {
    expect(() => irr(flows)).toThrow(RangeError);
  });

  it.each([
    ["retorno não finito", [0.01, Number.NaN], 1],
    ["multiplicador negativo", [0.01], -1],
    ["multiplicador não finito", [0.01], Number.NaN],
  ])("RN-16: base100 com %s lança RangeError", (_, values, multiplier) => {
    expect(() => base100(values as number[], multiplier as number)).toThrow(
      RangeError,
    );
  });
});

/** Fechamento com `vb` e `c` em centavos. */
const close = (
  competence: string,
  valueBeforeCents: number,
  contributionCents = 0,
): RealQuotaClose => ({ competence, valueBeforeCents, contributionCents });

describe("cota real (RN-17)", () => {
  const closes = [
    close("2026-11", 10_000_000, 500_000),
    close("2026-12", 10_605_000, 500_000),
    close("2027-01", 11_200_000, 0),
  ];

  it("RN-17: retornos e cota real em base 100 conferidos contra o exemplo numérico (CA1)", () => {
    const months = realQuota({ closes, start: "2026-11", end: "2026-12" });
    expect(months.map((m) => m.month)).toEqual(["2026-11", "2026-12"]);
    expect(Math.abs(months[0]!.monthlyReturn - 0.0105)).toBeLessThan(1e-9);
    expect(
      Math.abs(months[1]!.monthlyReturn - 0.008958038661008957),
    ).toBeLessThan(1e-9);
    expect(Math.abs(months[0]!.value - 101.05)).toBeLessThan(1e-9);
    expect(Math.abs(months[1]!.value - 101.95520980669495)).toBeLessThan(1e-9);
  });

  it("RN-17: a cota real não passa de end", () => {
    expect(
      realQuota({ closes, start: "2026-11", end: "2026-11" }).map(
        (m) => m.month,
      ),
    ).toEqual(["2026-11"]);
  });

  it("RN-17: retorno do mês com o aporte no fim do mês (CA2)", () => {
    const [month] = realQuota({
      closes: [close("2026-11", 100, 50), close("2026-12", 150)],
      start: "2026-11",
      end: "2026-11",
    });
    expect(month!.monthlyReturn).toBe(0);
    expect(month!.value).toBe(100);
  });

  it("RN-17: a cota real para no primeiro mês sem fechamento (CA3)", () => {
    // Buraco em 2026-12: 2026-11 não tem F(M+1), mesmo com fechamentos depois.
    expect(
      realQuota({
        closes: [
          close("2026-11", 10_000_000, 500_000),
          close("2027-01", 11_000_000),
          close("2027-02", 11_500_000),
        ],
        start: "2026-11",
        end: "2027-01",
      }),
    ).toEqual([]);
    // Sem F(M + 1) no último mês: só os meses anteriores.
    expect(
      realQuota({
        closes: closes.slice(0, 2),
        start: "2026-11",
        end: "2026-12",
      }).map((m) => m.month),
    ).toEqual(["2026-11"]);
    // Buraco no meio, depois de um mês calculável.
    expect(
      realQuota({
        closes: [...closes.slice(0, 2), close("2027-02", 12_000_000)],
        start: "2026-11",
        end: "2027-02",
      }).map((m) => m.month),
    ).toEqual(["2026-11"]);
  });

  it("RN-17: sem fechamento em start a cota real fica vazia (CA3)", () => {
    expect(
      realQuota({ closes: closes.slice(1), start: "2026-11", end: "2026-12" }),
    ).toEqual([]);
    expect(realQuota({ closes: [], start: "2026-11", end: "2026-12" })).toEqual(
      [],
    );
  });

  it("RN-17: a cota real para com valor inicial zero (CA4)", () => {
    expect(
      realQuota({
        closes: [close("2026-11", 0, 500_000), close("2026-12", 500_000)],
        start: "2026-11",
        end: "2026-11",
      }),
    ).toEqual([]);
  });

  it("RN-17: a cota real para com fator negativo (CA4)", () => {
    expect(
      realQuota({
        closes: [
          close("2026-11", 10_000_000, 500_000),
          close("2026-12", 300_000),
        ],
        start: "2026-11",
        end: "2026-11",
      }),
    ).toEqual([]);
  });

  it("RN-17: fator zero dá cota 0 sem parar ali, e o mês seguinte para por vb = 0 (CA4)", () => {
    const months = realQuota({
      closes: [
        close("2026-11", 10_000_000, 0),
        close("2026-12", 0, 0),
        close("2027-01", 100),
      ],
      start: "2026-11",
      end: "2026-12",
    });
    expect(months).toEqual([{ month: "2026-11", monthlyReturn: -1, value: 0 }]);
  });

  it.each<[string, RealQuotaClose[]]>([
    ["centavos não inteiros", [close("2026-11", 100.5)]],
    ["valor negativo", [close("2026-11", -1)]],
    ["aporte negativo", [close("2026-11", 100, -1)]],
    ["valor não finito", [close("2026-11", Number.POSITIVE_INFINITY)]],
    ["aporte não finito", [close("2026-11", 100, Number.NaN)]],
    ["competência inválida", [close("2026-13", 100)]],
    [
      "duas entradas na mesma competência",
      [close("2026-11", 100), close("2026-11", 200)],
    ],
  ])("RN-17: realQuota com %s lança RangeError (CA5)", (_, input) => {
    expect(() =>
      realQuota({ closes: input, start: "2026-11", end: "2026-12" }),
    ).toThrow(RangeError);
  });

  it("RN-17: realQuota com início depois do fim lança RangeError (CA5)", () => {
    expect(() =>
      realQuota({ closes, start: "2026-12", end: "2026-11" }),
    ).toThrow(RangeError);
  });
});
