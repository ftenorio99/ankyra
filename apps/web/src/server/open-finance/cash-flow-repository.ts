import { type Competence, competenceFromDate } from "@ankyra/core";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { civilDateInSaoPaulo } from "../../lib/civil-date";
import type { Database } from "../../db/client";
import { accounts, cashFlowTotals, connections } from "../../db/schema";
import {
  ResourceConnectionMissingError,
  type ResourceSaveResult,
  withItemLock,
} from "./resource-repository";

/**
 * Totais do fluxo de caixa do mês (SPEC-117, RN-29). Só entradas e saídas por
 * conta de depósito e competência; nenhuma transação é gravada (ADR 0011). A
 * troca segue `transactions_synced_at`, sob a trava do item, mas a data igual
 * também regrava: a janela depende de `now`, e na virada do mês o mesmo
 * conjunto da Pluggy produz competências diferentes. Uma competência que começa
 * depois da data civil (São Paulo) do snapshot nunca é gravada: o conjunto não
 * a cobre, e um 0/0 seria um fato falso para a RN-30.
 */

/**
 * Competências da janela que o snapshot `observedAt` cobre: as que começam até
 * a data civil de `observedAt` em São Paulo. As posteriores ficam sem linha.
 */
export function competencesCoveredBy(
  competences: readonly Competence[],
  observedAt: Date,
): Competence[] {
  const observed = competenceFromDate(civilDateInSaoPaulo(observedAt));
  return competences.filter((competence) => competence <= observed);
}

/** Conta que entra no fluxo: depósito em BRL (corrente, poupança ou sem subtipo). */
export type CashFlowAccount = {
  /** `uuid` interno de `accounts`. */
  id: string;
  /** Id da conta na Pluggy, para `/v2/transactions`. */
  sourceAccountId: string;
};

/** Total de uma conta numa competência, calculado na memória. */
export type CashFlowTotalValues = {
  accountId: string;
  competence: Competence;
  inflowCents: number;
  outflowCents: number;
  /** Transações lançadas da competência. */
  postedCount: number;
  /** Lançadas sem `categoryId`. */
  uncategorizedCount: number;
};

function eligibleAccountsOf(connectionId: string) {
  return and(
    eq(accounts.connectionId, connectionId),
    eq(accounts.kind, "deposit"),
    eq(accounts.currencyCode, "BRL"),
  );
}

/** Contas da conexão cujas transações entram no fluxo (último conjunto válido). */
export async function listCashFlowAccounts(
  db: Database,
  connectionId: string,
): Promise<CashFlowAccount[]> {
  return db
    .select({ id: accounts.id, sourceAccountId: accounts.sourceAccountId })
    .from(accounts)
    .where(eligibleAccountsOf(connectionId))
    .orderBy(asc(accounts.sourceAccountId));
}

/**
 * Data dos totais gravados e as linhas `(conta, competência)` da conexão, para
 * pular a leitura da Pluggy quando nada mudou.
 */
export async function readCashFlowCoverage(
  db: Database,
  connectionId: string,
): Promise<{
  syncedAt: Date | null;
  rows: { accountId: string; competence: string }[];
}> {
  const [connection] = await db
    .select({ syncedAt: connections.transactionsSyncedAt })
    .from(connections)
    .where(eq(connections.id, connectionId));
  const rows = await db
    .select({
      accountId: cashFlowTotals.accountId,
      competence: cashFlowTotals.competence,
    })
    .from(cashFlowTotals)
    .innerJoin(accounts, eq(cashFlowTotals.accountId, accounts.id))
    .where(eq(accounts.connectionId, connectionId));
  return { syncedAt: connection?.syncedAt ?? null, rows };
}

/**
 * Diz se as linhas gravadas cobrem exatamente as competências pedidas para
 * todas as contas elegíveis, sem nenhuma linha a mais.
 */
export function coversExactly(
  rows: readonly { accountId: string; competence: string }[],
  accountIds: readonly string[],
  competences: readonly Competence[],
): boolean {
  const expected = new Set(
    accountIds.flatMap((id) => competences.map((c) => `${id}|${c}`)),
  );
  if (rows.length !== expected.size) return false;
  return rows.every((row) =>
    expected.has(`${row.accountId}|${row.competence}`),
  );
}

/**
 * Confirma, sob a trava, que os totais gravados já são do snapshot
 * `observedAt` e cobrem exatamente as competências esperadas (as de
 * `competences` cobertas pelo snapshot) para as contas elegíveis, e só então
 * marca `transactions_status = 'ok'`. Devolve `false` quando a data gravada ou
 * a cobertura mudou entre a leitura e a trava.
 */
export async function confirmCashFlowUnchanged(
  db: Database,
  input: {
    itemId: string;
    connectionId: string;
    observedAt: Date;
    competences: readonly Competence[];
  },
): Promise<boolean> {
  return withItemLock(db, input.itemId, async (tx) => {
    const accountIds = (await listCashFlowAccounts(tx, input.connectionId)).map(
      (account) => account.id,
    );
    const coverage = await readCashFlowCoverage(tx, input.connectionId);
    if (
      !coversExactly(
        coverage.rows,
        accountIds,
        competencesCoveredBy(input.competences, input.observedAt),
      )
    ) {
      return false;
    }
    const updated = await tx
      .update(connections)
      .set({ transactionsStatus: "ok", updatedAt: new Date() })
      .where(
        and(
          eq(connections.id, input.connectionId),
          eq(connections.transactionsSyncedAt, input.observedAt),
        ),
      )
      .returning({ id: connections.id });
    return updated.length > 0;
  });
}

