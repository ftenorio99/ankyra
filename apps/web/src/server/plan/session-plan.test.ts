import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "../../db/client";
import { selicTarget } from "../../db/schema";
import type { MonthClose } from "../contracts/month-close";
import type { ContributionSuggestionDto } from "../contracts/plan";
import { createPositionsRepository } from "../positions/repository";

// A sessão, o fechamento ativo e o serviço da sugestão são simulados; posições,
// Selic e preferências vêm do Postgres de teste.
const USER = "session-plan-user";
const state = vi.hoisted(() => ({
  active: null as unknown,
  suggestion: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));
vi.mock("../auth/session", () => ({ readSessionUserId: async () => USER }));
vi.mock("./month-close-repository", () => ({
  createMonthCloseRepository: () => ({
    findActive: async () => state.active,
  }),
}));
vi.mock("./contribution-suggestion", () => ({
  loadContributionSuggestion: state.suggestion,
}));

import { loadSessionPlan } from "./session-plan";

const db = getDb();
const NOW = new Date("2026-11-23T15:00:00Z");
const AVAILABLE: ContributionSuggestionDto = {
  status: "available",
  suggestedCents: 600_000,
  availableCashCents: 800_000,
  reserveCents: 200_000,
  dueObligationsCents: null,
  obligationsConsidered: false,
  obligationsIncomplete: false,
  syncedAt: "2026-11-22T10:00:00.000Z",
};

async function seedPositions() {
  await db.insert(selicTarget).values([{ date: "2026-10-31", value: "14.50" }]);
  await createPositionsRepository(db).replace(
    USER,
    (
      [
        ["LCI Banco X", "CDI", 12_000_000],
        ["BOVA11", "IBOV", 4_000_000],
      ] as const
    ).map(([code, assetClass, valueCents]) => ({
      code,
      description: "",
      assetClass,
      mapping: "automatic" as const,
      valueCents,
      averagePriceCents: null,
      quantity: null,
    })),
    NOW,
  );
}

async function clear() {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(sql`DELETE FROM selic_target`);
}

beforeEach(async () => {
  await clear();
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'plan@example.test')`,
  );
  state.active = null;
  state.suggestion.mockReset();
});

afterAll(clear);

describe("loadSessionPlan: aporte sugerido (SPEC-114 CA10, CA15)", () => {
  it("CA10: no estado ready, traz a sugestão do serviço", async () => {
    await seedPositions();
    state.suggestion.mockResolvedValue(AVAILABLE);
    const plan = await loadSessionPlan(NOW, vi.fn());
    expect(plan.status).toBe("ready");
    if (plan.status !== "ready") return;
    expect(plan.suggestion).toEqual(AVAILABLE);
    expect(plan.defaultContributionCents).toBe(500_000);
    // A sugestão não muda o aporte usado no cálculo (RN-27).
    expect(plan.simulation.contributionCents).toBe(500_000);
    expect(state.suggestion).toHaveBeenCalledWith(expect.anything(), USER, {
      environment: "sandbox",
      now: NOW,
    });
  });

  it("CA10/CA15: falha do serviço vira suggestion null e o log tem só a classe", async () => {
    await seedPositions();
    state.suggestion.mockRejectedValue(
      new RangeError("caixa 800000 reserva 200000 sugestao 600000"),
    );
    const log = vi.fn();
    const plan = await loadSessionPlan(NOW, log);
    expect(plan.status).toBe("ready");
    if (plan.status !== "ready") return;
    expect(plan.suggestion).toBeNull();
    expect(log).toHaveBeenCalledWith(
      "plano sugestao=indisponivel classe=RangeError",
    );
    const logged = log.mock.calls.flat().join(" ");
    for (const value of ["800000", "200000", "600000"]) {
      expect(logged).not.toContain(value);
    }
  });

  it("CA10: no estado blocked, o serviço não é chamado", async () => {
    const plan = await loadSessionPlan(NOW, vi.fn());
    expect(plan.status).toBe("blocked");
    expect(state.suggestion).not.toHaveBeenCalled();
  });

  it("CA10: no estado closed, o serviço não é chamado", async () => {
    state.active = { id: "close-1" } as unknown as MonthClose;
    const plan = await loadSessionPlan(NOW, vi.fn());
    expect(plan.status).toBe("closed");
    expect(state.suggestion).not.toHaveBeenCalled();
  });
});
