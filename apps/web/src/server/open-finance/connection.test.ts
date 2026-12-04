import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { connections, investments } from "../../db/schema";
import {
  AcquisitionFailedError,
  EnvironmentIncompatibleError,
  ItemNotAuthorizedError,
  ItemNotFoundError,
  syncConnection,
  type SyncInput,
} from "./connection";
import type { PluggyClient, PluggyResource } from "./client";
import type { PluggyConfig } from "./config";
import {
  ConnectionConflictError,
  listConnections,
  recordFailedAcquisition,
  saveAcquisition,
  type InvestmentValues,
} from "./repository";

const db = getDb();
const USER = "open-finance-test-user";
const CONFIG: PluggyConfig = {
  environment: "sandbox",
  apiBaseUrl: "https://api.pluggy.ai",
  clientId: "c",
  clientSecret: "s",
};

function itemResource(overrides: Record<string, unknown> = {}): PluggyResource {
  return {
    id: "item-1",
    clientUserId: USER,
    status: "UPDATED",
    executionStatus: "SUCCESS",
    connector: { id: 601, name: "Itaú", isSandbox: true },
    ...overrides,
  };
}

function investmentResource(
  overrides: Record<string, unknown> = {},
): PluggyResource {
  return {
    id: "inv-1",
    code: "BOVA11",
    isin: "BRBOVACTF001",
    name: "BOVA11",
    type: "ETF",
    quantity: 10,
    balance: 1000,
    amountOriginal: 900,
    currencyCode: "BRL",
    ...overrides,
  };
}

function makeClient(overrides: Partial<PluggyClient> = {}): PluggyClient {
  return {
    getItem: async () => itemResource(),
    listInvestments: async () => ({ results: [], total: 0, totalPages: 1 }),
    ...overrides,
  } as unknown as PluggyClient;
}

