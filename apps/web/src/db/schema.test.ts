import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
      "api_keys",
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
        "reserve_cents",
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
    expect(byName.reserve_cents?.column_default).toBe("0");
    expect(byName.reserve_cents?.data_type).toBe("bigint");
    expect(byName.reserve_cents?.is_nullable).toBe("NO");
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

describe("tabela market_indicators (SPEC-58 CA2)", () => {
  it("tem colunas NOT NULL, value numeric(10,4) e chave composta", async () => {
    const rows = await columns("market_indicators");
    const byName = Object.fromEntries(
      rows.map((row) => [row.column_name, row]),
    );
    expect(Object.keys(byName).sort()).toEqual(
      ["competence", "indicator", "source", "value"].sort(),
    );
    expect(byName.competence?.data_type).toBe("text");
    expect(byName.indicator?.data_type).toBe("text");
    expect(byName.value?.data_type).toBe("numeric");
    expect(byName.value?.numeric_precision).toBe(10);
    expect(byName.value?.numeric_scale).toBe(4);
    expect(byName.source?.data_type).toBe("text");
    for (const column of ["competence", "indicator", "value", "source"]) {
      expect(byName[column]?.is_nullable).toBe("NO");
    }
    const primaryKey = await getDb().execute<{ column_name: string }>(
      sql`SELECT kcu.column_name FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema WHERE tc.table_schema = 'public' AND tc.table_name = 'market_indicators' AND tc.constraint_type = 'PRIMARY KEY' ORDER BY kcu.ordinal_position`,
    );
    expect(primaryKey.rows.map((row) => row.column_name)).toEqual([
      "competence",
      "indicator",
    ]);
  });

  it("recusa competência com mês 13 pelo CHECK do formato", async () => {
    await expect(
      getDb().execute(
        sql`INSERT INTO market_indicators (competence, indicator, value, source) VALUES ('2026-13', 'USD_BRL', 5.4, 'ptax')`,
      ),
    ).rejects.toThrow();
  });
});

describe("tabela positions (CA1, CA2)", () => {
  const userId = "schema-test-positions-user";

  async function insert(values: Record<string, unknown>) {
    const row = {
      code: "BOVA11",
      asset_class: "IBOV",
      mapping: "automatic",
      value_cents: 100,
      average_price_cents: null,
      origin: "manual",
      ...values,
    };
    await getDb().execute(
      sql`INSERT INTO positions (user_id, code, asset_class, mapping, value_cents, average_price_cents, origin) VALUES (${userId}, ${row.code}, ${row.asset_class}, ${row.mapping}, ${row.value_cents}, ${row.average_price_cents}, ${row.origin})`,
    );
  }

  beforeAll(async () => {
    // O índice single_user permite um usuário só: a tabela fica vazia antes.
    await getDb().execute(sql`TRUNCATE TABLE "user" CASCADE`);
    await getDb().execute(
      sql`INSERT INTO "user" (id, name, email) VALUES (${userId}, 'Teste', 'positions@example.test')`,
    );
  });

  afterAll(async () => {
    await getDb().execute(sql`DELETE FROM "user" WHERE id = ${userId}`);
  });

  it("CA1: tem as colunas, tipos, nulidade e padrões do modelo de dados", async () => {
    const rows = await columns("positions");
    const byName = Object.fromEntries(
      rows.map((row) => [row.column_name, row]),
    );
    expect(Object.keys(byName).sort()).toEqual(
      [
        "asset_class",
        "average_price_cents",
        "average_price_source",
        "code",
        "description",
        "id",
        "mapping",
        "origin",
        "quantity",
        "quantity_source",
        "updated_at",
        "user_id",
        "value_cents",
      ].sort(),
    );
    const expected: Record<string, [string, "YES" | "NO"]> = {
      id: ["uuid", "NO"],
      user_id: ["text", "NO"],
      code: ["text", "NO"],
      description: ["text", "NO"],
      asset_class: ["text", "YES"],
      mapping: ["text", "NO"],
      value_cents: ["bigint", "NO"],
      quantity: ["numeric", "YES"],
      quantity_source: ["text", "YES"],
      average_price_cents: ["bigint", "YES"],
      average_price_source: ["text", "YES"],
      origin: ["text", "NO"],
      updated_at: ["timestamp with time zone", "NO"],
    };
    for (const [column, [type, nullable]] of Object.entries(expected)) {
      expect(byName[column]?.data_type, column).toBe(type);
      expect(byName[column]?.is_nullable, column).toBe(nullable);
    }
    expect(byName.id?.column_default).toBe("gen_random_uuid()");
    expect(byName.description?.column_default).toContain("''");
    expect(byName.origin?.column_default).toContain("'manual'");
    expect(byName.updated_at?.column_default).toBe("now()");

    const index = await getDb().execute<{ indexdef: string }>(
      sql`SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'positions_user_id_idx'`,
    );
    expect(index.rows[0]?.indexdef).toContain("(user_id)");

    const fk = await getDb().execute<{ delete_rule: string }>(
      sql`SELECT rc.delete_rule FROM information_schema.referential_constraints rc JOIN information_schema.table_constraints tc ON rc.constraint_name = tc.constraint_name WHERE tc.table_name = 'positions' AND tc.constraint_type = 'FOREIGN KEY'`,
    );
    expect(fk.rows.map((row) => row.delete_rule)).toEqual(["CASCADE"]);
  });

  it("CA1: aceita posição automática, manual sem classe e pendente", async () => {
    await insert({});
    await insert({ code: "HGLG11", asset_class: null, mapping: "manual" });
    await insert({
      code: "CDB Banco Y",
      asset_class: null,
      mapping: "pending",
    });
    await insert({
      code: "WRLD11",
      asset_class: "GLOBAL",
      mapping: "manual",
      average_price_cents: 1,
      origin: "csv",
    });
  });

  it.each<[string, Record<string, unknown>]>([
    ["automatic sem classe", { asset_class: null, mapping: "automatic" }],
    ["pending com classe", { asset_class: "CDI", mapping: "pending" }],
    ["mapping fora da lista", { mapping: "auto" }],
    ["origin fora da lista", { origin: "planilha" }],
    ["value_cents negativo", { value_cents: -1 }],
    ["average_price_cents zero", { average_price_cents: 0 }],
    ["average_price_cents negativo", { average_price_cents: -5 }],
    ["código só com espaços", { code: "   " }],
    ["código com 61 caracteres", { code: "X".repeat(61) }],
  ])("CA2: recusa %s", async (_, values) => {
    await expect(insert(values)).rejects.toThrow();
  });
});

