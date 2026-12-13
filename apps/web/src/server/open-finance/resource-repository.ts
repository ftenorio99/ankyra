import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { Database } from "../../db/client";
import { connections } from "../../db/schema";
import type { ResourceStatus, SyncedResource } from "./resource-sync";

/**
 * Persistência comum dos recursos do Open Finance (SPEC-113): o estado por
 * recurso em `connections` (`<recurso>_status`, `<recurso>_synced_at`) e a troca
 * monotônica do conjunto, sempre sob a mesma trava por `itemId` de
 * `saveAcquisition` (`pg_advisory_xact_lock`) e com `FOR UPDATE` na conexão.
 */

/** Colunas de estado de cada recurso. */
const RESOURCE_COLUMNS = {
  accounts: {
    status: connections.accountsStatus,
    syncedAt: connections.accountsSyncedAt,
    statusKey: "accountsStatus",
    syncedAtKey: "accountsSyncedAt",
  },
  credit_cards: {
    status: connections.creditCardsStatus,
    syncedAt: connections.creditCardsSyncedAt,
    statusKey: "creditCardsStatus",
    syncedAtKey: "creditCardsSyncedAt",
  },
  loans: {
    status: connections.loansStatus,
    syncedAt: connections.loansSyncedAt,
    statusKey: "loansStatus",
    syncedAtKey: "loansSyncedAt",
  },
  transactions: {
    status: connections.transactionsStatus,
    syncedAt: connections.transactionsSyncedAt,
    statusKey: "transactionsStatus",
    syncedAtKey: "transactionsSyncedAt",
  },
} as const satisfies Record<SyncedResource, unknown>;

/** Resultado da gravação de um conjunto. */
export type ResourceSaveResult = {
  status: "ok" | "unchanged" | "stale";
  count: number;
};

/** Abre a transação do item com a mesma trava de `saveAcquisition`. */
export function withItemLock<T>(
  db: Database,
  itemId: string,
  run: (tx: Database) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`open_finance:${itemId}`}, 0))`,
    );
    return run(tx as unknown as Database);
  });
}

/** A conexão não existe mais (apagada no meio da sincronização). */
export class ResourceConnectionMissingError extends Error {
  constructor() {
    super("conexão inexistente");
    this.name = "ResourceConnectionMissingError";
  }
}

/**
 * Grava só `<recurso>_status` (`not_authorized` ou `failed`). Com a data do
 * snapshot (`observedAt`), não rebaixa o estado quando ela é anterior ao
 * `<recurso>_synced_at` gravado: um snapshot velho que chega depois de um
 * conjunto novo `ok` não muda nada. Sem data, grava como antes.
 */
export async function recordResourceStatus(
  db: Database,
  input: {
    itemId: string;
    connectionId: string;
    resource: SyncedResource;
    status: Exclude<ResourceStatus, "ok">;
    observedAt: Date | null;
  },
): Promise<void> {
  const columns = RESOURCE_COLUMNS[input.resource];
  const notOlder =
    input.observedAt === null
      ? undefined
      : or(isNull(columns.syncedAt), lte(columns.syncedAt, input.observedAt));
  await withItemLock(db, input.itemId, async (tx) => {
    await tx
      .update(connections)
      .set({ [columns.statusKey]: input.status, updatedAt: new Date() })
      .where(and(eq(connections.id, input.connectionId), notOlder));
  });
}

/**
 * Troca o conjunto de um recurso com monotonicidade por `<recurso>_synced_at`:
 * data anterior à gravada → `stale` (nada muda); igual → `unchanged` (só o
 * estado vai para `ok`); posterior ou sem data gravada → `replace` roda e o
 * estado e a data são atualizados. Tudo na mesma transação travada.
 */
export async function saveResourceSet(
  db: Database,
  input: {
    itemId: string;
    connectionId: string;
    resource: SyncedResource;
    observedAt: Date;
    replace: (tx: Database) => Promise<number>;
    count: (tx: Database) => Promise<number>;
  },
): Promise<ResourceSaveResult> {
  const columns = RESOURCE_COLUMNS[input.resource];
  return withItemLock(db, input.itemId, async (tx) => {
    const [existing] = await tx
      .select({ syncedAt: columns.syncedAt })
      .from(connections)
      .where(eq(connections.id, input.connectionId))
      .for("update");
    if (!existing) throw new ResourceConnectionMissingError();

    const incoming = input.observedAt.getTime();
    const current = existing.syncedAt?.getTime() ?? null;
    if (current !== null && incoming < current) {
      return { status: "stale", count: await input.count(tx) };
    }
    if (current !== null && incoming === current) {
      await tx
        .update(connections)
        .set({ [columns.statusKey]: "ok", updatedAt: new Date() })
        .where(eq(connections.id, input.connectionId));
      return { status: "unchanged", count: await input.count(tx) };
    }
    const total = await input.replace(tx);
    await tx
      .update(connections)
      .set({
        [columns.statusKey]: "ok",
        [columns.syncedAtKey]: input.observedAt,
        updatedAt: new Date(),
      })
      .where(eq(connections.id, input.connectionId));
    return { status: "ok", count: total };
  });
}
