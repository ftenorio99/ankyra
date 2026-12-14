import { and, eq } from "drizzle-orm";
import type { Database } from "../../db/client";
import { connections } from "../../db/schema";
import type { HealthDto, ResourceState } from "../contracts/finances";

/** Estado de cada recurso numa conexão (`*_status`), nulo = ainda não tentado. */
export type ConnectionResourceStatuses = {
  accountsStatus: string | null;
  creditCardsStatus: string | null;
  loansStatus: string | null;
  transactionsStatus: string | null;
};

/**
 * Estados dos recursos das conexões do usuário, só do ambiente pedido: sandbox
 * e produção nunca se misturam.
 */
export function listResourceStatuses(
  db: Database,
  userId: string,
  environment: string,
): Promise<ConnectionResourceStatuses[]> {
  return db
    .select({
      accountsStatus: connections.accountsStatus,
      creditCardsStatus: connections.creditCardsStatus,
      loansStatus: connections.loansStatus,
      transactionsStatus: connections.transactionsStatus,
    })
    .from(connections)
    .where(
      and(
        eq(connections.userId, userId),
        eq(connections.environment, environment),
      ),
    );
}

/**
 * Estado agregado de um recurso (SPEC-118): sem conexão, `no_connection`;
 * senão alguma `not_authorized` > alguma `failed` > alguma `ok` > `pending`.
 */
export function aggregateResourceState(
  statuses: readonly (string | null)[],
): ResourceState {
  if (statuses.length === 0) return "no_connection";
  if (statuses.includes("not_authorized")) return "not_authorized";
  if (statuses.includes("failed")) return "failed";
  if (statuses.includes("ok")) return "ok";
  return "pending";
}

/** Os quatro recursos agregados entre as conexões. */
export function aggregateResourceStates(
  rows: readonly ConnectionResourceStatuses[],
): HealthDto["resources"] {
  return {
    accounts: aggregateResourceState(rows.map((row) => row.accountsStatus)),
    creditCards: aggregateResourceState(
      rows.map((row) => row.creditCardsStatus),
    ),
    loans: aggregateResourceState(rows.map((row) => row.loansStatus)),
    transactions: aggregateResourceState(
      rows.map((row) => row.transactionsStatus),
    ),
  };
}
