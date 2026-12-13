import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { accounts, connections } from "../../db/schema";
import type { AccountValues } from "./accounts";
import {
  listCashAccounts,
  listCreditCards,
  replaceAccounts,
} from "./accounts-repository";
import { recordResourceStatus } from "./resource-repository";

const db = getDb();
const USER = "accounts-repo-user";
const ITEM = "item-accounts-repo";

function deposit(
  id: string,
  cents: number,
  observedAt: Date,
  overrides: Partial<AccountValues> = {},
): AccountValues {
  return {
    sourceAccountId: id,
    kind: "deposit",
    subtype: "CHECKING_ACCOUNT",
    name: "Conta corrente",
    balanceCents: cents,
    availableBalanceCents: cents,
    creditLimitCents: null,
    balanceDueDate: null,
    bill: null,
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
      status: connections.accountsStatus,
      syncedAt: connections.accountsSyncedAt,
    })
    .from(connections)
    .where(eq(connections.id, connectionId));
  return row;
}

async function balances(connectionId: string) {
  const rows = await db
    .select({
      id: accounts.sourceAccountId,
      cents: accounts.availableBalanceCents,
      updatedAt: accounts.updatedAt,
    })
    .from(accounts)
    .where(eq(accounts.connectionId, connectionId))
    .orderBy(accounts.sourceAccountId);
  return rows;
}

