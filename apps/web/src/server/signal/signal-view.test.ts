import {
  type CopomCalendar,
  type SelicSeries,
  getBlocks,
  loadMethodology,
  loadCopomCalendar,
} from "@ankyra/core";
import { describe, expect, it } from "vitest";
import methodologyJson from "../../../../../config/metodologia-v1.json";
import type { PlanPosition } from "../plan/simulation";
import { copomCalendar } from "../today/copom-calendar";
import { buildSignalView, type SignalViewInput } from "./signal-view";

const NOW = new Date("2026-11-23T15:00:00Z");
const FRESH = new Date("2026-11-20T15:00:00Z");
const methodology = loadMethodology(methodologyJson);

// S6 (vetor da SPEC-49): corte de 0,25 pp em 17/09/2026, série em dia em outubro.
const S6: SelicSeries = [
  { date: "2026-06-01", value: 14.75 },
  { date: "2026-09-17", value: 14.5 },
  { date: "2026-10-31", value: 14.5 },
];

function position(
  code: string,
  assetClass: PlanPosition["assetClass"],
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

const EXAMPLE: PlanPosition[] = [
  position("LCI Banco X", "CDI", 12_000_000),
  position("Tesouro Selic", "CDI", 6_000_000),
  position("B5P211", "IMAB5", 9_500_000),
  position("BOVA11", "IBOV", 4_000_000),
  position("IB5M11", "IMAB5P", 2_500_000),
  position("IRFM11", "IRFM", 2_200_000),
  position("WRLD11", "GLOBAL", 11_000_000),
];

function view(overrides: Partial<SignalViewInput> = {}) {
  return buildSignalView({
    positions: EXAMPLE,
    series: S6,
    calendar: copomCalendar,
    focusSurvey: [],
    indicators: { usdBrl: null, ipca12m: null },
    now: NOW,
    ...overrides,
  });
}

describe("buildSignalView: estado e conclusão (RN-04)", () => {
  it("RN-04: com o corte de S6, o estado é dentro e a série anterior também", () => {
    const result = view();
    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.state.state).toBe("inside");
    expect(result.previousState).toBe("inside");
    expect(result.state.lastChange).toBe("2026-09-17");
    expect(result.state.changePp).toBe(-0.25);
  });

  it("RN-04: alta em 10/09/2026 com fim em outubro deixa o estado fora", () => {
    const series: SelicSeries = [
      { date: "2026-06-01", value: 14.5 },
      { date: "2026-09-10", value: 14.75 },
      { date: "2026-10-31", value: 14.75 },
    ];
    const result = view({ series });
    expect(result.status === "ready" && result.state.state).toBe("outside");
  });
});

describe("buildSignalView: série desatualizada (RN-23)", () => {
  it("RN-23: último ponto antes do último dia de fim deixa a vista desatualizada", () => {
    const result = view({
      series: [{ date: "2026-10-30", value: 14.5 }],
    });
    expect(result.status).toBe("stale");
  });

  it("RN-23: série vazia é desatualizada", () => {
    expect(view({ series: [] }).status).toBe("stale");
  });

  it("RN-23: último ponto no último dia de fim deixa a vista em dia", () => {
    expect(view({ series: [{ date: "2026-10-31", value: 14.5 }] }).status).toBe(
      "ready",
    );
  });

  it("RN-23: a vista desatualizada mantém as decisões recentes e a próxima reunião", () => {
    const result = view({ series: [] });
    expect(result.recent).toHaveLength(3);
    expect(result.next).toEqual({
      start: "2026-12-08",
      end: "2026-12-09",
    });
  });
});

describe("buildSignalView: aviso de RN-21", () => {
  it("RN-21: alta depois do último dia de fim traz o aviso; o estado continua o de fim", () => {
    const series: SelicSeries = [
      { date: "2026-10-31", value: 14.5 },
      { date: "2026-11-05", value: 14.75 },
    ];
    const result = view({ series });
    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.changeAfterClose).toEqual({
      date: "2026-11-05",
      changePp: 0.25,
    });
    expect(result.state.state).toBe("inside");
  });

  it("RN-21: mudança no último dia de fim já entrou no fechamento e não gera aviso", () => {
    const series: SelicSeries = [
      { date: "2026-10-01", value: 14.5 },
      { date: "2026-10-31", value: 14.75 },
    ];
    const result = view({ series });
    expect(result.status === "ready" && result.changeAfterClose).toBeNull();
  });
});

