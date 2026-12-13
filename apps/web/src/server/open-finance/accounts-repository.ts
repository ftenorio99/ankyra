import type { CashAccount } from "@ankyra/core";
import { and, count, eq, notInArray, sql } from "drizzle-orm";
import type { Database } from "../../db/client";
import { accounts, connections } from "../../db/schema";
import type { AccountValues } from "./accounts";
import {
  saveResourceSet,
  type ResourceSaveResult,
} from "./resource-repository";

/**
 * Gravação e leitura das contas do Open Finance (SPEC-113). A troca do conjunto
 * segue `saveResourceSet`: monotônica por `accounts_synced_at`, sob a trava do item.
 */

async function countAccounts(tx: Database, connectionId: string) {
  const [row] = await tx
    .select({ total: count() })
    .from(accounts)
    .where(eq(accounts.connectionId, connectionId));
  return row?.total ?? 0;
}

/**
 * Substitui as contas de uma conexão: upsert por `(connection_id,
 * source_account_id)` e remoção das que sumiram.
 */
export function replaceAccounts(
  db: Database,
  input: {
    userId: string;
    itemId: string;
    connectionId: string;
    observedAt: Date;
    accounts: AccountValues[];
  },
): Promise<ResourceSaveResult> {
  return saveResourceSet(db, {
    itemId: input.itemId,
    connectionId: input.connectionId,
    resource: "accounts",
    observedAt: input.observedAt,
    count: (tx) => countAccounts(tx, input.connectionId),
    replace: async (tx) => {
      const sources = input.accounts.map((a) => a.sourceAccountId);
      await tx
        .delete(accounts)
        .where(
          sources.length > 0
            ? and(
                eq(accounts.connectionId, input.connectionId),
                notInArray(accounts.sourceAccountId, sources),
              )
            : eq(accounts.connectionId, input.connectionId),
        );
      if (input.accounts.length === 0) return 0;
      const now = new Date();
      await tx
        .insert(accounts)
        .values(
          input.accounts.map((account) => ({
            connectionId: input.connectionId,
            userId: input.userId,
            sourceAccountId: account.sourceAccountId,
            kind: account.kind,
            subtype: account.subtype,
            name: account.name,
            balanceCents: account.balanceCents,
            availableBalanceCents: account.availableBalanceCents,
            creditLimitCents: account.creditLimitCents,
            balanceDueDate: account.balanceDueDate,
            currencyCode: account.currencyCode,
            observedAt: account.observedAt,
            updatedAt: now,
          })),
        )
        .onConflictDoUpdate({
          target: [accounts.connectionId, accounts.sourceAccountId],
          set: {
            kind: sql`excluded.kind`,
            subtype: sql`excluded.subtype`,
            name: sql`excluded.name`,
            balanceCents: sql`excluded.balance_cents`,
            availableBalanceCents: sql`excluded.available_balance_cents`,
            creditLimitCents: sql`excluded.credit_limit_cents`,
            balanceDueDate: sql`excluded.balance_due_date`,
            currencyCode: sql`excluded.currency_code`,
            observedAt: sql`excluded.observed_at`,
            updatedAt: sql`excluded.updated_at`,
          },
        });
      return input.accounts.length;
    },
  });
}

/**
 * Contas do usuário para o caixa (RN-26), só de conexões do ambiente pedido:
 * sandbox e produção nunca se misturam. O filtro de quais contas entram fica no
 * núcleo (`availableCash`).
 */
export async function listCashAccounts(
  db: Database,
  userId: string,
  environment: string,
): Promise<CashAccount[]> {
  const rows = await db
    .select({
      kind: accounts.kind,
      subtype: accounts.subtype,
      balanceCents: accounts.balanceCents,
      availableBalanceCents: accounts.availableBalanceCents,
      observedAt: accounts.observedAt,
    })
    .from(accounts)
    .innerJoin(connections, eq(accounts.connectionId, connections.id))
    .where(
      and(
        eq(accounts.userId, userId),
        eq(connections.userId, userId),
        eq(connections.environment, environment),
      ),
    );
  return rows.map((row) => ({
    ...row,
    kind: row.kind === "credit_card" ? "credit_card" : "deposit",
  }));
}
