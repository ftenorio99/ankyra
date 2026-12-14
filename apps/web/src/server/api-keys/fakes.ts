import type { ApiKeyAttempts } from "./attempts";
import { ATTEMPT_LIMIT, ATTEMPT_WINDOW_MS } from "./attempts";
import {
  LAST_USED_INTERVAL_MS,
  type ApiKeyRow,
  type ApiKeysRepository,
} from "./repository";

type Stored = ApiKeyRow & {
  userId: string;
  keyHash: string;
  revokedAt: Date | null;
};

/** Repositório em memória com a mesma regra do real, para os testes sem banco. */
export function fakeApiKeysRepository() {
  const rows: Stored[] = [];
  let counter = 0;
  const repository: ApiKeysRepository = {
    async create({ userId, name, prefix, keyHash, now }) {
      counter += 1;
      const row: Stored = {
        id: `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`,
        userId,
        name,
        prefix,
        keyHash,
        createdAt: now,
        lastUsedAt: null,
        revokedAt: null,
      };
      rows.push(row);
      return { ...row };
    },
    async listActive(userId) {
      return rows
        .filter((row) => row.userId === userId && row.revokedAt === null)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((row) => ({ ...row }));
    },
    async revoke(userId, id, now) {
      const row = rows.find(
        (item) =>
          item.id === id && item.userId === userId && item.revokedAt === null,
      );
      if (row === undefined) return false;
      row.revokedAt = now;
      return true;
    },
    async findActiveByHash(keyHash) {
      const row = rows.find(
        (item) => item.keyHash === keyHash && item.revokedAt === null,
      );
      return row === undefined ? null : { id: row.id, userId: row.userId };
    },
    async touchLastUsed(id, now) {
      const row = rows.find((item) => item.id === id);
      if (
        row !== undefined &&
        (row.lastUsedAt === null ||
          row.lastUsedAt.getTime() < now.getTime() - LAST_USED_INTERVAL_MS)
      ) {
        row.lastUsedAt = now;
      }
    },
  };
  return { repository, rows };
}

/** Limite de tentativas em memória, na mesma janela fixa do real. */
export function fakeApiKeyAttempts(): ApiKeyAttempts {
  const buckets = new Map<string, { count: number; start: number }>();
  return {
    async blockedFor(ip, now) {
      const bucket = buckets.get(ip);
      if (bucket === undefined || bucket.count < ATTEMPT_LIMIT) return null;
      const end = bucket.start + ATTEMPT_WINDOW_MS;
      return end <= now.getTime()
        ? null
        : Math.ceil((end - now.getTime()) / 1000);
    },
    async recordFailure(ip, now) {
      const bucket = buckets.get(ip);
      if (
        bucket === undefined ||
        bucket.start + ATTEMPT_WINDOW_MS <= now.getTime()
      ) {
        buckets.set(ip, { count: 1, start: now.getTime() });
      } else {
        bucket.count += 1;
      }
    },
  };
}
