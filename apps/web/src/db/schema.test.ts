import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "./client";

async function columns(table: string) {
  const result = await getDb().execute<{
    column_name: string;
    column_default: string | null;
    data_type: string;
  }>(
    sql`SELECT column_name, column_default, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${table}`,
  );
  return result.rows;
}

describe("esquema do banco (CA2)", () => {
  afterAll(async () => {
    await getPool().end();
  });

  it("cria as tabelas do Better Auth, rate_limit e preferences", async () => {
    const result = await getDb().execute<{ table_name: string }>(
      sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
    );
    const names = result.rows.map((row) => row.table_name);
    for (const expected of [
      "user",
      "session",
      "account",
      "verification",
      "rate_limit",
      "preferences",
    ]) {
      expect(names).toContain(expected);
    }
  });

  it("preferences tem as colunas e os padrões do modelo de dados", async () => {
    const rows = await columns("preferences");
    const byName = Object.fromEntries(
      rows.map((row) => [row.column_name, row]),
    );
    expect(Object.keys(byName).sort()).toEqual(
      [
        "default_contribution_cents",
        "methodology_version",
        "min_order_cents",
        "round_lot_cents",
        "theme",
        "updated_at",
        "user_id",
      ].sort(),
    );
    expect(byName.theme?.column_default).toContain("'system'");
    expect(byName.default_contribution_cents?.column_default).toBe("500000");
    expect(byName.min_order_cents?.column_default).toBe("10000");
    expect(byName.round_lot_cents?.column_default).toBe("1000");
    expect(byName.methodology_version?.column_default).toContain("'v1'");
    expect(byName.default_contribution_cents?.data_type).toBe("bigint");
  });

  it("o índice single_user existe na tabela user", async () => {
    const result = await getDb().execute<{ indexdef: string }>(
      sql`SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'single_user'`,
    );
    expect(result.rows[0]?.indexdef).toContain("UNIQUE");
  });
});
