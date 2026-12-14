import type { CashAccount, CreditCard } from "@ankyra/core";
import { and, asc, count, eq, isNotNull, notInArray, sql } from "drizzle-orm";
import type { Database } from "../../db/client";
import { accounts, connections } from "../../db/schema";
import {
  ACCOUNT_KIND_RESOURCE,
  type AccountKind,
  type AccountValues,
} from "./accounts";
import {
  saveResourceSet,
  type ResourceSaveResult,
} from "./resource-repository";

/**
 * Gravação e leitura das contas do Open Finance (SPEC-113). A troca do conjunto
 * é por tipo de conta (SPEC-115): as contas de depósito seguem `accounts_synced_at`
 * e os cartões `credit_cards_synced_at`, sempre por `saveResourceSet`, sob a trava
 * do item.
 */

async function countAccounts(
  tx: Database,
  connectionId: string,
  kind: AccountKind,
) {
  const [row] = await tx
    .select({ total: count() })
    .from(accounts)
    .where(
      and(eq(accounts.connectionId, connectionId), eq(accounts.kind, kind)),
    );
  return row?.total ?? 0;
}

/**
 * Substitui as contas de um tipo (`kind`) numa conexão: upsert por
 * `(connection_id, source_account_id)` e remoção das daquele tipo que sumiram.
 * As contas do outro tipo nunca mudam. Contas de outro tipo em `accounts` são
 * erro de programação e lançam.
 */
export function replaceAccounts(
  db: Database,
  input: {
    userId: string;
    itemId: string;
    connectionId: string;
    kind: AccountKind;
    observedAt: Date;
    accounts: AccountValues[];
  },
): Promise<ResourceSaveResult> {
  if (input.accounts.some((account) => account.kind !== input.kind)) {
    return Promise.reject(new Error("conta de outro tipo no conjunto"));
  }
  return saveResourceSet(db, {
    itemId: input.itemId,
    connectionId: input.connectionId,
    resource: ACCOUNT_KIND_RESOURCE[input.kind],
    observedAt: input.observedAt,
    count: (tx) => countAccounts(tx, input.connectionId, input.kind),
    replace: async (tx) => {
      const sources = input.accounts.map((a) => a.sourceAccountId);
      const ofKind = and(
        eq(accounts.connectionId, input.connectionId),
        eq(accounts.kind, input.kind),
      );
      await tx
        .delete(accounts)
        .where(
          sources.length > 0
            ? and(ofKind, notInArray(accounts.sourceAccountId, sources))
            : ofKind,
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
            billTotalCents: account.bill?.totalCents ?? null,
            billPaidCents: account.bill?.paidCents ?? null,
            billDueDate: account.bill?.dueDate ?? null,
            billClosingDate: account.bill?.closingDate ?? null,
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
            billTotalCents: sql`excluded.bill_total_cents`,
            billPaidCents: sql`excluded.bill_paid_cents`,
            billDueDate: sql`excluded.bill_due_date`,
            billClosingDate: sql`excluded.bill_closing_date`,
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

/** Cartão de crédito como as regras e o DTO o leem (SPEC-115). */
export type CreditCardRow = CreditCard & {
  /** `uuid` interno de `accounts`, nunca o id da Pluggy. */
  id: string;
  name: string;
  observedAt: Date;
  /** `credit_cards_status` da conexão do cartão (SPEC-118, frescor). */
  resourceStatus: string | null;
};

/**
 * Cartões do usuário, só de conexões do ambiente pedido (o mesmo filtro de
 * `listCashAccounts`), por nome e `id`, com a fatura relevante gravada (ou
 * `null`). `cardsKnown` diz se alguma conexão do
 * ambiente já teve um conjunto válido de cartões (`credit_cards_synced_at`),
 * mesmo vazio.
 */
export async function listCreditCards(
  db: Database,
  userId: string,
  environment: string,
): Promise<{ cards: CreditCardRow[]; cardsKnown: boolean }> {
  const ofUser = and(
    eq(connections.userId, userId),
    eq(connections.environment, environment),
  );
  const rows = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      usedLimitCents: accounts.balanceCents,
      creditLimitCents: accounts.creditLimitCents,
      billTotalCents: accounts.billTotalCents,
      billPaidCents: accounts.billPaidCents,
      billDueDate: accounts.billDueDate,
      billClosingDate: accounts.billClosingDate,
      observedAt: accounts.observedAt,
      resourceStatus: connections.creditCardsStatus,
    })
    .from(accounts)
    .innerJoin(connections, eq(accounts.connectionId, connections.id))
    .where(
      and(
        eq(accounts.userId, userId),
        eq(accounts.kind, "credit_card"),
        ofUser,
      ),
    )
    .orderBy(asc(accounts.name), asc(accounts.id));
  const [known] = await db
    .select({ total: count() })
    .from(connections)
    .where(and(ofUser, isNotNull(connections.creditCardsSyncedAt)));
  const cards = rows.map(
    ({
      billTotalCents,
      billPaidCents,
      billDueDate,
      billClosingDate,
      ...row
    }) => ({
      ...row,
      bill:
        billDueDate === null
          ? null
          : {
              totalCents: billTotalCents,
              paidCents: billPaidCents,
              dueDate: billDueDate,
              closingDate: billClosingDate,
            },
    }),
  );
  return { cards, cardsKnown: (known?.total ?? 0) > 0 };
}
