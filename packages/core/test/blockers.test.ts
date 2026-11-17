import { describe, expect, it } from "vitest";
import {
  type AssetClass,
  type Cents,
  type MonthCompletionInput,
  type PlanBlockersInput,
  type Position,
  type SelicSeries,
  monthCompletion,
  planBlockers,
} from "../src";

function position(overrides: Partial<Position> = {}): Position {
  return {
    code: "BOVA11",
    assetClass: "IBOV",
    mapping: "automatic",
    valueCents: 100_000,
    updatedAt: "2026-11-10",
    ...overrides,
  };
}

/** Série diária até o último dia de outubro de 2026. */
const SELIC_TO_OCTOBER: SelicSeries = [
  { date: "2026-10-30", value: 14.75 },
  { date: "2026-10-31", value: 14.75 },
];

function blockers(overrides: Partial<PlanBlockersInput> = {}) {
  return planBlockers({
    positions: [position()],
    selicSeries: SELIC_TO_OCTOBER,
    end: "2026-10",
    existingClose: false,
    today: "2026-11-12",
    ...overrides,
  });
}

describe("planBlockers (RN-23)", () => {
  it("RN-23: sem bloqueio nem aviso quando está tudo em dia", () => {
    expect(blockers()).toEqual({ blockers: [], warnings: [] });
  });

  it("RN-23: série que termina antes do fim do mês bloqueia por juros desatualizados", () => {
    expect(
      blockers({ selicSeries: [{ date: "2026-10-30", value: 14.75 }] })
        .blockers,
    ).toEqual(["stale-selic"]);
  });

  it("RN-23: série que chega ao último dia do mês não bloqueia", () => {
    expect(blockers().blockers).toEqual([]);
  });

  it("RN-23: série vazia bloqueia por juros desatualizados", () => {
    expect(blockers({ selicSeries: [] }).blockers).toEqual(["stale-selic"]);
  });

  it("RN-23: lista de posições vazia bloqueia; posições só fora da estratégia não", () => {
    expect(blockers({ positions: [] }).blockers).toEqual(["no-positions"]);
    expect(
      blockers({
        positions: [
          position({ code: "HGLG11", assetClass: null, mapping: "manual" }),
        ],
      }).blockers,
    ).toEqual([]);
  });

  it("RN-23: mês já concluído bloqueia", () => {
    expect(blockers({ existingClose: true }).blockers).toEqual([
      "month-closed",
    ]);
  });

  it("RN-23: os três bloqueios saem na ordem da tabela", () => {
    expect(
      blockers({ positions: [], selicSeries: [], existingClose: true })
        .blockers,
    ).toEqual(["no-positions", "stale-selic", "month-closed"]);
  });
});

describe("planBlockers: avisos (RN-14, RN-23)", () => {
  it("RN-14: atualização mais recente há 8 dias avisa, sem bloquear", () => {
    const result = blockers({
      positions: [position({ updatedAt: "2026-11-04" })],
    });
    expect(result.warnings).toEqual(["stale-positions"]);
    expect(result.blockers).toEqual([]);
  });

  it("RN-14: exatamente 7 dias não avisa", () => {
    expect(
      blockers({ positions: [position({ updatedAt: "2026-11-05" })] }).warnings,
    ).toEqual([]);
  });

  it("RN-14: vale a atualização mais recente, não a mais antiga", () => {
    expect(
      blockers({
        positions: [
          position({ updatedAt: "2026-09-01" }),
          position({
            code: "WRLD11",
            assetClass: "GLOBAL",
            updatedAt: "2026-11-11",
          }),
        ],
      }).warnings,
    ).toEqual([]);
  });

  it("RN-14: conta os dias através do fim de fevereiro de ano bissexto", () => {
    const series: SelicSeries = [{ date: "2028-02-29", value: 14 }];
    const at = (updatedAt: string) =>
      blockers({
        positions: [position({ updatedAt })],
        selicSeries: series,
        end: "2028-02",
        today: "2028-03-01",
      }).warnings;
    expect(at("2028-02-22")).toEqual(["stale-positions"]);
    expect(at("2028-02-23")).toEqual([]);
  });

  it("RN-14: atualização depois de hoje não avisa", () => {
    expect(
      blockers({ positions: [position({ updatedAt: "2026-11-20" })] }).warnings,
    ).toEqual([]);
  });

  it("RN-23: posição pendente avisa, sem bloquear", () => {
    const result = blockers({
      positions: [
        position(),
        position({ code: "CDB Banco Y", assetClass: null, mapping: "pending" }),
      ],
    });
    expect(result.warnings).toEqual(["pending-positions"]);
    expect(result.blockers).toEqual([]);
  });
});

const NO_ORDERS: Record<AssetClass, Cents> = {
  CDI: 0,
  IMAB5: 0,
  IBOV: 0,
  IMAB5P: 0,
  IRFM: 0,
  GLOBAL: 0,
};

