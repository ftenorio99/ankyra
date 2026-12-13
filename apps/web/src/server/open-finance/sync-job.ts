import { NextResponse } from "next/server";
import type { Database } from "../../db/client";
import type { OpenFinanceSyncJobResponse } from "../contracts/open-finance";
import {
  recordAttempt,
  recordFailure,
  recordSuccess,
} from "../market-data/freshness";
import type { PluggyClient } from "./client";
import type { PluggyConfig } from "./config";
import { syncConnection } from "./connection";
import { listConnectionsByEnvironment } from "./repository";

const PENDING_STATUSES = new Set([
  "UPDATING",
  "WAITING_USER_INPUT",
  "WAITING_USER_ACTION",
]);

function isRateLimitError(error: unknown): boolean {
  return (
    error instanceof Error && (error as { status?: number }).status === 429
  );
}

export type SyncJobDeps = {
  readConfig: () => PluggyConfig | null;
  createClient: (config: PluggyConfig) => PluggyClient;
  db: Database;
  now?: () => Date;
};

/**
 * Rotina periódica de reconciliação Open Finance sobre o *auto-sync* nativo da
 * Pluggy: consulta `GET /items/{id}` via `syncConnection` sem disparar `PATCH`
 * em lote, trata `429` e diferencia sucesso, dados já conhecidos, pendência e falha.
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
  let unchanged = 0;
  let pending = 0;
  let failed = 0;
  let skipped = 0;
  let rateLimited = false;
  let maxSyncedAt: Date | null = null;

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    try {
      const result = await syncConnection({
        userId: row.userId,
        itemId: row.itemId,
        config,
        client,
        db: deps.db,
        now,
      });
      if (result.acquired && !result.unchanged && !result.stale) {
        acquired += 1;
        if (
          result.syncedAt !== null &&
          (maxSyncedAt === null || result.syncedAt > maxSyncedAt)
        ) {
          maxSyncedAt = result.syncedAt;
        }
      } else if (result.unchanged || result.stale) {
        unchanged += 1;
      } else if (
        PENDING_STATUSES.has(result.connection.status) ||
        result.connection.executionStatus === "USER_AUTHORIZATION_PENDING"
      ) {
        pending += 1;
      } else {
        failed += 1;
      }
      // Um `429` nas contas (SPEC-113), nos cartões (SPEC-115), nos
      // empréstimos (SPEC-116) ou nas transações (SPEC-117) interrompe o lote
      // como um `429` dos investimentos; a conexão atual já foi contada pelos
      // investimentos.
      if (
        (result.accounts.status === "failed" && result.accounts.rateLimited) ||
        (result.creditCards.status === "failed" &&
          result.creditCards.rateLimited) ||
        (result.loans.status === "failed" && result.loans.rateLimited) ||
        (result.transactions.status === "failed" &&
          result.transactions.rateLimited)
      ) {
        rateLimited = true;
        skipped = rows.length - (index + 1);
        break;
      }
    } catch (error) {
      failed += 1;
      if (isRateLimitError(error)) {
        rateLimited = true;
        skipped = rows.length - (index + 1);
        break;
      }
    }
  }

  const processed = acquired + unchanged + pending + failed;

  if (rows.length > 0) {
    const errorCode = rateLimited
      ? "rate-limited"
      : failed > 0
        ? "sync-failed"
        : null;

    if (acquired > 0 && maxSyncedAt !== null) {
      await recordSuccess(deps.db, {
        source: "open_finance",
        at: maxSyncedAt,
        lastAttemptAt: now(),
        coversUntil: null,
        error: errorCode,
      });
    } else if (failed > 0 || rateLimited) {
      await recordFailure(deps.db, {
        source: "open_finance",
        at: now(),
        error: errorCode ?? "sync-failed",
      });
    } else if (unchanged > 0 && pending === 0) {
      await recordAttempt(deps.db, {
        source: "open_finance",
        at: now(),
        clearError: true,
      });
    } else if (pending > 0 || acquired > 0) {
      await recordAttempt(deps.db, {
        source: "open_finance",
        at: now(),
        clearError: false,
      });
    }
  }

  return {
    processed,
    acquired,
    unchanged,
    pending,
    failed,
    skipped,
    rateLimited,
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