describe("tabela lesson_reads (SPEC-78 CA2)", () => {
  it("tem PK composta, FK em cascata e read_at não nulo", async () => {
    const rows = await columns("lesson_reads");
    const byName = Object.fromEntries(
      rows.map((row) => [row.column_name, row]),
    );
    expect(Object.keys(byName).sort()).toEqual([
      "lesson_slug",
      "read_at",
      "user_id",
    ]);
    const expected: Record<string, string> = {
      user_id: "text",
      lesson_slug: "text",
      read_at: "timestamp with time zone",
    };
    for (const [column, type] of Object.entries(expected)) {
      expect(byName[column]?.data_type, column).toBe(type);
      expect(byName[column]?.is_nullable, column).toBe("NO");
    }

    const index = await getDb().execute<{ indexdef: string }>(
      sql`SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'lesson_reads_user_id_lesson_slug_pk'`,
    );
    expect(index.rows[0]?.indexdef).toContain("UNIQUE");
    expect(index.rows[0]?.indexdef).toContain("(user_id, lesson_slug)");

    const fk = await getDb().execute<{ delete_rule: string }>(
      sql`SELECT rc.delete_rule FROM information_schema.referential_constraints rc JOIN information_schema.table_constraints tc ON rc.constraint_name = tc.constraint_name WHERE tc.table_name = 'lesson_reads' AND tc.constraint_type = 'FOREIGN KEY'`,
    );
    expect(fk.rows.map((row) => row.delete_rule)).toEqual(["CASCADE"]);
  });

  it("a migração 0009 só acrescenta", () => {
    const migration = readFileSync(
      resolve(__dirname, "../../drizzle/0009_lesson_reads.sql"),
      "utf8",
    );
    const statements = migration.split("--> statement-breakpoint");
    expect(statements).toHaveLength(2);
    expect(statements[0]?.trim()).toMatch(/^CREATE TABLE "lesson_reads"/);
    expect(statements[1]?.trim()).toMatch(
      /^ALTER TABLE "lesson_reads" ADD CONSTRAINT/,
    );
  });
});

describe("tabela notification_log (SPEC-94 CA10)", () => {
  it("CA10: índice único em (kind, key) e CHECK dos tipos", async () => {
    const index = await getDb().execute<{ indexdef: string }>(
      sql`SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'notification_log_kind_key_idx'`,
    );
    expect(index.rows[0]?.indexdef).toContain("UNIQUE");
    expect(index.rows[0]?.indexdef).toContain("(kind, key)");

    await getDb().execute(sql`DELETE FROM notification_log`);
    await getDb().execute(
      sql`INSERT INTO notification_log (kind, key, sent_at) VALUES ('plan-available', '2026-12', now())`,
    );
    await expect(
      getDb().execute(
        sql`INSERT INTO notification_log (kind, key, sent_at) VALUES ('plan-available', '2026-12', now())`,
      ),
    ).rejects.toThrow();
    await expect(
      getDb().execute(
        sql`INSERT INTO notification_log (kind, key, sent_at) VALUES ('outro', 'x', now())`,
      ),
    ).rejects.toThrow();
    await getDb().execute(sql`DELETE FROM notification_log`);
  });

  it("a migração 0016 só acrescenta", () => {
    const migration = readFileSync(
      resolve(__dirname, "../../drizzle/0016_notification_log.sql"),
      "utf8",
    );
    const statements = migration.split("--> statement-breakpoint");
    expect(statements).toHaveLength(2);
    expect(statements[0]?.trim()).toMatch(/^CREATE TABLE "notification_log"/);
    expect(statements[1]?.trim()).toMatch(/^CREATE UNIQUE INDEX/);
  });
});