function completion(overrides: Partial<MonthCompletionInput> = {}) {
  return monthCompletion({
    blockers: [],
    state: "inside",
    previousState: "inside",
    plan: {
      type: { type: "contribution", reasons: [] },
      executable: { ...NO_ORDERS, CDI: 269_000, IBOV: 186_000, IRFM: 45_000 },
      contributionCents: 500_000,
    },
    ...overrides,
  });
}

const REBALANCE_PLAN = {
  type: { type: "rebalance" as const, reasons: ["calendar" as const] },
  executable: {
    CDI: 1_080_000,
    IMAB5: 40_000,
    IBOV: 770_000,
    IMAB5P: -115_000,
    IRFM: 185_000,
    GLOBAL: -1_460_000,
  },
  contributionCents: 500_000,
};

describe("monthCompletion (RN-25)", () => {
  it("RN-25: aporte, sem vendas, devolve o aporte", () => {
    expect(completion()).toEqual({
      key: "contribution",
      params: { contributionCents: 500_000 },
    });
  });

  it("RN-25: rebalanceamento integral devolve o número de ordens", () => {
    expect(completion({ plan: REBALANCE_PLAN })).toEqual({
      key: "rebalance",
      params: { orderCount: 6 },
    });
    expect(
      completion({
        plan: { ...REBALANCE_PLAN, executable: { ...NO_ORDERS, CDI: 500_000 } },
      }),
    ).toEqual({ key: "rebalance", params: { orderCount: 1 } });
  });

  it("RN-25: sinal mudou para fora leva o bloco Brasil para a Âncora", () => {
    expect(
      completion({
        state: "outside",
        plan: {
          ...REBALANCE_PLAN,
          type: { type: "rebalance", reasons: ["state-change"] },
        },
      }),
    ).toEqual({ key: "brazil-out", params: {} });
  });

  it("RN-25: sinal mudou para dentro recompõe o bloco Brasil", () => {
    expect(
      completion({
        previousState: "outside",
        plan: {
          ...REBALANCE_PLAN,
          type: { type: "rebalance", reasons: ["state-change"] },
        },
      }),
    ).toEqual({ key: "brazil-in", params: {} });
  });

  it("RN-25: mês concluído não tem nada a fazer", () => {
    expect(completion({ blockers: ["month-closed"], plan: undefined })).toEqual(
      {
        key: "month-closed",
        params: {},
      },
    );
  });

  it("RN-25: bloqueado devolve o bloqueio", () => {
    expect(completion({ blockers: ["stale-selic"], plan: undefined })).toEqual({
      key: "blocked",
      params: { blocker: "stale-selic" },
    });
  });
});

describe("monthCompletion: precedência (RN-25)", () => {
  it("RN-25: mês concluído vence outro bloqueio", () => {
    expect(
      completion({
        blockers: ["no-positions", "month-closed"],
        plan: undefined,
      }).key,
    ).toBe("month-closed");
  });

  it("RN-25: com dois bloqueios, vale o primeiro da RN-23", () => {
    expect(
      completion({
        blockers: ["stale-selic", "no-positions"],
        plan: undefined,
      }),
    ).toEqual({ key: "blocked", params: { blocker: "no-positions" } });
  });

  it("RN-25: bloqueio vence mudança de sinal", () => {
    expect(
      completion({
        blockers: ["stale-selic"],
        state: "outside",
        plan: undefined,
      }).key,
    ).toBe("blocked");
  });

  it("RN-25: mudança de sinal vence rebalanceamento por calendário no mesmo mês", () => {
    expect(
      completion({
        state: "outside",
        plan: {
          ...REBALANCE_PLAN,
          type: { type: "rebalance", reasons: ["calendar", "state-change"] },
        },
      }).key,
    ).toBe("brazil-out");
  });
});

describe("entradas recusadas", () => {
  it.each<[string, Partial<PlanBlockersInput>]>([
    ["fim inválido", { end: "2026-13" }],
    ["hoje inválido", { today: "2026-11-31" }],
    [
      "fechamento que não é booleano",
      { existingClose: "sim" as unknown as boolean },
    ],
    [
      "posição com valor negativo",
      { positions: [position({ valueCents: -1 })] },
    ],
    [
      "posição com data inválida",
      { positions: [position({ updatedAt: "ontem" })] },
    ],
  ])("RN-23: planBlockers com %s lança RangeError", (_, overrides) => {
    expect(() => blockers(overrides)).toThrow(RangeError);
  });

  it.each<[string, Partial<MonthCompletionInput>]>([
    ["sem bloqueio e sem plano", { plan: undefined }],
    ["estado desconhecido", { state: "dentro" as never }],
    ["estado anterior desconhecido", { previousState: "fora" as never }],
    ["bloqueio desconhecido", { blockers: ["sem-juros" as never] }],
    ["mudança de estado com plano de aporte", { state: "outside" }],
  ])("RN-25: monthCompletion com %s lança RangeError", (_, overrides) => {
    expect(() => completion(overrides)).toThrow(RangeError);
  });
});
