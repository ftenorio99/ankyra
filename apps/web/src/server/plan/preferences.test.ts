import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getDb, getPool } from "../../db/client";
import { preferences } from "../../db/schema";
import { readPlanPreferences } from "./preferences";

const db = getDb();
const USER = "prefs-test-user";

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'prefs@example.test')`,
  );
});

afterAll(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await getPool().end();
});

describe("preferências do plano (RF-26)", () => {
  it("sem linha, usa R$ 5.000, mínimo R$ 100 e múltiplo R$ 10", async () => {
    expect(await readPlanPreferences(db, USER)).toEqual({
      defaultContributionCents: 500_000,
      minOrderCents: 10_000,
      roundLotCents: 1_000,
    });
  });

  it("com linha, devolve o aporte padrão, o mínimo e o múltiplo gravados", async () => {
    await db.insert(preferences).values({
      userId: USER,
      defaultContributionCents: 800_000,
      minOrderCents: 50_000,
      roundLotCents: 10_000,
    });
    expect(await readPlanPreferences(db, USER)).toEqual({
      defaultContributionCents: 800_000,
      minOrderCents: 50_000,
      roundLotCents: 10_000,
    });
  });
});
