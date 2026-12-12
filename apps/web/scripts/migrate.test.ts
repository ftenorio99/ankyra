import { describe, expect, it } from "vitest";
import { testDatabaseUrl } from "../test/test-url.mts";
import { migrationsFolder, runMigrations } from "./migrate.mjs";

describe("scripts/migrate.mjs (SPEC-92 CA2)", () => {
  it("CA2: aplica as migrações de forma idempotente no banco de teste", async () => {
    await runMigrations({ DATABASE_URL: testDatabaseUrl() });
    await expect(
      runMigrations({ DATABASE_URL: testDatabaseUrl() }),
    ).resolves.toBeUndefined();
  });

  it("CA2: rejeita sem DATABASE_URL", async () => {
    await expect(runMigrations({})).rejects.toThrow("DATABASE_URL");
  });

  it("CA2: rejeita com banco inacessível, sem expor a URL", async () => {
    const url = "postgres://ankyra:senha-secreta@127.0.0.1:1/ankyra";
    const error = await runMigrations({ DATABASE_URL: url }).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(Error);
    expect(String((error as Error).message)).not.toContain("senha-secreta");
  });

  it("usa MIGRATIONS_DIR quando definida", () => {
    expect(migrationsFolder({ MIGRATIONS_DIR: "/app/drizzle" })).toBe(
      "/app/drizzle",
    );
    expect(migrationsFolder({})).toMatch(/apps\/web\/drizzle$/);
  });
});