const T1 = new Date("2026-12-10T10:00:00Z");
const T2 = new Date("2026-12-11T10:00:00Z");

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'repo@example.test')`,
  );
});

afterEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
});

describe("recordResourceStatus (SPEC-113 CA7/CA9)", () => {
  async function okAt(connectionId: string, observedAt: Date): Promise<void> {
    await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt,
      accounts: [deposit("a", 100, observedAt)],
    });
  }

  it("CA9: snapshot anterior ao conjunto gravado não rebaixa o estado", async () => {
    const connectionId = await seedConnection();
    await okAt(connectionId, T2);
    for (const status of ["failed", "not_authorized"] as const) {
      await recordResourceStatus(db, {
        itemId: ITEM,
        connectionId,
        resource: "accounts",
        status,
        observedAt: T1,
      });
      expect(await state(connectionId)).toEqual({ status: "ok", syncedAt: T2 });
    }
  });

  it("CA7: snapshot igual, posterior ou sem data grava o estado", async () => {
    const connectionId = await seedConnection();
    await okAt(connectionId, T1);
    const cases = [
      ["failed", T1],
      ["not_authorized", T2],
      ["failed", null],
    ] as const;
    for (const [status, observedAt] of cases) {
      await recordResourceStatus(db, {
        itemId: ITEM,
        connectionId,
        resource: "accounts",
        status,
        observedAt,
      });
      expect(await state(connectionId)).toEqual({ status, syncedAt: T1 });
    }
  });

  it("CA7: sem conjunto gravado, grava o estado", async () => {
    const connectionId = await seedConnection();
    await recordResourceStatus(db, {
      itemId: ITEM,
      connectionId,
      resource: "accounts",
      status: "failed",
      observedAt: T1,
    });
    expect(await state(connectionId)).toEqual({
      status: "failed",
      syncedAt: null,
    });
  });
});

describe("replaceAccounts (SPEC-113 CA9)", () => {
  it("grava o conjunto e marca ok com a data da origem", async () => {
    const connectionId = await seedConnection();
    const result = await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: T1,
      accounts: [deposit("a", 100, T1), deposit("b", 200, T1)],
    });
    expect(result).toEqual({ status: "ok", count: 2 });
    expect((await state(connectionId))?.status).toBe("ok");
    expect((await state(connectionId))?.syncedAt).toEqual(T1);
    expect((await balances(connectionId)).map((r) => r.cents)).toEqual([
      100, 200,
    ]);
  });

  it("CA9: snapshot com data anterior é stale e não muda nada", async () => {
    const connectionId = await seedConnection();
    await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: T2,
      accounts: [deposit("a", 500, T2)],
    });
    await recordResourceStatus(db, {
      itemId: ITEM,
      connectionId,
      resource: "accounts",
      status: "failed",
      observedAt: T2,
    });
    const result = await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: T1,
      accounts: [deposit("a", 1, T1), deposit("z", 1, T1)],
    });
    expect(result).toEqual({ status: "stale", count: 1 });
    expect(await state(connectionId)).toEqual({
      status: "failed",
      syncedAt: T2,
    });
    expect((await balances(connectionId)).map((r) => r.cents)).toEqual([500]);
  });

  it("CA9: data igual é unchanged: não regrava as contas e só volta o estado a ok", async () => {
    const connectionId = await seedConnection();
    await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: T1,
      accounts: [deposit("a", 500, T1)],
    });
    const before = await balances(connectionId);
    await recordResourceStatus(db, {
      itemId: ITEM,
      connectionId,
      resource: "accounts",
      status: "failed",
      observedAt: T1,
    });
    const result = await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: T1,
      accounts: [deposit("a", 999, T1)],
    });
    expect(result).toEqual({ status: "unchanged", count: 1 });
    expect(await balances(connectionId)).toEqual(before);
    expect(await state(connectionId)).toEqual({ status: "ok", syncedAt: T1 });
  });

  it("CA9: data posterior faz upsert e apaga as contas que sumiram", async () => {
    const connectionId = await seedConnection();
    await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: T1,
      accounts: [deposit("a", 100, T1), deposit("b", 200, T1)],
    });
    await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: T2,
      accounts: [deposit("b", 250, T2), deposit("c", 300, T2)],
    });
    expect((await balances(connectionId)).map((r) => [r.id, r.cents])).toEqual([
      ["b", 250],
      ["c", 300],
    ]);
    expect((await state(connectionId))?.syncedAt).toEqual(T2);

    // Conjunto vazio válido apaga tudo.
    await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: new Date("2026-12-12T10:00:00Z"),
      accounts: [],
    });
    expect(await balances(connectionId)).toEqual([]);
  });

  it("CA9: duas sincronizações concorrentes terminam com o conjunto mais recente", async () => {
    const connectionId = await seedConnection();
    for (let round = 0; round < 5; round += 1) {
      const newer = new Date(T2.getTime() + round * 1000);
      const older = new Date(T1.getTime() + round * 1000);
      await Promise.all([
        replaceAccounts(db, {
          kind: "deposit",
          userId: USER,
          itemId: ITEM,
          connectionId,
          observedAt: newer,
          accounts: [deposit("new", 2_000 + round, newer)],
        }),
        replaceAccounts(db, {
          kind: "deposit",
          userId: USER,
          itemId: ITEM,
          connectionId,
          observedAt: older,
          accounts: [deposit("old", 1_000 + round, older)],
        }),
      ]);
      expect(
        (await balances(connectionId)).map((r) => [r.id, r.cents]),
      ).toEqual([["new", 2_000 + round]]);
      expect((await state(connectionId))?.syncedAt).toEqual(newer);
    }
  });
});

describe("listCashAccounts", () => {
  it("lê só as contas do usuário em conexões do ambiente pedido", async () => {
    const sandbox = await seedConnection("item-sandbox", "sandbox");
    const production = await seedConnection("item-production", "production");
    await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: "item-sandbox",
      connectionId: sandbox,
      observedAt: T1,
      accounts: [deposit("s", 100, T1)],
    });
    await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: "item-production",
      connectionId: production,
      observedAt: T2,
      accounts: [deposit("p", 900, T2)],
    });
    expect(await listCashAccounts(db, USER, "sandbox")).toEqual([
      {
        kind: "deposit",
        subtype: "CHECKING_ACCOUNT",
        balanceCents: 100,
        availableBalanceCents: 100,
        observedAt: T1,
      },
    ]);
    expect(
      (await listCashAccounts(db, USER, "production")).map(
        (a) => a.availableBalanceCents,
      ),
    ).toEqual([900]);
    expect(await listCashAccounts(db, "outro", "sandbox")).toEqual([]);
  });
});

describe("replaceAccounts por tipo de conta (SPEC-115 CA8)", () => {
  function creditCard(
    id: string,
    cents: number,
    observedAt: Date,
    overrides: Partial<AccountValues> = {},
  ): AccountValues {
    return {
      sourceAccountId: id,
      kind: "credit_card",
      subtype: "CREDIT_CARD",
      name: "Cartão",
      balanceCents: cents,
      availableBalanceCents: null,
      creditLimitCents: 100_000,
      balanceDueDate: "2026-11-20",
      bill: {
        totalCents: 40_000,
        paidCents: 1_000,
        dueDate: "2026-12-20",
        closingDate: "2026-12-10",
      },
      currencyCode: "BRL",
      observedAt,
      ...overrides,
    };
  }

  async function cardState(connectionId: string) {
    const [row] = await db
      .select({
        status: connections.creditCardsStatus,
        syncedAt: connections.creditCardsSyncedAt,
      })
      .from(connections)
      .where(eq(connections.id, connectionId));
    return row;
  }

  async function rows(connectionId: string) {
    return db
      .select({
        id: accounts.sourceAccountId,
        kind: accounts.kind,
        cents: accounts.balanceCents,
      })
      .from(accounts)
      .where(eq(accounts.connectionId, connectionId))
      .orderBy(accounts.sourceAccountId);
  }

  it("troca só as linhas do tipo pedido, com a coluna de estado do tipo", async () => {
    const connectionId = await seedConnection();
    await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: T1,
      accounts: [deposit("a", 100, T1)],
    });
    const result = await replaceAccounts(db, {
      kind: "credit_card",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: T2,
      accounts: [creditCard("c", 500, T2)],
    });
    expect(result).toEqual({ status: "ok", count: 1 });
    expect(await state(connectionId)).toEqual({ status: "ok", syncedAt: T1 });
    expect(await cardState(connectionId)).toEqual({
      status: "ok",
      syncedAt: T2,
    });

    // Conjunto vazio de cartões apaga só os cartões.
    await replaceAccounts(db, {
      kind: "credit_card",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: new Date("2026-12-12T10:00:00Z"),
      accounts: [],
    });
    expect(await rows(connectionId)).toEqual([
      { id: "a", kind: "deposit", cents: 100 },
    ]);
  });

  it("CA8: cartões com data anterior são stale mesmo quando as contas são trocadas", async () => {
    const connectionId = await seedConnection();
    await replaceAccounts(db, {
      kind: "credit_card",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: T2,
      accounts: [creditCard("c", 500, T2)],
    });
    const deposits = await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: T1,
      accounts: [deposit("a", 100, T1)],
    });
    expect(deposits).toEqual({ status: "ok", count: 1 });
    const cards = await replaceAccounts(db, {
      kind: "credit_card",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: T1,
      accounts: [creditCard("c", 1, T1), creditCard("z", 1, T1)],
    });
    expect(cards).toEqual({ status: "stale", count: 1 });
    expect(await rows(connectionId)).toEqual([
      { id: "a", kind: "deposit", cents: 100 },
      { id: "c", kind: "credit_card", cents: 500 },
    ]);
    expect(await cardState(connectionId)).toEqual({
      status: "ok",
      syncedAt: T2,
    });
  });

  it("recusa conta de outro tipo no conjunto", async () => {
    const connectionId = await seedConnection();
    await expect(
      replaceAccounts(db, {
        kind: "deposit",
        userId: USER,
        itemId: ITEM,
        connectionId,
        observedAt: T1,
        accounts: [creditCard("c", 500, T1)],
      }),
    ).rejects.toThrow();
    expect(await rows(connectionId)).toEqual([]);
  });

  it("recordResourceStatus dos cartões não mexe no estado das contas", async () => {
    const connectionId = await seedConnection();
    await recordResourceStatus(db, {
      itemId: ITEM,
      connectionId,
      resource: "credit_cards",
      status: "not_authorized",
      observedAt: T1,
    });
    expect(await cardState(connectionId)).toEqual({
      status: "not_authorized",
      syncedAt: null,
    });
    expect(await state(connectionId)).toEqual({ status: null, syncedAt: null });
  });

  it("listCreditCards lê os cartões do ambiente, por nome, e diz se são conhecidos", async () => {
    const sandbox = await seedConnection("item-sandbox", "sandbox");
    const production = await seedConnection("item-production", "production");
    expect(await listCreditCards(db, USER, "sandbox")).toEqual({
      cards: [],
      cardsKnown: false,
    });
    await replaceAccounts(db, {
      kind: "deposit",
      userId: USER,
      itemId: "item-sandbox",
      connectionId: sandbox,
      observedAt: T1,
      accounts: [deposit("d", 100, T1)],
    });
    await replaceAccounts(db, {
      kind: "credit_card",
      userId: USER,
      itemId: "item-sandbox",
      connectionId: sandbox,
      observedAt: T1,
      accounts: [
        creditCard("c2", 500, T1, { name: "Visa" }),
        creditCard("c1", -100, T1, {
          name: "Black",
          creditLimitCents: null,
          balanceDueDate: null,
          bill: null,
        }),
      ],
    });
    await replaceAccounts(db, {
      kind: "credit_card",
      userId: USER,
      itemId: "item-production",
      connectionId: production,
      observedAt: T2,
      accounts: [creditCard("p", 900, T2, { name: "Produção" })],
    });
    const result = await listCreditCards(db, USER, "sandbox");
    expect(result.cardsKnown).toBe(true);
    expect(result.cards).toEqual([
      {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        name: "Black",
        usedLimitCents: -100,
        creditLimitCents: null,
        bill: null,
        observedAt: T1,
        resourceStatus: "ok",
      },
      {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        name: "Visa",
        usedLimitCents: 500,
        creditLimitCents: 100_000,
        // A fatura gravada (SPEC-115), não o `balanceDueDate` da conta.
        bill: {
          totalCents: 40_000,
          paidCents: 1_000,
          dueDate: "2026-12-20",
          closingDate: "2026-12-10",
        },
        observedAt: T1,
        resourceStatus: "ok",
      },
    ]);
    expect(
      (await listCreditCards(db, USER, "production")).cards.map((c) => c.name),
    ).toEqual(["Produção"]);
    expect(await listCreditCards(db, "outro", "sandbox")).toEqual({
      cards: [],
      cardsKnown: false,
    });
  });

  it("listCreditCards: conexão com conjunto vazio de cartões é conhecida", async () => {
    const connectionId = await seedConnection();
    await replaceAccounts(db, {
      kind: "credit_card",
      userId: USER,
      itemId: ITEM,
      connectionId,
      observedAt: T1,
      accounts: [],
    });
    expect(await listCreditCards(db, USER, "sandbox")).toEqual({
      cards: [],
      cardsKnown: true,
    });
  });
});
