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
      obrigacoes: {
        considered: true,
        dueTotalCents: 0,
        incomplete: false,
        items: [],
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
    expect(Object.keys(body)).toEqual(["caixa", "cartoes", "obrigacoes"]);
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