describe("tabela accounts e estado por recurso (SPEC-113 CA17)", () => {
  const user = "schema-accounts-user";

  async function seedConnection(): Promise<string> {
    await getDb().execute(sql`TRUNCATE TABLE "user" CASCADE`);
    await getDb().execute(
      sql`INSERT INTO "user" (id, name, email) VALUES (${user}, 'Teste', 'contas@example.test')`,
    );
    const result = await getDb().execute<{ id: string }>(
      sql`INSERT INTO connections (user_id, item_id, environment, status) VALUES (${user}, 'item-schema', 'sandbox', 'UPDATED') RETURNING id`,
    );
    return result.rows[0]!.id;
  }

  async function insertAccount(
    connectionId: string,
    values: {
      source?: string;
      kind?: string;
      limit?: number | null;
      due?: string | null;
    } = {},
  ) {
    await getDb().execute(
      sql`INSERT INTO accounts (connection_id, user_id, source_account_id, kind, name, credit_limit_cents, balance_due_date, observed_at) VALUES (${connectionId}, ${user}, ${values.source ?? "acc-1"}, ${values.kind ?? "deposit"}, 'Conta corrente', ${values.limit ?? null}, ${values.due ?? null}, now())`,
    );
  }

  it("CA17: colunas, tipos e nulidade do modelo de dados", async () => {
    const rows = await columns("accounts");
    const byName = Object.fromEntries(
      rows.map((row) => [row.column_name, row]),
    );
    const expected: Record<string, [string, "YES" | "NO"]> = {
      id: ["uuid", "NO"],
      connection_id: ["uuid", "NO"],
      user_id: ["text", "NO"],
      source_account_id: ["text", "NO"],
      kind: ["text", "NO"],
      subtype: ["text", "YES"],
      name: ["text", "NO"],
      balance_cents: ["bigint", "YES"],
      available_balance_cents: ["bigint", "YES"],
      credit_limit_cents: ["bigint", "YES"],
      balance_due_date: ["date", "YES"],
      // SPEC-115: a fatura relevante de `GET /bills`.
      bill_total_cents: ["bigint", "YES"],
      bill_paid_cents: ["bigint", "YES"],
      bill_due_date: ["date", "YES"],
      bill_closing_date: ["date", "YES"],
      currency_code: ["text", "YES"],
      observed_at: ["timestamp with time zone", "NO"],
      created_at: ["timestamp with time zone", "NO"],
      updated_at: ["timestamp with time zone", "NO"],
    };
    expect(Object.keys(byName).sort()).toEqual(Object.keys(expected).sort());
    for (const [column, [type, nullable]] of Object.entries(expected)) {
      expect(byName[column]?.data_type, column).toBe(type);
      expect(byName[column]?.is_nullable, column).toBe(nullable);
    }

    const connection = await columns("connections");
    const status = connection.find(
      (row) => row.column_name === "accounts_status",
    );
    const syncedAt = connection.find(
      (row) => row.column_name === "accounts_synced_at",
    );
    expect(status?.data_type).toBe("text");
    expect(status?.is_nullable).toBe("YES");
    expect(syncedAt?.data_type).toBe("timestamp with time zone");
    expect(syncedAt?.is_nullable).toBe("YES");
  });

  it("CA17: índice único em (connection_id, source_account_id)", async () => {
    const index = await getDb().execute<{ indexdef: string }>(
      sql`SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'accounts_source_idx'`,
    );
    expect(index.rows[0]?.indexdef).toContain("UNIQUE");
    expect(index.rows[0]?.indexdef).toContain(
      "(connection_id, source_account_id)",
    );

    const connectionId = await seedConnection();
    await insertAccount(connectionId);
    await expect(insertAccount(connectionId)).rejects.toThrow();
  });

  it("CA17: CHECK de kind e dos campos de cartão", async () => {
    const connectionId = await seedConnection();
    await expect(
      insertAccount(connectionId, { kind: "savings" }),
    ).rejects.toThrow();
    await expect(
      insertAccount(connectionId, { source: "a2", limit: 1000 }),
    ).rejects.toThrow();
    await expect(
      insertAccount(connectionId, { source: "a3", due: "2026-12-20" }),
    ).rejects.toThrow();
    await insertAccount(connectionId, {
      source: "card",
      kind: "credit_card",
      limit: 500_000,
      due: "2026-12-20",
    });
  });

  it("CA17: CHECK de accounts_status em connections", async () => {
    const connectionId = await seedConnection();
    for (const value of ["ok", "not_authorized", "failed", null]) {
      await getDb().execute(
        sql`UPDATE connections SET accounts_status = ${value} WHERE id = ${connectionId}`,
      );
    }
    await expect(
      getDb().execute(
        sql`UPDATE connections SET accounts_status = 'pending' WHERE id = ${connectionId}`,
      ),
    ).rejects.toThrow();
  });

  it("CA17: apagar a conexão apaga as contas (FKs em cascata)", async () => {
    const fk = await getDb().execute<{ delete_rule: string }>(
      sql`SELECT rc.delete_rule FROM information_schema.referential_constraints rc JOIN information_schema.table_constraints tc ON rc.constraint_name = tc.constraint_name WHERE tc.table_name = 'accounts' AND tc.constraint_type = 'FOREIGN KEY'`,
    );
    expect(fk.rows.map((row) => row.delete_rule)).toEqual([
      "CASCADE",
      "CASCADE",
    ]);

    const connectionId = await seedConnection();
    await insertAccount(connectionId);
    await getDb().execute(
      sql`DELETE FROM connections WHERE id = ${connectionId}`,
    );
    const left = await getDb().execute<{ total: number }>(
      sql`SELECT count(*)::int AS total FROM accounts`,
    );
    expect(left.rows[0]?.total).toBe(0);
    await getDb().execute(sql`TRUNCATE TABLE "user" CASCADE`);
  });

  it("a migração 0017 só acrescenta", () => {
    const migration = readFileSync(
      resolve(__dirname, "../../drizzle/0017_accounts.sql"),
      "utf8",
    );
    expect(migration).not.toMatch(/\bDROP\b/);
    expect(migration).not.toMatch(/ALTER COLUMN/);
    expect(migration).toMatch(/CREATE TABLE "accounts"/);
  });
});