/**
 * Substitui os totais da conexão pelos calculados no snapshot `observedAt`:
 * - data anterior à gravada: `stale`, nada muda;
 * - igual ou posterior (ou nada gravado): os totais da conexão são trocados
 *   pelos novos (nunca somados); somem as competências fora de `competences`
 *   e as que começam depois da data civil de `observedAt`, e as contas que não são mais elegíveis; `transactions_status = 'ok'` e
 *   `transactions_synced_at = observedAt`.
 *   O resultado é `unchanged` quando a data é igual e `ok` quando é posterior.
 * Totais de contas que sumiram entre a leitura e a trava são descartados.
 */
export function replaceCashFlowTotals(
  db: Database,
  input: {
    userId: string;
    itemId: string;
    connectionId: string;
    observedAt: Date;
    competences: readonly Competence[];
    totals: readonly CashFlowTotalValues[];
  },
): Promise<ResourceSaveResult> {
  return withItemLock(db, input.itemId, async (tx) => {
    const [existing] = await tx
      .select({ syncedAt: connections.transactionsSyncedAt })
      .from(connections)
      .where(eq(connections.id, input.connectionId))
      .for("update");
    if (!existing) throw new ResourceConnectionMissingError();

    const incoming = input.observedAt.getTime();
    const current = existing.syncedAt?.getTime() ?? null;
    const ofConnection = inArray(
      cashFlowTotals.accountId,
      tx
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.connectionId, input.connectionId)),
    );
    if (current !== null && incoming < current) {
      const rows = await tx
        .select({ accountId: cashFlowTotals.accountId })
        .from(cashFlowTotals)
        .where(ofConnection);
      return { status: "stale", count: rows.length };
    }

    const eligibleSet = new Set(
      (
        await tx
          .select({ id: accounts.id })
          .from(accounts)
          .where(eligibleAccountsOf(input.connectionId))
      ).map((row) => row.id),
    );
    const window = new Set(
      competencesCoveredBy(input.competences, input.observedAt),
    );
    const totals = input.totals.filter(
      (t) => eligibleSet.has(t.accountId) && window.has(t.competence),
    );

    // Substitui o conjunto inteiro da conexão: o que não veio agora (mês que
    // saiu da janela, conta que deixou de ser elegível) some.
    await tx.delete(cashFlowTotals).where(ofConnection);

    if (totals.length > 0) {
      await tx
        .insert(cashFlowTotals)
        .values(
          totals.map((total) => ({
            accountId: total.accountId,
            userId: input.userId,
            competence: total.competence,
            inflowCents: total.inflowCents,
            outflowCents: total.outflowCents,
            postedCount: total.postedCount,
            uncategorizedCount: total.uncategorizedCount,
            observedAt: input.observedAt,
          })),
        )
        .onConflictDoUpdate({
          target: [cashFlowTotals.accountId, cashFlowTotals.competence],
          set: {
            inflowCents: sql`excluded.inflow_cents`,
            outflowCents: sql`excluded.outflow_cents`,
            postedCount: sql`excluded.posted_count`,
            uncategorizedCount: sql`excluded.uncategorized_count`,
            observedAt: sql`excluded.observed_at`,
          },
        });
    }

    await tx
      .update(connections)
      .set({
        transactionsStatus: "ok",
        transactionsSyncedAt: input.observedAt,
        updatedAt: new Date(),
      })
      .where(eq(connections.id, input.connectionId));
    return {
      status: current !== null && incoming === current ? "unchanged" : "ok",
      count: totals.length,
    };
  });
}

/** Total gravado de uma conta numa competência, como o serviço o lê. */
export type MonthTotalRow = {
  competence: string;
  inflowCents: number;
  outflowCents: number;
  postedCount: number;
  uncategorizedCount: number;
  observedAt: Date;
};

/**
 * Totais do usuário nas competências pedidas, só de conexões do ambiente:
 * sandbox e produção nunca se misturam.
 */
export async function listMonthTotals(
  db: Database,
  userId: string,
  environment: string,
  competences: readonly Competence[],
): Promise<MonthTotalRow[]> {
  if (competences.length === 0) return [];
  return db
    .select({
      competence: cashFlowTotals.competence,
      inflowCents: cashFlowTotals.inflowCents,
      outflowCents: cashFlowTotals.outflowCents,
      postedCount: cashFlowTotals.postedCount,
      uncategorizedCount: cashFlowTotals.uncategorizedCount,
      observedAt: cashFlowTotals.observedAt,
    })
    .from(cashFlowTotals)
    .innerJoin(accounts, eq(cashFlowTotals.accountId, accounts.id))
    .innerJoin(connections, eq(accounts.connectionId, connections.id))
    .where(
      and(
        eq(cashFlowTotals.userId, userId),
        eq(connections.userId, userId),
        eq(connections.environment, environment),
        inArray(cashFlowTotals.competence, [...competences]),
      ),
    );
}
