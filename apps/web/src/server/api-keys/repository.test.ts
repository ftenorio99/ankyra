import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { apiKeyPrefix, generateApiKey, hashApiKey } from "./key";
import { createApiKeysRepository } from "./repository";

const db = getDb();
const repository = createApiKeysRepository(db);
const USER = "api-keys-repo-user";
const T0 = new Date("2026-12-14T12:00:00Z");
const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000);

async function create(name: string, now = T0) {
  const key = generateApiKey();
  const row = await repository.create({
    userId: USER,
    name,
    prefix: apiKeyPrefix(key),
    keyHash: hashApiKey(key),
    now,
  });
  return { key, row };
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'keys@example.test')`,
  );
});

afterAll(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
});

describe("repositório de chaves de API (SPEC-95)", () => {
  it("CA3: guarda o hash e o prefixo, e a chave completa não aparece em nenhuma coluna", async () => {
    const { key, row } = await create("notebook");
    const result = await db.execute<Record<string, unknown>>(
      sql`SELECT * FROM api_keys WHERE id = ${row.id}`,
    );
    const stored = result.rows[0] ?? {};
    expect(stored.key_hash).toBe(hashApiKey(key));
    expect(stored.prefix).toBe(key.slice(0, 8));
    expect(stored.scope).toBe("read");
    expect(JSON.stringify(stored)).not.toContain(key);
  });

  it("CA3: o banco recusa escopo diferente de read e hash repetido", async () => {
    const { key } = await create("a");
    await expect(
      db.execute(
        sql`INSERT INTO api_keys (user_id, name, prefix, key_hash, scope) VALUES (${USER}, 'x', 'ank_xxxx', 'h1', 'write')`,
      ),
    ).rejects.toThrow();
    await expect(
      db.execute(
        sql`INSERT INTO api_keys (user_id, name, prefix, key_hash) VALUES (${USER}, 'x', 'ank_xxxx', ${hashApiKey(key)})`,
      ),
    ).rejects.toThrow();
  });

  it("CA4: lista só as ativas, da mais nova para a mais antiga", async () => {
    const first = await create("um", at(0));
    await create("dois", at(10));
    await create("tres", at(20));
    await repository.revoke(USER, first.row.id, at(30));
    const rows = await repository.listActive(USER);
    expect(rows.map((row) => row.name)).toEqual(["tres", "dois"]);
    expect(await repository.listActive("outro")).toEqual([]);
  });

  it("CA5: revoga uma vez; depois a chave não é mais encontrada", async () => {
    const { key, row } = await create("notebook");
    expect(await repository.findActiveByHash(hashApiKey(key))).toEqual({
      id: row.id,
      userId: USER,
    });
    expect(await repository.revoke("outro", row.id, T0)).toBe(false);
    expect(await repository.revoke(USER, row.id, T0)).toBe(true);
    expect(await repository.revoke(USER, row.id, T0)).toBe(false);
    expect(await repository.findActiveByHash(hashApiKey(key))).toBeNull();
    const kept = await db.execute(
      sql`SELECT revoked_at FROM api_keys WHERE id = ${row.id}`,
    );
    expect(kept.rows).toHaveLength(1);
  });

  it("CA13: grava o último uso no máximo uma vez a cada 60 segundos", async () => {
    const { row } = await create("notebook");
    await repository.touchLastUsed(row.id, at(0));
    await repository.touchLastUsed(row.id, at(30));
    expect((await repository.listActive(USER))[0]?.lastUsedAt).toEqual(at(0));
    await repository.touchLastUsed(row.id, at(61));
    expect((await repository.listActive(USER))[0]?.lastUsedAt).toEqual(at(61));
  });

  it("apagar o usuário apaga as chaves", async () => {
    await create("notebook");
    await db.execute(sql`DELETE FROM "user" WHERE id = ${USER}`);
    const result = await db.execute(sql`SELECT 1 FROM api_keys`);
    expect(result.rows).toHaveLength(0);
  });
});