describe("reserva em preferences (SPEC-114 CA5)", () => {
  const user = "schema-reserve-user";

  it("CA5: linha nova fica com reserva 0 e o banco recusa reserva negativa", async () => {
    await getDb().execute(sql`TRUNCATE TABLE "user" CASCADE`);
    await getDb().execute(
      sql`INSERT INTO "user" (id, name, email) VALUES (${user}, 'Teste', 'reserva@example.test')`,
    );
    await getDb().execute(
      sql`INSERT INTO preferences (user_id) VALUES (${user})`,
    );
    const row = await getDb().execute<{ reserve_cents: string }>(
      sql`SELECT reserve_cents FROM preferences WHERE user_id = ${user}`,
    );
    expect(Number(row.rows[0]?.reserve_cents)).toBe(0);
    await getDb().execute(
      sql`UPDATE preferences SET reserve_cents = 200000 WHERE user_id = ${user}`,
    );
    await expect(
      getDb().execute(
        sql`UPDATE preferences SET reserve_cents = -1 WHERE user_id = ${user}`,
      ),
    ).rejects.toThrow();
    await getDb().execute(sql`TRUNCATE TABLE "user" CASCADE`);
  });

  it("a migração 0018 só acrescenta a coluna e o CHECK", () => {
    const migration = readFileSync(
      resolve(__dirname, "../../drizzle/0018_preferences_reserve.sql"),
      "utf8",
    );
    expect(migration).not.toMatch(/\bDROP\b/);
    expect(migration).not.toMatch(/ALTER COLUMN/);
    expect(migration).toMatch(
      /ADD COLUMN "reserve_cents" bigint DEFAULT 0 NOT NULL/,
    );
    expect(migration).toMatch(/preferences_reserve_cents_non_negative/);
  });
});

describe("estado dos cartões em connections (SPEC-115 CA16)", () => {
  const user = "schema-cards-user";

  async function seedConnection(): Promise<string> {
    await getDb().execute(sql`TRUNCATE TABLE "user" CASCADE`);
    await getDb().execute(
      sql`INSERT INTO "user" (id, name, email) VALUES (${user}, 'Teste', 'cartoes@example.test')`,
    );
    const result = await getDb().execute<{ id: string }>(
      sql`INSERT INTO connections (user_id, item_id, environment, status) VALUES (${user}, 'item-schema-cards', 'sandbox', 'UPDATED') RETURNING id`,
    );
    return result.rows[0]!.id;
  }

  it("CA16: credit_cards_status e credit_cards_synced_at são nulos por padrão", async () => {
    const connection = await columns("connections");
    const status = connection.find(
      (row) => row.column_name === "credit_cards_status",
    );
    const syncedAt = connection.find(
      (row) => row.column_name === "credit_cards_synced_at",
    );
    expect(status?.data_type).toBe("text");
    expect(status?.is_nullable).toBe("YES");
    expect(status?.column_default).toBeNull();
    expect(syncedAt?.data_type).toBe("timestamp with time zone");
    expect(syncedAt?.is_nullable).toBe("YES");
  });

  it("CA16: CHECK de credit_cards_status", async () => {
    const connectionId = await seedConnection();
    for (const value of ["ok", "not_authorized", "failed", null]) {
      await getDb().execute(
        sql`UPDATE connections SET credit_cards_status = ${value} WHERE id = ${connectionId}`,
      );
    }
    await expect(
      getDb().execute(
        sql`UPDATE connections SET credit_cards_status = 'pending' WHERE id = ${connectionId}`,
      ),
    ).rejects.toThrow();
  });

  it("CA16: a fatura só existe em cartão e sempre com vencimento", async () => {
    const connectionId = await seedConnection();
    const insert = (kind: string, total: number | null, due: string | null) =>
      getDb().execute(
        sql`INSERT INTO accounts (connection_id, user_id, source_account_id, kind, name, bill_total_cents, bill_due_date, observed_at)
            VALUES (${connectionId}, ${user}, ${`acc-${kind}-${total}-${due}`}, ${kind}, 'Conta', ${total}, ${due}, now())`,
      );
    await insert("credit_card", 1_000, "2026-12-20");
    await insert("credit_card", null, null);
    await expect(insert("deposit", 1_000, "2026-12-20")).rejects.toThrow();
    await expect(insert("deposit", null, "2026-12-20")).rejects.toThrow();
    await expect(insert("credit_card", 1_000, null)).rejects.toThrow();
  });

  it("CA16: a migração 0019 só acrescenta as colunas e o CHECK", () => {
    const migration = readFileSync(
      resolve(__dirname, "../../drizzle/0019_credit_cards_status.sql"),
      "utf8",
    );
    expect(migration).not.toMatch(/\bDROP\b/);
    expect(migration).not.toMatch(/ALTER COLUMN/);
    expect(migration).toMatch(/ADD COLUMN "credit_cards_status" text/);
    expect(migration).toMatch(
      /ADD COLUMN "credit_cards_synced_at" timestamp with time zone/,
    );
    expect(migration).toMatch(/connections_credit_cards_status_values/);
    for (const column of [
      /ADD COLUMN "bill_total_cents" bigint/,
      /ADD COLUMN "bill_paid_cents" bigint/,
      /ADD COLUMN "bill_due_date" date/,
      /ADD COLUMN "bill_closing_date" date/,
      /accounts_bill_only_on_cards/,
      /accounts_bill_needs_due_date/,
    ]) {
      expect(migration).toMatch(column);
    }
  });
});

