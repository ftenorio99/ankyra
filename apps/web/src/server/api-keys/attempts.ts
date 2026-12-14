import { sql } from "drizzle-orm";
import type { Database } from "../../db/client";

export const ATTEMPT_LIMIT = 10;
export const ATTEMPT_WINDOW_MS = 60_000;

/** Limite de chaves inválidas por IP, em janela fixa. */
export type ApiKeyAttempts = {
  /** Segundos até a janela abrir, ou `null` se o IP ainda pode tentar. */
  blockedFor(ip: string, now: Date): Promise<number | null>;
  /** Conta uma chave inválida do IP. */
  recordFailure(ip: string, now: Date): Promise<void>;
};

/**
 * Guarda os contadores na tabela `rate_limit` do Better Auth, com a chave
 * `api-key:<ip>`: sobrevivem a reinício (ADR 0009). `last_request` marca o
 * começo da janela, e o incremento é atômico.
 */
export function createApiKeyAttempts(db: Database): ApiKeyAttempts {
  return {
    async blockedFor(ip, now) {
      const result = await db.execute<{ count: number; last_request: string }>(
        sql`SELECT count, last_request FROM rate_limit WHERE key = ${`api-key:${ip}`}`,
      );
      const row = result.rows[0];
      if (row === undefined) return null;
      const windowEnd = Number(row.last_request) + ATTEMPT_WINDOW_MS;
      if (row.count < ATTEMPT_LIMIT || windowEnd <= now.getTime()) return null;
      return Math.max(1, Math.ceil((windowEnd - now.getTime()) / 1000));
    },
    async recordFailure(ip, now) {
      const at = now.getTime();
      const expired = sql`rate_limit.last_request <= ${at - ATTEMPT_WINDOW_MS}`;
      await db.execute(sql`
        INSERT INTO rate_limit (id, key, count, last_request)
        VALUES (${crypto.randomUUID()}, ${`api-key:${ip}`}, 1, ${at})
        ON CONFLICT (key) DO UPDATE SET
          count = CASE WHEN ${expired} THEN 1 ELSE rate_limit.count + 1 END,
          last_request = CASE WHEN ${expired} THEN ${at} ELSE rate_limit.last_request END
      `);
    },
  };
}
