import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb, getPool } from "../../db/client";
import { createLessonReadsRepository } from "./repository";

const userId = "lesson-reads-test-user";
const first = new Date("2026-11-26T12:00:00.000Z");
const later = new Date("2026-11-27T12:00:00.000Z");

describe("repositório das lições lidas (SPEC-78 CA5)", () => {
  const repository = () => createLessonReadsRepository(getDb());

  beforeAll(async () => {
    // O índice single_user permite um usuário só: a tabela fica vazia antes.
    await getDb().execute(sql`TRUNCATE TABLE "user" CASCADE`);
    await getDb().execute(
      sql`INSERT INTO "user" (id, name, email) VALUES (${userId}, 'Teste', 'lessons@example.test')`,
    );
  });

  beforeEach(async () => {
    await getDb().execute(sql`DELETE FROM lesson_reads`);
  });

  afterAll(async () => {
    await getDb().execute(sql`DELETE FROM "user" WHERE id = ${userId}`);
    await getPool().end();
  });

  it("marcar duas vezes ao mesmo tempo deixa uma linha só", async () => {
    await Promise.all([
      repository().markRead(userId, "licao", first),
      repository().markRead(userId, "licao", later),
    ]);
    expect(await repository().listReads(userId)).toHaveLength(1);
  });

  it("marcar de novo mantém o instante original", async () => {
    await repository().markRead(userId, "licao", first);
    const again = await repository().markRead(userId, "licao", later);
    expect(again).toEqual({ slug: "licao", readAt: first });
  });

  it("desmarcar apaga só a lição pedida e aceita repetição", async () => {
    await repository().markRead(userId, "a", first);
    await repository().markRead(userId, "b", first);
    await repository().unmarkRead(userId, "a");
    await repository().unmarkRead(userId, "a");
    expect(await repository().listReads(userId)).toEqual([
      { slug: "b", readAt: first },
    ]);
  });
});
