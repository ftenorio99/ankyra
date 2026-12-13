import { and, asc, count, eq, notInArray, sql } from "drizzle-orm";
import type { Database } from "../../db/client";
import { connections, loans } from "../../db/schema";
import type { LoanValues } from "./loans";
import {
  saveResourceSet,
  type ResourceSaveResult,
} from "./resource-repository";

/**
 * Gravação e leitura dos empréstimos do Open Finance (SPEC-116). A troca do
 * conjunto segue `loans_synced_at` por `saveResourceSet`, sob a trava do item,
 * como as contas.
 */

async function countLoans(tx: Database, connectionId: string) {
  const [row] = await tx
    .select({ total: count() })
    .from(loans)
    .where(eq(loans.connectionId, connectionId));
  return row?.total ?? 0;
}

/**
 * Substitui os empréstimos de uma conexão: upsert por
 * `(connection_id, source_loan_id)` e remoção dos que sumiram. Um conjunto
 * vazio apaga todos (contrato quitado ou encerrado).
 */
export function replaceLoans(
  db: Database,
  input: {
    userId: string;
    itemId: string;
    connectionId: string;
    observedAt: Date;
    loans: LoanValues[];
  },
): Promise<ResourceSaveResult> {
  return saveResourceSet(db, {
    itemId: input.itemId,
    connectionId: input.connectionId,
    resource: "loans",
    observedAt: input.observedAt,
    count: (tx) => countLoans(tx, input.connectionId),
    replace: async (tx) => {
      const sources = input.loans.map((loan) => loan.sourceLoanId);
      const ofConnection = eq(loans.connectionId, input.connectionId);
      await tx
        .delete(loans)
        .where(
          sources.length > 0
            ? and(ofConnection, notInArray(loans.sourceLoanId, sources))
            : ofConnection,
        );
      if (input.loans.length === 0) return 0;
      const now = new Date();
      await tx
        .insert(loans)
        .values(
          input.loans.map((loan) => ({
            connectionId: input.connectionId,
            userId: input.userId,
            sourceLoanId: loan.sourceLoanId,
            productName: loan.productName,
            outstandingBalanceCents: loan.outstandingBalanceCents,
            installmentCents: loan.installmentCents,
            interestRate: loan.interestRate,
            nextDueDate: loan.nextDueDate,
            maturityDate: loan.maturityDate,
            currencyCode: loan.currencyCode,
            observedAt: loan.observedAt,
            updatedAt: now,
          })),
        )
        .onConflictDoUpdate({
          target: [loans.connectionId, loans.sourceLoanId],
          set: {
            productName: sql`excluded.product_name`,
            outstandingBalanceCents: sql`excluded.outstanding_balance_cents`,
            installmentCents: sql`excluded.installment_cents`,
            interestRate: sql`excluded.interest_rate`,
            nextDueDate: sql`excluded.next_due_date`,
            maturityDate: sql`excluded.maturity_date`,
            currencyCode: sql`excluded.currency_code`,
            observedAt: sql`excluded.observed_at`,
            updatedAt: sql`excluded.updated_at`,
          },
        });
      return input.loans.length;
    },
  });
}

/** Empréstimo como o serviço de finanças o lê. */
export type LoanRow = {
  /** `uuid` interno de `loans`, nunca o id da Pluggy. */
  id: string;
  productName: string;
  outstandingBalanceCents: number | null;
  installmentCents: number | null;
  interestRate: number | null;
  nextDueDate: string | null;
  maturityDate: string | null;
  observedAt: Date;
  /** `loans_status` da conexão do empréstimo (SPEC-118, frescor). */
  resourceStatus: string | null;
};

/** Estado dos empréstimos de uma conexão do ambiente. */
export type LoanConnectionState = {
  loansStatus: string | null;
  loansSyncedAt: Date | null;
};

/**
 * Empréstimos do usuário e o estado de cada conexão, só do ambiente pedido:
 * sandbox e produção nunca se misturam.
 */
export async function listLoansForUser(
  db: Database,
  userId: string,
  environment: string,
): Promise<{ loans: LoanRow[]; connections: LoanConnectionState[] }> {
  const ofUser = and(
    eq(connections.userId, userId),
    eq(connections.environment, environment),
  );
  const rows = await db
    .select({
      id: loans.id,
      productName: loans.productName,
      outstandingBalanceCents: loans.outstandingBalanceCents,
      installmentCents: loans.installmentCents,
      interestRate: loans.interestRate,
      nextDueDate: loans.nextDueDate,
      maturityDate: loans.maturityDate,
      observedAt: loans.observedAt,
      resourceStatus: connections.loansStatus,
    })
    .from(loans)
    .innerJoin(connections, eq(loans.connectionId, connections.id))
    .where(and(eq(loans.userId, userId), ofUser))
    .orderBy(asc(loans.productName), asc(loans.id));
  const states = await db
    .select({
      loansStatus: connections.loansStatus,
      loansSyncedAt: connections.loansSyncedAt,
    })
    .from(connections)
    .where(ofUser);
  return { loans: rows, connections: states };
}
