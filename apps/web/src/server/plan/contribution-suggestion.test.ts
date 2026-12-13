import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { connections } from "../../db/schema";
import type { HealthDto, FinancesDto } from "../contracts/finances";
import type { AccountValues } from "../open-finance/accounts";
import { replaceAccounts } from "../open-finance/accounts-repository";
import { createPreferencesRepository } from "../preferences/repository";
import {
  dueObligationsFrom,
  loadContributionSuggestion,
} from "./contribution-suggestion";

const NO_HEALTH: HealthDto = {
  state: "incomplete",
  alerts: [],
  resources: {
    accounts: "no_connection",
    creditCards: "no_connection",
    loans: "no_connection",
    transactions: "no_connection",
  },
};
const db = getDb();
const USER = "contribution-suggestion-user";
const NOW = new Date("2026-12-13T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const SANDBOX = { environment: "sandbox" as const, now: NOW };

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
) {
  const [row] = await db
    .insert(connections)
    .values({ userId: USER, itemId, environment, status: "UPDATED" })
    .returning({ id: connections.id });
  if (values.length === 0) return;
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
  if (cards.length > 0) {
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
 * Cartão com a fatura a vencer (`GET /bills`) de `billCents`. O limite usado é
 * maior que a fatura (parcelas futuras) e não entra nas obrigações (RN-28).
 */
function card(
  id: string,
  billCents: number,
  billDueDate: string,
  observedAt: Date,
): AccountValues {
  return {
    sourceAccountId: id,
    kind: "credit_card",
    subtype: "CREDIT_CARD",
    name: `Cartão ${id}`,
    balanceCents: billCents + 77_700,
    availableBalanceCents: null,
    creditLimitCents: 1_000_000,
    balanceDueDate: null,
    bill: {
      totalCents: billCents,
      paidCents: 0,
      dueDate: billDueDate,
      closingDate: "2026-12-01",
    },
    currencyCode: "BRL",
    observedAt,
  };
}

async function setReserve(cents: number) {
  await createPreferencesRepository(db).update(
    USER,
    { reserveCents: cents },
    NOW,
  );
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'sug@example.test')`,
  );
});

afterEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
});

describe("loadContributionSuggestion (SPEC-114 CA8)", () => {
  it("RN-26: sem conexão devolve null", async () => {
    expect(await loadContributionSuggestion(db, USER, SANDBOX)).toBeNull();
  });

  it("RN-26: conexão só do outro ambiente devolve null", async () => {
    const at = new Date(NOW.getTime() - DAY);
    await seed("item-prod", "production", at, [deposit("a", 800_000, at)]);
    expect(await loadContributionSuggestion(db, USER, SANDBOX)).toBeNull();
    await seed("item-sbx", "sandbox", at, []);
    expect(
      await loadContributionSuggestion(db, USER, {
        environment: "production",
        now: NOW,
      }),
    ).toMatchObject({ status: "available", availableCashCents: 800_000 });
  });

  it("RN-26: conexão sem conta de depósito devolve no_accounts", async () => {
    await seed("item-1", "sandbox", NOW, []);
    expect(await loadContributionSuggestion(db, USER, SANDBOX)).toEqual({
      status: "no_accounts",
    });
  });

  it("RN-26: poupança sozinha não é caixa e dá no_accounts", async () => {
    const at = new Date(NOW.getTime() - DAY);
    await seed("item-1", "sandbox", at, [
      deposit("s", 900_000, at, "SAVINGS_ACCOUNT"),
    ]);
    expect(await loadContributionSuggestion(db, USER, SANDBOX)).toEqual({
      status: "no_accounts",
    });
  });

  it("RN-26: caixa com mais de 7 dias devolve stale, sem número", async () => {
    const at = new Date(NOW.getTime() - 10 * DAY);
    await seed("item-1", "sandbox", at, [deposit("a", 800_000, at)]);
    await setReserve(200_000);
    expect(await loadContributionSuggestion(db, USER, SANDBOX)).toEqual({
      status: "stale",
      syncedAt: at.toISOString(),
    });
  });

  it("RN-27: caixa recente devolve a sugestão com os termos da conta", async () => {
    const at = new Date(NOW.getTime() - DAY);
    await seed("item-1", "sandbox", at, [deposit("a", 800_000, at)]);
    await setReserve(200_000);
    expect(await loadContributionSuggestion(db, USER, SANDBOX)).toEqual({
      status: "available",
      suggestedCents: 600_000,
      availableCashCents: 800_000,
      reserveCents: 200_000,
      dueObligationsCents: null,
      obligationsConsidered: false,
      obligationsIncomplete: false,
      syncedAt: at.toISOString(),
    });
  });

  it("RN-27: sem linha de preferências a reserva é 0 e a sugestão arredonda para baixo", async () => {
    const at = new Date(NOW.getTime() - DAY);
    await seed("item-1", "sandbox", at, [deposit("a", 150_099, at)]);
    expect(await loadContributionSuggestion(db, USER, SANDBOX)).toMatchObject({
      status: "available",
      suggestedCents: 150_000,
      reserveCents: 0,
    });
  });

  it("RN-27: reserva maior que o caixa sugere zero", async () => {
    const at = new Date(NOW.getTime() - DAY);
    await seed("item-1", "sandbox", at, [deposit("a", 150_000, at)]);
    await setReserve(200_000);
    expect(await loadContributionSuggestion(db, USER, SANDBOX)).toMatchObject({
      status: "available",
      suggestedCents: 0,
    });
  });
});

describe("aporte sugerido com as faturas (SPEC-115 CA12)", () => {
  it("RN-27: desconta as faturas próximas; a vencida sem pagamento registrado tem valor desconhecido (RN-28)", async () => {
    const at = new Date(NOW.getTime() - DAY);
    await seed("item-1", "sandbox", at, [
      deposit("a", 200_000, at),
      card("vencido", 30_000, "2026-12-10", at),
      card("proximo", 20_000, "2026-12-20", at),
      card("zerado", 0, "2026-12-01", at),
    ]);
    await setReserve(50_000);
    // A vencida sem pagamento registrado fica fora da soma (pode já estar
    // paga) e marca as obrigações como incompletas.
    expect(await loadContributionSuggestion(db, USER, SANDBOX)).toEqual({
      status: "available",
      suggestedCents: 130_000,
      availableCashCents: 200_000,
      reserveCents: 50_000,
      dueObligationsCents: 20_000,
      obligationsConsidered: true,
      obligationsIncomplete: true,
      syncedAt: at.toISOString(),
    });
  });

  it("RN-27: sem cartões conhecidos as obrigações seguem não consideradas", async () => {
    const at = new Date(NOW.getTime() - DAY);
    await seed("item-1", "sandbox", at, [deposit("a", 200_000, at)]);
    await setReserve(50_000);
    expect(await loadContributionSuggestion(db, USER, SANDBOX)).toMatchObject({
      status: "available",
      suggestedCents: 150_000,
      dueObligationsCents: null,
      obligationsConsidered: false,
      obligationsIncomplete: false,
    });
  });
});

const NO_LOANS: FinancesDto["emprestimos"] = {
  state: "unavailable",
  notice: null,
  authorizationNeeded: false,
  syncedAt: null,
  totalOutstandingCents: 0,
  totalInstallmentCents: 0,
  incompleteCount: 0,
  items: [],
};

describe("dueObligationsFrom (SPEC-114 CA9, SPEC-115, SPEC-116)", () => {
  const caixa = {
    totalCents: 800_000,
    syncedAt: NOW.toISOString(),
    stale: false,
    accounts: 1,
  };

  it("RN-28: obrigações não consideradas devolvem total null e não incompletas", () => {
    const finances: FinancesDto = {
      caixa,
      cartoes: { items: [] },
      emprestimos: NO_LOANS,
      mes: { current: null, previous: null },
      estado: NO_HEALTH,
      obrigacoes: {
        considered: false,
        dueTotalCents: null,
        incomplete: false,
        outdated: false,
        items: [],
      },
    };
    expect(dueObligationsFrom(finances)).toEqual({
      cents: null,
      incomplete: false,
    });
  });

  it("RN-28: devolve o total das obrigações vencidas e próximas", () => {
    const finances: FinancesDto = {
      caixa,
      cartoes: { items: [] },
      emprestimos: NO_LOANS,
      mes: { current: null, previous: null },
      estado: NO_HEALTH,
      obrigacoes: {
        considered: true,
        dueTotalCents: 12_345,
        incomplete: false,
        outdated: false,
        items: [],
      },
    };
    expect(dueObligationsFrom(finances)).toEqual({
      cents: 12_345,
      incomplete: false,
    });
  });

  it("RN-30: obrigação vencida ou próxima sem valor mantém o total conhecido e marca incompleto", () => {
    const finances: FinancesDto = {
      caixa,
      cartoes: { items: [] },
      emprestimos: NO_LOANS,
      mes: { current: null, previous: null },
      estado: NO_HEALTH,
      obrigacoes: {
        considered: true,
        dueTotalCents: 12_345,
        incomplete: true,
        outdated: false,
        items: [],
      },
    };
    expect(dueObligationsFrom(finances)).toEqual({
      cents: 12_345,
      incomplete: true,
    });
  });
});
