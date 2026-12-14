import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { accounts, connections } from "../../db/schema";
import type { AccountValues } from "../open-finance/accounts";
import { replaceCashFlowTotals } from "../open-finance/cash-flow-repository";
import { replaceAccounts } from "../open-finance/accounts-repository";
import type { LoanValues } from "../open-finance/loans";
import { replaceLoans } from "../open-finance/loans-repository";
import { recordResourceStatus } from "../open-finance/resource-repository";
import { loadContributionSuggestion } from "../plan/contribution-suggestion";
import { LOANS_NOTICE, loadFinances } from "./service";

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
  outdated: false,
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
      emprestimos: {
        state: "unavailable",
        notice: LOANS_NOTICE.unavailable,
        authorizationNeeded: false,
        syncedAt: null,
        totalOutstandingCents: 0,
        totalInstallmentCents: 0,
        incompleteCount: 0,
        items: [],
      },
      mes: { current: null, previous: null },
      obrigacoes: NO_OBLIGATIONS,
      estado: {
        state: "incomplete",
        alerts: [
          {
            code: "liquidity_unknown",
            severity: "medium",
            message:
              "Liquidez não calculada: nenhuma conta de depósito sincronizada.",
          },
        ],
        resources: {
          accounts: "no_connection",
          creditCards: "no_connection",
          loans: "no_connection",
          transactions: "no_connection",
        },
      },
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
      outdated: false,
      items: [
        {
          source: "credit_card",
          name: "Vencido",
          amountCents: null,
          dueDate: "2026-12-10",
          state: "overdue",
          observedAt: expect.any(String),
          outdated: false,
        },
        {
          source: "credit_card",
          name: "Vencido parcial",
          amountCents: 40_000,
          dueDate: "2026-12-11",
          state: "overdue",
          observedAt: expect.any(String),
          outdated: false,
        },
        {
          source: "credit_card",
          name: "Próximo",
          amountCents: 20_000,
          dueDate: "2026-12-20",
          state: "upcoming",
          observedAt: expect.any(String),
          outdated: false,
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
      outdated: false,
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

function loanValue(
  id: string,
  productName: string,
  overrides: Partial<LoanValues> = {},
): LoanValues {
  return {
    sourceLoanId: id,
    productName,
    outstandingBalanceCents: 1_000_000,
    installmentCents: 50_000,
    interestRate: 0.25,
    nextDueDate: "2027-01-05",
    maturityDate: "2028-01-15",
    currencyCode: "BRL",
    observedAt: new Date(NOW.getTime() - DAY),
    ...overrides,
  };
}

/** Conexão do ambiente com o conjunto de empréstimos gravado (`ok`). */
async function seedLoans(
  itemId: string,
  environment: string,
  values: LoanValues[],
  observedAt = new Date(NOW.getTime() - DAY),
) {
  const [row] = await db
    .insert(connections)
    .values({ userId: USER, itemId, environment, status: "UPDATED" })
    .returning({ id: connections.id });
  await replaceLoans(db, {
    userId: USER,
    itemId,
    connectionId: row!.id,
    observedAt,
    loans: values,
  });
  return row!.id;
}

describe("empréstimos em loadFinances (SPEC-116)", () => {
  const at = new Date(NOW.getTime() - DAY);

  it("CA12: empréstimos completos com totais, ordem por vencimento e sem ids da Pluggy", async () => {
    await seedLoans("item-1", "sandbox", [
      loanValue("pluggy-loan-b", "Financiamento", {
        nextDueDate: "2027-02-20",
        outstandingBalanceCents: 3_000_000,
        installmentCents: 120_000,
      }),
      loanValue("pluggy-loan-a", "Crédito pessoal"),
      loanValue("pluggy-loan-c", "Consignado", {
        outstandingBalanceCents: 0,
        installmentCents: null,
        nextDueDate: null,
      }),
    ]);
    const { emprestimos } = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(emprestimos).toEqual({
      state: "complete",
      notice: null,
      authorizationNeeded: false,
      syncedAt: at.toISOString(),
      totalOutstandingCents: 4_000_000,
      totalInstallmentCents: 170_000,
      incompleteCount: 0,
      items: [
        {
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          productName: "Crédito pessoal",
          outstandingBalanceCents: 1_000_000,
          installmentCents: 50_000,
          nextDueDate: "2027-01-05",
          maturityDate: "2028-01-15",
          interestRate: 0.25,
          settled: false,
          missing: [],
        },
        expect.objectContaining({
          productName: "Financiamento",
          nextDueDate: "2027-02-20",
        }),
        expect.objectContaining({
          productName: "Consignado",
          settled: true,
          missing: [],
        }),
      ],
    });
    expect(JSON.stringify(emprestimos)).not.toContain("pluggy-loan");
  });

  it("CA12: sem empréstimos e com uma conexão ok, o estado é none", async () => {
    await seedLoans("item-1", "sandbox", []);
    const { emprestimos } = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(emprestimos).toMatchObject({
      state: "none",
      notice: "Nenhum empréstimo nas conexões",
      totalOutstandingCents: 0,
      items: [],
    });
  });

  it("CA12: sem conexão coletada, o estado é unavailable; sem autorização, avisa", async () => {
    const [row] = await db
      .insert(connections)
      .values({
        userId: USER,
        itemId: "item-1",
        environment: "sandbox",
        status: "UPDATED",
      })
      .returning({ id: connections.id });
    await recordResourceStatus(db, {
      itemId: "item-1",
      connectionId: row!.id,
      resource: "loans",
      status: "not_authorized",
      observedAt: null,
    });
    const { emprestimos } = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(emprestimos).toMatchObject({
      state: "unavailable",
      notice: "Empréstimos ainda não sincronizados nas conexões.",
      authorizationNeeded: true,
    });
  });

  it("CA12: RN-30 empréstimo incompleto deixa o total devedor nulo e lista os campos ausentes", async () => {
    await seedLoans("item-1", "sandbox", [
      loanValue("a", "Crédito pessoal"),
      loanValue("b", "Sem saldo", {
        outstandingBalanceCents: null,
        nextDueDate: null,
      }),
    ]);
    const { emprestimos } = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(emprestimos).toMatchObject({
      state: "incomplete",
      notice: LOANS_NOTICE.incomplete,
      totalOutstandingCents: null,
      totalInstallmentCents: 100_000,
      incompleteCount: 1,
    });
    expect(emprestimos.items.at(-1)).toMatchObject({
      productName: "Sem saldo",
      missing: ["outstanding_balance", "next_due_date"],
    });
  });

  it("CA13: RN-28 parcela vencida entra nas obrigações e no aporte sugerido", async () => {
    await seed("item-1", "sandbox", at, [
      deposit("a", 500_000, at),
      card("c1", "Cartão", 100_000, "2026-12-20", at),
    ]);
    await seedLoans("item-2", "sandbox", [
      loanValue("l1", "Crédito pessoal", {
        installmentCents: 80_000,
        nextDueDate: "2026-12-10",
      }),
      loanValue("l2", "Financiamento futuro", {
        installmentCents: 70_000,
        nextDueDate: "2027-02-20",
      }),
      loanValue("l3", "Sem data", {
        installmentCents: 60_000,
        nextDueDate: null,
      }),
    ]);
    const finances = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(finances.obrigacoes.dueTotalCents).toBe(180_000);
    expect(finances.obrigacoes.incomplete).toBe(false);
    expect(finances.obrigacoes.items).toEqual([
      {
        source: "loan",
        name: "Crédito pessoal",
        amountCents: 80_000,
        dueDate: "2026-12-10",
        state: "overdue",
        observedAt: expect.any(String),
        outdated: false,
      },
      {
        source: "credit_card",
        name: "Cartão",
        amountCents: 100_000,
        dueDate: "2026-12-20",
        state: "upcoming",
        observedAt: expect.any(String),
        outdated: false,
      },
      {
        source: "loan",
        name: "Financiamento futuro",
        amountCents: 70_000,
        dueDate: "2027-02-20",
        state: "future",
        observedAt: expect.any(String),
        outdated: false,
      },
      {
        source: "loan",
        name: "Sem data",
        amountCents: 60_000,
        dueDate: null,
        state: "no_date",
        observedAt: expect.any(String),
        outdated: false,
      },
    ]);
    const suggestion = await loadContributionSuggestion(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(suggestion).toMatchObject({
      status: "available",
      availableCashCents: 500_000,
      reserveCents: 0,
      dueObligationsCents: 180_000,
      suggestedCents: 320_000,
      obligationsConsidered: true,
      obligationsIncomplete: false,
    });
  });

  it("RN-30: parcela próxima sem valor torna as obrigações incompletas e o aporte desconta só o total conhecido", async () => {
    // Caixa R$ 5.000, fatura próxima R$ 1.000 e parcela próxima sem valor:
    // sugere R$ 4.000 (não R$ 5.000) e avisa que o desconto pode ser maior.
    await seed("item-1", "sandbox", at, [
      deposit("a", 500_000, at),
      card("c1", "Cartão", 100_000, "2026-12-20", at),
    ]);
    await seedLoans("item-2", "sandbox", [
      loanValue("l1", "Sem parcela", {
        installmentCents: null,
        nextDueDate: "2026-12-28",
      }),
    ]);
    const finances = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(finances.obrigacoes.incomplete).toBe(true);
    expect(finances.obrigacoes.dueTotalCents).toBe(100_000);
    const suggestion = await loadContributionSuggestion(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(suggestion).toMatchObject({
      status: "available",
      availableCashCents: 500_000,
      reserveCents: 0,
      dueObligationsCents: 100_000,
      suggestedCents: 400_000,
      obligationsConsidered: true,
      obligationsIncomplete: true,
    });
  });

  it("CA14: empréstimos de conexões do outro ambiente não entram no bloco nem nas obrigações", async () => {
    await seedLoans("item-prod", "production", [
      loanValue("p1", "Produção", { nextDueDate: "2026-12-10" }),
    ]);
    const sandbox = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(sandbox.emprestimos.state).toBe("unavailable");
    expect(sandbox.emprestimos.items).toEqual([]);
    expect(sandbox.obrigacoes).toEqual(NO_OBLIGATIONS);
    const production = await loadFinances(db, USER, {
      environment: "production",
      now: NOW,
    });
    expect(production.emprestimos.items).toHaveLength(1);
    expect(production.obrigacoes.dueTotalCents).toBe(50_000);
  });
});

describe("fluxo de caixa do mês em loadFinances (SPEC-117 CA15)", () => {
  const at = new Date(NOW.getTime() - DAY);
  const older = new Date(NOW.getTime() - 2 * DAY);

  async function seedTotals(
    itemId: string,
    environment: string,
    observedAt: Date,
    perAccount: Record<
      string,
      Record<string, [number, number] | [number, number, number, number]>
    >,
  ) {
    await seed(
      itemId,
      environment,
      observedAt,
      Object.keys(perAccount).map((id) => deposit(id, 0, observedAt)),
    );
    const [connection] = await db
      .select({ id: connections.id })
      .from(connections)
      .where(eq(connections.itemId, itemId));
    const rows = await db
      .select({ id: accounts.id, source: accounts.sourceAccountId })
      .from(accounts)
      .where(eq(accounts.connectionId, connection!.id));
    await replaceCashFlowTotals(db, {
      userId: USER,
      itemId,
      connectionId: connection!.id,
      observedAt,
      competences: ["2026-11", "2026-12"],
      totals: rows.flatMap((row) =>
        Object.entries(perAccount[row.source]!).map(
          ([competence, [inflow, outflow, posted = 0, uncategorized = 0]]) => ({
            accountId: row.id,
            competence,
            inflowCents: inflow,
            outflowCents: outflow,
            postedCount: posted,
            uncategorizedCount: uncategorized,
          }),
        ),
      ),
    });
  }

  it("CA15: RN-29 soma as contas por competência, com resultado e a data mais antiga", async () => {
    await seedTotals("item-1", "sandbox", at, {
      a: { "2026-11": [100_000, 20_000], "2026-12": [500_000, 650_000] },
    });
    await seedTotals("item-2", "sandbox", older, {
      b: { "2026-12": [50_000, 0] },
    });
    const { mes } = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(mes).toEqual({
      current: {
        competence: "2026-12",
        inflowCents: 550_000,
        outflowCents: 650_000,
        resultCents: -100_000,
        accounts: 2,
        syncedAt: older.toISOString(),
        postedCount: 0,
        uncategorizedCount: 0,
        categoriesUnavailable: false,
      },
      previous: {
        competence: "2026-11",
        inflowCents: 100_000,
        outflowCents: 20_000,
        resultCents: 80_000,
        accounts: 1,
        syncedAt: at.toISOString(),
        postedCount: 0,
        uncategorizedCount: 0,
        categoriesUnavailable: false,
      },
    });
  });

  it("CA19: RN-29 soma as lançadas sem categoria das contas e marca categorias indisponíveis pela maioria", async () => {
    await seedTotals("item-1", "sandbox", at, {
      a: { "2026-11": [1_000, 0, 10, 1], "2026-12": [1_000, 0, 4, 4] },
      b: { "2026-11": [1_000, 0, 10, 4], "2026-12": [1_000, 0, 2, 1] },
    });
    const { mes } = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(mes.current).toMatchObject({
      postedCount: 6,
      uncategorizedCount: 5,
      categoriesUnavailable: true,
    });
    expect(mes.previous).toMatchObject({
      postedCount: 20,
      uncategorizedCount: 5,
      categoriesUnavailable: false,
    });
  });

  it("CA15: só as conexões do ambiente configurado", async () => {
    await seedTotals("item-s", "sandbox", at, {
      s: { "2026-12": [1_000, 0] },
    });
    await seedTotals("item-p", "production", at, {
      p: { "2026-12": [999_000, 999_000] },
    });
    const { mes } = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(mes.current).toMatchObject({ inflowCents: 1_000, accounts: 1 });
    expect(mes.previous).toBeNull();
  });

  it("CA15: sem totais o bloco é nulo; depois da virada do mês, current é nulo e previous mostra o mês que acabou", async () => {
    expect(
      (await loadFinances(db, USER, { environment: "sandbox", now: NOW })).mes,
    ).toEqual({ current: null, previous: null });
    await seedTotals("item-1", "sandbox", at, {
      a: { "2026-11": [1, 0], "2026-12": [2, 0] },
    });
    // 1º/1 às 12h em São Paulo: competência corrente 2027-01.
    const { mes } = await loadFinances(db, USER, {
      environment: "sandbox",
      now: new Date("2027-01-01T15:00:00Z"),
    });
    expect(mes.current).toBeNull();
    expect(mes.previous).toMatchObject({
      competence: "2026-12",
      inflowCents: 2,
    });
  });

  it("CA15: RN-29 a competência corrente é a de São Paulo, não a de UTC", async () => {
    await seedTotals("item-1", "sandbox", at, {
      a: { "2026-11": [1, 0], "2026-12": [2, 0] },
    });
    // 1º/1 às 01h UTC ainda é 31/12 em São Paulo.
    const { mes } = await loadFinances(db, USER, {
      environment: "sandbox",
      now: new Date("2027-01-01T01:00:00Z"),
    });
    expect(mes.current).toMatchObject({ competence: "2026-12" });
    expect(mes.previous).toMatchObject({ competence: "2026-11" });
  });
});

describe("estado da saúde financeira em loadFinances (SPEC-118)", () => {
  const at = new Date(NOW.getTime() - DAY);

  async function setStatuses(
    itemId: string,
    values: Partial<{
      accountsStatus: string | null;
      creditCardsStatus: string | null;
      loansStatus: string | null;
      transactionsStatus: string | null;
    }>,
  ) {
    await db
      .update(connections)
      .set(values)
      .where(eq(connections.itemId, itemId));
  }

  it("CA9: RN-30 o bloco estado traz os alertas ordenados com a frase e os recursos", async () => {
    await seed("item-1", "sandbox", at, [
      deposit("a", 100_000, at),
      card("c1", "Cartão", 450_000, "2026-12-18", at, 500_000),
    ]);
    await setStatuses("item-1", {
      loansStatus: "ok",
      transactionsStatus: "ok",
    });
    const { estado, obrigacoes } = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(obrigacoes.dueTotalCents).toBe(450_000);
    expect(estado).toEqual({
      state: "attention",
      alerts: [
        {
          code: "cash_below_obligations",
          severity: "high",
          message:
            "O caixa disponível não cobre as obrigações vencidas e próximas: faltam R$ 3.500,00.",
        },
        {
          code: "high_card_usage",
          severity: "medium",
          message: "1 cartão usa 80% ou mais do limite.",
        },
        {
          code: "card_bill_due",
          severity: "info",
          message: "Fatura de cartão a vencer em 18/12.",
        },
      ],
      resources: {
        accounts: "ok",
        creditCards: "ok",
        loans: "ok",
        transactions: "ok",
      },
    });
  });

  it("CA10: recursos agregam por precedência e só no ambiente configurado", async () => {
    await seed("item-1", "sandbox", at, [deposit("a", 100_000, at)]);
    await seed("item-2", "sandbox", at, [deposit("b", 100_000, at)]);
    await seed("item-3", "production", at, [deposit("c", 100_000, at)]);
    await setStatuses("item-1", {
      creditCardsStatus: "failed",
      loansStatus: "ok",
      transactionsStatus: null,
    });
    await setStatuses("item-2", {
      creditCardsStatus: "not_authorized",
      loansStatus: "failed",
      transactionsStatus: null,
    });
    await setStatuses("item-3", {
      accountsStatus: "not_authorized",
      transactionsStatus: "ok",
    });
    const sandbox = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(sandbox.estado.resources).toEqual({
      accounts: "ok",
      creditCards: "not_authorized",
      loans: "failed",
      transactions: "pending",
    });
    const production = await loadFinances(db, USER, {
      environment: "production",
      now: NOW,
    });
    expect(production.estado.resources).toMatchObject({
      accounts: "not_authorized",
      transactions: "ok",
    });
  });

  it("RN-28: fatura de cartão sincronizado há mais de 7 dias fica fora do total e deixa as obrigações incompletas", async () => {
    const old = new Date(NOW.getTime() - 10 * DAY);
    await seed("item-1", "sandbox", at, [deposit("a", 1_000_000, at)]);
    await seed("item-2", "sandbox", old, [
      card("c1", "Cartão antigo", 30_000, "2026-12-20", old),
    ]);
    const finances = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(finances.obrigacoes).toEqual({
      considered: true,
      dueTotalCents: 0,
      incomplete: true,
      outdated: true,
      items: [
        {
          source: "credit_card",
          name: "Cartão antigo",
          amountCents: 30_000,
          dueDate: "2026-12-20",
          state: "upcoming",
          observedAt: old.toISOString(),
          outdated: true,
        },
      ],
    });
    expect(finances.estado.alerts.map((alert) => alert.message)).toEqual([
      "Liquidez não calculada: alguma obrigação vencida ou próxima vem de dados antigos ou não atualizados.",
      "Fatura de cartão a vencer em 20/12.",
    ]);
    const suggestion = await loadContributionSuggestion(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(suggestion).toMatchObject({
      dueObligationsCents: 0,
      obligationsIncomplete: true,
    });
  });

  it("RN-28: parcela de conexão com empréstimos em falha continua no total enquanto os dados têm até 7 dias", async () => {
    await seed("item-0", "sandbox", at, [deposit("a", 1_000_000, at)]);
    await seedLoans("item-1", "sandbox", [
      loanValue("l1", "Crédito pessoal", { nextDueDate: "2026-12-20" }),
    ]);
    await setStatuses("item-1", { loansStatus: "failed" });
    const { obrigacoes } = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(obrigacoes).toMatchObject({
      dueTotalCents: 50_000,
      incomplete: false,
      outdated: false,
    });
    expect(obrigacoes.items[0]).toMatchObject({
      name: "Crédito pessoal",
      outdated: false,
    });
  });

  it("RN-28: parcela de conexão com empréstimos em falha há mais de 7 dias fica fora do total e deixa as obrigações incompletas", async () => {
    await seed("item-0", "sandbox", at, [deposit("a", 1_000_000, at)]);
    const old = new Date(NOW.getTime() - 8 * DAY);
    await seedLoans(
      "item-1",
      "sandbox",
      [
        loanValue("l1", "Crédito pessoal", {
          nextDueDate: "2026-12-20",
          observedAt: old,
        }),
      ],
      old,
    );
    await setStatuses("item-1", { loansStatus: "failed" });
    const { emprestimos, obrigacoes } = await loadFinances(db, USER, {
      environment: "sandbox",
      now: NOW,
    });
    expect(emprestimos.items).toHaveLength(1);
    expect(obrigacoes).toMatchObject({
      dueTotalCents: 0,
      incomplete: true,
      outdated: true,
    });
    expect(obrigacoes.items[0]).toMatchObject({
      name: "Crédito pessoal",
      amountCents: 50_000,
      outdated: true,
    });
  });
});
