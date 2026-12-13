import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { accounts, cashFlowTotals, connections } from "../../db/schema";
import {
  type CashFlowTotalValues,
  competencesCoveredBy,
  confirmCashFlowUnchanged,
  coversExactly,
  listCashFlowAccounts,
  listMonthTotals,
  readCashFlowCoverage,
  replaceCashFlowTotals,
} from "./cash-flow-repository";
import { recordResourceStatus } from "./resource-repository";

const db = getDb();
const USER = "cash-flow-repo-user";
const ITEM = "item-cash-flow-repo";

const T1 = new Date("2026-12-10T10:00:00Z");
const T2 = new Date("2026-12-11T10:00:00Z");
const WINDOW = ["2026-11", "2026-12"] as const;

async function seedConnection(
  itemId = ITEM,
  environment = "sandbox",
): Promise<string> {
  const [row] = await db
    .insert(connections)
    .values({ userId: USER, itemId, environment, status: "UPDATED" })
    .returning({ id: connections.id });
  return row!.id;
}

async function seedAccount(
  connectionId: string,
  sourceAccountId: string,
  overrides: Partial<typeof accounts.$inferInsert> = {},
): Promise<string> {
  const [row] = await db
    .insert(accounts)
    .values({
      connectionId,
      userId: USER,
      sourceAccountId,
      kind: "deposit",
      subtype: "CHECKING_ACCOUNT",
      name: "Conta",
      balanceCents: 0,
      currencyCode: "BRL",
      observedAt: T1,
      ...overrides,
    })
    .returning({ id: accounts.id });
  return row!.id;
}

function totals(
  accountId: string,
  values: Record<string, [number, number] | [number, number, number, number]>,
): CashFlowTotalValues[] {
  return Object.entries(values).map(
    ([competence, [inflow, outflow, posted = 0, uncategorized = 0]]) => ({
      accountId,
      competence,
      inflowCents: inflow,
      outflowCents: outflow,
      postedCount: posted,
      uncategorizedCount: uncategorized,
    }),
  );
}

function replace(
  connectionId: string,
  observedAt: Date,
  values: CashFlowTotalValues[],
  competences: readonly string[] = WINDOW,
  itemId = ITEM,
) {
  return replaceCashFlowTotals(db, {
    userId: USER,
    itemId,
    connectionId,
    observedAt,
    competences,
    totals: values,
  });
}

async function stored() {
  return db
    .select({
      accountId: cashFlowTotals.accountId,
      competence: cashFlowTotals.competence,
      inflow: cashFlowTotals.inflowCents,
      outflow: cashFlowTotals.outflowCents,
    })
    .from(cashFlowTotals)
    .orderBy(cashFlowTotals.accountId, cashFlowTotals.competence);
}