describe("empréstimos (SPEC-116 CA16)", () => {
  const user = "schema-loans-user";

  async function seedConnection(): Promise<string> {
    await getDb().execute(sql`TRUNCATE TABLE "user" CASCADE`);
    await getDb().execute(
      sql`INSERT INTO "user" (id, name, email) VALUES (${user}, 'Teste', 'emprestimos@example.test')`,
    );
    const result = await getDb().execute<{ id: string }>(
      sql`INSERT INTO connections (user_id, item_id, environment, status) VALUES (${user}, 'item-schema-loans', 'sandbox', 'UPDATED') RETURNING id`,
    );
    return result.rows[0]!.id;
  }

  async function insertLoan(
    connectionId: string,
    values: {
      source?: string;
      balance?: number | null;
      installment?: number | null;
      rate?: number | null;
    } = {},
  ) {
    await getDb().execute(
      sql`INSERT INTO loans (connection_id, user_id, source_loan_id, product_name, outstanding_balance_cents, installment_cents, interest_rate, observed_at) VALUES (${connectionId}, ${user}, ${values.source ?? "loan-1"}, 'Crédito pessoal', ${values.balance ?? null}, ${values.installment ?? null}, ${values.rate ?? null}, now())`,
    );
  }

  it("CA16: colunas, tipos e nulidade do modelo de dados", async () => {
    const rows = await columns("loans");
    const byName = Object.fromEntries(
      rows.map((row) => [row.column_name, row]),
    );
    const expected: Record<string, [string, "YES" | "NO"]> = {
      id: ["uuid", "NO"],
      connection_id: ["uuid", "NO"],
      user_id: ["text", "NO"],
      source_loan_id: ["text", "NO"],
      product_name: ["text", "NO"],
      outstanding_balance_cents: ["bigint", "YES"],
      installment_cents: ["bigint", "YES"],
      interest_rate: ["numeric", "YES"],
      next_due_date: ["date", "YES"],
      maturity_date: ["date", "YES"],
      currency_code: ["text", "YES"],
      observed_at: ["timestamp with time zone", "NO"],
      created_at: ["timestamp with time zone", "NO"],
      updated_at: ["timestamp with time zone", "NO"],
    };
    expect(Object.keys(byName).sort()).toEqual(Object.keys(expected).sort());
    for (const [column, [type, nullable]] of Object.entries(expected)) {
      expect(byName[column]?.data_type, column).toBe(type);
      expect(byName[column]?.is_nullable, column).toBe(nullable);
    }

    const connection = await columns("connections");
    const status = connection.find((row) => row.column_name === "loans_status");
    const syncedAt = connection.find(
      (row) => row.column_name === "loans_synced_at",
    );
    expect(status?.data_type).toBe("text");
    expect(status?.is_nullable).toBe("YES");
    expect(status?.column_default).toBeNull();
    expect(syncedAt?.data_type).toBe("timestamp with time zone");
    expect(syncedAt?.is_nullable).toBe("YES");
  });

  it("CA16: índice único em (connection_id, source_loan_id) e índice em user_id", async () => {
    const indexes = await getDb().execute<{
      indexname: string;
      indexdef: string;
    }>(
      sql`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'loans'`,
    );
    const byName = Object.fromEntries(
      indexes.rows.map((row) => [row.indexname, row.indexdef]),
    );
    expect(byName.loans_source_idx).toContain("UNIQUE");
    expect(byName.loans_source_idx).toContain(
      "(connection_id, source_loan_id)",
    );
    expect(byName.loans_user_id_idx).toContain("(user_id)");

    const connectionId = await seedConnection();
    await insertLoan(connectionId);
    await expect(insertLoan(connectionId)).rejects.toThrow();
  });

  it("CA16: CHECK de valores não negativos", async () => {
    const connectionId = await seedConnection();
    await insertLoan(connectionId, {
      source: "ok",
      balance: 0,
      installment: 0,
      rate: 0,
    });
    await expect(
      insertLoan(connectionId, { source: "b", balance: -1 }),
    ).rejects.toThrow();
    await expect(
      insertLoan(connectionId, { source: "i", installment: -1 }),
    ).rejects.toThrow();
    await expect(
      insertLoan(connectionId, { source: "r", rate: -0.1 }),
    ).rejects.toThrow();
  });

  it("CA16: CHECK de loans_status em connections", async () => {
    const connectionId = await seedConnection();
    for (const value of ["ok", "not_authorized", "failed", null]) {
      await getDb().execute(
        sql`UPDATE connections SET loans_status = ${value} WHERE id = ${connectionId}`,
      );
    }
    await expect(
      getDb().execute(
        sql`UPDATE connections SET loans_status = 'pending' WHERE id = ${connectionId}`,
      ),
    ).rejects.toThrow();
  });

  it("CA16: apagar a conexão apaga os empréstimos (FKs em cascata)", async () => {
    const fk = await getDb().execute<{ delete_rule: string }>(
      sql`SELECT rc.delete_rule FROM information_schema.referential_constraints rc JOIN information_schema.table_constraints tc ON rc.constraint_name = tc.constraint_name WHERE tc.table_name = 'loans' AND tc.constraint_type = 'FOREIGN KEY'`,
    );
    expect(fk.rows.map((row) => row.delete_rule)).toEqual([
      "CASCADE",
      "CASCADE",
    ]);
    const connectionId = await seedConnection();
    await insertLoan(connectionId);
    await getDb().execute(
      sql`DELETE FROM connections WHERE id = ${connectionId}`,
    );
    const left = await getDb().execute<{ total: number }>(
      sql`SELECT count(*)::int AS total FROM loans`,
    );
    expect(left.rows[0]?.total).toBe(0);
    await getDb().execute(sql`TRUNCATE TABLE "user" CASCADE`);
  });

  it("CA16: a migração 0020 só acrescenta", () => {
    const migration = readFileSync(
      resolve(__dirname, "../../drizzle/0020_loans.sql"),
      "utf8",
    );
    expect(migration).not.toMatch(/\bDROP\b/);
    expect(migration).not.toMatch(/ALTER COLUMN/);
    expect(migration).toMatch(/CREATE TABLE "loans"/);
    expect(migration).toMatch(/ADD COLUMN "loans_status" text/);
    expect(migration).toMatch(
      /ADD COLUMN "loans_synced_at" timestamp with time zone/,
    );
    expect(migration).toMatch(/connections_loans_status_values/);
  });
});

