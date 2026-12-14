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
    bill: null,
    currencyCode: "BRL",
    observedAt,
  };
}

async function seed(
  itemId: string,
  environment: string,
  observedAt: Date,
  values: AccountValues[],
  options: { cardsKnown?: boolean } = {},
) {
  const [row] = await db
    .insert(connections)
    .values({ userId: USER, itemId, environment, status: "UPDATED" })
    .returning({ id: connections.id });
  // A troca do conjunto é por tipo de conta (SPEC-115).
  const deposits = values.filter((value) => value.kind === "deposit");
  const cards = values.filter((value) => value.kind === "credit_card");
  await replaceAccounts(db, {
    kind: "deposit",
    userId: USER,
    itemId,
    connectionId: row!.id,
    observedAt,
    accounts: deposits,
  });
  if (cards.length > 0 || options.cardsKnown) {
    await replaceAccounts(db, {
      kind: "credit_card",
      userId: USER,
      itemId,
      connectionId: row!.id,
      observedAt,
      accounts: cards,
    });
  }
}

/**
 * Cartão com a fatura relevante (`GET /bills`): `billTotalCents` vence em
 * `billDueDate` (sem data = sem fatura). O limite usado (`balance`) é, por
 * padrão, o mesmo valor da fatura.
 */
function card(
  id: string,
  name: string,
  billTotalCents: number | null,
  billDueDate: string | null,
  observedAt: Date,
  creditLimitCents: number | null = 1_000_000,
  usedLimitCents: number | null = billTotalCents,
  billPaidCents: number | null = billTotalCents === null ? null : 0,
): AccountValues {
  return {
    sourceAccountId: id,
    kind: "credit_card",
    subtype: "CREDIT_CARD",
    name,
    balanceCents: usedLimitCents,
    availableBalanceCents: null,
    creditLimitCents,
    balanceDueDate: null,
    bill:
      billDueDate === null
        ? null
        : {
            totalCents: billTotalCents,
            paidCents: billPaidCents,
            dueDate: billDueDate,
            closingDate: "2026-12-01",
          },
    currencyCode: "BRL",
    observedAt,
  };
}

const NO_OBLIGATIONS = {
  considered: false,
  dueTotalCents: null,
  incomplete: false,
  items: [],
};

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
    ).toMatchObject({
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
      cartoes: { items: [] },
      obrigacoes: NO_OBLIGATIONS,
    });
  });
});

