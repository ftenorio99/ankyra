import type { SelicSeries } from "@ankyra/core";
import { describe, expect, it } from "vitest";
import { fakeMonthCloseRepository } from "../../../test/fake-month-close-repository";
import { fakePositionsRepository } from "../../../test/fake-positions-repository";
import type { MonthClose } from "../contracts/month-close";
import {
  type PlanDeps,
  handleCompleteMonth,
  handleExportMonthCloses,
  handleGetMonthClose,
  handleListMonthCloses,
  handleReopenMonth,
  handleSimulatePlan,
} from "./handlers";
import { DEFAULT_PLAN_PREFERENCE_VALUES } from "./preferences";

const USER = "user-a";
const NOW = new Date("2026-11-23T15:00:00Z");
// Cobre `fim` = 2026-10; a série de STALE termina antes e bloqueia (RN-23).
const SERIES: SelicSeries = [{ date: "2026-10-31", value: 14.5 }];
const STALE: SelicSeries = [{ date: "2026-09-30", value: 14.5 }];

function row(overrides = {}) {
  return {
    userId: USER,
    id: "11111111-1111-4111-8111-111111111111",
    code: "BOVA11",
    description: "",
    assetClass: "IBOV" as const,
    mapping: "automatic" as const,
    valueCents: 100_000,
    averagePriceCents: null,
    quantity: null,
    quantitySource: null,
    averagePriceSource: null,
    origin: "manual" as const,
    updatedAt: new Date("2026-11-20T15:00:00Z"),
    ...overrides,
  };
}

/** Fechamento já gravado, como o repositório o devolve. */
function closeOf(overrides: Partial<MonthClose> = {}): MonthClose {
  return {
    id: "close-old",
    competence: "2026-11",
    methodologyVersion: "v1",
    signal: { state: "inside", lastChange: null, changePp: null },
    planType: "contribution",
    outsideCalendar: false,
    contributionCents: 500_000,
    valueBeforeCents: 100_000,
    positions: {
      items: [],
      byClass: {
        CDI: 0,
        IMAB5: 0,
        IBOV: 100_000,
        IMAB5P: 0,
        IRFM: 0,
        GLOBAL: 0,
      },
    },
    computedOrders: {
      CDI: 0,
      IMAB5: 0,
      IBOV: 0,
      IMAB5P: 0,
      IRFM: 0,
      GLOBAL: 0,
    },
    executableOrders: {
      CDI: 0,
      IMAB5: 0,
      IBOV: 0,
      IMAB5P: 0,
      IRFM: 0,
      GLOBAL: 0,
    },
    preferences: { minOrderCents: 10_000, roundLotCents: 1_000 },
    concludedAt: "2026-11-23T12:00:00.000Z",
    reopenedAt: null,
    ...overrides,
  };
}

function setup(
  overrides: Partial<PlanDeps> = {},
  options: {
    rows?: ReturnType<typeof row>[];
    closes?: Parameters<typeof fakeMonthCloseRepository>[0];
  } = {},
) {
  const lines: string[] = [];
  const monthClosesFake = fakeMonthCloseRepository(options.closes ?? []);
  const deps: PlanDeps = {
    getUserId: async () => USER,
    positions: fakePositionsRepository(options.rows ?? [row()]).repository,
    readSeries: async () => SERIES,
    readPreferences: async () => ({ ...DEFAULT_PLAN_PREFERENCE_VALUES }),
    monthCloses: monthClosesFake.repository,
    now: () => NOW,
    log: (line) => lines.push(line),
    ...overrides,
  };
  return { deps, lines, stored: monthClosesFake.stored };
}

