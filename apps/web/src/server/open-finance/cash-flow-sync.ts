import { type CashFlowTransaction, cashFlowByCompetence } from "@ankyra/core";
import type { Database } from "../../db/client";
import type { PluggyClient, PluggyResource } from "./client";
import {
  type CashFlowTotalValues,
  competencesCoveredBy,
  confirmCashFlowUnchanged,
  coversExactly,
  listCashFlowAccounts,
  readCashFlowCoverage,
  replaceCashFlowTotals,
} from "./cash-flow-repository";
import { recordResourceStatus } from "./resource-repository";
import {
  MAX_TRANSACTION_PAGES_PER_ACCOUNT,
  type ResourceOutcome,
  fetchAllCursorPages,
  itemNotReady,
  productAuthorization,
  productCollected,
  productSyncedAt,
} from "./resource-sync";
import { normalizeTransaction, transactionWindow } from "./transactions";

/**
 * Etapa das transações na sincronização (SPEC-117, RN-29): lê as transações das
 * contas de depósito em BRL da competência corrente e da anterior, conta na
 * memória as entradas e saídas de cada conta por competência e grava só esses
 * totais. Segue as regras de `collectResource` (estado próprio, monotonicidade
 * por `transactions_synced_at`, nunca lança) e acrescenta a economia de
 * chamadas: com a data da origem igual e as competências já gravadas, a Pluggy
 * não é consultada.
 */

export type CollectTransactionsInput = {
  db: Database;
  client: Pick<PluggyClient, "listTransactions">;
  item: PluggyResource;
  itemId: string;
  userId: string;
  connectionId: string;
  now: Date;
};

function apiStatus(error: unknown): number | undefined {
  return error instanceof Error && error.name === "PluggyApiError"
    ? (error as { status?: number }).status
    : undefined;
}

/** Erro de uma busca: `403` → `not_authorized`; `429` marca `rateLimited`. */
class FetchFailure extends Error {
  constructor(readonly outcome: ResourceOutcome) {
    super("falha na busca das transações");
    this.name = "FetchFailure";
  }
}

/** Coleta e grava os totais do fluxo de caixa de uma conexão. Nunca lança. */
export async function collectTransactions(
  input: CollectTransactionsInput,
): Promise<ResourceOutcome> {
  const { db, item, itemId, connectionId } = input;
  if (itemNotReady(item)) return { status: "skipped" };

  const observedAt = productSyncedAt(item, "transactions");
  const fail = async (
    outcome: ResourceOutcome & { status: "not_authorized" | "failed" },
  ): Promise<ResourceOutcome> => {
    try {
      await recordResourceStatus(db, {
        itemId,
        connectionId,
        resource: "transactions",
        status: outcome.status,
        observedAt,
      });
    } catch {
      // Banco indisponível: nada a registrar; a coleta já é uma falha.
    }
    return outcome;
  };

  if (productAuthorization(item, "transactions") === "not_authorized") {
    return fail({ status: "not_authorized" });
  }
  if (!productCollected(item, "transactions") || observedAt === null) {
    return fail({ status: "failed" });
  }

  try {
    const window = transactionWindow(input.now);
    const competences = [window.previous, window.current];
    // Só as competências que o snapshot cobre: na virada do mês com a mesma
    // data da origem, a competência nova fica sem linha (não vira 0/0).
    const covered = competencesCoveredBy(competences, observedAt);
    const accounts = await listCashFlowAccounts(db, connectionId);

    // Economia de chamadas: mesmo snapshot e competências já gravadas.
    const coverage = await readCashFlowCoverage(db, connectionId);
    const storedAt = coverage.syncedAt?.getTime() ?? null;
    if (storedAt !== null && observedAt.getTime() < storedAt) {
      return { status: "stale", count: coverage.rows.length };
    }
    if (
      storedAt === observedAt.getTime() &&
      coversExactly(
        coverage.rows,
        accounts.map((account) => account.id),
        covered,
      ) &&
      (await confirmCashFlowUnchanged(db, {
        itemId,
        connectionId,
        observedAt,
        competences,
      }))
    ) {
      return { status: "unchanged", count: coverage.rows.length };
    }

    // Uma conta por vez, sem paralelismo (limite de 360 req/min da Pluggy).
    const totals: CashFlowTotalValues[] = [];
    for (const account of accounts) {
      let records: PluggyResource[];
      try {
        records = await fetchAllCursorPages(
          (after) =>
            input.client.listTransactions(account.sourceAccountId, {
              dateFrom: window.dateFrom,
              dateTo: window.dateTo,
              after,
            }),
          { maxPages: MAX_TRANSACTION_PAGES_PER_ACCOUNT },
        );
      } catch (error) {
        const status = apiStatus(error);
        throw new FetchFailure(
          status === 403
            ? { status: "not_authorized" }
            : status === 429
              ? { status: "failed", rateLimited: true }
              : { status: "failed" },
        );
      }
      const transactions: CashFlowTransaction[] = [];
      for (const record of records) {
        const value = normalizeTransaction(record);
        // Uma transação rejeitada impede a troca dos totais.
        if (value === null) return fail({ status: "failed" });
        transactions.push(value);
      }
      const byCompetence = cashFlowByCompetence(transactions, covered);
      for (const competence of covered) {
        const value = byCompetence[competence]!;
        totals.push({
          accountId: account.id,
          competence,
          inflowCents: value.inflowCents,
          outflowCents: value.outflowCents,
          postedCount: value.postedCount,
          uncategorizedCount: value.uncategorizedCount,
        });
      }
    }

    const saved = await replaceCashFlowTotals(db, {
      userId: input.userId,
      itemId,
      connectionId,
      observedAt,
      competences,
      totals,
    });
    return { status: saved.status, count: saved.count };
  } catch (error) {
    if (error instanceof FetchFailure) {
      return fail(
        error.outcome as ResourceOutcome & {
          status: "not_authorized" | "failed";
        },
      );
    }
    return fail({ status: "failed" });
  }
}