describe("cartões e obrigações em loadFinances (SPEC-115)", () => {
  const at = new Date(NOW.getTime() - DAY);

  it("CA10: cada cartão do ambiente com limite usado, fatura, limite, uso, vencimento, estado e observedAt", async () => {
    await seed("item-sbx", "sandbox", at, [
      // Limite usado (90.000) maior que a fatura (80.000): parcelas futuras.
      card("c1", "Cartão B", 80_000, "2026-12-20", at, 100_000, 90_000),
      card("c2", "Cartão A", -5_000, null, at, null),
    ]);
    await seed("item-prod", "production", at, [
      card("p1", "Cartão de produção", 999_999, "2026-12-14", at),
    ]);

    const sandbox = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(sandbox.cartoes.items).toEqual([
      {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        name: "Cartão A",
        usedLimitCents: 0,
        creditLimitCents: null,
        usageBasisPoints: null,
        billCents: null,
        billTotalCents: null,
        dueDate: null,
        closingDate: null,
        state: "no_date",
        observedAt: at.toISOString(),
      },
      {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        name: "Cartão B",
        usedLimitCents: 90_000,
        creditLimitCents: 100_000,
        usageBasisPoints: 9_000,
        billCents: 80_000,
        billTotalCents: 80_000,
        dueDate: "2026-12-20",
        closingDate: "2026-12-01",
        state: "upcoming",
        observedAt: at.toISOString(),
      },
    ]);
    const production = await loadFinances(db, USER, {
      environment: "production",
      now: NOW,
    });
    expect(production.cartoes.items.map((item) => item.name)).toEqual([
      "Cartão de produção",
    ]);
    expect(production.obrigacoes.dueTotalCents).toBe(999_999);
    expect(sandbox.obrigacoes.dueTotalCents).toBe(80_000);
  });

  it("CA11: RN-28 soma a vencida e a próxima, sem a fatura zerada, por vencimento", async () => {
    await seed("item-1", "sandbox", at, [
      card("c1", "Próximo", 20_000, "2026-12-20", at),
      card("c2", "Vencido", 30_000, "2026-12-10", at),
      card("c3", "Zerado", 0, "2026-12-01", at),
      card(
        "c4",
        "Vencido parcial",
        50_000,
        "2026-12-11",
        at,
        1_000_000,
        50_000,
        10_000,
      ),
    ]);
    const finances = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    // A vencida sem pagamento registrado tem valor desconhecido: fica fora da
    // soma e marca as obrigações como incompletas. A parcial soma o restante.
    expect(finances.obrigacoes).toEqual({
      considered: true,
      dueTotalCents: 60_000,
      incomplete: true,
      items: [
        {
          source: "credit_card",
          name: "Vencido",
          amountCents: null,
          dueDate: "2026-12-10",
          state: "overdue",
        },
        {
          source: "credit_card",
          name: "Vencido parcial",
          amountCents: 40_000,
          dueDate: "2026-12-11",
          state: "overdue",
        },
        {
          source: "credit_card",
          name: "Próximo",
          amountCents: 20_000,
          dueDate: "2026-12-20",
          state: "upcoming",
        },
      ],
    });
    expect(
      finances.cartoes.items.find((item) => item.name === "Vencido"),
    ).toMatchObject({
      billCents: null,
      billTotalCents: 30_000,
      state: "overdue",
    });
    // O cartão zerado continua em `cartoes`, quitado.
    expect(
      finances.cartoes.items.find((item) => item.name === "Zerado")?.state,
    ).toBe("settled");
  });

  it("RN-28: a obrigação é a fatura a vencer, não o limite usado; fatura paga é quitada", async () => {
    await seed("item-1", "sandbox", at, [
      card("c1", "Parcelado", 60_000, "2026-12-20", at, 1_000_000, 917_089),
      card("c2", "Pago", 40_000, "2026-12-10", at, 1_000_000, 40_000, 40_000),
      card("c3", "Sem fatura", null, null, at, 1_000_000, 30_000),
    ]);
    const finances = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(finances.obrigacoes).toMatchObject({
      considered: true,
      dueTotalCents: 60_000,
      incomplete: false,
    });
    expect(finances.obrigacoes.items.map((item) => item.name)).toEqual([
      "Parcelado",
    ]);
    const byName = Object.fromEntries(
      finances.cartoes.items.map((item) => [item.name, item]),
    );
    expect(byName["Parcelado"]).toMatchObject({
      usedLimitCents: 917_089,
      usageBasisPoints: 9_170,
      billCents: 60_000,
    });
    expect(byName["Pago"]).toMatchObject({
      billCents: 0,
      billTotalCents: 40_000,
      state: "settled",
    });
    expect(byName["Sem fatura"]).toMatchObject({
      usedLimitCents: 30_000,
      billCents: null,
      state: "no_date",
    });
  });

  it("CA11: conexão com cartões conhecidos e nenhum cartão considera obrigações zeradas", async () => {
    await seed("item-1", "sandbox", at, [deposit("a", 100_000, at)], {
      cardsKnown: true,
    });
    expect(
      (await loadFinances(db, USER, { environment: "sandbox", now: NOW }))
        .obrigacoes,
    ).toEqual({
      considered: true,
      dueTotalCents: 0,
      incomplete: false,
      items: [],
    });
  });

  it("CA11: sem conexão com cartões conhecidos as obrigações não são consideradas", async () => {
    await seed("item-1", "sandbox", at, [deposit("a", 100_000, at)]);
    // Cartões conhecidos só no outro ambiente não contam.
    await seed("item-prod", "production", at, [], { cardsKnown: true });
    expect(
      (await loadFinances(db, USER, { environment: "sandbox", now: NOW }))
        .obrigacoes,
    ).toEqual(NO_OBLIGATIONS);
  });

  it("RN-28: fatura não informada (moeda estrangeira) marca o total como incompleto", async () => {
    await seed("item-1", "sandbox", at, [
      card("c1", "Internacional", null, "2026-12-15", at, null),
      card("c2", "Nacional", 10_000, "2026-12-15", at),
    ]);
    const { obrigacoes } = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(obrigacoes.dueTotalCents).toBe(10_000);
    expect(obrigacoes.incomplete).toBe(true);
    expect(obrigacoes.items.map((item) => item.amountCents)).toEqual([
      null,
      10_000,
    ]);
  });

  it("CA13: RN-28 usa a data civil de São Paulo, não a de UTC", async () => {
    await seed("item-1", "sandbox", at, [
      card("c1", "Cartão", 10_000, "2026-12-13", at),
    ]);
    // 22:30 de 13/12 em São Paulo; já é 14/12 em UTC.
    const finances = await loadFinances(db, USER, {
      environment: "sandbox",
      now: new Date("2026-12-14T01:30:00Z"),
    });
    expect(finances.cartoes.items[0]?.state).toBe("upcoming");
    expect(finances.obrigacoes.items[0]?.state).toBe("upcoming");
    expect(finances.obrigacoes.dueTotalCents).toBe(10_000);
  });
});
