import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { createApiKeyAttempts } from "./attempts";

const db = getDb();
const attempts = createApiKeyAttempts(db);
const IP = "203.0.113.9";
const T0 = new Date("2026-12-14T12:00:00Z");
const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000);

beforeEach(async () => {
  await db.execute(sql`DELETE FROM rate_limit WHERE key LIKE 'api-key:%'`);
});

afterAll(async () => {
  await db.execute(sql`DELETE FROM rate_limit WHERE key LIKE 'api-key:%'`);
});

describe("limite de chaves inválidas por IP (SPEC-95 CA12)", () => {
  it("bloqueia na 11ª requisição, com os segundos que faltam, e libera depois da janela", async () => {
    for (let i = 0; i < 10; i += 1) {
      expect(await attempts.blockedFor(IP, at(i))).toBeNull();
      await attempts.recordFailure(IP, at(0));
    }
    expect(await attempts.blockedFor(IP, at(20))).toBe(40);
    expect(await attempts.blockedFor("198.51.100.1", at(20))).toBeNull();
    expect(await attempts.blockedFor(IP, at(60))).toBeNull();
  });

  it("depois da janela, a próxima falha abre uma janela nova com contagem 1", async () => {
    for (let i = 0; i < 10; i += 1) await attempts.recordFailure(IP, at(0));
    await attempts.recordFailure(IP, at(61));
    expect(await attempts.blockedFor(IP, at(62))).toBeNull();
    for (let i = 0; i < 9; i += 1) await attempts.recordFailure(IP, at(62));
    expect(await attempts.blockedFor(IP, at(63))).not.toBeNull();
  });

  it("conta falhas simultâneas sem perder nenhuma", async () => {
    await Promise.all(
      Array.from({ length: 10 }, () => attempts.recordFailure(IP, at(0))),
    );
    expect(await attempts.blockedFor(IP, at(1))).not.toBeNull();
  });
});
