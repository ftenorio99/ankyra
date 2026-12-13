import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import type { PluggyClient, PluggyResource } from "../open-finance/client";
import { PluggyApiError } from "../open-finance/client";
import type { PluggyConfig } from "../open-finance/config";
import { syncConnection } from "../open-finance/connection";
import { handleGetFinances, type FinancesDeps } from "./handlers";

const db = getDb();
const USER = "finances-handlers-user";
const ITEM = "44444444-4444-4444-8444-444444444444";
const NOW = new Date("2026-12-13T12:00:00Z");
const CONFIG: PluggyConfig = {
  environment: "sandbox",
  apiBaseUrl: "https://api.pluggy.ai",
  clientId: "c",
  clientSecret: "s",
};

// Valores marcados: nenhum deles pode aparecer em log, erro ou resposta.
const SECRET_NUMBER = "98765-4";
const SECRET_BRANCH = "7777";
const SECRET_OWNER = "Fulana Marcada";
const SECRET_BALANCE = 4321.87;
const SECRET_LIMIT = 13579.24;

function markedAccounts(): PluggyResource[] {
  return [
    {
      id: "acc-1",
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: `Conta ${SECRET_BRANCH}/${SECRET_NUMBER}`,
      number: SECRET_NUMBER,
      owner: SECRET_OWNER,
      balance: SECRET_BALANCE,
      currencyCode: "BRL",
      bankData: { transferNumber: `${SECRET_BRANCH}/${SECRET_NUMBER}` },
    },
    {
      id: "acc-2",
      type: "CREDIT",
      subtype: "CREDIT_CARD",
      name: "Cartão",
      balance: 10,
      currencyCode: "BRL",
      creditData: { creditLimit: SECRET_LIMIT },
    },
  ];
}

function client(
  listAccounts: PluggyClient["listAccounts"],
  listBills: PluggyClient["listBills"] = async () => ({
    results: [],
    total: 0,
    totalPages: 1,
  }),
  listLoans: PluggyClient["listLoans"] = async () => ({
    results: [],
    total: 0,
    totalPages: 1,
  }),
): PluggyClient {
  return {
    getItem: async () => ({
      id: ITEM,
      clientUserId: USER,
      status: "UPDATED",
      executionStatus: "SUCCESS",
      lastUpdatedAt: "2026-12-12T12:00:00.000Z",
      connector: { id: 1, name: "Banco", isSandbox: true },
    }),
    listInvestments: async () => ({ results: [], total: 0, totalPages: 1 }),
    listAccounts,
    listBills,
    listLoans,
  } as unknown as PluggyClient;
}

function deps(overrides: Partial<FinancesDeps> = {}): FinancesDeps {
  return {
    getUserId: async () => USER,
    readEnvironment: () => "sandbox",
    db,
    now: () => NOW,
    log: () => undefined,
    ...overrides,
  };
}