describe("fluxo de caixa do mês (SPEC-117 CA17)", () => {
  const user = "schema-cash-flow-user";

  async function seedAccount(): Promise<{
    connectionId: string;
    accountId: string;
  }> {
    await getDb().execute(sql`TRUNCATE TABLE "user" CASCADE`);
    await getDb().execute(
      sql`INSERT INTO "user" (id, name, email) VALUES (${user}, 'Teste', 'fluxo@example.test')`,
    );
    const connection = await getDb().execute<{ id: string }>(
      sql`INSERT INTO connections (user_id, item_id, environment, status) VALUES (${user}, 'item-schema-cash-flow', 'sandbox', 'UPDATED') RETURNING id`,
    );
    const connectionId = connection.rows[0]!.id;
    const account = await getDb().execute<{ id: string }>(
      sql`INSERT INTO accounts (connection_id, user_id, source_account_id, kind, name, currency_code, observed_at) VALUES (${connectionId}, ${user}, 'acc-1', 'deposit', 'Conta', 'BRL', now()) RETURNING id`,
    );
    return { connectionId, accountId: account.rows[0]!.id };
  }

  async function insertTotal(
    accountId: string,
    values: { competence?: string; inflow?: number; outflow?: number } = {},
  ) {
    await getDb().execute(
      sql`INSERT INTO cash_flow_totals (account_id, user_id, competence, inflow_cents, outflow_cents, observed_at) VALUES (${accountId}, ${user}, ${values.competence ?? "2026-12"}, ${values.inflow ?? 0}, ${values.outflow ?? 0}, now())`,
    );
  }

  async function countTotals(): Promise<number> {
    const left = await getDb().execute<{ total: number }>(
      sql`SELECT count(*)::int AS total FROM cash_flow_totals`,
    );
    return left.rows[0]?.total ?? -1;
  }

  it("CA17: colunas, tipos e nulidade, sem coluna de transação", async () => {
    const rows = await columns("cash_flow_totals");
    const byName = Object.fromEntries(
      rows.map((row) => [row.column_name, row]),
    );
    const expected: Record<string, [string, "YES" | "NO"]> = {
      account_id: ["uuid", "NO"],
      user_id: ["text", "NO"],
      competence: ["text", "NO"],
      inflow_cents: ["bigint", "NO"],
      outflow_cents: ["bigint", "NO"],
      // Só contagens das lançadas e das sem categoria (RN-29).
      posted_count: ["integer", "NO"],
      uncategorized_count: ["integer", "NO"],
      observed_at: ["timestamp with time zone", "NO"],
    };
    expect(Object.keys(byName).sort()).toEqual(Object.keys(expected).sort());
    for (const [column, [type, nullable]] of Object.entries(expected)) {
      expect(byName[column]?.data_type, column).toBe(type);
      expect(byName[column]?.is_nullable, column).toBe(nullable);
    }

    const connection = await columns("connections");
    const status = connection.find(
      (row) => row.column_name === "transactions_status",
    );
    const syncedAt = connection.find(
      (row) => row.column_name === "transactions_synced_at",
    );
    expect(status?.data_type).toBe("text");
    expect(status?.is_nullable).toBe("YES");
    expect(status?.column_default).toBeNull();
    expect(syncedAt?.data_type).toBe("timestamp with time zone");
    expect(syncedAt?.is_nullable).toBe("YES");
  });

  it("CA17: chave primária (account_id, competence) e índice em user_id", async () => {
    const indexes = await getDb().execute<{
      indexname: string;
      indexdef: string;
    }>(
      sql`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'cash_flow_totals'`,
    );
    const defs = indexes.rows.map((row) => row.indexdef);
    expect(
      defs.some(
        (def) =>
          def.includes("UNIQUE") && def.includes("(account_id, competence)"),
      ),
    ).toBe(true);
    expect(
      indexes.rows.find(
        (row) => row.indexname === "cash_flow_totals_user_id_idx",
      )?.indexdef,
    ).toContain("(user_id)");

    const { accountId } = await seedAccount();
    await insertTotal(accountId);
    await expect(insertTotal(accountId)).rejects.toThrow();
    await insertTotal(accountId, { competence: "2026-11" });
  });

  it("CA17: CHECK de competência e de valores não negativos", async () => {
    const { accountId } = await seedAccount();
    for (const competence of ["2026-13", "2026-1", "26-12", "2026-00", "x"]) {
      await expect(insertTotal(accountId, { competence })).rejects.toThrow();
    }
    await expect(
      insertTotal(accountId, { competence: "2026-01", inflow: -1 }),
    ).rejects.toThrow();
    await expect(
      insertTotal(accountId, { competence: "2026-02", outflow: -1 }),
    ).rejects.toThrow();
    await insertTotal(accountId, { competence: "2026-03" });
    expect(await countTotals()).toBe(1);
  });

  it("CA17: CHECK de transactions_status em connections", async () => {
    const { connectionId } = await seedAccount();
    for (const value of ["ok", "not_authorized", "failed", null]) {
      await getDb().execute(
        sql`UPDATE connections SET transactions_status = ${value} WHERE id = ${connectionId}`,
      );
    }
    await expect(
      getDb().execute(
        sql`UPDATE connections SET transactions_status = 'pending' WHERE id = ${connectionId}`,
      ),
    ).rejects.toThrow();
  });

  it("CA17: apagar a conta ou a conexão apaga os totais (FKs em cascata)", async () => {
    const fk = await getDb().execute<{ delete_rule: string }>(
      sql`SELECT rc.delete_rule FROM information_schema.referential_constraints rc JOIN information_schema.table_constraints tc ON rc.constraint_name = tc.constraint_name WHERE tc.table_name = 'cash_flow_totals' AND tc.constraint_type = 'FOREIGN KEY'`,
    );
    expect(fk.rows.map((row) => row.delete_rule)).toEqual([
      "CASCADE",
      "CASCADE",
    ]);
    let seeded = await seedAccount();
    await insertTotal(seeded.accountId);
    await getDb().execute(
      sql`DELETE FROM accounts WHERE id = ${seeded.accountId}`,
    );
    expect(await countTotals()).toBe(0);

    seeded = await seedAccount();
    await insertTotal(seeded.accountId);
    await getDb().execute(
      sql`DELETE FROM connections WHERE id = ${seeded.connectionId}`,
    );
    expect(await countTotals()).toBe(0);
    await getDb().execute(sql`TRUNCATE TABLE "user" CASCADE`);
  });

  it("CA17: a migração 0021 só acrescenta", () => {
    const migration = readFileSync(
      resolve(__dirname, "../../drizzle/0021_cash_flow_totals.sql"),
      "utf8",
    );
    expect(migration).not.toMatch(/\bDROP\b/);
    expect(migration).not.toMatch(/ALTER COLUMN/);
    expect(migration).toMatch(/CREATE TABLE "cash_flow_totals"/);
    expect(migration).toMatch(/ADD COLUMN "transactions_status" text/);
    expect(migration).toMatch(
      /ADD COLUMN "transactions_synced_at" timestamp with time zone/,
    );
    expect(migration).toMatch(/connections_transactions_status_values/);
  });
});