function request(path: string, method: string, body?: unknown, raw = false) {
  return new Request(`http://localhost${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body:
      body === undefined
        ? undefined
        : raw
          ? String(body)
          : JSON.stringify(body),
  });
}

const CONCLUDE = "/api/plano/concluir";
const valid = {
  competence: "2026-11",
  contributionCents: 500_000,
  mode: "contribution",
};

describe("POST /api/plano/concluir", () => {
  it("RN-24: concluir responde 201 com o fechamento gravado, sem cache", async () => {
    const { deps, stored } = setup();
    const response = await handleCompleteMonth(
      request(CONCLUDE, "POST", valid),
      deps,
    );
    expect(response.status).toBe(201);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = (await response.json()) as MonthClose;
    expect(body).toMatchObject({
      competence: "2026-11",
      methodologyVersion: "v1",
      reopenedAt: null,
    });
    expect(stored).toHaveLength(1);
  });

  it("CA3: segunda conclusão com aporte e modo diferentes devolve o primeiro fechamento, sem gravar outro", async () => {
    const { deps, stored } = setup();
    const first = (await (
      await handleCompleteMonth(request(CONCLUDE, "POST", valid), deps)
    ).json()) as MonthClose;
    const response = await handleCompleteMonth(
      request(CONCLUDE, "POST", {
        competence: "2026-11",
        contributionCents: 1_000_000,
        mode: "rebalance",
      }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(first);
    expect(stored).toHaveLength(1);
  });

  it("CA3: o fechamento ativo vale mesmo com a Selic desatualizada hoje", async () => {
    const { deps, stored } = setup(
      {},
      { closes: [{ userId: USER, close: closeOf({ id: "close-1" }) }] },
    );
    const response = await handleCompleteMonth(
      request(CONCLUDE, "POST", valid),
      { ...deps, readSeries: async () => STALE },
    );
    expect(response.status).toBe(200);
    expect(stored).toHaveLength(1);
  });

  it("CA4: se a gravação perde a corrida, responde 200 com o fechamento que venceu", async () => {
    const winner = closeOf({ id: "winner" });
    const { deps } = setup({}, {});
    const racing = {
      ...deps.monthCloses,
      // Primeira leitura: nada ativo. Depois a outra gravação já existe.
      findActive: (() => {
        let calls = 0;
        return async () => (calls++ === 0 ? null : winner);
      })(),
      insert: async () => {
        const { MonthCloseConflictError } =
          await import("./month-close-repository");
        throw new MonthCloseConflictError();
      },
    };
    const response = await handleCompleteMonth(
      request(CONCLUDE, "POST", valid),
      { ...deps, monthCloses: racing },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: "winner" });
  });

  it("CA5: competência que não é a do mês corrente responde 409 e não grava", async () => {
    const { deps, stored } = setup();
    const response = await handleCompleteMonth(
      request(CONCLUDE, "POST", { ...valid, competence: "2026-10" }),
      deps,
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      erro: { codigo: "competencia-diferente" },
    });
    expect(stored).toHaveLength(0);
  });

  it("CA5: no limite, em 1º de dezembro de 2026 às 00:00 de São Paulo, 2026-11 responde 409", async () => {
    const { deps, stored } = setup({
      now: () => new Date("2026-12-01T03:00:00Z"),
    });
    const response = await handleCompleteMonth(
      request(CONCLUDE, "POST", valid),
      deps,
    );
    expect(response.status).toBe(409);
    expect(stored).toHaveLength(0);
  });

  it("CA6 e RN-23: sem posições responde 409 plano-bloqueado com no-positions e não grava", async () => {
    const { deps, stored } = setup({}, { rows: [] });
    const response = await handleCompleteMonth(
      request(CONCLUDE, "POST", valid),
      deps,
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      erro: { codigo: "plano-bloqueado", bloqueios: ["no-positions"] },
    });
    expect(stored).toHaveLength(0);
  });

  it("CA6 e RN-23: Selic sem cobrir fim responde 409 com stale-selic e não grava", async () => {
    const { deps, stored } = setup({ readSeries: async () => STALE });
    const response = await handleCompleteMonth(
      request(CONCLUDE, "POST", valid),
      deps,
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      erro: { bloqueios: ["stale-selic"] },
    });
    expect(stored).toHaveLength(0);
  });

  it("CA7: sem sessão responde 401", async () => {
    const { deps } = setup({ getUserId: async () => null });
    const response = await handleCompleteMonth(
      request(CONCLUDE, "POST", valid),
      deps,
    );
    expect(response.status).toBe(401);
  });

  it("CA7: corpo que não é JSON responde 400", async () => {
    const { deps } = setup();
    const response = await handleCompleteMonth(
      request(CONCLUDE, "POST", "{ não é json", true),
      deps,
    );
    expect(response.status).toBe(400);
  });

  it.each([
    ["competência 2026-13", { ...valid, competence: "2026-13" }],
    ["competência 26-11", { ...valid, competence: "26-11" }],
    ["aporte negativo", { ...valid, contributionCents: -1 }],
    ["aporte fracionário", { ...valid, contributionCents: 10.5 }],
    [
      "aporte acima do máximo",
      { ...valid, contributionCents: 100_000_000_000_000 },
    ],
    ["modo ausente", { competence: "2026-11", contributionCents: 500_000 }],
    ["modo desconhecido", { ...valid, mode: "vender-tudo" }],
  ])("CA7: %s responde 422", async (_label, body) => {
    const { deps, stored } = setup();
    const response = await handleCompleteMonth(
      request(CONCLUDE, "POST", body),
      deps,
    );
    expect(response.status).toBe(422);
    expect(stored).toHaveLength(0);
  });

  it("CA7: o núcleo que recusa a soma responde 422 sem valores na resposta", async () => {
    const { deps, stored } = setup({}, { rows: [row({ valueCents: 1.5 })] });
    const response = await handleCompleteMonth(
      request(CONCLUDE, "POST", valid),
      deps,
    );
    expect(response.status).toBe(422);
    expect(JSON.stringify(await response.json())).not.toContain("1.5");
    expect(stored).toHaveLength(0);
  });

  it("CA7: banco fora responde 503 e o log não traz a mensagem do erro", async () => {
    const { deps, lines } = setup({
      monthCloses: {
        findActive: async () => {
          throw new Error(
            "falha em postgres://usuario:segredo@host password=123",
          );
        },
        list: async () => [],
        listActiveValues: async () => [],
        insert: async () => {
          throw new Error("x");
        },
        reopen: async () => null,
      },
    });
    const response = await handleCompleteMonth(
      request(CONCLUDE, "POST", valid),
      deps,
    );
    expect(response.status).toBe(503);
    expect(lines.join("\n")).toContain("banco=indisponivel");
    expect(lines.join("\n")).not.toContain("segredo");
    expect(JSON.stringify(await response.json())).not.toContain("segredo");
  });
});

describe("POST /api/plano/fechamentos/:competence/reabrir", () => {
  it("CA9: reabrir o mês corrente grava reopenedAt, e a consulta passa a responder 404", async () => {
    const { deps, stored } = setup();
    const closed = (await (
      await handleCompleteMonth(request(CONCLUDE, "POST", valid), deps)
    ).json()) as MonthClose;

    const reopened = await handleReopenMonth("2026-11", deps);
    expect(reopened.status).toBe(200);
    expect(await reopened.json()).toMatchObject({
      id: closed.id,
      reopenedAt: NOW.toISOString(),
    });

    expect((await handleGetMonthClose("2026-11", deps)).status).toBe(404);
    expect(stored).toHaveLength(1);
  });

  it("CA9: uma nova conclusão depois da reabertura cria outro registro, e a lista traz os dois, o novo primeiro", async () => {
    const { deps } = setup();
    const first = (await (
      await handleCompleteMonth(request(CONCLUDE, "POST", valid), deps)
    ).json()) as MonthClose;
    await handleReopenMonth("2026-11", deps);

    // Outro instante, para a ordem por `concludedAt` não empatar.
    const later = { ...deps, now: () => new Date("2026-11-23T18:00:00Z") };
    const second = await handleCompleteMonth(
      request(CONCLUDE, "POST", valid),
      later,
    );
    expect(second.status).toBe(201);
    const created = (await second.json()) as MonthClose;
    expect(created.id).not.toBe(first.id);

    const list = (await (await handleListMonthCloses(deps)).json()) as {
      closes: MonthClose[];
    };
    expect(list.closes.map((close) => close.id)).toEqual([
      created.id,
      first.id,
    ]);
    expect(list.closes[1]?.reopenedAt).toBe(NOW.toISOString());
  });

  it("CA10: sem fechamento ativo responde 404 fechamento-inexistente", async () => {
    const { deps } = setup();
    const response = await handleReopenMonth("2026-11", deps);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      erro: { codigo: "fechamento-inexistente" },
    });
  });

  it("CA10: reabrir um ativo de mês anterior responde 409 fechamento-passado e não altera nada", async () => {
    const { deps, stored } = setup(
      {},
      {
        closes: [
          {
            userId: USER,
            close: closeOf({ id: "old", competence: "2026-10" }),
          },
        ],
      },
    );
    const response = await handleReopenMonth("2026-10", deps);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      erro: { codigo: "fechamento-passado" },
    });
    expect(stored[0]?.close.reopenedAt).toBeNull();
  });

  it("CA10: formato inválido responde 422; sem sessão, 401", async () => {
    const { deps } = setup();
    expect((await handleReopenMonth("2026-13", deps)).status).toBe(422);
    const anonymous = setup({ getUserId: async () => null }).deps;
    expect((await handleReopenMonth("2026-11", anonymous)).status).toBe(401);
  });
});

describe("GET /api/plano/fechamentos", () => {
  it("CA11: lista ativos e reabertos por competência decrescente e, dentro dela, por concludedAt decrescente", async () => {
    const { deps } = setup(
      {},
      {
        closes: [
          {
            userId: USER,
            close: closeOf({
              id: "a",
              competence: "2026-09",
              concludedAt: "2026-09-30T12:00:00.000Z",
            }),
          },
          {
            userId: USER,
            close: closeOf({
              id: "b",
              competence: "2026-11",
              concludedAt: "2026-11-02T12:00:00.000Z",
            }),
          },
          {
            userId: USER,
            close: closeOf({
              id: "c",
              competence: "2026-11",
              concludedAt: "2026-11-20T12:00:00.000Z",
            }),
          },
        ],
      },
    );
    const body = (await (await handleListMonthCloses(deps)).json()) as {
      closes: MonthClose[];
    };
    expect(body.closes.map((close) => close.id)).toEqual(["c", "b", "a"]);
  });

  it("CA11: sem fechamentos devolve lista vazia", async () => {
    const { deps } = setup();
    expect(await (await handleListMonthCloses(deps)).json()).toEqual({
      closes: [],
    });
  });

  it("CA11: consulta por competência devolve o ativo; sem ativo (inclusive só reaberto), 404; formato inválido, 422", async () => {
    const { deps } = setup(
      {},
      {
        closes: [
          {
            userId: USER,
            close: closeOf({
              id: "a",
              competence: "2026-10",
              reopenedAt: "2026-10-31T12:00:00.000Z",
            }),
          },
        ],
      },
    );
    expect((await handleGetMonthClose("2026-10", deps)).status).toBe(404);
    expect((await handleGetMonthClose("2026-11", deps)).status).toBe(404);
    expect((await handleGetMonthClose("2026-13", deps)).status).toBe(422);
    const { deps: withActive } = setup(
      {},
      { closes: [{ userId: USER, close: closeOf({ id: "a" }) }] },
    );
    expect(
      await (await handleGetMonthClose("2026-11", withActive)).json(),
    ).toMatchObject({ id: "a" });
  });
});

describe("POST /api/plano/simular com fechamento ativo", () => {
  it("CA12 e RN-23: com fechamento ativo para o mês, responde 409 com month-closed", async () => {
    const { deps } = setup(
      {},
      { closes: [{ userId: USER, close: closeOf() }] },
    );
    const response = await handleSimulatePlan(
      request("/api/plano/simular", "POST", { contributionCents: 500_000 }),
      deps,
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      erro: { bloqueios: ["month-closed"] },
    });
  });

  it("CA12: só com fechamento reaberto, a simulação responde 200 como antes", async () => {
    const { deps } = setup(
      {},
      {
        closes: [
          {
            userId: USER,
            close: closeOf({ reopenedAt: "2026-11-22T12:00:00.000Z" }),
          },
        ],
      },
    );
    const response = await handleSimulatePlan(
      request("/api/plano/simular", "POST", { contributionCents: 500_000 }),
      deps,
    );
    expect(response.status).toBe(200);
  });

  it("CA1: sem sessão, a exportação responde nao-autenticado e não devolve CSV", async () => {
    const { deps } = setup({ getUserId: async () => null });
    const response = await handleExportMonthCloses(deps);
    expect(response.status).toBe(401);
    expect(response.headers.get("Content-Type")).not.toContain("text/csv");
    expect(await response.json()).toMatchObject({
      erro: { codigo: "nao-autenticado" },
    });
  });

  it("CA2 e CA6: exporta ativos e reabertos, do mais novo, só lendo e sem log do conteúdo", async () => {
    const { deps, lines, stored } = setup(
      {},
      {
        closes: [
          { userId: USER, close: closeOf({ id: "a" }) },
          {
            userId: USER,
            close: closeOf({
              id: "b",
              competence: "2026-10",
              concludedAt: "2026-10-23T12:00:00.000Z",
              reopenedAt: "2026-11-01T12:00:00.000Z",
            }),
          },
        ],
      },
    );
    const before = JSON.stringify(stored);
    const response = await handleExportMonthCloses(deps);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "text/csv; charset=utf-8",
    );
    expect(response.headers.get("Content-Disposition")).toContain("attachment");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const text = await response.text();
    const body = text.trimEnd().split("\r\n");
    expect(body).toHaveLength(3);
    expect(body[1]).toContain("2026-11;");
    expect(body[2]).toContain("2026-10;");
    expect(JSON.stringify(stored)).toBe(before);
    expect(lines).toEqual([]);
  });
});
