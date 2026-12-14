import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import type { Database } from "../../db/client";
import { apiKeys } from "../../db/schema";

/** Linha de `api_keys` sem o hash. */
export type ApiKeyRow = {
  id: string;
  name: string;
  prefix: string;
  createdAt: Date;
  lastUsedAt: Date | null;
};

export type NewApiKey = {
  userId: string;
  name: string;
  prefix: string;
  keyHash: string;
  now: Date;
};

/** Mínimo de tempo entre duas gravações de `last_used_at` da mesma chave. */
export const LAST_USED_INTERVAL_MS = 60_000;

export type ApiKeysRepository = {
  create(input: NewApiKey): Promise<ApiKeyRow>;
  /** Só as ativas, da mais nova para a mais antiga. */
  listActive(userId: string): Promise<ApiKeyRow[]>;
  /** `false` se a chave não existe, é de outro usuário ou já foi revogada. */
  revoke(userId: string, id: string, now: Date): Promise<boolean>;
  /** Dono e id da chave ativa com esse hash; `null` se não há. */
  findActiveByHash(
    keyHash: string,
  ): Promise<{ id: string; userId: string } | null>;
  /** Grava o uso, no máximo uma vez a cada 60 segundos por chave. */
  touchLastUsed(id: string, now: Date): Promise<void>;
};

const columns = {
  id: apiKeys.id,
  name: apiKeys.name,
  prefix: apiKeys.prefix,
  createdAt: apiKeys.createdAt,
  lastUsedAt: apiKeys.lastUsedAt,
};

export function createApiKeysRepository(db: Database): ApiKeysRepository {
  return {
    async create({ userId, name, prefix, keyHash, now }) {
      const [row] = await db
        .insert(apiKeys)
        .values({ userId, name, prefix, keyHash, createdAt: now })
        .returning(columns);
      if (row === undefined) throw new Error("insert sem linha");
      return row;
    },
    listActive(userId) {
      return db
        .select(columns)
        .from(apiKeys)
        .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
        .orderBy(desc(apiKeys.createdAt), desc(apiKeys.id));
    },
    async revoke(userId, id, now) {
      const rows = await db
        .update(apiKeys)
        .set({ revokedAt: now })
        .where(
          and(
            eq(apiKeys.id, id),
            eq(apiKeys.userId, userId),
            isNull(apiKeys.revokedAt),
          ),
        )
        .returning({ id: apiKeys.id });
      return rows.length > 0;
    },
    async findActiveByHash(keyHash) {
      const [row] = await db
        .select({ id: apiKeys.id, userId: apiKeys.userId })
        .from(apiKeys)
        .where(and(eq(apiKeys.keyHash, keyHash), isNull(apiKeys.revokedAt)))
        .limit(1);
      return row ?? null;
    },
    async touchLastUsed(id, now) {
      await db
        .update(apiKeys)
        .set({ lastUsedAt: now })
        .where(
          and(
            eq(apiKeys.id, id),
            or(
              isNull(apiKeys.lastUsedAt),
              lt(
                apiKeys.lastUsedAt,
                new Date(now.getTime() - LAST_USED_INTERVAL_MS),
              ),
            ),
          ),
        );
    },
  };
}