function containsSecret(text: string): boolean {
  return [
    SECRET_NUMBER,
    SECRET_BRANCH,
    SECRET_OWNER,
    "4321",
    "432187",
    "13579",
    "1357924",
  ].some((secret) => text.includes(secret));
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'fh@example.test')`,
  );
});

afterEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  vi.restoreAllMocks();
});

describe("GET /api/financas (SPEC-113 CA12)", () => {
  it("CA12: com sessão devolve 200 { caixa } com no-store", async () => {
    await syncConnection({
      userId: USER,
      itemId: ITEM,
      config: CONFIG,
      db,
      client: client(async () => ({
        results: markedAccounts(),
        total: 2,
        totalPages: 1,
      })),
    });
    const response = await handleGetFinances(deps());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      caixa: {
        totalCents: 432_187,
        syncedAt: "2026-12-12T12:00:00.000Z",
        stale: false,
        accounts: 1,
      },
      // SPEC-115: o cartão da mesma busca, com o `uuid` interno.
      cartoes: {
        items: [
          {
            id: expect.stringMatching(/^[0-9a-f-]{36}$/),
            name: "Cartão",
            usedLimitCents: 1_000,
            creditLimitCents: 1_357_924,
            usageBasisPoints: 7,
            // Sem fatura fechada em `GET /bills`: sem fatura e sem obrigação.
            billCents: null,
            billTotalCents: null,
            dueDate: null,
            closingDate: null,
            state: "no_date",
            observedAt: "2026-12-12T12:00:00.000Z",
          },
        ],
      },
      // SPEC-116: conexão com empréstimos coletados e nenhum empréstimo.
      emprestimos: {
        state: "none",
        notice: "Nenhum empréstimo nas conexões",
        authorizationNeeded: false,
        syncedAt: null,
        totalOutstandingCents: 0,
        totalInstallmentCents: 0,
        incompleteCount: 0,
        items: [],
      },
      // SPEC-117: sem totais do fluxo de caixa, o bloco fica nulo.
      mes: { current: null, previous: null },
      obrigacoes: {
        considered: true,
        dueTotalCents: 0,
        incomplete: false,
        outdated: false,
        items: [],
      },
      // SPEC-118 CA9: o estado de RN-30 e os recursos agregados.
      estado: {
        state: "stable",
        alerts: [],
        resources: {
          accounts: "ok",
          creditCards: "ok",
          loans: "ok",
          transactions: "failed",
        },
      },
    });
  });

  it("CA12: sem sessão devolve 401 nao-autenticado", async () => {
    const response = await handleGetFinances(
      deps({ getUserId: async () => null }),
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({
      erro: { codigo: "nao-autenticado" },
    });
  });

  it("banco indisponível responde 503 e loga só a classe do erro", async () => {
    const log = vi.fn();
    const response = await handleGetFinances(
      deps({
        log,
        getUserId: async () => {
          throw new Error(`falha ${SECRET_OWNER}`);
        },
      }),
    );
    expect(response.status).toBe(503);
    expect(log).toHaveBeenCalledWith(
      "financas banco=indisponivel classe=Error",
    );
    expect(containsSecret(JSON.stringify(log.mock.calls))).toBe(false);
  });
});

describe("sigilo (SPEC-113 CA16)", () => {
  it("CA16: nenhum log, erro ou resposta contém número, agência, titular, saldo ou limite", async () => {
    const lines: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(" "));
      });
    }

    // Sincronização boa, depois falhas (500, 403, página incompleta, rejeição).
    const outcomes: unknown[] = [];
    const listers: PluggyClient["listAccounts"][] = [
      async () => ({ results: markedAccounts(), total: 2, totalPages: 1 }),
      async () => {
        throw new PluggyApiError("list accounts", 500);
      },
      async () => {
        throw new PluggyApiError("list accounts", 403);
      },
      async () => ({ results: markedAccounts(), total: 3, totalPages: 1 }),
      async () => ({
        results: [{ ...markedAccounts()[0], currencyCode: undefined }],
        total: 1,
        totalPages: 1,
      }),
    ];
    for (const listAccounts of listers) {
      const result = await syncConnection({
        userId: USER,
        itemId: ITEM,
        config: CONFIG,
        db,
        client: client(listAccounts),
      });
      outcomes.push(result.accounts);
    }

    const ok = await handleGetFinances(deps());
    const okText = await ok.text();
    const unauthorized = await handleGetFinances(
      deps({ getUserId: async () => null }),
    );
    const failing = await handleGetFinances(
      deps({
        log: (line) => lines.push(line),
        readEnvironment: () => {
          throw new Error(`${SECRET_NUMBER} ${SECRET_OWNER}`);
        },
      }),
    );

    expect(containsSecret(lines.join("\n"))).toBe(false);
    expect(containsSecret(JSON.stringify(outcomes))).toBe(false);
    expect(containsSecret(await unauthorized.text())).toBe(false);
    expect(containsSecret(await failing.text())).toBe(false);
    // A resposta boa traz só o total, a data e a contagem, nunca as contas.
    const body = JSON.parse(okText) as { caixa: Record<string, unknown> };
    expect(Object.keys(body)).toEqual([
      "caixa",
      "cartoes",
      "emprestimos",
      "mes",
      "obrigacoes",
      "estado",
    ]);
    expect(Object.keys(body.caixa).sort()).toEqual([
      "accounts",
      "stale",
      "syncedAt",
      "totalCents",
    ]);
    expect(okText).not.toContain(SECRET_NUMBER);
    expect(okText).not.toContain(SECRET_OWNER);
    expect(okText).not.toContain("acc-1");
    // Mensagens dos erros do cliente não carregam dados.
    expect(new PluggyApiError("list accounts", 500).message).toBe(
      "Pluggy request failed for list accounts with status 500",
    );
  });
});

describe("cartões em GET /api/financas (SPEC-115 CA10/CA15)", () => {
  // Valores marcados do cartão: só podem aparecer na resposta boa, nunca em
  // log nem erro.
  const CARD_NAME = "Cartão Marcado Platinum";
  const CARD_BALANCE = 2468.13;
  const CARD_LIMIT = 9753.11;
  const CARD_DUE = "2026-12-19";
  const CARD_CLOSING = "2026-12-09";
  const CARD_BILL = 1864.29;
  const CARD_NUMBER = "5555444433331111";

  function markedBill(overrides: Record<string, unknown> = {}) {
    return {
      id: "bill-pluggy-id",
      dueDate: `${CARD_DUE}T00:00:00.000Z`,
      billClosingDate: `${CARD_CLOSING}T00:00:00.000Z`,
      totalAmount: CARD_BILL,
      totalAmountCurrencyCode: "BRL",
      payments: [],
      ...overrides,
    };
  }

  const okBills: PluggyClient["listBills"] = async () => ({
    results: [markedBill()],
    total: 1,
    totalPages: 1,
  });

  function markedCard(): PluggyResource {
    return {
      id: "card-pluggy-id",
      type: "CREDIT",
      subtype: "CREDIT_CARD",
      name: CARD_NAME,
      number: CARD_NUMBER,
      owner: SECRET_OWNER,
      balance: CARD_BALANCE,
      currencyCode: "BRL",
      creditData: {
        creditLimit: CARD_LIMIT,
        balanceDueDate: CARD_DUE,
        brand: "VISA",
      },
    };
  }

  function containsCardSecret(text: string): boolean {
    return [
      CARD_NAME,
      "2468",
      "246813",
      "9753",
      "975311",
      CARD_DUE,
      "19/12",
      CARD_CLOSING,
      "1864",
      "186429",
      "bill-pluggy-id",
      CARD_NUMBER,
      "1111",
      SECRET_OWNER,
    ].some((secret) => text.includes(secret));
  }

  it("CA10: devolve cada cartão com limite usado, fatura, limite, uso, vencimento e estado, sem id da Pluggy nem número", async () => {
    await syncConnection({
      userId: USER,
      itemId: ITEM,
      config: CONFIG,
      db,
      now: () => NOW,
      client: client(
        async () => ({
          results: [markedCard()],
          total: 1,
          totalPages: 1,
        }),
        okBills,
      ),
    });
    const response = await handleGetFinances(deps());
    expect(response.status).toBe(200);
    const text = await response.text();
    const body = JSON.parse(text) as {
      cartoes: { items: Array<Record<string, unknown>> };
      obrigacoes: Record<string, unknown>;
    };
    expect(body.cartoes.items).toEqual([
      {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        name: CARD_NAME,
        usedLimitCents: 246_813,
        creditLimitCents: 975_311,
        usageBasisPoints: 2_530,
        billCents: 186_429,
        billTotalCents: 186_429,
        dueDate: CARD_DUE,
        closingDate: CARD_CLOSING,
        state: "upcoming",
        observedAt: "2026-12-12T12:00:00.000Z",
      },
    ]);
    // RN-28: a obrigação é a fatura de `GET /bills`, não o limite usado.
    expect(body.obrigacoes).toMatchObject({
      considered: true,
      dueTotalCents: 186_429,
      incomplete: false,
    });
    expect(text).not.toContain("card-pluggy-id");
    expect(text).not.toContain("bill-pluggy-id");
    expect(text).not.toContain(CARD_NUMBER);
    expect(text).not.toContain(SECRET_OWNER);
    expect(text).not.toContain("VISA");
  });

  it("CA15: nenhum log, erro ou resposta de erro contém valor, limite, vencimento ou nome de cartão", async () => {
    const lines: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(" "));
      });
    }
    const outcomes: unknown[] = [];
    const cards: PluggyClient["listAccounts"] = async () => ({
      results: [markedCard()],
      total: 1,
      totalPages: 1,
    });
    const listers: Array<
      [PluggyClient["listAccounts"], PluggyClient["listBills"]]
    > = [
      [cards, okBills],
      [
        async () => {
          throw new PluggyApiError("list accounts", 500);
        },
        okBills,
      ],
      [
        async () => {
          throw new PluggyApiError("list accounts", 429);
        },
        okBills,
      ],
      [
        async () => ({ results: [markedCard()], total: 2, totalPages: 1 }),
        okBills,
      ],
      [
        async () => ({
          results: [{ ...markedCard(), currencyCode: undefined }],
          total: 1,
          totalPages: 1,
        }),
        okBills,
      ],
      // SPEC-115: falhas em `GET /bills`.
      [
        cards,
        async () => {
          throw new PluggyApiError("list bills", 403);
        },
      ],
      [
        cards,
        async () => ({
          results: [markedBill({ dueDate: `${CARD_BILL}` })],
          total: 1,
          totalPages: 1,
        }),
      ],
      [
        cards,
        async () => ({ results: [markedBill()], total: 2, totalPages: 1 }),
      ],
    ];
    for (const [listAccounts, listBills] of listers) {
      const result = await syncConnection({
        userId: USER,
        itemId: ITEM,
        config: CONFIG,
        db,
        client: client(listAccounts, listBills),
      });
      outcomes.push(result.creditCards, result.accounts);
    }
    const unauthorized = await handleGetFinances(
      deps({ getUserId: async () => null }),
    );
    const failing = await handleGetFinances(
      deps({
        log: (line) => lines.push(line),
        readEnvironment: () => {
          throw new Error("ambiente");
        },
      }),
    );
    expect(containsCardSecret(lines.join("\n"))).toBe(false);
    expect(containsCardSecret(JSON.stringify(outcomes))).toBe(false);
    expect(containsCardSecret(await unauthorized.text())).toBe(false);
    expect(containsCardSecret(await failing.text())).toBe(false);
  });
});

describe("empréstimos em GET /api/financas (SPEC-116 CA12/CA15)", () => {
  // Valores marcados do empréstimo: nome, saldo, parcela, taxa e datas só
  // podem aparecer na resposta boa; o número do contrato, em lugar nenhum.
  const LOAN_NAME = "Crédito Marcado Especial";
  const LOAN_BALANCE = 8642.97;
  const LOAN_INSTALLMENT = 731.59;
  const LOAN_RATE = 0.3917;
  const LOAN_FIRST_DUE = "2026-03-27";
  const LOAN_MATURITY = "2029-03-27";
  const CONTRACT_NUMBER = "CTR-0099887766";
  const IPOC = "IPOC-5544332211";

  function markedLoan(overrides: Record<string, unknown> = {}): PluggyResource {
    return {
      id: "loan-pluggy-id",
      productName: LOAN_NAME,
      kind: "LOAN",
      currencyCode: "BRL",
      contractNumber: CONTRACT_NUMBER,
      ipocCode: IPOC,
      dueDate: `${LOAN_MATURITY}T00:00:00.000Z`,
      firstInstallmentDueDate: LOAN_FIRST_DUE,
      installmentPeriodicity: "MONTHLY",
      interestRates: [{ taxPeriodicity: "AA", preFixedRate: LOAN_RATE }],
      installments: { totalNumberOfInstallments: 36, paidInstallments: 9 },
      payments: {
        contractOutstandingBalance: LOAN_BALANCE,
        releases: [
          {
            paidDate: "2026-11-27",
            paidAmount: LOAN_INSTALLMENT,
            isOverParcelPayment: false,
          },
        ],
      },
      ...overrides,
    };
  }

  function containsLoanSecret(text: string): boolean {
    return [
      LOAN_NAME,
      "8642",
      "864297",
      "731",
      "73159",
      "3917",
      LOAN_FIRST_DUE,
      LOAN_MATURITY,
      "2026-12-27",
      "loan-pluggy-id",
      CONTRACT_NUMBER,
      "0099887766",
      IPOC,
    ].some((secret) => text.includes(secret));
  }

  const noAccounts: PluggyClient["listAccounts"] = async () => ({
    results: [],
    total: 0,
    totalPages: 1,
  });

  it("CA12: devolve o bloco emprestimos e a parcela nas obrigações, sem id da Pluggy nem contrato", async () => {
    await syncConnection({
      userId: USER,
      itemId: ITEM,
      config: CONFIG,
      db,
      client: client(noAccounts, undefined, async () => ({
        results: [markedLoan()],
        total: 1,
        totalPages: 1,
      })),
    });
    const response = await handleGetFinances(deps());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const text = await response.text();
    const body = JSON.parse(text) as {
      emprestimos: Record<string, unknown>;
      obrigacoes: { items: unknown[] };
    };
    expect(body.emprestimos).toEqual({
      state: "complete",
      notice: null,
      authorizationNeeded: false,
      syncedAt: "2026-12-12T12:00:00.000Z",
      totalOutstandingCents: 864_297,
      totalInstallmentCents: 73_159,
      incompleteCount: 0,
      items: [
        {
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          productName: LOAN_NAME,
          outstandingBalanceCents: 864_297,
          installmentCents: 73_159,
          nextDueDate: "2026-12-27",
          maturityDate: LOAN_MATURITY,
          interestRate: LOAN_RATE,
          settled: false,
          missing: [],
        },
      ],
    });
    expect(body.obrigacoes.items).toEqual([
      {
        source: "loan",
        name: LOAN_NAME,
        amountCents: 73_159,
        dueDate: "2026-12-27",
        state: "upcoming",
        observedAt: expect.any(String),
        outdated: false,
      },
    ]);
    expect(text).not.toContain("loan-pluggy-id");
    expect(text).not.toContain(CONTRACT_NUMBER);
    expect(text).not.toContain(IPOC);
  });

  it("CA12: empréstimo incompleto traz missing e total devedor nulo", async () => {
    await syncConnection({
      userId: USER,
      itemId: ITEM,
      config: CONFIG,
      db,
      client: client(noAccounts, undefined, async () => ({
        results: [markedLoan({ payments: {} })],
        total: 1,
        totalPages: 1,
      })),
    });
    const body = (await (await handleGetFinances(deps())).json()) as {
      emprestimos: { items: Array<Record<string, unknown>> } & Record<
        string,
        unknown
      >;
    };
    expect(body.emprestimos).toMatchObject({
      state: "incomplete",
      totalOutstandingCents: null,
      incompleteCount: 1,
    });
    expect(body.emprestimos.items[0]?.missing).toEqual([
      "outstanding_balance",
      "installment",
    ]);
  });

  it("CA15: nenhum log, erro ou resposta de erro contém nome, saldo, parcela, taxa, data ou id de empréstimo", async () => {
    const lines: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(" "));
      });
    }
    const outcomes: unknown[] = [];
    const listers: PluggyClient["listLoans"][] = [
      async () => ({ results: [markedLoan()], total: 1, totalPages: 1 }),
      async () => {
        throw new PluggyApiError("list loans", 500);
      },
      async () => {
        throw new PluggyApiError("list loans", 403);
      },
      async () => ({ results: [markedLoan()], total: 2, totalPages: 1 }),
      async () => ({
        results: [markedLoan({ currencyCode: undefined })],
        total: 1,
        totalPages: 1,
      }),
      async () => ({
        results: [markedLoan({ payments: { contractOutstandingBalance: -1 } })],
        total: 1,
        totalPages: 1,
      }),
    ];
    for (const listLoans of listers) {
      const result = await syncConnection({
        userId: USER,
        itemId: ITEM,
        config: CONFIG,
        db,
        client: client(noAccounts, undefined, listLoans),
      });
      outcomes.push(result.loans);
    }
    const unauthorized = await handleGetFinances(
      deps({ getUserId: async () => null }),
    );
    const failing = await handleGetFinances(
      deps({
        log: (line) => lines.push(line),
        readEnvironment: () => {
          throw new Error("ambiente");
        },
      }),
    );
    expect(containsLoanSecret(lines.join("\n"))).toBe(false);
    expect(containsLoanSecret(JSON.stringify(outcomes))).toBe(false);
    expect(containsLoanSecret(await unauthorized.text())).toBe(false);
    expect(containsLoanSecret(await failing.text())).toBe(false);
    expect(new PluggyApiError("list loans", 500).message).toBe(
      "Pluggy request failed for list loans with status 500",
    );
    // O número do contrato nunca chega ao banco.
    const columns = await db.execute(
      sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'loans'`,
    );
    const names = (columns.rows as Array<{ column_name: string }>).map(
      (row) => row.column_name,
    );
    expect(names).not.toContain("contract_number");
    expect(names).not.toContain("raw_data");
    const stored = await db.execute(sql`SELECT * FROM loans`);
    expect(JSON.stringify(stored.rows)).not.toContain(CONTRACT_NUMBER);
    expect(JSON.stringify(stored.rows)).not.toContain(IPOC);
  });
});

