import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { connections, loans } from "../../db/schema";
import type { LoanValues } from "./loans";
import { listLoansForUser, replaceLoans } from "./loans-repository";
import { recordResourceStatus } from "./resource-repository";

const db = getDb();
const USER = "loans-repo-user";
const ITEM = "item-loans-repo";

const T1 = new Date("2026-12-10T10:00:00Z");
const T2 = new Date("2026-12-11T10:00:00Z");

function loan(
  id: string,
  balanceCents: number,
  observedAt: Date,
  overrides: Partial<LoanValues> = {},
): LoanValues {
  return {
    sourceLoanId: id,
    productName: "Crédito pessoal",
    outstandingBalanceCents: balanceCents,
    installmentCents: 10_000,
    interestRate: 0.3,
    nextDueDate: "2027-01-05",
    maturityDate: "2028-01-15",
    currencyCode: "BRL",
    observedAt,
    ...overrides,
  };
}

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

async function state(connectionId: string) {
  const [row] = await db
    .select({
      status: connections.loansStatus,
      syncedAt: connections.loansSyncedAt,
      accountsStatus: connections.accountsStatus,
    })
    .from(connections)
    .where(eq(connections.id, connectionId));
  return row;
}

async function balances(connectionId: string) {
  return db
    .select({
      id: loans.sourceLoanId,
      cents: loans.outstandingBalanceCents,
    })
    .from(loans)
    .where(eq(loans.connectionId, connectionId))
    .orderBy(loans.sourceLoanId);
}

function replace(
  connectionId: string,
  observedAt: Date,
  values: LoanValues[],
  itemId = ITEM,
) {
  return replaceLoans(db, {
    userId: USER,
    itemId,
    connectionId,
    observedAt,
    loans: values,
  });
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'loans@example.test')`,
  );
});

afterEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
});

describe("replaceLoans (SPEC-116 CA10)", () => {
  it("grava o conjunto e marca ok com a data da origem, sem mexer nas contas", async () => {
    const connectionId = await seedConnection();
    expect(
      await replace(connectionId, T1, [loan("a", 100, T1), loan("b", 200, T1)]),
    ).toEqual({ status: "ok", count: 2 });
    expect(await state(connectionId)).toEqual({
      status: "ok",
      syncedAt: T1,
      accountsStatus: null,
    });
    expect((await balances(connectionId)).map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("CA10: snapshot com data anterior é stale e não muda nada", async () => {
    const connectionId = await seedConnection();
    await replace(connectionId, T2, [loan("a", 500, T2)]);
    expect(await replace(connectionId, T1, [loan("z", 1, T1)])).toEqual({
      status: "stale",
      count: 1,
    });
    expect(await balances(connectionId)).toEqual([{ id: "a", cents: 500 }]);
    expect((await state(connectionId))?.syncedAt).toEqual(T2);
  });

  it("CA10: data igual é unchanged: não regrava e só volta o estado a ok", async () => {
    const connectionId = await seedConnection();
    await replace(connectionId, T1, [loan("a", 500, T1)]);
    await recordResourceStatus(db, {
      itemId: ITEM,
      connectionId,
      resource: "loans",
      status: "failed",
      observedAt: null,
    });
    expect((await state(connectionId))?.status).toBe("failed");
    expect(await replace(connectionId, T1, [loan("a", 999, T1)])).toEqual({
      status: "unchanged",
      count: 1,
    });
    expect(await balances(connectionId)).toEqual([{ id: "a", cents: 500 }]);
    expect((await state(connectionId))?.status).toBe("ok");
  });

  it("CA10: data posterior faz upsert e apaga os que sumiram; vazio apaga todos", async () => {
    const connectionId = await seedConnection();
    await replace(connectionId, T1, [loan("a", 100, T1), loan("b", 200, T1)]);
    await replace(connectionId, T2, [loan("b", 250, T2), loan("c", 300, T2)]);
    expect(await balances(connectionId)).toEqual([
      { id: "b", cents: 250 },
      { id: "c", cents: 300 },
    ]);
    const T3 = new Date("2026-12-12T10:00:00Z");
    expect(await replace(connectionId, T3, [])).toEqual({
      status: "ok",
      count: 0,
    });
    expect(await balances(connectionId)).toEqual([]);
    expect((await state(connectionId))?.syncedAt).toEqual(T3);
  });

  it("CA10: duas sincronizações concorrentes terminam com o conjunto mais recente", async () => {
    const connectionId = await seedConnection();
    for (let round = 0; round < 5; round += 1) {
      const newer = new Date(T2.getTime() + round * 1000);
      const older = new Date(T1.getTime() + round * 1000);
      await Promise.all([
        replace(connectionId, newer, [loan("new", 2_000 + round, newer)]),
        replace(connectionId, older, [loan("old", 1_000 + round, older)]),
      ]);
      expect(
        (await balances(connectionId)).map((r) => [r.id, r.cents]),
      ).toEqual([["new", 2_000 + round]]);
      expect((await state(connectionId))?.syncedAt).toEqual(newer);
    }
  });

  it("recordResourceStatus não rebaixa os empréstimos com snapshot anterior", async () => {
    const connectionId = await seedConnection();
    await replace(connectionId, T2, [loan("a", 1, T2)]);
    await recordResourceStatus(db, {
      itemId: ITEM,
      connectionId,
      resource: "loans",
      status: "failed",
      observedAt: T1,
    });
    expect((await state(connectionId))?.status).toBe("ok");
  });
});

describe("listLoansForUser (SPEC-116)", () => {
  it("lê só os empréstimos do ambiente pedido e o estado das conexões dele", async () => {
    const sandbox = await seedConnection("item-s", "sandbox");
    const production = await seedConnection("item-p", "production");
    await replace(sandbox, T1, [loan("s", 100, T1)], "item-s");
    await replace(production, T2, [loan("p", 900, T2)], "item-p");
    await recordResourceStatus(db, {
      itemId: "item-p",
      connectionId: production,
      resource: "loans",
      status: "not_authorized",
      observedAt: null,
    });

    const read = await listLoansForUser(db, USER, "sandbox");
    expect(read.loans).toEqual([
      {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        productName: "Crédito pessoal",
        outstandingBalanceCents: 100,
        installmentCents: 10_000,
        interestRate: 0.3,
        nextDueDate: "2027-01-05",
        maturityDate: "2028-01-15",
        observedAt: T1,
        resourceStatus: "ok",
      },
    ]);
    expect(read.connections).toEqual([
      { loansStatus: "ok", loansSyncedAt: T1 },
    ]);
    const prod = await listLoansForUser(db, USER, "production");
    expect(prod.connections).toEqual([
      { loansStatus: "not_authorized", loansSyncedAt: T2 },
    ]);
  });
});
