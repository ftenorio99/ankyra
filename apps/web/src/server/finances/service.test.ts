import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { connections } from "../../db/schema";
import type { AccountValues } from "../open-finance/accounts";
import { replaceAccounts } from "../open-finance/accounts-repository";
import { loadFinances } from "./service";

const db = getDb();
const USER = "finances-service-user";
const NOW = new Date("2026-12-13T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

function deposit(
  id: string,
  cents: number,
  observedAt: Date,
  subtype: string | null = "CHECKING_ACCOUNT",
): AccountValues {
  return {
    sourceAccountId: id,
    kind: "deposit",
    subtype,
    name: "Conta corrente",
    balanceCents: cents,
    availableBalanceCents: cents,
    creditLimitCents: null,
    balanceDueDate: null,
    currencyCode: "BRL",
    observedAt,
  };
}

async function seed(
  itemId: string,
  environment: string,
  observedAt: Date,
  values: AccountValues[],
) {
  const [row] = await db
    .insert(connections)
    .values({ userId: USER, itemId, environment, status: "UPDATED" })
    .returning({ id: connections.id });
  await replaceAccounts(db, {
    userId: USER,
    itemId,
    connectionId: row!.id,
    observedAt,
    accounts: values,
  });
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'fin@example.test')`,
  );
});

afterEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
});

describe("loadFinances (SPEC-113)", () => {
  it("RN-26: caixa com saldo negativo, poupança e cartão de fora", async () => {
    const at = new Date(NOW.getTime() - DAY);
    await seed("item-1", "sandbox", at, [
      deposit("a", 150_000, at),
      deposit("b", -20_000, at),
      deposit("s", 999_999, at, "SAVINGS_ACCOUNT"),
      {
        ...deposit("c", 0, at, "CREDIT_CARD"),
        kind: "credit_card",
        balanceCents: 50_000,
        availableBalanceCents: null,
        creditLimitCents: 100_000,
      },
    ]);
    expect(
      await loadFinances(db, USER, { environment: "sandbox", now: NOW }),
    ).toEqual({
      caixa: {
        totalCents: 130_000,
        syncedAt: at.toISOString(),
        stale: false,
        accounts: 2,
      },
    });
  });

  it("CA13: sandbox e produção não se misturam", async () => {
    const recent = new Date(NOW.getTime() - DAY);
    const old = new Date(NOW.getTime() - 10 * DAY);
    await seed("item-sandbox", "sandbox", old, [deposit("s", 10_000, old)]);
    await seed("item-prod", "production", recent, [
      deposit("p", 70_000, recent),
    ]);

    const sandbox = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(sandbox.caixa).toEqual({
      totalCents: 10_000,
      syncedAt: old.toISOString(),
      stale: true,
      accounts: 1,
    });
    const production = await loadFinances(db, USER, {
      environment: "production",
      now: NOW,
    });
    expect(production.caixa).toEqual({
      totalCents: 70_000,
      syncedAt: recent.toISOString(),
      stale: false,
      accounts: 1,
    });
  });

  it("RN-26: sem contas, caixa zerado sem data", async () => {
    expect(
      await loadFinances(db, USER, { environment: "sandbox", now: NOW }),
    ).toEqual({
      caixa: { totalCents: 0, syncedAt: null, stale: false, accounts: 0 },
    });
  });
});
