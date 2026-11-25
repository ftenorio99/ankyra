import type { SelicSeries } from "@ankyra/core";
import { describe, expect, it } from "vitest";
import { DEFAULT_PLAN_PREFERENCE_VALUES } from "../plan/preferences";
import { type PlanPosition, buildPlanSimulation } from "../plan/simulation";
import { copomCalendar } from "./copom-calendar";
import { buildToday } from "./today";

// Hoje: 23/11/2026; `fim` = 2026-10, `alvo` = 2026-11.
const NOW = new Date("2026-11-23T15:00:00Z");
const FRESH = new Date("2026-11-20T15:00:00Z");

// Sem mudança desde antes de `fim`: o plano é de aporte.
const INSIDE: SelicSeries = [
  { date: "2026-01-01", value: 14.5 },
  { date: "2026-10-31", value: 14.5 },
];
// Alta em 2026-10-15: `fim` fica fora e `fim − 1` ainda estava dentro.
const TURNS_OUTSIDE: SelicSeries = [
  { date: "2026-01-01", value: 14.5 },
  { date: "2026-10-15", value: 14.75 },
  { date: "2026-10-31", value: 14.75 },
];
// Corte em 2026-10-15, depois de uma alta em agosto: `fim` volta a dentro.
const TURNS_INSIDE: SelicSeries = [
  { date: "2026-01-01", value: 14.5 },
  { date: "2026-08-01", value: 14.75 },
  { date: "2026-10-15", value: 14.5 },
  { date: "2026-10-31", value: 14.5 },
];