describe("fluxo de caixa do mês em GET /api/financas (SPEC-117 CA15/CA16)", () => {
  const SECRET_DESCRIPTION = "Pagamento Marcado XYZ";
  const SECRET_COUNTERPART = "Contraparte Marcada";

  function transaction(
    id: string,
    type: "CREDIT" | "DEBIT",
    amount: number,
    date: string,
  ): PluggyResource {
    return {
      id,
      date,
      type,
      status: "POSTED",
      amount,
      currencyCode: "BRL",
      description: SECRET_DESCRIPTION,
      paymentData: { receiver: { name: SECRET_COUNTERPART } },
    };
  }

  async function syncWithTransactions(
    listTransactions: PluggyClient["listTransactions"],
  ) {
    await syncConnection({
      userId: USER,
      itemId: ITEM,
      config: CONFIG,
      db,
      now: () => NOW,
      client: {
        ...client(async () => ({
          results: markedAccounts(),
          total: 2,
          totalPages: 1,
        })),
        listTransactions,
      } as unknown as PluggyClient,
    });
  }

  it("CA15: RN-29 devolve entradas, saídas e resultado do mês corrente e do anterior", async () => {
    await syncWithTransactions(async () => ({
      results: [
        transaction("t1", "CREDIT", 5000, "2026-12-05T12:00:00Z"),
        transaction("t2", "DEBIT", 6234.56, "2026-12-06T12:00:00Z"),
        transaction("t3", "CREDIT", 3000, "2026-11-10T12:00:00Z"),
      ],
      after: null,
    }));
    const response = await handleGetFinances(deps());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.mes).toEqual({
      current: {
        competence: "2026-12",
        inflowCents: 500_000,
        outflowCents: 623_456,
        resultCents: -123_456,
        accounts: 1,
        syncedAt: "2026-12-12T12:00:00.000Z",
        // As transações falsas vêm sem categoryId, como sem o enriquecimento.
        postedCount: 2,
        uncategorizedCount: 2,
        categoriesUnavailable: true,
      },
      previous: {
        competence: "2026-11",
        inflowCents: 300_000,
        outflowCents: 0,
        resultCents: 300_000,
        accounts: 1,
        syncedAt: "2026-12-12T12:00:00.000Z",
        postedCount: 1,
        uncategorizedCount: 1,
        categoriesUnavailable: true,
      },
    });
    const text = JSON.stringify(body);
    expect(text).not.toContain(SECRET_DESCRIPTION);
    expect(text).not.toContain(SECRET_COUNTERPART);
    expect(text).not.toMatch(/"t[123]"/);
  });

  it("CA16: falha nas transações não leva descrição, contraparte nem valor a logs ou à resposta", async () => {
    const logs: string[] = [];
    const spies = (["log", "info", "warn", "error"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(" "));
      }),
    );
    await syncWithTransactions(async () => ({
      results: [
        transaction("t1", "CREDIT", 9876.54, "2026-12-05T12:00:00Z"),
        { ...transaction("t2", "DEBIT", 1, "x"), date: "inválida" },
      ],
      after: null,
    }));
    const log = vi.fn();
    const response = await handleGetFinances(deps({ log }));
    for (const spy of spies) spy.mockRestore();
    const body = await response.json();
    expect(body.mes).toEqual({ current: null, previous: null });
    const text =
      JSON.stringify(body) + logs.join("\n") + JSON.stringify(log.mock.calls);
    for (const secret of [SECRET_DESCRIPTION, SECRET_COUNTERPART]) {
      expect(text).not.toContain(secret);
    }
    expect(text).not.toMatch(/\b987654\b|9876\.54/);
  });
});