describe("buildSignalView: calendário (RN-06)", () => {
  it("RN-06: as três últimas reuniões passadas e a próxima com o calendário real", () => {
    const result = view();
    expect(result.recent.map((item) => item.meeting.end)).toEqual([
      "2026-08-05",
      "2026-09-16",
      "2026-11-04",
    ]);
    expect(result.next).toEqual({ start: "2026-12-08", end: "2026-12-09" });
    expect(result.nextInProgress).toBe(false);
  });

  it("RN-06: no último dia da reunião, ela está em andamento e não é passada", () => {
    const result = view({ now: new Date("2026-12-09T15:00:00Z") });
    expect(result.recent.map((item) => item.meeting.end)).not.toContain(
      "2026-12-09",
    );
    expect(result.nextInProgress).toBe(true);
  });

  it("RN-06: depois da última reunião cadastrada, sem próxima e sem simulação", () => {
    const series: SelicSeries = [{ date: "2027-11-30", value: 14.5 }];
    const result = view({
      series,
      now: new Date("2027-12-09T15:00:00Z"),
    });
    expect(result.next).toBeNull();
    expect(result.status === "ready" && result.simulation).toBeNull();
  });

  it("RN-06: com uma reunião passada só, a lista traz uma linha", () => {
    const calendar: CopomCalendar = loadCopomCalendar({
      meetings: [
        { start: "2026-09-15", end: "2026-09-16" },
        { start: "2026-12-08", end: "2026-12-09" },
      ],
    });
    expect(view({ calendar }).recent.map((item) => item.meeting.end)).toEqual([
      "2026-09-16",
    ]);
  });

  it("RN-06: sem reunião passada, a lista fica vazia", () => {
    const calendar: CopomCalendar = loadCopomCalendar({
      meetings: [{ start: "2026-12-08", end: "2026-12-09" }],
    });
    expect(view({ calendar }).recent).toEqual([]);
  });

  it("RN-06: a decisão de cada reunião vem da série", () => {
    const series: SelicSeries = [
      { date: "2026-08-01", value: 14.5 },
      { date: "2026-08-06", value: 14.75 },
      { date: "2026-09-17", value: 14.75 },
      { date: "2026-10-31", value: 14.75 },
    ];
    const result = view({ series });
    // A reunião de novembro não tem dado depois do seu fim: pending (RN-04).
    expect(result.recent.map((item) => item.decision.kind)).toEqual([
      "rise",
      "hold",
      "pending",
    ]);
  });
});

describe("buildSignalView: simulação do Copom (RN-22)", () => {
  it("RN-22: com S6 e a reunião de 8 e 9/12, a alta cai em 10/12 e o bloco fica fora de dezembro a fevereiro", () => {
    const result = view();
    expect(result.status === "ready" && result.simulation).toMatchObject({
      date: "2026-12-10",
      changePp: 0.25,
      outsideFrom: "2026-12",
      outsideTo: "2027-02",
      returnsIn: "2027-03",
    });
  });

  it("RN-22: reunião que termina no último dia do mês leva a alta ao mês seguinte", () => {
    const calendar: CopomCalendar = loadCopomCalendar({
      meetings: [{ start: "2027-03-30", end: "2027-03-31" }],
    });
    const series: SelicSeries = [{ date: "2027-02-28", value: 14.5 }];
    const result = view({
      series,
      calendar,
      now: new Date("2027-03-01T15:00:00Z"),
    });
    expect(result.status === "ready" && result.simulation).toMatchObject({
      date: "2027-04-01",
      outsideFrom: "2027-04",
    });
  });

  it("RN-22: a série original não muda e nada é gravado", () => {
    const series = S6.map((point) => ({ ...point }));
    view({ series });
    expect(series).toEqual(S6);
  });
});

describe("buildSignalView: valor para a Âncora (RN-22)", () => {
  it("RN-22: o valor é a soma das posições do bloco Brasil", () => {
    const brazilClasses = getBlocks(methodology).brazil;
    const expected = EXAMPLE.filter(
      (item) =>
        item.assetClass !== null && brazilClasses.includes(item.assetClass),
    ).reduce((sum, item) => sum + item.valueCents, 0);
    const result = view();
    expect(
      result.status === "ready" && result.simulation?.amountToAnchorCents,
    ).toBe(expected);
    expect(expected).toBeGreaterThan(0);
  });

  it("RN-22: sem valor no bloco Brasil, o valor é 0", () => {
    const result = view({
      positions: [position("Tesouro Selic", "CDI", 6_000_000)],
    });
    expect(
      result.status === "ready" && result.simulation?.amountToAnchorCents,
    ).toBe(0);
  });

  it("RN-22: sem posições, a simulação existe mas sem valor", () => {
    const result = view({ positions: [] });
    expect(
      result.status === "ready" && result.simulation?.amountToAnchorCents,
    ).toBeNull();
  });
});

describe("buildSignalView: Focus (SPEC-55)", () => {
  const focusSurvey = [
    { surveyDate: "2026-11-20", meeting: "R8/2026", median: "15.0000" },
  ];

  it("CA5: a vista desatualizada também traz a expectativa", () => {
    const result = view({ series: [], focusSurvey });
    expect(result.status).toBe("stale");
    expect(result.focus?.next.median).toBe("15.0000");
  });

  it("RN-20 (CA6): uma mediana de alta não muda o estado nem a simulação", () => {
    const result = view({ focusSurvey });
    expect({ ...result, focus: null }).toEqual(view());
  });
});
