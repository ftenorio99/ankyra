import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "./client";

async function columns(table: string) {
  const result = await getDb().execute<{
    column_name: string;
    column_default: string | null;
    data_type: string;
    is_nullable: string;
    numeric_precision: number | null;
    numeric_scale: number | null;
  }>(
    sql`SELECT column_name, column_default, data_type, is_nullable, numeric_precision, numeric_scale FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${table}`,
  );
  return result.rows;
}

describe("esquema do banco (CA2)", () => {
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

  it("selic_target é date como PK e numeric(6,2) não nulo (CA11)", async () => {
    const rows = await columns("selic_target");
    const byName = Object.fromEntries(
      rows.map((row) => [row.column_name, row]),
    );
    expect(Object.keys(byName).sort()).toEqual(["date", "value"]);
    expect(byName.date?.data_type).toBe("date");
    expect(byName.date?.is_nullable).toBe("NO");
    expect(byName.value?.data_type).toBe("numeric");
    expect(Number(byName.value?.numeric_precision)).toBe(6);
    expect(Number(byName.value?.numeric_scale)).toBe(2);
    expect(byName.value?.is_nullable).toBe("NO");

    const primaryKey = await getDb().execute<{ column_name: string }>(
      sql`SELECT kcu.column_name FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema WHERE tc.table_schema = 'public' AND tc.table_name = 'selic_target' AND tc.constraint_type = 'PRIMARY KEY'`,
    );
    expect(primaryKey.rows.map((row) => row.column_name)).toEqual(["date"]);
  });

  it("source_freshness tem source como PK e as colunas de frescor nulas (CA1)", async () => {
    const rows = await columns("source_freshness");
    const byName = Object.fromEntries(
      rows.map((row) => [row.column_name, row]),
    );
    expect(Object.keys(byName).sort()).toEqual(
      [
        "covers_until",
        "error",
        "last_attempt_at",
        "last_success_at",
        "source",
      ].sort(),
    );
    expect(byName.source?.data_type).toBe("text");
    expect(byName.source?.is_nullable).toBe("NO");
    for (const column of ["last_success_at", "last_attempt_at"]) {
      expect(byName[column]?.data_type).toBe("timestamp with time zone");
      expect(byName[column]?.is_nullable).toBe("YES");
    }
    expect(byName.covers_until?.data_type).toBe("date");
    expect(byName.covers_until?.is_nullable).toBe("YES");
    expect(byName.error?.data_type).toBe("text");
    expect(byName.error?.is_nullable).toBe("YES");

    const primaryKey = await getDb().execute<{ column_name: string }>(
      sql`SELECT kcu.column_name FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema WHERE tc.table_schema = 'public' AND tc.table_name = 'source_freshness' AND tc.constraint_type = 'PRIMARY KEY'`,
    );
    expect(primaryKey.rows.map((row) => row.column_name)).toEqual(["source"]);
  });

  it("focus_selic tem survey_date, meeting, median numeric(8,4) e PK composta (CA1)", async () => {
    const rows = await columns("focus_selic");
    const byName = Object.fromEntries(
      rows.map((row) => [row.column_name, row]),
    );
    expect(Object.keys(byName).sort()).toEqual(
      ["meeting", "median", "survey_date"].sort(),
    );
    expect(byName.survey_date?.data_type).toBe("date");
    expect(byName.meeting?.data_type).toBe("text");
    expect(byName.median?.data_type).toBe("numeric");
    expect(Number(byName.median?.numeric_precision)).toBe(8);
    expect(Number(byName.median?.numeric_scale)).toBe(4);
    for (const column of ["survey_date", "meeting", "median"]) {
      expect(byName[column]?.is_nullable).toBe("NO");
    }

    const primaryKey = await getDb().execute<{ column_name: string }>(
      sql`SELECT kcu.column_name FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema WHERE tc.table_schema = 'public' AND tc.table_name = 'focus_selic' AND tc.constraint_type = 'PRIMARY KEY' ORDER BY kcu.ordinal_position`,
    );
    expect(primaryKey.rows.map((row) => row.column_name)).toEqual([
      "survey_date",
      "meeting",
    ]);
  });
});

describe("tabela monthly_returns (CA1)", () => {
  it("tem colunas NOT NULL com os tipos do modelo e chave composta", async () => {
    const rows = await columns("monthly_returns");
    const byName = Object.fromEntries(
      rows.map((row) => [row.column_name, row]),
    );
    expect(Object.keys(byName).sort()).toEqual(
      ["asset_class", "competence", "source", "value"].sort(),
    );
    expect(byName.competence?.data_type).toBe("text");
    expect(byName.asset_class?.data_type).toBe("text");
    expect(byName.value?.data_type).toBe("double precision");
    expect(byName.source?.data_type).toBe("text");
    for (const column of ["competence", "asset_class", "value", "source"]) {
      expect(byName[column]?.is_nullable).toBe("NO");
    }
    const primaryKey = await getDb().execute<{ column_name: string }>(
      sql`SELECT kcu.column_name FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema WHERE tc.table_schema = 'public' AND tc.table_name = 'monthly_returns' AND tc.constraint_type = 'PRIMARY KEY' ORDER BY kcu.ordinal_position`,
    );
    expect(primaryKey.rows.map((row) => row.column_name)).toEqual([
      "competence",
      "asset_class",
    ]);
  });

  it("recusa competência com mês 13 pelo CHECK do formato", async () => {
    await expect(
      getDb().execute(
        sql`INSERT INTO monthly_returns (competence, asset_class, value, source) VALUES ('2026-13', 'CDI', 0.01, 'cdi')`,
      ),
    ).rejects.toThrow();
  });
});

// O pool é fechado só no fim do arquivo: os blocos abaixo também usam o banco.
afterAll(async () => {
  await getPool().end();
});