describe("sigilo do estado (SPEC-118 CA19)", () => {
  it("CA19: nenhum log nem erro contém valor, nome de cartão ou texto de alerta", async () => {
    const lines: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(" "));
      });
    }
    const cardName = "Cartão Marcado 5555";
    await syncConnection({
      userId: USER,
      itemId: ITEM,
      config: CONFIG,
      db,
      client: client(async () => ({
        results: [
          {
            id: "acc-1",
            type: "BANK",
            subtype: "CHECKING_ACCOUNT",
            name: "Conta",
            balance: 100,
            currencyCode: "BRL",
          },
          {
            id: "acc-2",
            type: "CREDIT",
            subtype: "CREDIT_CARD",
            name: cardName,
            balance: 9000,
            currencyCode: "BRL",
            creditData: { creditLimit: 10000 },
          },
        ],
        total: 2,
        totalPages: 1,
      })),
    });

    const log = vi.fn();
    const ok = await handleGetFinances(deps({ log }));
    const body = (await ok.json()) as {
      estado: { alerts: { message: string }[] };
    };
    const messages = body.estado.alerts.map((alert) => alert.message);
    expect(messages).toContain("1 cartão usa 80% ou mais do limite.");

    const failing = await handleGetFinances(
      deps({
        log,
        getUserId: async () => {
          throw new Error(`${messages.join(" ")} ${cardName} 900000`);
        },
      }),
    );
    expect(failing.status).toBe(503);
    const exposed = [
      lines.join("\n"),
      JSON.stringify(log.mock.calls),
      await failing.text(),
    ].join("\n");
    for (const secret of [...messages, cardName, "900000", "9.000,00"]) {
      expect(exposed).not.toContain(secret);
    }
  });
});