describe("falhas dos eventos do webhook (SPEC-119 CA1)", () => {
  const EVENT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const ITEM = "11111111-1111-4111-8111-111111111111";
  const TOKEN = "00000000-0000-4000-8000-000000000001";

  async function insertEvent(columnsSql: ReturnType<typeof sql>) {
    await getDb().execute(columnsSql);
  }

  async function reset() {
    await getDb().execute(sql`DELETE FROM open_finance_webhook_events`);
  }

  it("CA1: colunas attempts (padrão 1) e last_error, e índice em received_at", async () => {
    const rows = await columns("open_finance_webhook_events");
    const byName = Object.fromEntries(
      rows.map((row) => [row.column_name, row]),
    );
    expect(byName.attempts?.data_type).toBe("integer");
    expect(byName.attempts?.is_nullable).toBe("NO");
    expect(byName.attempts?.column_default).toBe("1");
    expect(byName.last_error?.data_type).toBe("text");
    expect(byName.last_error?.is_nullable).toBe("YES");

    const indexes = await getDb().execute<{
      indexname: string;
      indexdef: string;
    }>(
      sql`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'open_finance_webhook_events'`,
    );
    expect(
      indexes.rows.find(
        (row) =>
          row.indexname === "open_finance_webhook_events_received_at_idx",
      )?.indexdef,
    ).toContain("(received_at)");
  });

  it("CA1: evento gravado sem as colunas novas fica com attempts = 1 e last_error = null", async () => {
    await reset();
    // Mesmo INSERT do código anterior à migração: sem attempts nem last_error.
    await insertEvent(
      sql`INSERT INTO open_finance_webhook_events (event_id, event, item_id, status, claim_token) VALUES (${EVENT}, 'item/updated', ${ITEM}, 'processed', ${TOKEN})`,
    );
    const result = await getDb().execute<{
      attempts: number;
      last_error: string | null;
      status: string;
    }>(
      sql`SELECT attempts, last_error, status FROM open_finance_webhook_events WHERE event_id = ${EVENT}`,
    );
    expect(result.rows[0]).toEqual({
      attempts: 1,
      last_error: null,
      status: "processed",
    });
    await reset();
  });

  it("CA1: aceita failed com motivo da lista; recusa motivo fora da lista, failed sem motivo, motivo fora de failed e attempts < 1", async () => {
    await reset();
    for (const code of [
      "rate-limited",
      "provider-error",
      "item-not-found",
      "item-rejected",
      "sync-failed",
    ]) {
      await insertEvent(
        sql`INSERT INTO open_finance_webhook_events (event_id, event, item_id, status, claim_token, last_error) VALUES (${EVENT}, 'item/updated', ${ITEM}, 'failed', ${TOKEN}, ${code})`,
      );
      await reset();
    }
    const rejected = [
      sql`INSERT INTO open_finance_webhook_events (event_id, event, item_id, status, claim_token, last_error) VALUES (${EVENT}, 'item/updated', ${ITEM}, 'failed', ${TOKEN}, 'processing-timeout')`,
      sql`INSERT INTO open_finance_webhook_events (event_id, event, item_id, status, claim_token, last_error) VALUES (${EVENT}, 'item/updated', ${ITEM}, 'failed', ${TOKEN}, 'erro qualquer')`,
      sql`INSERT INTO open_finance_webhook_events (event_id, event, item_id, status, claim_token) VALUES (${EVENT}, 'item/updated', ${ITEM}, 'failed', ${TOKEN})`,
      sql`INSERT INTO open_finance_webhook_events (event_id, event, item_id, status, claim_token, last_error) VALUES (${EVENT}, 'item/updated', ${ITEM}, 'processed', ${TOKEN}, 'sync-failed')`,
      sql`INSERT INTO open_finance_webhook_events (event_id, event, item_id, status, claim_token, attempts) VALUES (${EVENT}, 'item/updated', ${ITEM}, 'processing', ${TOKEN}, 0)`,
      sql`INSERT INTO open_finance_webhook_events (event_id, event, item_id, status, claim_token) VALUES (${EVENT}, 'item/updated', ${ITEM}, 'released', ${TOKEN})`,
    ];
    for (const statement of rejected) {
      await expect(insertEvent(statement)).rejects.toThrow();
    }
  });

  it("CA1: a migração 0022 só troca o CHECK de status e acrescenta", () => {
    const migration = readFileSync(
      resolve(__dirname, "../../drizzle/0022_webhook_event_failures.sql"),
      "utf8",
    );
    expect(migration).not.toMatch(/DROP (TABLE|COLUMN|INDEX)/);
    expect(migration).not.toMatch(/ALTER COLUMN/);
    expect(migration).toMatch(
      /ADD COLUMN "attempts" integer DEFAULT 1 NOT NULL/,
    );
    expect(migration).toMatch(/ADD COLUMN "last_error" text/);
    expect(migration).toMatch(/open_finance_webhook_events_received_at_idx/);
    expect(migration).toMatch(/'processing', 'processed', 'failed'/);
  });
});

// O pool é fechado só no fim do arquivo: os blocos abaixo também usam o banco.
afterAll(async () => {
  await getPool().end();
});
