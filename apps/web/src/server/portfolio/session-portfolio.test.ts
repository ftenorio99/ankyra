import { describe, expect, it, vi } from "vitest";
import {
  ASSET_CLASSES,
  type AssetClass,
  type Competence,
  type MonthlyReturns,
  type SelicSeries,
  addMonths,
  loadMethodology,
  riskBreakdown,
  riskCovariance,
} from "@ankyra/core";
import methodologyJson from "../../../../../config/metodologia-v1.json";
import type { PositionDto } from "../contracts/positions";

vi.mock("../../db/client", () => ({ getDb: () => ({}) }));
vi.mock("../positions/session-positions", () => ({
  loadSessionPositions: vi.fn(),
}));

import { buildPortfolio } from "./session-portfolio";

// Hoje: 15/11/2026 → fim = 2026-10, último dia 2026-10-31.
const NOW = new Date("2026-11-15T15:00:00Z");
const build = (series: SelicSeries, now = NOW) =>
  buildPortfolio({
    positions: [],
    updatedAt: null,
    series,
    returns: [],
    now,
  });

describe("buildPortfolio: sinal dos juros (RN-04, RN-23)", () => {
  it("série vazia é indisponível, com os alvos-base", () => {
    const result = build([]);
    expect(result.signal).toBe("unavailable");
    expect(result.weights.CDI).toBeCloseTo(0.4, 12);
  });

  it("último ponto um dia antes do último dia de fim é indisponível", () => {
    expect(build([{ date: "2026-10-30", value: 14.5 }]).signal).toBe(
      "unavailable",
    );
  });

  it("último ponto no último dia de fim está disponível", () => {
    expect(build([{ date: "2026-10-31", value: 14.5 }]).signal).toBe("inside");
  });

  it("alta recente deixa o sinal fora e move o peso do Brasil para a Âncora", () => {
    const result = build([
      { date: "2026-09-01", value: 14.5 },
      { date: "2026-10-31", value: 14.75 },
    ]);
    expect(result.signal).toBe("outside");
    expect(result.weights.CDI).toBeCloseTo(0.6, 12);
    expect(result.weights.IBOV).toBe(0);
  });

  it("em janeiro, fim é dezembro do ano anterior", () => {
    const january = new Date("2027-01-10T15:00:00Z");
    expect(build([{ date: "2026-12-30", value: 14 }], january).signal).toBe(
      "unavailable",
    );
    expect(build([{ date: "2026-12-31", value: 14 }], january).signal).toBe(
      "inside",
    );
  });
});

/** Linhas das seis classes, de `2012-01` em diante, com retornos variando. */
function returnRows(count: number) {
  return Array.from({ length: count }, (_, month) =>
    ASSET_CLASSES.map((assetClass, i) => ({
      competence: addMonths("2012-01", month),
      assetClass,
      value: ((month * (i + 2)) % 7) / 100,
    })),
  ).flat();
}

const without = (competence: Competence, assetClass?: AssetClass) =>
  returnRows(6).filter(
    (row) =>
      row.competence !== competence ||
      (assetClass !== undefined && row.assetClass !== assetClass),
  );

function position(
  assetClass: AssetClass | null,
  valueCents: number,
): PositionDto {
  return {
    id: `00000000-0000-4000-8000-${String(valueCents).padStart(12, "0")}`,
    code: assetClass ?? "Cripto",
    description: "",
    assetClass,
    mapping: "manual",
    valueCents,
    quantity: null,
    averagePriceCents: null,
    quantitySource: null,
    averagePriceSource: null,
    origin: "manual",
    updatedAt: "2026-11-10T15:00:00.000Z",
  };
}

const POSITIONS = [position("IBOV", 100_000), position("CDI", 300_000)];

function risk(
  returns: ReturnType<typeof returnRows>,
  positions: PositionDto[] = POSITIONS,
  series: SelicSeries = [],
) {
  return buildPortfolio({
    positions,
    updatedAt: null,
    series,
    returns,
    now: NOW,
  }).risk;
}

describe("buildPortfolio: divisão do risco (RN-19)", () => {
  it("RN-19: com a janela completa, usa os pesos atuais", () => {
    expect(risk(returnRows(6))).toMatchObject({
      kind: "current",
      from: "2012-01",
      to: "2012-06",
    });
  });

  it("RN-19: o último mês sem uma das classes fica fora", () => {
    expect(risk(without("2012-06", "GLOBAL"))).toMatchObject({
      kind: "current",
      to: "2012-05",
    });
  });

  it("RN-19: ignora mês depois de fim", () => {
    // Em 15/04/2012, fim é 2012-03.
    const result = buildPortfolio({
      positions: POSITIONS,
      updatedAt: null,
      series: [],
      returns: returnRows(6),
      now: new Date("2012-04-15T15:00:00Z"),
    }).risk;
    expect(result).toMatchObject({ kind: "current", to: "2012-03" });
  });

  it.each([
    ["sem retornos", []],
    ["sem 2012-01", without("2012-01")],
    ["mês faltando no meio", without("2012-03")],
    ["classe faltando no meio", without("2012-03", "IRFM")],
    ["um só mês", returnRows(1)],
    [
      "carteira sem oscilação",
      returnRows(6).map((row) => ({ ...row, value: 0 })),
    ],
  ])("RN-19: %s cai na referência por falta de retornos", (_name, rows) => {
    expect(risk(rows)).toEqual({ kind: "reference", reason: "no-returns" });
  });

  it.each([
    ["lista vazia", [] as PositionDto[]],
    ["só fora da estratégia", [position(null, 100_000)]],
  ])("RN-13: %s cai na referência por falta de posições", (_name, list) => {
    const expected = { kind: "reference", reason: "no-positions" };
    expect(risk(returnRows(6), list)).toEqual(expected);
    // As duas faltas juntas: vale a das posições.
    expect(risk([], list)).toEqual(expected);
  });

  it("RN-13: a posição fora da estratégia não muda a divisão", () => {
    expect(
      risk(returnRows(6), [...POSITIONS, position(null, 900_000)]),
    ).toEqual(risk(returnRows(6)));
  });

  it.each([
    ["dentro", [{ date: "2026-10-31", value: 14.5 }], "inside"],
    [
      "fora",
      [
        { date: "2026-09-01", value: 14.5 },
        { date: "2026-10-31", value: 14.75 },
      ],
      "outside",
    ],
    ["indisponível", [], "unavailable"],
  ])(
    "RN-19: com o sinal %s, os pesos do risco são os da carteira",
    (_name, series: SelicSeries, signal) => {
      const result = buildPortfolio({
        positions: POSITIONS,
        updatedAt: null,
        series,
        returns: returnRows(6),
        now: NOW,
      });
      expect(result.signal).toBe(signal);
      const rows = returnRows(6);
      const covariance = riskCovariance(
        Object.fromEntries(
          rows.map(({ competence }) => [
            competence,
            Object.fromEntries(
              rows
                .filter((row) => row.competence === competence)
                .map((row) => [row.assetClass, row.value]),
            ),
          ]),
        ) as MonthlyReturns,
        "2026-10",
      )!;
      const methodology = loadMethodology(methodologyJson);
      expect(result.risk).toMatchObject({
        breakdown: riskBreakdown(
          { CDI: 0.75, IBOV: 0.25, IMAB5: 0, IMAB5P: 0, IRFM: 0, GLOBAL: 0 },
          covariance,
          methodology,
        ),
      });
    },
  );
});
