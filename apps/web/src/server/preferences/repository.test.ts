import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { createPreferencesRepository } from "./repository";

const db = getDb();
const USER = "preferences-repo-user";
const NOW = new Date("2026-12-13T12:00:00Z");

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'prefs@example.test')`,
  );
});

afterEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
});

afterAll(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
});

describe("repositório de preferências: reserva (SPEC-114 CA6)", () => {
  it("CA6: sem linha, a reserva é 0", async () => {
    const row = await createPreferencesRepository(db).read(USER);
    expect(row.reserveCents).toBe(0);
  });

  it("CA6: grava a reserva sem mexer nos outros campos e a lê de volta", async () => {
    const repository = createPreferencesRepository(db);
    await repository.update(USER, { defaultContributionCents: 300_000 }, NOW);
    const saved = await repository.update(USER, { reserveCents: 200_000 }, NOW);
    expect(saved.reserveCents).toBe(200_000);
    expect(saved.defaultContributionCents).toBe(300_000);
    expect((await repository.read(USER)).reserveCents).toBe(200_000);
  });

  it("CA5: o banco recusa reserva negativa mesmo sem passar pela validação", async () => {
    const repository = createPreferencesRepository(db);
    await expect(
      repository.update(USER, { reserveCents: -1 }, NOW),
    ).rejects.toThrow();
  });
});
