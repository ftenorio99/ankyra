import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../db/client";
import { readMonthlyReturns } from "./monthly-returns";

const db = getDb();

beforeEach(async () => {
  await db.execute(sql`DELETE FROM monthly_returns`);
});

afterAll(async () => {
  await db.execute(sql`DELETE FROM monthly_returns`);
  await getPool().end();
});

describe("readMonthlyReturns", () => {
  it("lê o intervalo inclusivo nas duas pontas, sem o USD", async () => {
    await db.execute(sql`
      INSERT INTO monthly_returns (competence, asset_class, value, source) VALUES
        ('2026-10', 'CDI', 0.01, 'cdi'),
        ('2026-11', 'CDI', 0.02, 'cdi'),
        ('2026-11', 'USD', 0.03, 'ptax'),
        ('2026-11', 'IBOV', 0.04, 'yahoo'),
        ('2026-12', 'CDI', 0.05, 'cdi'),
        ('2027-01', 'CDI', 0.06, 'cdi')`);
    const rows = await readMonthlyReturns(
      db,
      "2026-11" as never,
      "2026-12" as never,
    );
    const key = (r: { competence: string; assetClass: string }) =>
      `${r.competence}|${r.assetClass}`;
    expect(rows.map(key).sort()).toEqual([
      "2026-11|CDI",
      "2026-11|IBOV",
      "2026-12|CDI",
    ]);
    expect(rows.find((r) => key(r) === "2026-11|CDI")!.value).toBe(0.02);
  });
});
