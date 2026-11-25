import {
  ASSET_CLASSES,
  type AssetClass,
  type Competence,
  type RealQuotaClose,
  type SelicSeries,
  loadMethodology,
  simulate,
} from "@ankyra/core";
import { describe, expect, it } from "vitest";
import methodologyJson from "../../../../../config/metodologia-v1.json";
import {
  type EvolutionRow,
  IncompleteSeriesError,
  buildEvolution,
} from "./evolution";

const methodology = loadMethodology(methodologyJson);
const SERIES: SelicSeries = [
  { date: "2026-01-01", value: 14.5 },
  { date: "2026-10-31", value: 14.5 },
];
const BASE = {
  month: "2026-10",
  theoretical: 100,
  cdi: 100,
  lci: 100,
  real: null,
};

/** Seis classes de um mês, com o CDI dado e retornos distintos nas demais. */
function month(
  competence: string,
  cdi: number,
  only?: readonly AssetClass[],
): EvolutionRow[] {
  const values: Record<AssetClass, number> = {
    CDI: cdi,
    IMAB5: 0.012,
    IBOV: -0.02,
    IMAB5P: 0.008,
    IRFM: 0.01,
    GLOBAL: 0.015,
  };
  return ASSET_CLASSES.filter((c) => !only || only.includes(c)).map((c) => ({
    competence: competence as Competence,
    assetClass: c,
    value: values[c],
  }));
}

const at = (iso: string) => new Date(`${iso}T15:00:00Z`);

