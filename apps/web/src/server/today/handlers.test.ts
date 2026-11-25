import type { SelicSeries } from "@ankyra/core";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_PLAN_PREFERENCE_VALUES } from "../plan/preferences";
import type { PlanPosition } from "../plan/simulation";
import type { TodayDeps } from "./handlers";
import { handleGetToday } from "./handlers";
import { copomCalendar } from "./copom-calendar";
import { buildToday } from "./today";

const NOW = new Date("2026-11-23T15:00:00Z");
const SERIES: SelicSeries = [
  { date: "2026-01-01", value: 14.5 },
  { date: "2026-10-31", value: 14.5 },
];
const POSITIONS: PlanPosition[] = [
  {
    code: "LCI Banco X",
    assetClass: "CDI",
    mapping: "automatic",
    valueCents: 12_000_000,
    quantity: null,
    averagePriceCents: null,
    updatedAt: new Date("2026-11-20T15:00:00Z"),
  },
];

function deps(overrides: Partial<TodayDeps> = {}): TodayDeps & {
  log: ReturnType<typeof vi.fn>;
} {
  return {
    getUserId: async () => "user-1",
    positions: {
      list: async () => POSITIONS,
    } as unknown as TodayDeps["positions"],
    readSeries: async () => SERIES,
    readPreferences: async () => DEFAULT_PLAN_PREFERENCE_VALUES,
    monthCloses: {
      findActive: async () => null,
    } as unknown as TodayDeps["monthCloses"],
    now: () => NOW,
    log: vi.fn(),
    ...overrides,
  } as TodayDeps & { log: ReturnType<typeof vi.fn> };
}

describe("GET /api/hoje (SPEC-48, CA13)", () => {
  it("responde 200 com o TodayView e Cache-Control no-store", async () => {
    const response = await handleGetToday(deps());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body.competence).toBe("2026-11");
    expect(body.end).toBe("2026-10");
    expect(body.completion.key).toBe("contribution");
  });

  it("devolve o mesmo TodayView que loadSessionToday monta com a mesma entrada", async () => {
    const response = await handleGetToday(deps());
    const direct = buildToday({
      positions: POSITIONS,
      series: SERIES,
      preferences: DEFAULT_PLAN_PREFERENCE_VALUES,
      now: NOW,
      hasActiveClose: false,
      calendar: copomCalendar,
    });
    expect(await response.json()).toEqual(JSON.parse(JSON.stringify(direct)));
  });

  it("não traz texto de interface: são chaves e números", async () => {
    const body = await (await handleGetToday(deps())).text();
    expect(body).not.toContain("Aplicar");
    expect(body).not.toContain("Nenhuma venda");
  });

  it("responde 401 nao-autenticado sem sessão", async () => {
    const response = await handleGetToday(
      deps({ getUserId: async () => null }),
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect((await response.json()).erro.codigo).toBe("nao-autenticado");
  });

  it("responde 503 banco-indisponivel quando o banco falha, e o log não traz valores das posições", async () => {
    const log = vi.fn();
    const failing = deps({
      log,
      positions: {
        list: async () => {
          throw new TypeError("LCI Banco X 12000000");
        },
      } as unknown as TodayDeps["positions"],
    });
    const response = await handleGetToday(failing);
    expect(response.status).toBe(503);
    expect((await response.json()).erro.codigo).toBe("banco-indisponivel");
    expect(log).toHaveBeenCalledWith(
      "hoje banco=indisponivel classe=TypeError",
    );
    expect(log.mock.calls.flat().join(" ")).not.toContain("12000000");
  });
});