function input(
  client: PluggyClient,
  itemId = "item-1",
  config = CONFIG,
): SyncInput {
  return { userId: USER, itemId, config, client, db };
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'of@example.test')`,
  );
});

afterEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
});

describe("syncConnection", () => {
  it("aquisição completa persiste conexão e investimentos (CA5/CA6/CA7)", async () => {
    const result = await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [investmentResource()],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    expect(result.imported).toBe(true);
    expect(result.acquired).toBe(true);
    expect(result.investments).toBe(1);
    expect(result.rejected).toBe(0);
    expect(result.connection.status).toBe("UPDATED");
    expect(result.connection.imported).toBe(true);
    expect(result.connection.environment).toBe("sandbox");
  });

  it("carteira legitimamente vazia é sucesso com 0 investimentos (CA6)", async () => {
    const result = await syncConnection(input(makeClient()));
    expect(result.acquired).toBe(true);
    expect(result.imported).toBe(true);
    expect(result.investments).toBe(0);
  });

  it("recusa item de outro usuário (CA4)", async () => {
    const client = makeClient({
      getItem: async () => itemResource({ clientUserId: "outro" }),
    });
    await expect(syncConnection(input(client))).rejects.toBeInstanceOf(
      ItemNotAuthorizedError,
    );
  });

  it("recusa item de ambiente incompatível (CA18)", async () => {
    const client = makeClient();
    await expect(
      syncConnection(
        input(client, "item-1", { ...CONFIG, environment: "production" }),
      ),
    ).rejects.toBeInstanceOf(EnvironmentIncompatibleError);
  });

  it("item inexistente vira ItemNotFoundError (CA9)", async () => {
    const client = makeClient({
      getItem: async () => {
        throw Object.assign(new Error("x"), {
          name: "PluggyApiError",
          status: 404,
        });
      },
    });
    await expect(syncConnection(input(client))).rejects.toBeInstanceOf(
      ItemNotFoundError,
    );
  });

  it("item não-UPDATED fica pendente, sem importar (CA10)", async () => {
    const client = makeClient({
      getItem: async () =>
        itemResource({ status: "UPDATING", executionStatus: undefined }),
    });
    const result = await syncConnection(input(client));
    expect(result.imported).toBe(false);
    expect(result.acquired).toBe(false);
    expect(result.investments).toBe(0);
  });

  it("PARTIAL_SUCCESS sem investimentos coletados não importa (CA10)", async () => {
    const client = makeClient({
      getItem: async () =>
        itemResource({
          status: "UPDATED",
          executionStatus: "PARTIAL_SUCCESS",
          statusDetail: { investments: { isUpdated: false } },
        }),
    });
    const result = await syncConnection(input(client));
    expect(result.acquired).toBe(false);
    expect(result.imported).toBe(false);
  });

  it("LOGIN_ERROR e OUTDATED são erro, não pendência (CA10)", async () => {
    for (const status of ["LOGIN_ERROR", "OUTDATED"]) {
      const client = makeClient({
        getItem: async () => itemResource({ status, executionStatus: "ERROR" }),
      });
      const result = await syncConnection(input(client));
      expect(result.acquired, status).toBe(false);
      expect(result.imported, status).toBe(false);
      expect(result.connection.status, status).toBe(status);
    }
  });

  it("WAITING_* e USER_AUTHORIZATION_PENDING ficam pendentes (CA10)", async () => {
    const cases = [
      { status: "WAITING_USER_INPUT", executionStatus: "WAITING_USER_INPUT" },
      { status: "WAITING_USER_ACTION", executionStatus: "WAITING_USER_ACTION" },
      {
        status: "UPDATED",
        executionStatus: "USER_AUTHORIZATION_PENDING",
      },
    ];
    for (const item of cases) {
      const client = makeClient({
        getItem: async () => itemResource(item),
      });
      const result = await syncConnection(input(client));
      expect(result.acquired, item.executionStatus).toBe(false);
      expect(result.imported, item.executionStatus).toBe(false);
    }
  });

  it("valor negativo ou overflow é rejeitado e contado (CA11)", async () => {
    const result = await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [
              investmentResource({ balance: -1000 }),
              investmentResource({ id: "inv-2", balance: 99999999999999999 }),
            ],
            total: 2,
            totalPages: 1,
          }),
        }),
      ),
    );
    expect(result.rejected).toBe(2);
    expect(result.acquired).toBe(false);
    expect(result.investments).toBe(0);
  });

  it("rejeições não substituem o último conjunto válido (P02)", async () => {
    // Primeira aquisição completa com 1 investimento.
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [investmentResource()],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    // Segunda aquisição: um investimento rejeitado (sem id) + um válido.
    const client = makeClient({
      listInvestments: async () => ({
        results: [
          investmentResource({ id: undefined }),
          investmentResource({ id: "inv-2" }),
        ],
        total: 2,
        totalPages: 1,
      }),
    });
    const result = await syncConnection(input(client));
    expect(result.acquired).toBe(false);
    expect(result.rejected).toBe(1);
    expect(result.imported).toBe(true); // preserva o último válido
    expect(result.investments).toBe(1); // não substituiu
  });

  it("guarda todas as colunas da conexão (CA5)", async () => {
    const consent = "2027-01-01T00:00:00.000Z";
    await syncConnection(
      input(
        makeClient({
          getItem: async () => itemResource({ consentExpiresAt: consent }),
          listInvestments: async () => ({
            results: [investmentResource()],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    const [row] = await db
      .select()
      .from(connections)
      .where(eq(connections.itemId, "item-1"));
    expect(row).toMatchObject({
      userId: USER,
      itemId: "item-1",
      environment: "sandbox",
      connectorId: "601",
      connectorName: "Itaú",
      status: "UPDATED",
      executionStatus: "SUCCESS",
      imported: true,
    });
    expect(row?.consentExpiresAt?.toISOString()).toBe(consent);
    const [investment] = await db.select().from(investments);
    expect(investment?.isin).toBe("BRBOVACTF001");
  });

  it("reenviar o mesmo itemId é idempotente (CA8)", async () => {
    const client = makeClient({
      listInvestments: async () => ({
        results: [investmentResource()],
        total: 1,
        totalPages: 1,
      }),
    });
    const first = await syncConnection(input(client));
    const second = await syncConnection(input(client));
    expect(second.connection.id).toBe(first.connection.id);
    expect(second.investments).toBe(1);
    const rows = await db
      .select()
      .from(connections)
      .where(eq(connections.itemId, "item-1"));
    expect(rows).toHaveLength(1);
  });

  it("preserva a precisão fracionária da quantidade (CA12)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [investmentResource({ quantity: 0.12345678 })],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    const [row] = await db.select().from(investments);
    expect(row?.quantity).toBe("0.12345678");
  });

  it("moeda não-BRL fica sem valores e mantém o código (CA11)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [investmentResource({ currencyCode: "USD" })],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    const [row] = await db.select().from(investments);
    expect(row).toMatchObject({
      currencyCode: "USD",
      balanceCents: null,
      amountOriginalCents: null,
    });
  });

  it("busca todas as páginas de investimentos (CA13)", async () => {
    const pages: number[] = [];
    const client = makeClient({
      listInvestments: async (_itemId: string, page: number) => {
        pages.push(page);
        return {
          results: [investmentResource({ id: `inv-${page}` })],
          total: 3,
          totalPages: 3,
        };
      },
    });
    const result = await syncConnection(input(client));
    expect(pages).toEqual([1, 2, 3]);
    expect(result.investments).toBe(3);
  });

  it("falha no meio da transação desfaz tudo e mantém o conjunto anterior (CA7)", async () => {
    const client = makeClient({
      listInvestments: async () => ({
        results: [investmentResource()],
        total: 1,
        totalPages: 1,
      }),
    });
    await syncConnection(input(client));

    const value = (sourceInvestmentId: string): InvestmentValues => ({
      sourceInvestmentId,
      code: "BOVA11",
      isin: null,
      name: "BOVA11",
      type: "ETF",
      subtype: null,
      quantity: 1,
      balanceCents: 100,
      amountOriginalCents: 100,
      currencyCode: "BRL",
      observedAt: new Date(),
    });
    await expect(
      saveAcquisition(db, {
        userId: USER,
        itemId: "item-1",
        connection: {
          environment: "sandbox",
          connectorId: "601",
          connectorName: "Itaú",
          status: "OUTDATED",
          executionStatus: "ERROR",
          imported: true,
          lastAcquired: true,
          lastRejected: 0,
          consentExpiresAt: null,
        },
        replaceInvestments: true,
        // Duas linhas com o mesmo `sourceInvestmentId` violam o índice único.
        investments: [value("dup"), value("dup")],
      }),
    ).rejects.toThrow();

    const [connectionRow] = await db
      .select()
      .from(connections)
      .where(eq(connections.itemId, "item-1"));
    expect(connectionRow?.status).toBe("UPDATED");
    const rows = await db.select().from(investments);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sourceInvestmentId).toBe("inv-1");
  });

  it("origem ausente, nula ou de tipo inválido é rejeitada (CR01/CA18)", async () => {
    const cases: Array<Record<string, unknown>> = [
      { connector: undefined },
      { connector: { isSandbox: null } },
      { connector: { isSandbox: "true" } },
    ];
    for (const overrides of cases) {
      const client = makeClient({
        getItem: async () => itemResource(overrides),
      });
      await expect(syncConnection(input(client))).rejects.toBeInstanceOf(
        EnvironmentIncompatibleError,
      );
    }
  });

  it("conflito de ambiente no reenvio é rejeitado e preserva a conexão (CR02/CA18)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [investmentResource()],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    await expect(
      saveAcquisition(db, {
        userId: USER,
        itemId: "item-1",
        connection: {
          environment: "production",
          connectorId: "601",
          connectorName: "Itaú",
          status: "UPDATED",
          executionStatus: "SUCCESS",
          imported: true,
          lastAcquired: true,
          lastRejected: 0,
          consentExpiresAt: null,
        },
        replaceInvestments: true,
        investments: [],
      }),
    ).rejects.toBeInstanceOf(ConnectionConflictError);

    const [row] = await db
      .select()
      .from(connections)
      .where(eq(connections.itemId, "item-1"));
    expect(row?.environment).toBe("sandbox");
    expect(row?.userId).toBe(USER);
    const rows = await db.select().from(investments);
    expect(rows).toHaveLength(1);
  });

  it("conflito de propriedade no reenvio é rejeitado e preserva a conexão (CR02)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [investmentResource()],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    await expect(
      saveAcquisition(db, {
        userId: "outro-usuario",
        itemId: "item-1",
        connection: {
          environment: "sandbox",
          connectorId: "601",
          connectorName: "Itaú",
          status: "UPDATED",
          executionStatus: "SUCCESS",
          imported: true,
          lastAcquired: true,
          lastRejected: 0,
          consentExpiresAt: null,
        },
        replaceInvestments: true,
        investments: [],
      }),
    ).rejects.toBeInstanceOf(ConnectionConflictError);

    const [row] = await db
      .select()
      .from(connections)
      .where(eq(connections.itemId, "item-1"));
    expect(row?.userId).toBe(USER);
    const rows = await db.select().from(investments);
    expect(rows).toHaveLength(1);
  });

  it("persiste o resultado da última tentativa após rejeições (CR03)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [investmentResource()],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    const result = await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [
              investmentResource({ id: undefined }),
              investmentResource({ id: "inv-2" }),
            ],
            total: 2,
            totalPages: 1,
          }),
        }),
      ),
    );
    expect(result.acquired).toBe(false);
    expect(result.rejected).toBe(1);
    expect(result.imported).toBe(true); // conjunto válido preservado
    expect(result.connection.lastAcquired).toBe(false);
    expect(result.connection.lastRejected).toBe(1);

    const listed = await listConnections(db, USER);
    expect(listed[0]).toMatchObject({
      imported: true,
      lastAcquired: false,
      lastRejected: 1,
    });
  });

  it("página vazia inesperada não substitui o conjunto válido (CR04)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [investmentResource()],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    const client = makeClient({
      listInvestments: async (_itemId: string, page: number) => ({
        results: page === 1 ? [investmentResource({ id: "inv-1" })] : [],
        total: 2,
        totalPages: 2,
      }),
    });
    await expect(syncConnection(input(client))).rejects.toBeInstanceOf(
      AcquisitionFailedError,
    );
    const rows = await db.select().from(investments);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sourceInvestmentId).toBe("inv-1");
  });

  it("metadados divergentes entre páginas não substituem o conjunto (CR04)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [investmentResource()],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    const client = makeClient({
      listInvestments: async (_itemId: string, page: number) =>
        page === 1
          ? {
              results: [investmentResource({ id: "inv-1" })],
              total: 2,
              totalPages: 2,
            }
          : {
              results: [investmentResource({ id: "inv-2" })],
              total: 999,
              totalPages: 2,
            },
    });
    await expect(syncConnection(input(client))).rejects.toBeInstanceOf(
      AcquisitionFailedError,
    );
    const rows = await db.select().from(investments);
    expect(rows).toHaveLength(1);
  });

  it("identidades duplicadas entre páginas não substituem o conjunto (CR04)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [investmentResource()],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    const client = makeClient({
      listInvestments: async () => ({
        results: [investmentResource({ id: "dup" })],
        total: 2,
        totalPages: 2,
      }),
    });
    await expect(syncConnection(input(client))).rejects.toBeInstanceOf(
      AcquisitionFailedError,
    );
    const rows = await db.select().from(investments);
    expect(rows).toHaveLength(1);
  });

  it("registra o resultado malsucedido sem tocar no conjunto válido (F01)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [investmentResource()],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    let listed = await listConnections(db, USER);
    expect(listed[0]?.lastAcquired).toBe(true);

    await recordFailedAcquisition(db, {
      userId: USER,
      itemId: "item-1",
      connection: {
        environment: "sandbox",
        connectorId: "601",
        connectorName: "Itaú",
        status: "UPDATED",
        executionStatus: "SUCCESS",
        imported: false,
        lastAcquired: false,
        lastRejected: 0,
        consentExpiresAt: null,
      },
    });

    listed = await listConnections(db, USER);
    expect(listed[0]?.lastAcquired).toBe(false);
    expect(listed[0]?.imported).toBe(true); // conjunto válido preservado
    const rows = await db.select().from(investments);
    expect(rows).toHaveLength(1);
  });

  it("falha na gravação registra a tentativa malsucedida (F01)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [investmentResource()],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    let listed = await listConnections(db, USER);
    expect(listed[0]?.lastAcquired).toBe(true);

    const spy = vi
      .spyOn(db, "transaction")
      .mockRejectedValueOnce(new Error("falha de gravação"));
    try {
      await expect(
        syncConnection(
          input(
            makeClient({
              listInvestments: async () => ({
                results: [investmentResource({ id: "inv-2" })],
                total: 1,
                totalPages: 1,
              }),
            }),
          ),
        ),
      ).rejects.toThrow("falha de gravação");

      // O registro malsucedido foi gravado no banco real, sem apagar o conjunto.
      listed = await listConnections(db, USER);
      expect(listed[0]?.lastAcquired).toBe(false);
      expect(listed[0]?.imported).toBe(true);
      const rows = await db.select().from(investments);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.sourceInvestmentId).toBe("inv-1");
    } finally {
      spy.mockRestore();
    }
  });

  it("moeda ausente ou inválida rejeita e preserva o último conjunto (F02)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [investmentResource()],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    // Nova aquisição: um investimento sem moeda (rejeitado) + um válido.
    const result = await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [
              investmentResource({ id: "inv-2", currencyCode: undefined }),
              investmentResource({ id: "inv-3" }),
            ],
            total: 2,
            totalPages: 1,
          }),
        }),
      ),
    );
    expect(result.acquired).toBe(false);
    expect(result.rejected).toBe(1);
    expect(result.imported).toBe(true); // conjunto válido preservado
    expect(result.connection.lastAcquired).toBe(false);
    expect(result.connection.lastRejected).toBe(1);
    const rows = await db.select().from(investments);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sourceInvestmentId).toBe("inv-1");
  });
});