describe("buildEvolution", () => {
  it("RN-16, RN-18: mês 1 da janela e só o ponto-base com retornos até 2026-10", () => {
    const view = buildEvolution({
      rows: month("2026-10", 0.01),
      selicSeries: SERIES,
      closes: [],
      now: at("2026-11-24"),
    });
    expect(view).toEqual({
      window: { month: 1, of: 36, start: "2026-11", end: "2029-10" },
      through: null,
      points: [BASE],
    });
  });

  it("RN-18: o mês da janela conta o calendário, não os meses com dados", () => {
    const view = buildEvolution({
      rows: month("2026-10", 0.01),
      selicSeries: SERIES,
      closes: [],
      now: at("2026-12-01"),
    });
    expect(view.window?.month).toBe(2);
    expect(view.through).toBeNull();
    expect(view.points).toEqual([BASE]);
  });

  const rows = [...month("2026-11", 0.01), ...month("2026-12", 0.02)];

  it("RN-16: CDI e LCI 92% em base 100 a partir de 2026-10", () => {
    const view = buildEvolution({
      rows,
      selicSeries: SERIES,
      closes: [],
      now: at("2027-01-10"),
    });
    expect(view.through).toBe("2026-12");
    expect(view.window?.month).toBe(3);
    expect(view.points.map((p) => p.month)).toEqual([
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    const [, nov, dec] = view.points;
    expect(nov!.cdi).toBeCloseTo(101, 9);
    expect(dec!.cdi).toBeCloseTo(103.02, 9);
    expect(nov!.lci).toBeCloseTo(100.92, 9);
    expect(dec!.lci).toBeCloseTo(102.776928, 9);
    expect(view.points.map((p) => p.real)).toEqual([null, null, null]);
  });

  it("RN-16: a cota teórica é 100 × a cota de simulate", () => {
    const view = buildEvolution({
      rows,
      selicSeries: SERIES,
      closes: [],
      now: at("2027-01-10"),
    });
    const returns = Object.fromEntries(
      ["2026-11", "2026-12"].map((m) => [
        m,
        Object.fromEntries(
          rows
            .filter((r) => r.competence === m)
            .map((r) => [r.assetClass, r.value]),
        ),
      ]),
    ) as never;
    const sim = simulate({
      returns,
      selicSeries: SERIES,
      start: "2026-11" as Competence,
      end: "2026-12" as Competence,
      initial: 100000,
      contribution: 5000,
      methodology,
    });
    sim.months.forEach((m, i) => {
      expect(view.points[i + 1]!.theoretical).toBeCloseTo(100 * m.quota, 9);
    });
  });

  it("RN-16: mês final com só parte das classes encerra a série sem erro", () => {
    const view = buildEvolution({
      rows: [...month("2026-11", 0.01), ...month("2026-12", 0.02, ["CDI"])],
      selicSeries: SERIES,
      closes: [],
      now: at("2027-01-10"),
    });
    expect(view.through).toBe("2026-11");
    expect(view.points).toHaveLength(2);
  });

  it("RN-16: mês faltando no meio da série lança IncompleteSeriesError", () => {
    const run = () =>
      buildEvolution({
        rows: [
          ...month("2026-11", 0.01, [
            "CDI",
            "IMAB5",
            "IMAB5P",
            "IRFM",
            "GLOBAL",
          ]),
          ...month("2026-12", 0.02),
        ],
        selicSeries: SERIES,
        closes: [],
        now: at("2027-01-10"),
      });
    expect(run).toThrow(IncompleteSeriesError);
    try {
      run();
    } catch (error) {
      expect((error as IncompleteSeriesError).competence).toBe("2026-11");
    }
  });

  it("RN-16: ignora USD e competências depois de fim", () => {
    const view = buildEvolution({
      rows: [
        ...month("2026-11", 0.01),
        {
          competence: "2026-11" as Competence,
          assetClass: "USD" as never,
          value: 9,
        },
        ...month("2026-12", 0.5),
      ],
      selicSeries: SERIES,
      closes: [],
      now: at("2026-12-10"),
    });
    expect(view.through).toBe("2026-11");
    expect(view.points).toHaveLength(2);
  });

  it("RN-18: mês 36 depois do fim da janela, e a série continua", () => {
    const all: EvolutionRow[] = [];
    for (let i = 0; i < 37; i++) {
      const total = 2026 * 12 + 10 + i; // 2026-11 em diante
      const y = Math.floor(total / 12);
      const m = (total % 12) + 1;
      all.push(...month(`${y}-${String(m).padStart(2, "0")}`, 0.01));
    }
    const view = buildEvolution({
      rows: all,
      selicSeries: SERIES,
      closes: [],
      now: at("2029-12-05"),
    });
    expect(view.window?.month).toBe(36);
    expect(view.through).toBe("2029-11");
    expect(view.points).toHaveLength(38);
  });

  it("RN-18: antes da janela, window nulo e só o ponto-base", () => {
    const view = buildEvolution({
      rows: month("2026-10", 0.01),
      selicSeries: SERIES,
      closes: [],
      now: at("2026-10-15"),
    });
    expect(view).toEqual({ window: null, through: null, points: [BASE] });
  });
});

/** Fechamento ativo com `vb` e `c` em centavos. */
const close = (
  competence: string,
  valueBeforeCents: number,
  contributionCents = 0,
): RealQuotaClose => ({ competence, valueBeforeCents, contributionCents });

const near = (actual: number | null | undefined, expected: number) => {
  expect(actual).not.toBeNull();
  expect(Math.abs((actual as number) - expected)).toBeLessThan(1e-9);
};

describe("buildEvolution com a cota real (SPEC-53)", () => {
  const rows = [...month("2026-11", 0.01), ...month("2026-12", 0.02)];
  const closes = [
    close("2026-11", 10_000_000, 500_000),
    close("2026-12", 10_605_000, 500_000),
    close("2027-01", 11_200_000),
  ];

  it("RN-16, RN-17: real em cada ponto sem mudar theoretical, cdi e lci (CA6)", () => {
    const input = { rows, selicSeries: SERIES, now: at("2027-01-10") };
    const view = buildEvolution({ ...input, closes });
    const without = buildEvolution({ ...input, closes: [] });
    expect(view.points[0]!.real).toBe(100);
    near(view.points[1]!.real, 101.05);
    near(view.points[2]!.real, 101.95520980669495);
    const others = (points: typeof view.points) =>
      points.map((p) => [p.month, p.theoretical, p.cdi, p.lci]);
    expect(others(view.points)).toEqual(others(without.points));
    expect(view.window).toEqual(without.window);
    expect(view.through).toBe(without.through);
  });

  it("RN-16, RN-17: ponto-base 100 só com o fechamento de 2026-11 e vb > 0 (CA7)", () => {
    const input = { rows, selicSeries: SERIES, now: at("2027-01-10") };
    expect(
      buildEvolution({ ...input, closes: [] }).points.map((p) => p.real),
    ).toEqual([null, null, null]);
    expect(
      buildEvolution({
        ...input,
        closes: [close("2026-11", 10_000_000, 500_000)],
      }).points.map((p) => p.real),
    ).toEqual([100, null, null]);
    expect(
      buildEvolution({
        ...input,
        closes: [close("2026-11", 0, 500_000), close("2026-12", 500_000)],
      }).points.map((p) => p.real),
    ).toEqual([null, null, null]);
    expect(
      buildEvolution({
        ...input,
        closes: [close("2026-12", 10_605_000), close("2027-01", 11_200_000)],
      }).points.map((p) => p.real),
    ).toEqual([null, null, null]);
  });

  it("RN-16, RN-17: no cenário de hoje, só o ponto-base, com real 100 ou null (CA7)", () => {
    const input = {
      rows: month("2026-10", 0.01),
      selicSeries: SERIES,
      now: at("2026-11-24"),
    };
    const withClose = buildEvolution({
      ...input,
      closes: [close("2026-11", 10_000_000, 500_000)],
    });
    expect(withClose.through).toBeNull();
    expect(withClose.points).toEqual([{ ...BASE, real: 100 }]);
    expect(buildEvolution({ ...input, closes: [] }).points).toEqual([BASE]);
  });

  it("RN-17: real não cria pontos além de through e ignora fechamentos anteriores a 2026-11 (CA8)", () => {
    const input = {
      rows: [...month("2026-11", 0.01), ...month("2026-12", 0.02, ["CDI"])],
      selicSeries: SERIES,
      now: at("2027-03-10"),
    };
    const later = [...closes, close("2027-02", 11_500_000)];
    const view = buildEvolution({ ...input, closes: later });
    expect(view.through).toBe("2026-11");
    expect(view.points).toHaveLength(2);
    expect(view.points[0]!.real).toBe(100);
    near(view.points[1]!.real, 101.05);
    const withOlder = buildEvolution({
      ...input,
      closes: [close("2026-09", 1, 1), close("2026-10", 0, 0), ...later],
    });
    expect(withOlder).toEqual(view);
  });

  it("RN-17: buraco no meio da série dá null dali em diante, sem erro (CA9)", () => {
    const view = buildEvolution({
      rows: [
        ...month("2026-11", 0.01),
        ...month("2026-12", 0.02),
        ...month("2027-01", 0.01),
      ],
      selicSeries: SERIES,
      closes: [
        close("2026-11", 10_000_000, 500_000),
        close("2027-01", 11_200_000, 500_000),
        close("2027-02", 11_800_000),
      ],
      now: at("2027-02-10"),
    });
    expect(view.through).toBe("2027-01");
    expect(view.points.map((p) => p.real)).toEqual([100, null, null, null]);
  });
});