/** Carteira de exemplo de docs/dominio/vetores-de-teste.md (R$ 472.000). */
function position(
  code: string,
  assetClass: PlanPosition["assetClass"],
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

const EXAMPLE: PlanPosition[] = [
  position("LCI Banco X", "CDI", 12_000_000),
  position("Tesouro Selic", "CDI", 6_000_000),
  position("B5P211", "IMAB5", 9_500_000),
  position("BOVA11", "IBOV", 4_000_000),
  position("IB5M11", "IMAB5P", 2_500_000),
  position("IRFM11", "IRFM", 2_200_000),
  position("WRLD11", "GLOBAL", 11_000_000),
];

function today(overrides: Partial<Parameters<typeof buildToday>[0]> = {}) {
  return buildToday({
    positions: EXAMPLE,
    series: INSIDE,
    preferences: DEFAULT_PLAN_PREFERENCE_VALUES,
    now: NOW,
    hasActiveClose: false,
    calendar: copomCalendar,
    ...overrides,
  });
}

describe("buildToday: frase do mês (RN-25)", () => {
  it("RN-25: sem bloqueio nem fechamento, com aporte padrão de R$ 5.000 e sinal sem mudança, a frase é de aporte", () => {
    const view = today();
    expect(view.completion).toEqual({
      key: "contribution",
      params: { contributionCents: 500_000 },
    });
    expect(view.blockers).toEqual([]);
  });

  it("RN-25: a mudança de sinal que vale no último dia de fim vence o aporte e vira 'levar o Brasil para a Âncora'", () => {
    expect(today({ series: TURNS_OUTSIDE }).completion).toEqual({
      key: "brazil-out",
      params: {},
    });
  });

  it("RN-25: a mudança de sinal para dentro vira 'recompor o bloco Brasil'", () => {
    expect(today({ series: TURNS_INSIDE }).completion).toEqual({
      key: "brazil-in",
      params: {},
    });
  });

  it("RN-25: no fechamento de trimestre, a frase é de rebalanceamento com o número de ordens executáveis", () => {
    const now = new Date("2027-01-05T15:00:00Z");
    const series: SelicSeries = [
      { date: "2026-01-01", value: 14.5 },
      { date: "2026-12-31", value: 14.5 },
    ];
    const view = today({ now, series });
    expect(view.end).toBe("2026-12");
    const simulated = buildPlanSimulation({
      positions: EXAMPLE,
      series,
      preferences: DEFAULT_PLAN_PREFERENCE_VALUES,
      now,
      contributionCents:
        DEFAULT_PLAN_PREFERENCE_VALUES.defaultContributionCents,
    });
    if (simulated.blocked !== undefined) throw new Error("bloqueado");
    const expected = simulated.simulation.orders.filter(
      (order) => order.executableCents !== 0,
    ).length;
    expect(view.completion).toEqual({
      key: "rebalance",
      params: { orderCount: expected },
    });
  });

  it("RN-25: fim que fecha trimestre com mudança de sinal vence o rebalanceamento de calendário", () => {
    const series: SelicSeries = [
      { date: "2026-01-01", value: 14.5 },
      { date: "2026-12-10", value: 14.75 },
      { date: "2026-12-31", value: 14.75 },
    ];
    expect(
      today({ now: new Date("2027-01-05T15:00:00Z"), series }).completion,
    ).toEqual({ key: "brazil-out", params: {} });
  });

  it("RN-23: fechamento ativo para alvo dá 'mês concluído', mesmo sem posições ou com a Selic desatualizada", () => {
    expect(today({ hasActiveClose: true }).completion).toEqual({
      key: "month-closed",
      params: {},
    });
    expect(
      today({ hasActiveClose: true, positions: [], series: [] }).completion,
    ).toEqual({ key: "month-closed", params: {} });
    expect(
      today({
        hasActiveClose: true,
        series: [{ date: "2026-10-27", value: 14.5 }],
      }).completion,
    ).toEqual({ key: "month-closed", params: {} });
  });

  it("RN-23: sem posições, o bloqueio é no-positions, mesmo com a Selic desatualizada", () => {
    expect(today({ positions: [], series: [] }).completion).toEqual({
      key: "blocked",
      params: { blocker: "no-positions" },
    });
    expect(today({ positions: [] }).blockers).toEqual(["no-positions"]);
  });

  it("RN-23: série terminando antes do último dia de fim bloqueia por Selic desatualizada; no último dia não bloqueia", () => {
    const stale = today({ series: [{ date: "2026-10-27", value: 14.5 }] });
    expect(stale.completion).toEqual({
      key: "blocked",
      params: { blocker: "stale-selic" },
    });
    expect(stale.selicLastDate).toBe("2026-10-27");
    expect(stale.signal.state).toBe("unavailable");

    const limit = today({ series: [{ date: "2026-10-31", value: 14.5 }] });
    expect(limit.blockers).toEqual([]);
    expect(limit.signal.state).toBe("inside");
  });

  it("RN-23: série vazia bloqueia por Selic e não tem último dado", () => {
    const view = today({ series: [] });
    expect(view.blockers).toEqual(["stale-selic"]);
    expect(view.selicLastDate).toBeNull();
  });
});

describe("buildToday: avisos e patrimônio (RN-14, RN-13, RN-18)", () => {
  it("RN-14: posições atualizadas há mais de 7 dias e posições sem classe geram avisos", () => {
    const view = today({
      positions: [
        position("Antiga", "CDI", 1_000_000, new Date("2026-11-01T15:00:00Z")),
        position("Sem classe", null, 500_000, new Date("2026-11-01T15:00:00Z")),
      ],
    });
    // RN-14: o aviso vale quando a atualização mais recente tem mais de 7 dias.
    expect(view.warnings).toEqual(["stale-positions", "pending-positions"]);
  });

  it("RN-13: o total soma só as posições com classe", () => {
    const view = today({
      positions: [
        position("Com classe", "CDI", 1_000_000),
        position("Sem classe", null, 500_000),
      ],
    });
    expect(view.totalCents).toBe(1_000_000);
  });

  it("RN-18: a legenda mostra o mês da janela; o primeiro mês é o de novembro de 2026", () => {
    expect(today().window).toEqual({ month: 1, of: 36 });
    expect(today({ now: new Date("2026-12-01T15:00:00Z") }).window).toEqual({
      month: 2,
      of: 36,
    });
    expect(today({ now: new Date("2029-12-10T15:00:00Z") }).window).toEqual({
      month: 36,
      of: 36,
    });
  });

  it("RN-18: antes do início da janela, a legenda some sem erro", () => {
    expect(today({ now: new Date("2026-09-15T15:00:00Z") }).window).toBeNull();
  });
});

describe("buildToday: blocos (RN-02, RN-05)", () => {
  it("RN-02 e RN-05: quatro blocos na ordem da tela, com o peso atual e o alvo do sinal de fim", () => {
    const view = today();
    expect(view.blocks?.map((block) => block.id)).toEqual([
      "anchor",
      "inflation",
      "brazil",
      "world",
    ]);
    const anchor = view.blocks?.[0];
    expect(anchor?.currentWeight).toBeCloseTo(18_000_000 / 47_200_000, 10);
    expect(anchor?.targetWeight).toBeCloseTo(0.4, 10);
  });

  it("RN-05: com o sinal fora, o bloco Brasil tem alvo 0", () => {
    const brazil = today({ series: TURNS_OUTSIDE }).blocks?.find(
      (block) => block.id === "brazil",
    );
    expect(brazil?.targetWeight).toBe(0);
  });

  it("RN-05: com o sinal indisponível, os alvos são os da metodologia", () => {
    const view = today({ series: [{ date: "2026-10-27", value: 14.5 }] });
    expect(view.signal.state).toBe("unavailable");
    expect(view.blocks?.[0]?.targetWeight).toBeCloseTo(0.4, 10);
  });

  it("RN-02: sem valor com classe, não há blocos", () => {
    expect(today({ positions: [] }).blocks).toBeNull();
    expect(
      today({ positions: [position("Sem classe", null, 500_000)] }).blocks,
    ).toBeNull();
  });
});

describe("buildToday: sinal e datas (RN-04, RN-06)", () => {
  it("RN-04: o sinal traz a última mudança, a variação e os meses desde ela", () => {
    expect(today({ series: TURNS_OUTSIDE }).signal).toEqual({
      state: "outside",
      lastChange: "2026-10-15",
      changePp: 0.25,
      monthsSince: 0,
    });
  });

  it("RN-06: próximo Copom com reunião em andamento no último dia da reunião", () => {
    const view = today({ now: new Date("2026-12-08T15:00:00Z") });
    expect(view.nextCopom).toEqual({
      start: "2026-12-08",
      end: "2026-12-09",
      inProgress: true,
    });
    expect(today().nextCopom).toEqual({
      start: "2026-12-08",
      end: "2026-12-09",
      inProgress: false,
    });
  });

  it("RN-06: depois da última reunião cadastrada, o próximo Copom é null", () => {
    expect(
      today({ now: new Date("2027-12-09T15:00:00Z") }).nextCopom,
    ).toBeNull();
  });

  it("RN-06: próximo rebalanceamento é o próximo fechamento de trimestre depois de fim", () => {
    expect(today().nextRebalancing).toBe("2026-12");
    expect(
      today({ now: new Date("2026-12-15T15:00:00Z") }).nextRebalancing,
    ).toBe("2026-12");
    expect(
      today({ now: new Date("2027-01-05T15:00:00Z") }).nextRebalancing,
    ).toBe("2027-03");
  });

  it("RN-06: o próximo rebalanceamento não depende da série da Selic", () => {
    expect(today({ series: [] }).nextRebalancing).toBe("2026-12");
  });
});
