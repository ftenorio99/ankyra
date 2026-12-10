import type { SelicSeries } from "@ankyra/core";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../db/client";
import { fakePositionsRepository } from "../../../test/fake-positions-repository";
import type { MonthClose } from "../contracts/month-close";
import { type PlanDeps, handleCompleteMonth } from "./handlers";
import { createMonthCloseRepository } from "./month-close-repository";
import { DEFAULT_PLAN_PREFERENCE_VALUES } from "./preferences";

const db = getDb();
const USER = "month-close-race-user";
const NOW = new Date("2026-11-23T15:00:00Z");
const SERIES: SelicSeries = [{ date: "2026-10-31", value: 14.5 }];

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'corrida@example.test')`,
  );
});

afterAll(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await getPool().end();
});

describe("conclusão do mês com banco real (CA4)", () => {
  it("CA4: duas conclusões simultâneas gravam um só fechamento: uma responde 201, a outra 200 com o mesmo id", async () => {
    const deps: PlanDeps = {
      getUserId: async () => USER,
      positions: fakePositionsRepository([
        {
          userId: USER,
          id: "11111111-1111-4111-8111-111111111111",
          code: "BOVA11",
          description: "",
          assetClass: "IBOV",
          mapping: "automatic",
          valueCents: 100_000,
          averagePriceCents: null,
          quantity: null,
          quantitySource: null,
          averagePriceSource: null,
          origin: "manual",
          updatedAt: new Date("2026-11-20T15:00:00Z"),
        },
      ]).repository,
      readSeries: async () => SERIES,
      readPreferences: async () => ({ ...DEFAULT_PLAN_PREFERENCE_VALUES }),
      monthCloses: createMonthCloseRepository(db),
      now: () => NOW,
      log: () => {},
    };
    const body = JSON.stringify({
      competence: "2026-11",
      contributionCents: 500_000,
      mode: "contribution",
    });
    const request = () =>
      new Request("http://localhost/api/plano/concluir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });

    const responses = await Promise.all([
      handleCompleteMonth(request(), deps),
      handleCompleteMonth(request(), deps),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 201,
    ]);

    const [first, second] = (await Promise.all(
      responses.map((response) => response.json()),
    )) as MonthClose[];
    expect(first?.id).toBe(second?.id);
    expect(await createMonthCloseRepository(db).list(USER)).toHaveLength(1);
  });
});