async function state(connectionId: string) {
  const [row] = await db
    .select({
      status: connections.transactionsStatus,
      syncedAt: connections.transactionsSyncedAt,
    })
    .from(connections)
    .where(eq(connections.id, connectionId));
  return row;
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'cashflow@example.test')`,
  );
});

afterEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
});

describe("listCashFlowAccounts (SPEC-117)", () => {
  it("RN-29: só contas de depósito em BRL da conexão, inclusive poupança", async () => {
    const connectionId = await seedConnection();
    const checking = await seedAccount(connectionId, "a-checking");
    const savings = await seedAccount(connectionId, "b-savings", {
      subtype: "SAVINGS_ACCOUNT",
    });
    await seedAccount(connectionId, "c-usd", {
      currencyCode: "USD",
      balanceCents: null,
    });
    await seedAccount(connectionId, "d-card", { kind: "credit_card" });
    const other = await seedConnection("item-other");
    await seedAccount(other, "e-other");
    expect(await listCashFlowAccounts(db, connectionId)).toEqual([
      { id: checking, sourceAccountId: "a-checking" },
      { id: savings, sourceAccountId: "b-savings" },
    ]);
  });
});

describe("replaceCashFlowTotals (SPEC-117 CA8/CA12)", () => {
  it("grava um total por conta e competência e marca ok com a data da origem", async () => {
    const connectionId = await seedConnection();
    const account = await seedAccount(connectionId, "a");
    expect(
      await replace(
        connectionId,
        T1,
        totals(account, { "2026-11": [100, 50], "2026-12": [300, 0] }),
      ),
    ).toEqual({ status: "ok", count: 2 });
    expect(await stored()).toEqual([
      { accountId: account, competence: "2026-11", inflow: 100, outflow: 50 },
      { accountId: account, competence: "2026-12", inflow: 300, outflow: 0 },
    ]);
    expect(await state(connectionId)).toEqual({ status: "ok", syncedAt: T1 });
  });

  it("CA8: ressincronizar com os mesmos totais substitui e não soma", async () => {
    const connectionId = await seedConnection();
    const account = await seedAccount(connectionId, "a");
    const values = totals(account, {
      "2026-11": [100, 50],
      "2026-12": [300, 20],
    });
    await replace(connectionId, T1, values);
    expect(await replace(connectionId, T1, values)).toEqual({
      status: "unchanged",
      count: 2,
    });
    expect(await replace(connectionId, T2, values)).toEqual({
      status: "ok",
      count: 2,
    });
    expect(await stored()).toEqual([
      { accountId: account, competence: "2026-11", inflow: 100, outflow: 50 },
      { accountId: account, competence: "2026-12", inflow: 300, outflow: 20 },
    ]);
  });

  it("CA19: RN-29 grava e substitui as lançadas e as sem categoria por conta e competência", async () => {
    const connectionId = await seedConnection();
    const account = await seedAccount(connectionId, "a");
    const counts = async () =>
      db
        .select({
          competence: cashFlowTotals.competence,
          posted: cashFlowTotals.postedCount,
          uncategorized: cashFlowTotals.uncategorizedCount,
        })
        .from(cashFlowTotals)
        .orderBy(cashFlowTotals.competence);
    await replace(
      connectionId,
      T1,
      totals(account, {
        "2026-11": [100, 50, 8, 8],
        "2026-12": [300, 0, 5, 1],
      }),
    );
    expect(await counts()).toEqual([
      { competence: "2026-11", posted: 8, uncategorized: 8 },
      { competence: "2026-12", posted: 5, uncategorized: 1 },
    ]);
    await replace(
      connectionId,
      T2,
      totals(account, {
        "2026-11": [100, 50, 8, 0],
        "2026-12": [300, 0, 6, 0],
      }),
    );
    expect(await counts()).toEqual([
      { competence: "2026-11", posted: 8, uncategorized: 0 },
      { competence: "2026-12", posted: 6, uncategorized: 0 },
    ]);
  });

  it("CA17: o banco recusa mais sem categoria que lançadas", async () => {
    const connectionId = await seedConnection();
    const account = await seedAccount(connectionId, "a");
    await expect(
      replace(connectionId, T1, totals(account, { "2026-12": [1, 1, 1, 2] }), [
        "2026-12",
      ]),
    ).rejects.toThrow();
    expect(await stored()).toEqual([]);
  });

  it("CA12: data anterior à gravada é stale e não muda nada", async () => {
    const connectionId = await seedConnection();
    const account = await seedAccount(connectionId, "a");
    await replace(connectionId, T2, totals(account, { "2026-12": [9, 9] }), [
      "2026-12",
    ]);
    expect(
      await replace(connectionId, T1, totals(account, { "2026-12": [1, 1] }), [
        "2026-12",
      ]),
    ).toEqual({ status: "stale", count: 1 });
    expect(await stored()).toEqual([
      { accountId: account, competence: "2026-12", inflow: 9, outflow: 9 },
    ]);
    expect((await state(connectionId))?.syncedAt).toEqual(T2);
  });

  it("CA12: data igual depois da virada do mês apaga a competência que saiu e não grava a que o snapshot não cobre", async () => {
    const connectionId = await seedConnection();
    const account = await seedAccount(connectionId, "a");
    await replace(
      connectionId,
      T1,
      totals(account, { "2026-11": [1, 1], "2026-12": [2, 2] }),
    );
    // O snapshot é de 10/12: 2027-01 começa depois dele e não vira 0/0.
    expect(
      await replace(
        connectionId,
        T1,
        totals(account, { "2026-12": [5, 5], "2027-01": [0, 0] }),
        ["2026-12", "2027-01"],
      ),
    ).toEqual({ status: "unchanged", count: 1 });
    expect(await stored()).toEqual([
      { accountId: account, competence: "2026-12", inflow: 5, outflow: 5 },
    ]);
  });

  it("CA12: a competência do snapshot é a da data civil em São Paulo", async () => {
    const connectionId = await seedConnection();
    const account = await seedAccount(connectionId, "a");
    // 1º/1 às 01h UTC ainda é 31/12 em São Paulo; às 03h já é 1º/1.
    await replace(
      connectionId,
      new Date("2027-01-01T01:00:00Z"),
      totals(account, { "2026-12": [2, 2], "2027-01": [0, 0] }),
      ["2026-12", "2027-01"],
    );
    expect((await stored()).map((row) => row.competence)).toEqual(["2026-12"]);
    await replace(
      connectionId,
      new Date("2027-01-01T03:00:00Z"),
      totals(account, { "2026-12": [2, 2], "2027-01": [0, 0] }),
      ["2026-12", "2027-01"],
    );
    expect((await stored()).map((row) => row.competence)).toEqual([
      "2026-12",
      "2027-01",
    ]);
  });

  it("apaga os totais de contas que não são mais elegíveis e ignora contas que sumiram", async () => {
    const connectionId = await seedConnection();
    const a = await seedAccount(connectionId, "a");
    const b = await seedAccount(connectionId, "b");
    await replace(connectionId, T1, [
      ...totals(a, { "2026-12": [1, 0] }),
      ...totals(b, { "2026-12": [2, 0] }),
    ]);
    await db
      .update(accounts)
      .set({ currencyCode: "USD" })
      .where(eq(accounts.id, b));
    const gone = "00000000-0000-4000-8000-000000000000";
    expect(
      await replace(connectionId, T2, [
        ...totals(a, { "2026-12": [3, 0] }),
        ...totals(gone, { "2026-12": [4, 0] }),
      ]),
    ).toEqual({ status: "ok", count: 1 });
    expect(await stored()).toEqual([
      { accountId: a, competence: "2026-12", inflow: 3, outflow: 0 },
    ]);
  });

  it("sem conta elegível apaga os totais da conexão e fica ok com zero", async () => {
    const connectionId = await seedConnection();
    const a = await seedAccount(connectionId, "a");
    await replace(connectionId, T1, totals(a, { "2026-12": [1, 0] }));
    await db.delete(accounts).where(eq(accounts.id, a));
    expect(await replace(connectionId, T2, [])).toEqual({
      status: "ok",
      count: 0,
    });
    expect(await stored()).toEqual([]);
  });

  it("não toca nos totais de outra conexão", async () => {
    const first = await seedConnection();
    const second = await seedConnection("item-2");
    const a = await seedAccount(first, "a");
    const b = await seedAccount(second, "b");
    await replace(
      second,
      T1,
      totals(b, { "2026-12": [7, 7] }),
      WINDOW,
      "item-2",
    );
    await replace(first, T1, totals(a, { "2026-12": [1, 1] }));
    await replace(first, T2, []);
    expect(await stored()).toEqual([
      { accountId: b, competence: "2026-12", inflow: 7, outflow: 7 },
    ]);
  });

  it("CA8: duas sincronizações concorrentes terminam com o snapshot mais recente", async () => {
    const connectionId = await seedConnection();
    const a = await seedAccount(connectionId, "a");
    for (let round = 0; round < 5; round += 1) {
      const newer = new Date(T2.getTime() + round * 1000);
      const older = new Date(T1.getTime() + round * 1000);
      await Promise.all([
        replace(
          connectionId,
          newer,
          totals(a, { "2026-12": [200 + round, 0] }),
        ),
        replace(
          connectionId,
          older,
          totals(a, { "2026-12": [100 + round, 0] }),
        ),
      ]);
      expect((await stored()).map((row) => row.inflow)).toEqual([200 + round]);
      expect((await state(connectionId))?.syncedAt).toEqual(newer);
    }
  });

  it("recordResourceStatus grava só transactions_status e preserva os totais", async () => {
    const connectionId = await seedConnection();
    const a = await seedAccount(connectionId, "a");
    await replace(connectionId, T1, totals(a, { "2026-12": [1, 0] }));
    await recordResourceStatus(db, {
      itemId: ITEM,
      connectionId,
      resource: "transactions",
      status: "failed",
      observedAt: T2,
    });
    expect(await state(connectionId)).toEqual({
      status: "failed",
      syncedAt: T1,
    });
    expect(await stored()).toHaveLength(1);
  });
});

describe("cobertura e confirmação (SPEC-117 CA12)", () => {
  it("readCashFlowCoverage e coversExactly dizem se as competências já estão gravadas", async () => {
    const connectionId = await seedConnection();
    const a = await seedAccount(connectionId, "a");
    const b = await seedAccount(connectionId, "b");
    await replace(connectionId, T1, [
      ...totals(a, { "2026-11": [0, 0], "2026-12": [0, 0] }),
      ...totals(b, { "2026-11": [0, 0], "2026-12": [0, 0] }),
    ]);
    const coverage = await readCashFlowCoverage(db, connectionId);
    expect(coverage.syncedAt).toEqual(T1);
    expect(coversExactly(coverage.rows, [a, b], WINDOW)).toBe(true);
    expect(coversExactly(coverage.rows, [a], WINDOW)).toBe(false);
    expect(coversExactly(coverage.rows, [a, b], ["2026-12", "2027-01"])).toBe(
      false,
    );
    expect(coversExactly([], [], WINDOW)).toBe(true);
  });

  it("competencesCoveredBy deixa de fora as competências que começam depois do snapshot", () => {
    expect(competencesCoveredBy(["2026-12", "2027-01"], T1)).toEqual([
      "2026-12",
    ]);
    expect(competencesCoveredBy(WINDOW, T1)).toEqual([...WINDOW]);
    expect(
      competencesCoveredBy(
        ["2026-12", "2027-01"],
        new Date("2027-01-01T03:00:00Z"),
      ),
    ).toEqual(["2026-12", "2027-01"]);
  });

  it("confirmCashFlowUnchanged refaz a cobertura sob a trava e não marca ok sobre outra cobertura", async () => {
    const connectionId = await seedConnection();
    const a = await seedAccount(connectionId, "a");
    await replace(connectionId, T1, totals(a, { "2026-12": [1, 0] }), [
      "2026-12",
    ]);
    await recordResourceStatus(db, {
      itemId: ITEM,
      connectionId,
      resource: "transactions",
      status: "failed",
      observedAt: null,
    });
    // A janela pede 2026-11 também: as linhas gravadas não a cobrem.
    expect(
      await confirmCashFlowUnchanged(db, {
        itemId: ITEM,
        connectionId,
        observedAt: T1,
        competences: WINDOW,
      }),
    ).toBe(false);
    // Uma conta elegível nova, sem linha, também invalida a cobertura.
    await seedAccount(connectionId, "b");
    expect(
      await confirmCashFlowUnchanged(db, {
        itemId: ITEM,
        connectionId,
        observedAt: T1,
        competences: ["2026-12"],
      }),
    ).toBe(false);
    expect((await state(connectionId))?.status).toBe("failed");
  });

  it("confirmCashFlowUnchanged só marca ok quando a data gravada é a mesma", async () => {
    const connectionId = await seedConnection();
    const a = await seedAccount(connectionId, "a");
    await replace(connectionId, T1, totals(a, { "2026-12": [1, 0] }));
    await recordResourceStatus(db, {
      itemId: ITEM,
      connectionId,
      resource: "transactions",
      status: "failed",
      observedAt: null,
    });
    expect(
      await confirmCashFlowUnchanged(db, {
        itemId: ITEM,
        connectionId,
        observedAt: T2,
        competences: ["2026-12"],
      }),
    ).toBe(false);
    expect((await state(connectionId))?.status).toBe("failed");
    expect(
      await confirmCashFlowUnchanged(db, {
        itemId: ITEM,
        connectionId,
        observedAt: T1,
        competences: ["2026-12"],
      }),
    ).toBe(true);
    expect((await state(connectionId))?.status).toBe("ok");
  });
});

describe("listMonthTotals (SPEC-117 CA15)", () => {
  it("lê só as competências pedidas, do usuário e do ambiente", async () => {
    const sandbox = await seedConnection("item-s", "sandbox");
    const production = await seedConnection("item-p", "production");
    const a = await seedAccount(sandbox, "a");
    const p = await seedAccount(production, "p");
    await replace(
      sandbox,
      T1,
      totals(a, { "2026-11": [10, 5], "2026-12": [20, 1] }),
      WINDOW,
      "item-s",
    );
    await replace(
      production,
      T2,
      totals(p, { "2026-12": [999, 999] }),
      WINDOW,
      "item-p",
    );
    const rows = await listMonthTotals(db, USER, "sandbox", ["2026-12"]);
    expect(rows).toEqual([
      {
        competence: "2026-12",
        inflowCents: 20,
        outflowCents: 1,
        postedCount: 0,
        uncategorizedCount: 0,
        observedAt: T1,
      },
    ]);
    expect(await listMonthTotals(db, USER, "sandbox", [])).toEqual([]);
    expect(await listMonthTotals(db, "outro", "sandbox", WINDOW)).toEqual([]);
  });
});
