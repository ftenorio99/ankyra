import { NextResponse } from "next/server";
import type { Database } from "../../db/client";
import type { OpenFinanceSyncJobResponse } from "../contracts/open-finance";
import { recordFailure, recordSuccess } from "../market-data/freshness";
import type { PluggyClient } from "./client";
import type { PluggyConfig } from "./config";
import { syncConnection } from "./connection";
import { listConnectionsByEnvironment } from "./repository";

const PENDING_STATUSES = new Set([
  "UPDATING",
  "WAITING_USER_INPUT",
  "WAITING_USER_ACTION",
]);

export type SyncJobDeps = {
  readConfig: () => PluggyConfig | null;
  createClient: (config: PluggyConfig) => PluggyClient;
  db: Database;
  now?: () => Date;
};

/**
 * Rotina periódica de sincronização Open Finance: solicita atualização
 * assíncrona (`PATCH /items/{id}`) e reconsulta via `syncConnection`.
 */
export async function runOpenFinanceSyncJob(
  deps: SyncJobDeps,
): Promise<OpenFinanceSyncJobResponse> {
  const config = deps.readConfig();
  if (config === null) {
    throw new Error("agregador-nao-configurado");
  }

  const now = deps.now ?? (() => new Date());
  const client = deps.createClient(config);
  const rows = await listConnectionsByEnvironment(deps.db, config.environment);

  let acquired = 0;
  let pending = 0;
  let failed = 0;

  for (const row of rows) {
    try {
      await client.updateItem(row.itemId);
      const result = await syncConnection({
        userId: row.userId,
        itemId: row.itemId,
        config,
        client,
        db: deps.db,
        now,
      });
      if (result.acquired) {
        acquired += 1;
      } else if (
        PENDING_STATUSES.has(result.connection.status) ||
        result.connection.executionStatus === "USER_AUTHORIZATION_PENDING"
      ) {
        pending += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }

  if (acquired > 0) {
    await recordSuccess(deps.db, {
      source: "open_finance",
      at: now(),
      coversUntil: null,
    });
  } else if (rows.length > 0 && failed > 0 && pending === 0) {
    await recordFailure(deps.db, {
      source: "open_finance",
      at: now(),
      error: "sync-failed",
    });
  }

  return {
    processed: rows.length,
    acquired,
    pending,
    failed,
  };
}

/** Handler HTTP de `POST /api/jobs/open-finance`. */
export async function handleOpenFinanceSyncJob(
  deps: SyncJobDeps,
): Promise<Response> {
  const config = deps.readConfig();
  if (config === null) {
    return NextResponse.json(
      {
        erro: {
          codigo: "agregador-nao-configurado",
          mensagem: "O agregador não está configurado.",
        },
      },
      { status: 503 },
    );
  }
  const summary = await runOpenFinanceSyncJob({
    ...deps,
    readConfig: () => config,
  });
  return NextResponse.json(summary);
}
