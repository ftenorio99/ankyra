import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { groupByClass, type Position } from "@ankyra/core";
import { getDb } from "../../db/client";
import {
  accounts,
  cashFlowTotals,
  connections,
  investments,
  loans,
  positions,
} from "../../db/schema";
import {
  AcquisitionFailedError,
  EnvironmentIncompatibleError,
  ItemNotAuthorizedError,
  ItemNotFoundError,
  syncConnection,
  validateItemForToken,
  type SyncInput,
} from "./connection";
import {
  PluggyApiError,
  type PluggyClient,
  type PluggyResource,
} from "./client";
import { loadFinances } from "../finances/service";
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
    listTransactions: async () => ({ results: [], after: null }),
    listBills: async () => ({ results: [], total: 0, totalPages: 1 }),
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

/**
 * Cria um segundo usuário para os casos que dependem de "mais de um usuário".
 * O índice `single_user` garante um único usuário no produto, então o teste o
 * remove temporariamente e o recria no fim.
 */
async function withSecondUser(run: () => Promise<void>): Promise<void> {
  await db.execute(sql`DROP INDEX IF EXISTS "single_user"`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES ('outro-usuario', 'Outro', 'outro@example.test')`,
  );
  try {
    await run();
  } finally {
    await db.execute(sql`DELETE FROM "user" WHERE id = 'outro-usuario'`);
    await db.execute(
      sql`CREATE UNIQUE INDEX IF NOT EXISTS "single_user" ON "user" ((true))`,
    );
  }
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

describe("validateItemForToken", () => {
  it("aceita item com dono igual ao usuário (CA1)", async () => {
    await expect(
      validateItemForToken(makeClient(), CONFIG, USER, "item-1", db),
    ).resolves.toBeUndefined();
  });

  it("recusa item de outro usuário (CA2)", async () => {
    const client = makeClient({
      getItem: async () => itemResource({ clientUserId: "outro" }),
    });
    await expect(
      validateItemForToken(client, CONFIG, USER, "item-1", db),
    ).rejects.toBeInstanceOf(ItemNotAuthorizedError);
  });

  it("aceita item sem dono com um único usuário (CA5)", async () => {
    const client = makeClient({
      getItem: async () => itemResource({ clientUserId: null }),
    });
    await expect(
      validateItemForToken(client, CONFIG, USER, "item-1", db),
    ).resolves.toBeUndefined();
  });

  it("recusa item sem dono com mais de um usuário (CA5)", async () => {
    await withSecondUser(async () => {
      const client = makeClient({
        getItem: async () => itemResource({ clientUserId: null }),
      });
      await expect(
        validateItemForToken(client, CONFIG, USER, "item-1", db),
      ).rejects.toBeInstanceOf(ItemNotAuthorizedError);
    });
  });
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

  it("aceita item sem dono quando o app tem um único usuário (CA3)", async () => {
    const client = makeClient({
      getItem: async () => itemResource({ clientUserId: null }),
    });
    const result = await syncConnection(input(client));
    expect(result.imported).toBe(true);
    const rows = await listConnections(db, USER);
    expect(rows).toHaveLength(1);
  });

  it("recusa item sem dono quando o app tem mais de um usuário (CA4)", async () => {
    await withSecondUser(async () => {
      const client = makeClient({
        getItem: async () => itemResource({ clientUserId: null }),
      });
      await expect(syncConnection(input(client))).rejects.toBeInstanceOf(
        ItemNotAuthorizedError,
      );
    });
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
      classification: {
        status: "mapped",
        assetClass: "IBOV",
        suggestedAssetClass: null,
      },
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
          lastSyncedAt: new Date("2026-12-09T10:00:00Z"),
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
          lastSyncedAt: new Date("2026-12-09T10:00:00Z"),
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
          lastSyncedAt: new Date("2026-12-09T10:00:00Z"),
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

  it("mapeia automaticamente e isola suggested/pending de positions e de atual (CA4/CA5)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [
              investmentResource({
                id: "inv-mapped",
                code: "BOVA11",
                name: "BOVA11",
                type: "ETF",
                balance: 1500,
              }),
              investmentResource({
                id: "inv-suggested",
                code: null,
                name: "CDB Banco Inter 100% CDI",
                type: "FIXED_INCOME",
                subtype: "CDB",
                balance: 2000,
              }),
              investmentResource({
                id: "inv-pending",
                code: "COE-1",
                name: "COE Autocall",
                type: "COE",
                subtype: null,
                balance: 3000,
              }),
            ],
            total: 3,
            totalPages: 1,
          }),
        }),
      ),
    );

    const invRows = await db.select().from(investments);
    expect(invRows).toHaveLength(3);
    const bySource = new Map(invRows.map((r) => [r.sourceInvestmentId, r]));
    expect(bySource.get("inv-mapped")?.mappingStatus).toBe("mapped");
    expect(bySource.get("inv-mapped")?.assetClass).toBe("IBOV");
    expect(bySource.get("inv-mapped")?.positionId).toBeTruthy();

    expect(bySource.get("inv-suggested")?.mappingStatus).toBe("suggested");
    expect(bySource.get("inv-suggested")?.suggestedAssetClass).toBe("CDI");
    expect(bySource.get("inv-suggested")?.assetClass).toBeNull();
    expect(bySource.get("inv-suggested")?.positionId).toBeNull();

    expect(bySource.get("inv-pending")?.mappingStatus).toBe("pending");
    expect(bySource.get("inv-pending")?.assetClass).toBeNull();
    expect(bySource.get("inv-pending")?.positionId).toBeNull();

    const posRows = await db
      .select()
      .from(positions)
      .where(eq(positions.userId, USER));
    expect(posRows).toHaveLength(1);
    expect(posRows[0]?.origin).toBe("open_finance");
    expect(posRows[0]?.mapping).toBe("automatic");
    expect(posRows[0]?.assetClass).toBe("IBOV");
    expect(posRows[0]?.valueCents).toBe(150000);

    const grouped = groupByClass(
      posRows.map((row): Position => ({
        code: row.code,
        assetClass: row.assetClass as Position["assetClass"],
        mapping: row.mapping as Position["mapping"],
        valueCents: row.valueCents,
        updatedAt: "2026-12-09",
      })),
    );
    expect(grouped.byClass.IBOV).toBe(150000);
    expect(grouped.byClass.CDI).toBe(0);
  });

  it("preserva classificações manuais (mapped e outside_strategy) em nova aquisição completa (CA6)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [
              investmentResource({
                id: "inv-manual-mapped",
                code: "XPTO11",
                name: "Fundo XPTO",
                type: "MUTUAL_FUND",
                balance: 1000,
              }),
              investmentResource({
                id: "inv-outside",
                code: "BOVA11",
                name: "BOVA11",
                type: "ETF",
                balance: 500,
              }),
            ],
            total: 2,
            totalPages: 1,
          }),
        }),
      ),
    );

    // Simula revisão humana (7.3): inv-manual-mapped -> CDI (manual); inv-outside -> outside_strategy.
    await db
      .update(investments)
      .set({
        mappingStatus: "mapped",
        mappingSource: "manual",
        assetClass: "CDI",
        suggestedAssetClass: null,
      })
      .where(eq(investments.sourceInvestmentId, "inv-manual-mapped"));
    await db
      .update(investments)
      .set({
        mappingStatus: "outside_strategy",
        mappingSource: "manual",
        assetClass: null,
        suggestedAssetClass: null,
      })
      .where(eq(investments.sourceInvestmentId, "inv-outside"));

    // Nova coleta completa com saldos atualizados.
    await syncConnection(
      input(
        makeClient({
          getItem: async () =>
            itemResource({ lastUpdatedAt: "2026-12-09T12:00:00.000Z" }),
          listInvestments: async () => ({
            results: [
              investmentResource({
                id: "inv-manual-mapped",
                code: "XPTO11",
                name: "Fundo XPTO",
                type: "MUTUAL_FUND",
                balance: 1250,
              }),
              investmentResource({
                id: "inv-outside",
                code: "BOVA11",
                name: "BOVA11",
                type: "ETF",
                balance: 700,
              }),
            ],
            total: 2,
            totalPages: 1,
          }),
        }),
      ),
    );

    const invRows = await db.select().from(investments);
    const bySource = new Map(invRows.map((r) => [r.sourceInvestmentId, r]));
    expect(bySource.get("inv-manual-mapped")?.mappingStatus).toBe("mapped");
    expect(bySource.get("inv-manual-mapped")?.mappingSource).toBe("manual");
    expect(bySource.get("inv-manual-mapped")?.assetClass).toBe("CDI");
    expect(bySource.get("inv-manual-mapped")?.balanceCents).toBe(125000);

    expect(bySource.get("inv-outside")?.mappingStatus).toBe("outside_strategy");
    expect(bySource.get("inv-outside")?.mappingSource).toBe("manual");
    expect(bySource.get("inv-outside")?.assetClass).toBeNull();

    const posRows = await db
      .select()
      .from(positions)
      .where(eq(positions.userId, USER));
    const grouped = groupByClass(
      posRows.map((row): Position => ({
        code: row.code,
        assetClass: row.assetClass as Position["assetClass"],
        mapping: row.mapping as Position["mapping"],
        valueCents: row.valueCents,
        updatedAt: "2026-12-09",
      })),
    );
    expect(grouped.byClass.CDI).toBe(125000);
    expect(grouped.byClass.IBOV).toBe(0);
    expect(grouped.outsideStrategy).toHaveLength(1);
    expect(grouped.outsideStrategy[0]?.valueCents).toBe(70000);
  });

  it("não cria position para investimento em moeda estrangeira (CA7)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [
              investmentResource({
                id: "inv-usd",
                code: "WRLD11",
                name: "WRLD11",
                currencyCode: "USD",
                balance: 500,
                amountOriginal: 500,
              }),
            ],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );

    const invRows = await db.select().from(investments);
    expect(invRows).toHaveLength(1);
    expect(invRows[0]?.balanceCents).toBeNull();
    expect(invRows[0]?.positionId).toBeNull();

    const posRows = await db
      .select()
      .from(positions)
      .where(eq(positions.userId, USER));
    expect(posRows).toHaveLength(0);
  });

  it("remove investimento ausente e sua position sem afetar posições manual/csv (CA8)", async () => {
    await db.insert(positions).values([
      {
        userId: USER,
        code: "LCI MANUAL",
        assetClass: "CDI",
        mapping: "manual",
        valueCents: 100000,
        origin: "manual",
      },
      {
        userId: USER,
        code: "IRFM11",
        assetClass: "IRFM",
        mapping: "automatic",
        valueCents: 50000,
        origin: "csv",
      },
    ]);

    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [
              investmentResource({
                id: "inv-1",
                code: "BOVA11",
                balance: 1000,
              }),
              investmentResource({
                id: "inv-2",
                code: "WRLD11",
                balance: 2000,
              }),
            ],
            total: 2,
            totalPages: 1,
          }),
        }),
      ),
    );

    // Nova coleta completa sem inv-1.
    await syncConnection(
      input(
        makeClient({
          getItem: async () =>
            itemResource({ lastUpdatedAt: "2026-12-09T12:00:00.000Z" }),
          listInvestments: async () => ({
            results: [
              investmentResource({
                id: "inv-2",
                code: "WRLD11",
                balance: 2100,
              }),
            ],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );

    const posRows = await db
      .select()
      .from(positions)
      .where(eq(positions.userId, USER));
    expect(posRows).toHaveLength(3);
    expect(posRows.some((p) => p.origin === "manual")).toBe(true);
    expect(posRows.some((p) => p.origin === "csv")).toBe(true);
    const ofPos = posRows.filter((p) => p.origin === "open_finance");
    expect(ofPos).toHaveLength(1);
    expect(ofPos[0]?.code).toBe("WRLD11");
    expect(ofPos[0]?.valueCents).toBe(210000);
  });

  it("aquisição incompleta preserva investments, classificações manuais e positions (CA9)", async () => {
    await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [
              investmentResource({
                id: "inv-1",
                code: "BOVA11",
                balance: 1000,
              }),
            ],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    await db
      .update(investments)
      .set({
        mappingStatus: "mapped",
        mappingSource: "manual",
        assetClass: "CDI",
      })
      .where(
        and(
          eq(investments.userId, USER),
          eq(investments.sourceInvestmentId, "inv-1"),
        ),
      );

    // Tentativa parcial / rejeitada (acquired = false).
    const res = await syncConnection(
      input(
        makeClient({
          listInvestments: async () => ({
            results: [
              investmentResource({ id: "inv-bad", currencyCode: undefined }),
            ],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    expect(res.acquired).toBe(false);

    const invRows = await db.select().from(investments);
    expect(invRows).toHaveLength(1);
    expect(invRows[0]?.sourceInvestmentId).toBe("inv-1");
    expect(invRows[0]?.mappingSource).toBe("manual");
    expect(invRows[0]?.assetClass).toBe("CDI");

    const posRows = await db
      .select()
      .from(positions)
      .where(eq(positions.userId, USER));
    expect(posRows).toHaveLength(1);
    expect(posRows[0]?.valueCents).toBe(100000);
  });

  it("SPEC-86 CA1–CA4: importa quantidade inteira apenas para ETF, não arredonda frações, não fabrica preço médio e preserva dados manuais", async () => {
    // CA2: ETF fracionário (10.5) não arredonda: quantity = null sem rejeitar a posição.
    await syncConnection(
      input(
        makeClient({
          getItem: async () =>
            itemResource({ lastUpdatedAt: "2026-12-07T10:00:00.000Z" }),
          listInvestments: async () => ({
            results: [
              investmentResource({
                id: "inv-etf-int",
                code: "BOVA11",
                name: "BOVA11",
                type: "ETF",
                quantity: 10.5,
                balance: 1500,
                amountOriginal: 1200,
              }),
            ],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    const [posFrac] = await db
      .select()
      .from(positions)
      .where(eq(positions.userId, USER));
    expect(posFrac?.quantity).toBeNull();
    expect(posFrac?.quantitySource).toBeNull();
    expect(posFrac?.valueCents).toBe(150_000);

    // CA1 + CA3: ETF inteiro (12) importa quantity=12 (institution) e averagePriceCents=null (sem amountOriginal / quantity);
    // LCI (exempt) não importa quantidade da instituição.
    await syncConnection(
      input(
        makeClient({
          getItem: async () =>
            itemResource({ lastUpdatedAt: "2026-12-08T10:00:00.000Z" }),
          listInvestments: async () => ({
            results: [
              investmentResource({
                id: "inv-etf-int",
                code: "BOVA11",
                name: "BOVA11",
                type: "ETF",
                quantity: 12,
                balance: 1500,
                amountOriginal: 1200,
              }),
              investmentResource({
                id: "inv-lci",
                code: "LCI Banco X",
                name: "LCI Banco X",
                type: "FIXED_INCOME",
                subtype: "LCI",
                quantity: 5,
                balance: 3000,
                amountOriginal: 3000,
              }),
            ],
            total: 2,
            totalPages: 1,
          }),
        }),
      ),
    );

    const pos1 = await db
      .select()
      .from(positions)
      .where(eq(positions.userId, USER));
    const byCode1 = new Map(pos1.map((p) => [p.code, p]));

    expect(byCode1.get("BOVA11")?.quantity).toBe("12");
    expect(byCode1.get("BOVA11")?.quantitySource).toBe("institution");
    expect(byCode1.get("BOVA11")?.averagePriceCents).toBeNull();
    expect(byCode1.get("BOVA11")?.averagePriceSource).toBeNull();
    expect(byCode1.get("LCI Banco X")?.quantity).toBeNull();
    expect(byCode1.get("LCI Banco X")?.quantitySource).toBeNull();

    // CA4: usuário complementa manualmente o preço médio de BOVA11.
    await db
      .update(positions)
      .set({
        averagePriceCents: 11_000,
        averagePriceSource: "manual",
      })
      .where(eq(positions.id, byCode1.get("BOVA11")!.id));

    // Nova sincronização válida: BOVA11 atualiza quantity da instituição (12 -> 15) preservando averagePriceCents manual (11_000).
    await syncConnection(
      input(
        makeClient({
          getItem: async () =>
            itemResource({ lastUpdatedAt: "2026-12-09T10:00:00.000Z" }),
          listInvestments: async () => ({
            results: [
              investmentResource({
                id: "inv-etf-int",
                code: "BOVA11",
                name: "BOVA11",
                type: "ETF",
                quantity: 15,
                balance: 1950,
                amountOriginal: 1500,
              }),
              investmentResource({
                id: "inv-lci",
                code: "LCI Banco X",
                name: "LCI Banco X",
                type: "FIXED_INCOME",
                subtype: "LCI",
                quantity: 5,
                balance: 3100,
                amountOriginal: 3000,
              }),
            ],
            total: 2,
            totalPages: 1,
          }),
        }),
      ),
    );

    const pos2 = await db
      .select()
      .from(positions)
      .where(eq(positions.userId, USER));
    const byCode2 = new Map(pos2.map((p) => [p.code, p]));
    expect(byCode2.get("BOVA11")?.quantity).toBe("15");
    expect(byCode2.get("BOVA11")?.quantitySource).toBe("institution");
    expect(byCode2.get("BOVA11")?.averagePriceCents).toBe(11_000);
    expect(byCode2.get("BOVA11")?.averagePriceSource).toBe("manual");
    expect(byCode2.get("BOVA11")?.valueCents).toBe(195_000);

    // CA4: se usuário também informou quantity manual, nova sincronização não sobrescreve quantity.
    await db
      .update(positions)
      .set({ quantity: "20", quantitySource: "manual" })
      .where(eq(positions.id, byCode2.get("BOVA11")!.id));
    await syncConnection(
      input(
        makeClient({
          getItem: async () =>
            itemResource({ lastUpdatedAt: "2026-12-10T10:00:00.000Z" }),
          listInvestments: async () => ({
            results: [
              investmentResource({
                id: "inv-etf-int",
                code: "BOVA11",
                name: "BOVA11",
                type: "ETF",
                quantity: 99,
                balance: 2100,
                amountOriginal: 1500,
              }),
            ],
            total: 1,
            totalPages: 1,
          }),
        }),
      ),
    );
    const [afterManualQty] = await db
      .select()
      .from(positions)
      .where(eq(positions.id, byCode2.get("BOVA11")!.id));
    expect(afterManualQty?.quantity).toBe("20");
    expect(afterManualQty?.quantitySource).toBe("manual");
    expect(afterManualQty?.valueCents).toBe(210_000);
  });
});

describe("syncConnection: contas (SPEC-113)", () => {
  const T1 = "2026-12-10T10:00:00.000Z";
  const T2 = "2026-12-11T10:00:00.000Z";

  function checking(overrides: Record<string, unknown> = {}): PluggyResource {
    return {
      id: "acc-checking",
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: "Conta Corrente",
      number: "0001/12345-6",
      balance: 1500,
      currencyCode: "BRL",
      bankData: { transferNumber: "0001/12345-6", closingBalance: 1600 },
      owner: "Fulano de Tal",
      taxNumber: "000.000.000-00",
      ...overrides,
    };
  }

  function card(overrides: Record<string, unknown> = {}): PluggyResource {
    return {
      id: "acc-card",
      type: "CREDIT",
      subtype: "CREDIT_CARD",
      name: "Mastercard Black",
      number: "1234",
      balance: 320.55,
      currencyCode: "BRL",
      creditData: {
        creditLimit: 10000,
        availableCreditLimit: 9679.45,
        balanceDueDate: "2026-12-20",
      },
      ...overrides,
    };
  }

  /** Fatura fechada da Pluggy (`GET /bills`), em reais. */
  function billResource(overrides: Record<string, unknown> = {}) {
    return {
      id: "bill-1",
      dueDate: "2026-12-20T00:00:00.000Z",
      billClosingDate: "2026-12-10T00:00:00.000Z",
      totalAmount: 250.4,
      totalAmountCurrencyCode: "BRL",
      minimumPaymentAmount: 50,
      payments: [],
      ...overrides,
    };
  }

  function okBills(results: ReturnType<typeof billResource>[]) {
    return vi.fn(async () => ({
      results,
      total: results.length,
      totalPages: 1,
    }));
  }

  function accountsClient(
    item: Record<string, unknown>,
    listAccounts: PluggyClient["listAccounts"],
    listBills: PluggyClient["listBills"] = okBills([billResource()]),
  ): PluggyClient {
    return makeClient({
      getItem: async () => itemResource({ lastUpdatedAt: T1, ...item }),
      listInvestments: async () => ({
        results: [investmentResource()],
        total: 1,
        totalPages: 1,
      }),
      listAccounts,
      listBills,
    });
  }

  function okAccounts(results: PluggyResource[]) {
    return vi.fn(async () => ({
      results,
      total: results.length,
      totalPages: 1,
    }));
  }

  async function connectionState() {
    const [row] = await db
      .select({
        status: connections.accountsStatus,
        syncedAt: connections.accountsSyncedAt,
      })
      .from(connections);
    return row;
  }

  async function storedAccounts() {
    return db.select().from(accounts).orderBy(accounts.sourceAccountId);
  }

  async function seedValidSet() {
    await syncConnection(
      input(accountsClient({}, okAccounts([checking(), card()]))),
    );
    expect(await storedAccounts()).toHaveLength(2);
  }

  it("CA6: grava contas de depósito e cartão com a data da origem, nunca now()", async () => {
    const statusDetailDate = "2026-12-10T09:00:00.000Z";
    const result = await syncConnection({
      ...input(
        accountsClient(
          {
            products: ["INVESTMENTS", "ACCOUNTS", "CREDIT_CARDS"],
            statusDetail: { accounts: { lastUpdatedAt: statusDetailDate } },
          },
          okAccounts([checking(), card()]),
        ),
      ),
      now: () => new Date("2030-01-01T00:00:00Z"),
    });
    // SPEC-115: contas de depósito e cartões com estado próprio.
    expect(result.accounts).toEqual({ status: "ok", count: 1 });
    expect(result.creditCards).toEqual({ status: "ok", count: 1 });
    expect(result.investments).toBe(1);
    expect(result.connection.accountsStatus).toBe("ok");
    expect(result.connection.accountsSyncedAt?.toISOString()).toBe(
      statusDetailDate,
    );

    const state = await connectionState();
    expect(state?.status).toBe("ok");
    expect(state?.syncedAt?.toISOString()).toBe(statusDetailDate);

    const [cardRow, checkingRow] = await storedAccounts();
    expect(checkingRow).toMatchObject({
      kind: "deposit",
      subtype: "CHECKING_ACCOUNT",
      name: "Conta Corrente",
      availableBalanceCents: 150_000,
      balanceCents: 160_000,
      creditLimitCents: null,
      balanceDueDate: null,
      currencyCode: "BRL",
    });
    expect(checkingRow?.observedAt.toISOString()).toBe(statusDetailDate);
    expect(cardRow).toMatchObject({
      kind: "credit_card",
      balanceCents: 32_055,
      availableBalanceCents: null,
      creditLimitCents: 1_000_000,
      balanceDueDate: "2026-12-20",
      // SPEC-115: a fatura vem de `GET /bills`, não do `balance`.
      billTotalCents: 25_040,
      billPaidCents: 0,
      billDueDate: "2026-12-20",
      billClosingDate: "2026-12-10",
    });
    // Nada de número, titular ou CPF gravado.
    const serialized = JSON.stringify(await storedAccounts());
    expect(serialized).not.toContain("12345");
    expect(serialized).not.toContain("Fulano");
    expect(serialized).not.toContain("000.000.000-00");
  });

  it("CA6: sem statusDetail.accounts, usa item.lastUpdatedAt", async () => {
    await syncConnection(input(accountsClient({}, okAccounts([checking()]))));
    const state = await connectionState();
    expect(state?.syncedAt?.toISOString()).toBe(T1);
  });

  it("CA6: conta que sumiu na origem é apagada na troca do conjunto", async () => {
    await seedValidSet();
    await syncConnection(
      input(accountsClient({ lastUpdatedAt: T2 }, okAccounts([checking()]))),
    );
    const rows = await storedAccounts();
    expect(rows.map((r) => r.sourceAccountId)).toEqual(["acc-checking"]);
  });

  it.each([
    [
      "/accounts respondendo 500",
      {},
      vi.fn(async () => {
        throw new PluggyApiError("list accounts", 500);
      }),
    ],
    [
      "página incompleta",
      {},
      vi.fn(async () => ({ results: [checking()], total: 2, totalPages: 1 })),
    ],
    [
      "conta rejeitada (moeda ausente)",
      {},
      okAccounts([checking({ currencyCode: undefined, balance: 1 }), card()]),
    ],
    [
      "PARTIAL_SUCCESS com accounts.isUpdated = false",
      {
        executionStatus: "PARTIAL_SUCCESS",
        statusDetail: {
          investments: { isUpdated: true },
          accounts: { isUpdated: false },
        },
      },
      okAccounts([checking({ balance: 1 })]),
    ],
  ])(
    "CA7: falha parcial (%s) grava investimentos, não lança e preserva as contas",
    async (_, item, listAccounts) => {
      await seedValidSet();
      const before = await storedAccounts();

      const result = await syncConnection(
        input(
          accountsClient(
            { lastUpdatedAt: T2, ...item },
            listAccounts as PluggyClient["listAccounts"],
          ),
        ),
      );
      expect(result.accounts.status).toBe("failed");
      expect(result.acquired).toBe(true);
      expect(result.investments).toBe(1);
      expect(result.connection.lastSyncedAt?.toISOString()).toBe(T2);
      expect(result.connection.accountsStatus).toBe("failed");

      const state = await connectionState();
      expect(state?.status).toBe("failed");
      expect(state?.syncedAt?.toISOString()).toBe(T1);
      expect(await storedAccounts()).toEqual(before);
    },
  );

  it("CA7: falta da data da origem é falha, sem fabricar now()", async () => {
    const result = await syncConnection(
      input(
        makeClient({
          getItem: async () => itemResource(),
          listAccounts: okAccounts([checking()]),
        }),
      ),
    );
    expect(result.accounts.status).toBe("failed");
    expect(result.acquired).toBe(true);
    expect(await storedAccounts()).toHaveLength(0);
  });

  it("CA8: item.products sem ACCOUNTS dá not_authorized sem chamar /accounts", async () => {
    await seedValidSet();
    const listAccounts = okAccounts([checking()]);
    const result = await syncConnection(
      input(
        accountsClient(
          { lastUpdatedAt: T2, products: ["INVESTMENTS"] },
          listAccounts,
        ),
      ),
    );
    expect(listAccounts).not.toHaveBeenCalled();
    expect(result.accounts).toEqual({ status: "not_authorized" });
    expect(result.acquired).toBe(true);
    expect(result.connection.accountsStatus).toBe("not_authorized");
    const state = await connectionState();
    expect(state?.status).toBe("not_authorized");
    expect(state?.syncedAt?.toISOString()).toBe(T1);
    expect(await storedAccounts()).toHaveLength(2);
  });

  it("CA8: 403 em /accounts dá not_authorized sem afetar os investimentos", async () => {
    const result = await syncConnection(
      input(
        accountsClient({}, async () => {
          throw new PluggyApiError("list accounts", 403);
        }),
      ),
    );
    expect(result.accounts).toEqual({ status: "not_authorized" });
    expect(result.acquired).toBe(true);
    expect(result.investments).toBe(1);
    expect((await connectionState())?.status).toBe("not_authorized");
  });

  it("CA8: item sem o campo products tenta a coleta", async () => {
    const listAccounts = okAccounts([checking()]);
    const result = await syncConnection(
      input(accountsClient({}, listAccounts)),
    );
    expect(listAccounts).toHaveBeenCalled();
    expect(result.accounts.status).toBe("ok");
  });

  it.each([
    [{ status: "UPDATING" }],
    [{ status: "WAITING_USER_INPUT" }],
    [{ status: "WAITING_USER_ACTION" }],
    [{ status: "UPDATED", executionStatus: "USER_AUTHORIZATION_PENDING" }],
    [{ status: "LOGIN_ERROR" }],
    [{ status: "OUTDATED" }],
  ])(
    "CA10: item %o não chama /accounts nem muda o estado das contas",
    async (item) => {
      await seedValidSet();
      const before = await storedAccounts();
      const listAccounts = okAccounts([checking({ balance: 1 })]);
      const result = await syncConnection(
        input(accountsClient({ lastUpdatedAt: T2, ...item }, listAccounts)),
      );
      expect(listAccounts).not.toHaveBeenCalled();
      expect(result.accounts).toEqual({ status: "skipped" });
      const state = await connectionState();
      expect(state?.status).toBe("ok");
      expect(state?.syncedAt?.toISOString()).toBe(T1);
      expect(await storedAccounts()).toEqual(before);
    },
  );

  it("CA10: item de outro usuário lança antes das contas", async () => {
    const listAccounts = okAccounts([checking()]);
    await expect(
      syncConnection(
        input(accountsClient({ clientUserId: "outro" }, listAccounts)),
      ),
    ).rejects.toBeInstanceOf(ItemNotAuthorizedError);
    expect(listAccounts).not.toHaveBeenCalled();
  });

  // --- SPEC-115: cartões com estado próprio, da mesma busca ------------------

  const T0 = "2026-12-09T10:00:00.000Z";

  async function cardState() {
    const [row] = await db
      .select({
        status: connections.creditCardsStatus,
        syncedAt: connections.creditCardsSyncedAt,
      })
      .from(connections);
    return row;
  }

  async function rowsOf(kind: "deposit" | "credit_card") {
    return (await storedAccounts()).filter((row) => row.kind === kind);
  }

  it("SPEC-115 CA5: CREDIT_CARDS sem ACCOUNTS grava só os cartões e preserva as contas de depósito", async () => {
    await seedValidSet();
    const depositsBefore = await rowsOf("deposit");
    const listAccounts = okAccounts([
      checking({ balance: 1 }),
      card({ balance: 50 }),
    ]);
    const result = await syncConnection(
      input(
        accountsClient(
          { lastUpdatedAt: T2, products: ["INVESTMENTS", "CREDIT_CARDS"] },
          listAccounts,
        ),
      ),
    );
    expect(listAccounts).toHaveBeenCalled();
    expect(result.accounts).toEqual({ status: "not_authorized" });
    expect(result.creditCards).toEqual({ status: "ok", count: 1 });
    expect(result.acquired).toBe(true);
    expect(result.connection.accountsStatus).toBe("not_authorized");
    expect(result.connection.creditCardsStatus).toBe("ok");
    expect(result.connection.creditCardsSyncedAt?.toISOString()).toBe(T2);
    expect((await connectionState())?.syncedAt?.toISOString()).toBe(T1);
    expect(await rowsOf("deposit")).toEqual(depositsBefore);
    const [cardRow] = await rowsOf("credit_card");
    expect(cardRow?.balanceCents).toBe(5_000);
    expect(cardRow?.observedAt.toISOString()).toBe(T2);
  });

  it("SPEC-115 CA6: ACCOUNTS sem CREDIT_CARDS troca as contas e preserva os cartões, mesmo sem cartão na resposta", async () => {
    await seedValidSet();
    const cardsBefore = await rowsOf("credit_card");
    const result = await syncConnection(
      input(
        accountsClient(
          { lastUpdatedAt: T2, products: ["INVESTMENTS", "ACCOUNTS"] },
          okAccounts([checking({ balance: 2000 })]),
        ),
      ),
    );
    expect(result.accounts).toEqual({ status: "ok", count: 1 });
    expect(result.creditCards).toEqual({ status: "not_authorized" });
    expect(result.connection.creditCardsStatus).toBe("not_authorized");
    const [depositRow] = await rowsOf("deposit");
    expect(depositRow?.availableBalanceCents).toBe(200_000);
    expect(await rowsOf("credit_card")).toEqual(cardsBefore);
    expect(await cardState()).toEqual({
      status: "not_authorized",
      syncedAt: new Date(T1),
    });
  });

  it("SPEC-115 CA6: cartões na resposta de um produto não autorizado são ignorados, mesmo rejeitáveis", async () => {
    await seedValidSet();
    const cardsBefore = await rowsOf("credit_card");
    const result = await syncConnection(
      input(
        accountsClient(
          { lastUpdatedAt: T2, products: ["INVESTMENTS", "ACCOUNTS"] },
          okAccounts([
            checking({ balance: 2000 }),
            card({ id: "acc-card-2", currencyCode: undefined }),
          ]),
        ),
      ),
    );
    expect(result.accounts).toEqual({ status: "ok", count: 1 });
    expect(result.creditCards).toEqual({ status: "not_authorized" });
    expect(await rowsOf("credit_card")).toEqual(cardsBefore);
  });

  it("SPEC-115 CA7: PARTIAL_SUCCESS com creditCards.isUpdated = false falha os cartões e troca as contas", async () => {
    await seedValidSet();
    const cardsBefore = await rowsOf("credit_card");
    const result = await syncConnection(
      input(
        accountsClient(
          {
            lastUpdatedAt: T2,
            executionStatus: "PARTIAL_SUCCESS",
            statusDetail: {
              investments: { isUpdated: true },
              accounts: { isUpdated: true },
              creditCards: { isUpdated: false },
            },
          },
          okAccounts([checking({ balance: 3000 }), card({ balance: 1 })]),
        ),
      ),
    );
    expect(result.accounts).toEqual({ status: "ok", count: 1 });
    expect(result.creditCards).toEqual({ status: "failed" });
    expect(result.acquired).toBe(true);
    expect(result.investments).toBe(1);
    expect((await rowsOf("deposit"))[0]?.availableBalanceCents).toBe(300_000);
    expect(await rowsOf("credit_card")).toEqual(cardsBefore);
    expect(await cardState()).toEqual({
      status: "failed",
      syncedAt: new Date(T1),
    });
  });

  it("SPEC-115 CA7: /accounts com 500 dá failed para contas e cartões, sem lançar", async () => {
    await seedValidSet();
    const before = await storedAccounts();
    const result = await syncConnection(
      input(
        accountsClient({ lastUpdatedAt: T2 }, async () => {
          throw new PluggyApiError("list accounts", 500);
        }),
      ),
    );
    expect(result.accounts).toEqual({ status: "failed" });
    expect(result.creditCards).toEqual({ status: "failed" });
    expect(result.acquired).toBe(true);
    expect(result.investments).toBe(1);
    expect(await storedAccounts()).toEqual(before);
    expect((await cardState())?.status).toBe("failed");
  });

  it("SPEC-115 CA7: 403 em /accounts dá not_authorized para os dois", async () => {
    const result = await syncConnection(
      input(
        accountsClient({}, async () => {
          throw new PluggyApiError("list accounts", 403);
        }),
      ),
    );
    expect(result.accounts).toEqual({ status: "not_authorized" });
    expect(result.creditCards).toEqual({ status: "not_authorized" });
    expect((await cardState())?.status).toBe("not_authorized");
  });

  it("SPEC-115 CA9: 429 em /accounts marca rateLimited nos dois", async () => {
    const result = await syncConnection(
      input(
        accountsClient({}, async () => {
          throw new PluggyApiError("list accounts", 429);
        }),
      ),
    );
    expect(result.accounts).toEqual({ status: "failed", rateLimited: true });
    expect(result.creditCards).toEqual({
      status: "failed",
      rateLimited: true,
    });
  });

  it("SPEC-115 CA8: cartões com data anterior são stale e não mudam, enquanto as contas são trocadas", async () => {
    await seedValidSet();
    const cardsBefore = await rowsOf("credit_card");
    const result = await syncConnection(
      input(
        accountsClient(
          {
            lastUpdatedAt: T2,
            statusDetail: { creditCards: { lastUpdatedAt: T0 } },
          },
          okAccounts([checking({ balance: 4000 }), card({ balance: 1 })]),
        ),
      ),
    );
    expect(result.accounts).toEqual({ status: "ok", count: 1 });
    expect(result.creditCards).toEqual({ status: "stale", count: 1 });
    expect((await rowsOf("deposit"))[0]?.availableBalanceCents).toBe(400_000);
    expect(await rowsOf("credit_card")).toEqual(cardsBefore);
    expect(await cardState()).toEqual({ status: "ok", syncedAt: new Date(T1) });
  });

  it("SPEC-115 CA8: observed_at dos cartões vem de statusDetail.creditCards.lastUpdatedAt", async () => {
    const cardsDate = "2026-12-10T08:00:00.000Z";
    await syncConnection(
      input(
        accountsClient(
          {
            statusDetail: {
              accounts: { lastUpdatedAt: T0 },
              creditCards: { lastUpdatedAt: cardsDate },
            },
          },
          okAccounts([checking(), card()]),
        ),
      ),
    );
    const [cardRow] = await rowsOf("credit_card");
    const [depositRow] = await rowsOf("deposit");
    expect(cardRow?.observedAt.toISOString()).toBe(cardsDate);
    expect(depositRow?.observedAt.toISOString()).toBe(T0);
    expect((await cardState())?.syncedAt?.toISOString()).toBe(cardsDate);
    expect((await connectionState())?.syncedAt?.toISOString()).toBe(T0);
  });

  it("SPEC-115: os dois produtos sem autorização não chamam /accounts", async () => {
    const listAccounts = okAccounts([checking()]);
    const result = await syncConnection(
      input(accountsClient({ products: ["INVESTMENTS"] }, listAccounts)),
    );
    expect(listAccounts).not.toHaveBeenCalled();
    expect(result.accounts).toEqual({ status: "not_authorized" });
    expect(result.creditCards).toEqual({ status: "not_authorized" });
  });

  // --- SPEC-115: faturas dos cartões (`GET /bills`) ----------------------

  async function cardBill() {
    const [row] = await rowsOf("credit_card");
    return {
      balanceCents: row?.balanceCents,
      billTotalCents: row?.billTotalCents,
      billPaidCents: row?.billPaidCents,
      billDueDate: row?.billDueDate,
      billClosingDate: row?.billClosingDate,
    };
  }

  it("SPEC-115 RN-28: grava a fatura a vencer de /bills separada do limite usado", async () => {
    const listBills = okBills([
      billResource({
        id: "b-old",
        dueDate: "2026-11-20T00:00:00.000Z",
        billClosingDate: "2026-11-10T00:00:00.000Z",
        totalAmount: 999,
      }),
      billResource({
        id: "b-new",
        // Sandbox: meia-noite de São Paulo em UTC; a data é a mesma.
        dueDate: "2026-12-20T03:00:00.000Z",
        billClosingDate: "2026-12-10T03:00:00.000Z",
        totalAmount: 6042.4444,
        payments: [
          // Antes do fechamento: paga o ciclo anterior.
          { amount: 999, paymentDate: "2026-11-18T00:00:00.000Z" },
          { amount: 100, paymentDate: "2026-12-12T00:00:00.000Z" },
        ],
      }),
    ]);
    const result = await syncConnection({
      ...input(
        accountsClient(
          {},
          okAccounts([checking(), card({ balance: 9170.89 })]),
          listBills,
        ),
      ),
      now: () => new Date("2026-12-13T12:00:00Z"),
    });
    expect(result.creditCards).toEqual({ status: "ok", count: 1 });
    expect(listBills).toHaveBeenCalledWith("acc-card", 1);
    expect(await cardBill()).toEqual({
      balanceCents: 917_089,
      billTotalCents: 604_244,
      billPaidCents: 10_000,
      billDueDate: "2026-12-20",
      billClosingDate: "2026-12-10",
    });
  });

  it("SPEC-115 RN-28: cartão sem fatura fechada fica sem fatura; moeda estrangeira fica sem valor", async () => {
    await syncConnection(
      input(accountsClient({}, okAccounts([card()]), okBills([]))),
    );
    expect(await cardBill()).toMatchObject({
      billTotalCents: null,
      billDueDate: null,
    });
    await syncConnection(
      input(
        accountsClient(
          { lastUpdatedAt: T2 },
          okAccounts([card()]),
          okBills([billResource({ totalAmountCurrencyCode: "USD" })]),
        ),
      ),
    );
    expect(await cardBill()).toMatchObject({
      billTotalCents: null,
      billPaidCents: null,
      billDueDate: "2026-12-20",
    });
  });

  it("SPEC-115: 403 em /bills dá not_authorized aos cartões, preserva o conjunto e não afeta contas nem investimentos", async () => {
    await seedValidSet();
    const cardsBefore = await rowsOf("credit_card");
    const result = await syncConnection(
      input(
        accountsClient(
          { lastUpdatedAt: T2 },
          okAccounts([checking({ balance: 5000 }), card({ balance: 1 })]),
          async () => {
            throw new PluggyApiError("list bills", 403);
          },
        ),
      ),
    );
    expect(result.accounts).toEqual({ status: "ok", count: 1 });
    expect(result.creditCards).toEqual({ status: "not_authorized" });
    expect(result.acquired).toBe(true);
    expect(result.investments).toBe(1);
    expect((await rowsOf("deposit"))[0]?.availableBalanceCents).toBe(500_000);
    expect(await rowsOf("credit_card")).toEqual(cardsBefore);
    expect(await cardState()).toEqual({
      status: "not_authorized",
      syncedAt: new Date(T1),
    });
  });

  it("SPEC-115 CA9: 429 em /bills marca rateLimited nos cartões e para as buscas", async () => {
    const listBills = vi.fn(async () => {
      throw new PluggyApiError("list bills", 429);
    });
    const result = await syncConnection(
      input(
        accountsClient(
          {},
          okAccounts([
            checking(),
            card({ id: "card-a" }),
            card({ id: "card-b" }),
          ]),
          listBills,
        ),
      ),
    );
    expect(result.accounts).toEqual({ status: "ok", count: 1 });
    expect(result.creditCards).toEqual({
      status: "failed",
      rateLimited: true,
    });
    expect(listBills).toHaveBeenCalledTimes(1);
    expect(await rowsOf("credit_card")).toEqual([]);
  });

  it("SPEC-115: fatura recusada ou paginação incompleta em /bills falha os cartões sem trocar o conjunto", async () => {
    await seedValidSet();
    const cardsBefore = await rowsOf("credit_card");
    for (const listBills of [
      okBills([billResource({ dueDate: "data inválida" })]),
      okBills([billResource({ totalAmountCurrencyCode: "real" })]),
      vi.fn(async () => ({
        results: [billResource()],
        total: 2,
        totalPages: 1,
      })),
      vi.fn(async () => {
        throw new PluggyApiError("list bills", 500);
      }),
    ]) {
      const result = await syncConnection(
        input(
          accountsClient(
            { lastUpdatedAt: T2 },
            okAccounts([checking(), card({ balance: 7 })]),
            listBills as PluggyClient["listBills"],
          ),
        ),
      );
      expect(result.creditCards).toEqual({ status: "failed" });
      expect(result.accounts.status).toMatch(/^(ok|unchanged)$/);
      expect(await rowsOf("credit_card")).toEqual(cardsBefore);
    }
    // A mensagem de erro gravada não existe: só o estado.
    expect((await cardState())?.status).toBe("failed");
  });

  it("SPEC-115: item pendente pula contas e cartões", async () => {
    const listAccounts = okAccounts([checking()]);
    const result = await syncConnection(
      input(accountsClient({ status: "UPDATING" }, listAccounts)),
    );
    expect(listAccounts).not.toHaveBeenCalled();
    expect(result.creditCards).toEqual({ status: "skipped" });
    expect(await cardState()).toEqual({ status: null, syncedAt: null });
  });
});

describe("syncConnection: empréstimos (SPEC-116)", () => {
  const T1 = "2026-12-10T10:00:00.000Z";
  const T2 = "2026-12-11T10:00:00.000Z";

  function loan(overrides: Record<string, unknown> = {}): PluggyResource {
    return {
      id: "loan-1",
      productName: "Crédito pessoal",
      kind: "LOAN",
      currencyCode: "BRL",
      contractNumber: "CTR-123456789",
      dueDate: "2028-01-15T00:00:00.000Z",
      firstInstallmentDueDate: "2026-02-15",
      installmentPeriodicity: "MONTHLY",
      installments: { totalNumberOfInstallments: 24, paidInstallments: 10 },
      interestRates: [{ taxPeriodicity: "YEARLY", preFixedRate: 0.25 }],
      payments: {
        contractOutstandingBalance: 12000,
        releases: [
          {
            paidDate: "2026-11-15",
            paidAmount: 650.4,
            isOverParcelPayment: false,
          },
        ],
      },
      ...overrides,
    };
  }

  function checking(): PluggyResource {
    return {
      id: "acc-checking",
      type: "BANK",
      subtype: "CHECKING_ACCOUNT",
      name: "Conta Corrente",
      balance: 1500,
      currencyCode: "BRL",
    };
  }

  function page(results: PluggyResource[], total = results.length) {
    return vi.fn(async () => ({ results, total, totalPages: 1 }));
  }

  function loansClient(
    item: Record<string, unknown>,
    listLoans: PluggyClient["listLoans"],
    listAccounts: PluggyClient["listAccounts"] = page([checking()]),
  ): PluggyClient {
    return makeClient({
      getItem: async () => itemResource({ lastUpdatedAt: T1, ...item }),
      listInvestments: async () => ({
        results: [investmentResource()],
        total: 1,
        totalPages: 1,
      }),
      listAccounts,
      listLoans,
    });
  }

  async function loansState() {
    const [row] = await db
      .select({
        status: connections.loansStatus,
        syncedAt: connections.loansSyncedAt,
      })
      .from(connections);
    return row;
  }

  async function storedLoans() {
    return db.select().from(loans).orderBy(loans.sourceLoanId);
  }

  async function seedValidSet() {
    const result = await syncConnection(
      input(loansClient({}, page([loan(), loan({ id: "loan-2" })]))),
    );
    expect(result.loans).toEqual({ status: "ok", count: 2 });
    expect(await storedLoans()).toHaveLength(2);
  }

  async function expectPreserved() {
    expect((await storedLoans()).map((row) => row.sourceLoanId)).toEqual([
      "loan-1",
      "loan-2",
    ]);
    expect((await loansState())?.syncedAt?.toISOString()).toBe(T1);
  }

  it("CA7: grava os empréstimos com a data da origem, nunca now()", async () => {
    const detailDate = "2026-12-10T08:00:00.000Z";
    const result = await syncConnection({
      ...input(
        loansClient(
          {
            products: ["INVESTMENTS", "ACCOUNTS", "LOANS"],
            statusDetail: { loans: { lastUpdatedAt: detailDate } },
          },
          page(
            [
              loan(),
              loan({ id: "overdraft", kind: "UNARRANGED_ACCOUNT_OVERDRAFT" }),
            ],
            2,
          ),
        ),
      ),
      now: () => new Date("2030-01-01T00:00:00Z"),
    });
    expect(result.loans).toEqual({ status: "ok", count: 1 });
    expect(result.investments).toBe(1);
    expect(result.accounts).toEqual({ status: "ok", count: 1 });
    expect(result.connection.loansStatus).toBe("ok");
    expect(result.connection.loansSyncedAt?.toISOString()).toBe(detailDate);
    const state = await loansState();
    expect(state).toEqual({ status: "ok", syncedAt: new Date(detailDate) });
    const [row] = await storedLoans();
    expect(row).toMatchObject({
      sourceLoanId: "loan-1",
      productName: "Crédito pessoal",
      outstandingBalanceCents: 1_200_000,
      installmentCents: 65_040,
      interestRate: 0.25,
      nextDueDate: "2026-12-15",
      maturityDate: "2028-01-15",
      currencyCode: "BRL",
      userId: USER,
    });
    expect(row?.observedAt.toISOString()).toBe(detailDate);
    expect(JSON.stringify(await storedLoans())).not.toContain("CTR-123456789");
  });

  it("CA7: sem statusDetail.loans usa item.lastUpdatedAt; conjunto vazio apaga os anteriores", async () => {
    await seedValidSet();
    expect((await loansState())?.syncedAt?.toISOString()).toBe(T1);
    const result = await syncConnection(
      input(loansClient({ lastUpdatedAt: T2 }, page([]))),
    );
    expect(result.loans).toEqual({ status: "ok", count: 0 });
    expect(await storedLoans()).toEqual([]);
    expect(await loansState()).toEqual({
      status: "ok",
      syncedAt: new Date(T2),
    });
  });

  it("CA7: empréstimo que sumiu na origem é apagado", async () => {
    await seedValidSet();
    await syncConnection(
      input(loansClient({ lastUpdatedAt: T2 }, page([loan({ id: "loan-2" })]))),
    );
    expect((await storedLoans()).map((row) => row.sourceLoanId)).toEqual([
      "loan-2",
    ]);
  });

  it.each([
    [
      "500",
      async () => {
        throw new PluggyApiError("list loans", 500);
      },
    ],
    [
      "página incompleta",
      async () => ({ results: [loan()], total: 2, totalPages: 1 }),
    ],
    [
      "empréstimo rejeitado",
      async () => ({
        results: [loan(), loan({ id: "loan-x", currencyCode: undefined })],
        total: 2,
        totalPages: 1,
      }),
    ],
  ] as const)(
    "CA8: %s em /loans dá failed e preserva o conjunto, sem afetar investimentos e contas",
    async (_label, listLoans) => {
      await seedValidSet();
      const result = await syncConnection(
        input(loansClient({ lastUpdatedAt: T2 }, listLoans)),
      );
      expect(result.loans).toEqual({ status: "failed" });
      expect(result.investments).toBe(1);
      expect(result.accounts).toEqual({ status: "ok", count: 1 });
      expect((await loansState())?.status).toBe("failed");
      await expectPreserved();
    },
  );

  it("CA8: PARTIAL_SUCCESS com loans.isUpdated = false dá failed sem chamar /loans", async () => {
    await seedValidSet();
    const listLoans = page([loan()]);
    const result = await syncConnection(
      input(
        loansClient(
          {
            lastUpdatedAt: T2,
            executionStatus: "PARTIAL_SUCCESS",
            statusDetail: {
              investments: { isUpdated: true },
              accounts: { isUpdated: true },
              loans: { isUpdated: false },
            },
          },
          listLoans,
        ),
      ),
    );
    expect(result.loans).toEqual({ status: "failed" });
    expect(result.accounts).toEqual({ status: "ok", count: 1 });
    expect(listLoans).not.toHaveBeenCalled();
    await expectPreserved();
  });

  it("CA8: com /accounts falhando, os empréstimos são coletados", async () => {
    const result = await syncConnection(
      input(
        loansClient({}, page([loan()]), async () => {
          throw new PluggyApiError("list accounts", 500);
        }),
      ),
    );
    expect(result.accounts).toEqual({ status: "failed" });
    expect(result.loans).toEqual({ status: "ok", count: 1 });
    expect(await storedLoans()).toHaveLength(1);
  });

  it("CA9: item.products sem LOANS dá not_authorized sem chamar /loans", async () => {
    const listLoans = page([loan()]);
    const result = await syncConnection(
      input(loansClient({ products: ["INVESTMENTS", "ACCOUNTS"] }, listLoans)),
    );
    expect(result.loans).toEqual({ status: "not_authorized" });
    expect(listLoans).not.toHaveBeenCalled();
    expect(result.investments).toBe(1);
    expect(result.accounts).toEqual({ status: "ok", count: 1 });
    expect(result.connection.loansStatus).toBe("not_authorized");
  });

  it("CA9: 403 em /loans dá not_authorized e preserva o conjunto", async () => {
    await seedValidSet();
    const result = await syncConnection(
      input(
        loansClient({ lastUpdatedAt: T2 }, async () => {
          throw new PluggyApiError("list loans", 403);
        }),
      ),
    );
    expect(result.loans).toEqual({ status: "not_authorized" });
    expect((await loansState())?.status).toBe("not_authorized");
    await expectPreserved();
  });

  it("CA11: item pendente não chama /loans nem muda loans_status", async () => {
    await seedValidSet();
    const listLoans = page([]);
    const result = await syncConnection(
      input(loansClient({ status: "UPDATING", lastUpdatedAt: T2 }, listLoans)),
    );
    expect(result.loans).toEqual({ status: "skipped" });
    expect(listLoans).not.toHaveBeenCalled();
    expect((await loansState())?.status).toBe("ok");
    await expectPreserved();
  });

  it("CA11: item em erro não chama /loans", async () => {
    const listLoans = page([]);
    const result = await syncConnection(
      input(loansClient({ status: "LOGIN_ERROR" }, listLoans)),
    );
    expect(result.loans).toEqual({ status: "skipped" });
    expect(listLoans).not.toHaveBeenCalled();
    expect((await loansState())?.status).toBeNull();
  });

  it("CA11: 429 em /loans marca rateLimited", async () => {
    const result = await syncConnection(
      input(
        loansClient({}, async () => {
          throw new PluggyApiError("list loans", 429);
        }),
      ),
    );
    expect(result.loans).toEqual({ status: "failed", rateLimited: true });
  });

  it("CA11: 429 em /accounts deixa os empréstimos skipped sem chamar /loans", async () => {
    const listLoans = page([loan()]);
    const result = await syncConnection(
      input(
        loansClient({}, listLoans, async () => {
          throw new PluggyApiError("list accounts", 429);
        }),
      ),
    );
    expect(result.accounts).toEqual({ status: "failed", rateLimited: true });
    expect(result.loans).toEqual({ status: "skipped" });
    expect(listLoans).not.toHaveBeenCalled();
    expect((await loansState())?.status).toBeNull();
  });
});

describe("syncConnection: transações (SPEC-117)", () => {
  const T1 = "2026-12-10T10:00:00.000Z";
  const T2 = "2026-12-11T10:00:00.000Z";
  const NOW = new Date("2026-12-13T15:00:00Z");

  function deposit(id: string, subtype = "CHECKING_ACCOUNT"): PluggyResource {
    return {
      id,
      type: "BANK",
      subtype,
      name: subtype === "SAVINGS_ACCOUNT" ? "Poupança" : "Conta Corrente",
      balance: 1000,
      currencyCode: "BRL",
    };
  }

  function creditCard(): PluggyResource {
    return {
      id: "acc-card",
      type: "CREDIT",
      subtype: "CREDIT_CARD",
      name: "Cartão",
      balance: 100,
      currencyCode: "BRL",
      creditData: { creditLimit: 1000, balanceDueDate: "2026-12-20" },
    };
  }

  function tx(overrides: Record<string, unknown> = {}): PluggyResource {
    return {
      id: `tx-${Math.random().toString(36).slice(2)}`,
      date: "2026-12-05T15:00:00.000Z",
      type: "CREDIT",
      status: "POSTED",
      amount: 100,
      currencyCode: "BRL",
      category: null,
      categoryId: "10000000",
      description: "SEGREDO-DESCRICAO",
      descriptionRaw: "SEGREDO-DESCRICAO-BRUTA",
      paymentData: {
        payer: { name: "SEGREDO-CONTRAPARTE", documentNumber: { value: "1" } },
      },
      merchant: { name: "SEGREDO-LOJA" },
      ...overrides,
    };
  }

  type TxPages = Record<string, PluggyResource[] | (() => never)>;

  function transactionsFake(byAccount: TxPages) {
    return vi.fn(
      async (
        accountId: string,
        query: { after?: string | null },
      ): Promise<{ results: PluggyResource[]; after: string | null }> => {
        const entry = byAccount[accountId];
        if (typeof entry === "function") entry();
        // Uma página só por conta: o cursor não é usado aqui.
        expect(query.after ?? null).toBeNull();
        return { results: (entry as PluggyResource[]) ?? [], after: null };
      },
    );
  }

  function txClient(
    item: Record<string, unknown>,
    listTransactions: ReturnType<typeof transactionsFake>,
    listAccounts: PluggyClient["listAccounts"] = vi.fn(async () => ({
      results: [
        deposit("acc-a"),
        deposit("acc-b", "SAVINGS_ACCOUNT"),
        creditCard(),
      ],
      total: 3,
      totalPages: 1,
    })),
    listLoans: PluggyClient["listLoans"] = async () => ({
      results: [],
      total: 0,
      totalPages: 1,
    }),
  ): PluggyClient {
    return makeClient({
      getItem: async () => itemResource({ lastUpdatedAt: T1, ...item }),
      listInvestments: async () => ({
        results: [investmentResource()],
        total: 1,
        totalPages: 1,
      }),
      listAccounts,
      listLoans,
      listTransactions:
        listTransactions as unknown as PluggyClient["listTransactions"],
    });
  }

  function run(client: PluggyClient, now = NOW) {
    return syncConnection({ ...input(client), now: () => now });
  }

  async function txState() {
    const [row] = await db
      .select({
        status: connections.transactionsStatus,
        syncedAt: connections.transactionsSyncedAt,
      })
      .from(connections);
    return row;
  }

  async function storedTotals() {
    return db
      .select({
        source: accounts.sourceAccountId,
        competence: cashFlowTotals.competence,
        inflow: cashFlowTotals.inflowCents,
        outflow: cashFlowTotals.outflowCents,
        observedAt: cashFlowTotals.observedAt,
      })
      .from(cashFlowTotals)
      .innerJoin(accounts, eq(cashFlowTotals.accountId, accounts.id))
      .orderBy(accounts.sourceAccountId, cashFlowTotals.competence);
  }

  function withoutDates(
    rows: { observedAt: Date; [key: string]: unknown }[],
  ): Record<string, unknown>[] {
    return rows.map((row) => {
      const copy: Record<string, unknown> = { ...row };
      delete copy.observedAt;
      return copy;
    });
  }

  const BASE: TxPages = {
    "acc-a": [
      tx({ amount: 5000 }),
      tx({ type: "DEBIT", amount: -1200.5, date: "2026-12-06T12:00:00Z" }),
      tx({ type: "DEBIT", amount: 300, status: "PENDING" }),
      tx({
        amount: 700,
        categoryId: "04020000",
        category: "Same person transfer - PIX",
      }),
      tx({ amount: 4000, date: "2026-11-05T12:00:00Z" }),
      tx({ amount: 999, date: "2026-10-31T12:00:00Z" }),
    ],
    "acc-b": [tx({ type: "DEBIT", amount: 50, date: "2026-11-20T12:00:00Z" })],
  };

  async function seedValidSet() {
    const result = await run(txClient({}, transactionsFake(BASE)));
    expect(result.transactions).toEqual({ status: "ok", count: 4 });
  }

  const EXPECTED_BASE = [
    { source: "acc-a", competence: "2026-11", inflow: 400_000, outflow: 0 },
    {
      source: "acc-a",
      competence: "2026-12",
      inflow: 500_000,
      outflow: 120_050,
    },
    { source: "acc-b", competence: "2026-11", inflow: 0, outflow: 5_000 },
    { source: "acc-b", competence: "2026-12", inflow: 0, outflow: 0 },
  ];

  async function expectPreserved() {
    expect(withoutDates(await storedTotals())).toEqual(EXPECTED_BASE);
    expect((await txState())?.syncedAt?.toISOString()).toBe(T1);
  }

  it("CA19: RN-29 grava por conta e competência as lançadas sem categoryId", async () => {
    const result = await run(
      txClient(
        {},
        transactionsFake({
          "acc-a": [
            tx({ categoryId: null }),
            tx({ categoryId: undefined, type: "DEBIT", amount: 10 }),
            tx({ categoryId: null, status: "PENDING" }),
            tx(),
            tx({ categoryId: null, date: "2026-11-05T12:00:00Z" }),
          ],
          "acc-b": [],
        }),
      ),
    );
    expect(result.transactions).toEqual({ status: "ok", count: 4 });
    const rows = await db
      .select({
        source: accounts.sourceAccountId,
        competence: cashFlowTotals.competence,
        posted: cashFlowTotals.postedCount,
        uncategorized: cashFlowTotals.uncategorizedCount,
      })
      .from(cashFlowTotals)
      .innerJoin(accounts, eq(cashFlowTotals.accountId, accounts.id))
      .orderBy(accounts.sourceAccountId, cashFlowTotals.competence);
    expect(rows).toEqual([
      { source: "acc-a", competence: "2026-11", posted: 1, uncategorized: 1 },
      { source: "acc-a", competence: "2026-12", posted: 3, uncategorized: 2 },
      { source: "acc-b", competence: "2026-11", posted: 0, uncategorized: 0 },
      { source: "acc-b", competence: "2026-12", posted: 0, uncategorized: 0 },
    ]);
  });

  it("CA7: RN-29 grava um total por conta de depósito e competência, sem consultar o cartão, com a data da origem", async () => {
    const detailDate = "2026-12-10T08:00:00.000Z";
    const listTransactions = transactionsFake(BASE);
    const result = await run(
      txClient(
        { statusDetail: { transactions: { lastUpdatedAt: detailDate } } },
        listTransactions,
      ),
    );
    expect(result.transactions).toEqual({ status: "ok", count: 4 });
    expect(result.investments).toBe(1);
    expect(result.accounts).toEqual({ status: "ok", count: 2 });
    expect(result.connection.transactionsStatus).toBe("ok");
    expect(result.connection.transactionsSyncedAt?.toISOString()).toBe(
      detailDate,
    );
    expect(listTransactions.mock.calls.map(([id]) => id)).toEqual([
      "acc-a",
      "acc-b",
    ]);
    expect(listTransactions.mock.calls[0]![1]).toEqual({
      dateFrom: "2026-10-31",
      dateTo: "2027-01-01",
      after: null,
    });
    const rows = await storedTotals();
    expect(withoutDates(rows)).toEqual(EXPECTED_BASE);
    expect(rows.every((r) => r.observedAt.toISOString() === detailDate)).toBe(
      true,
    );
    expect(await txState()).toEqual({
      status: "ok",
      syncedAt: new Date(detailDate),
    });
  });

  it("CA7: RN-29 23h30 de 31/12 em São Paulo conta em dezembro", async () => {
    const result = await run(
      txClient(
        {},
        transactionsFake({
          "acc-a": [tx({ amount: 10, date: "2027-01-01T02:30:00Z" })],
        }),
      ),
      new Date("2027-01-01T02:45:00Z"),
    );
    expect(result.transactions).toMatchObject({ status: "ok" });
    const rows = await storedTotals();
    expect(
      rows.find((r) => r.source === "acc-a" && r.competence === "2026-12"),
    ).toMatchObject({ inflow: 1_000 });
  });

  it("CA7: segue o cursor de /v2/transactions até o fim", async () => {
    const listTransactions = vi.fn(
      async (_id: string, query: { after?: string | null }) =>
        query.after
          ? { results: [tx({ id: "tx-2", amount: 2 })], after: null }
          : { results: [tx({ id: "tx-1", amount: 1 })], after: "cursor-1" },
    );
    await run(
      txClient(
        {},
        listTransactions as unknown as ReturnType<typeof transactionsFake>,
        vi.fn(async () => ({
          results: [deposit("acc-a")],
          total: 1,
          totalPages: 1,
        })),
      ),
    );
    expect(listTransactions).toHaveBeenCalledTimes(2);
    expect(listTransactions.mock.calls[1]![1]).toMatchObject({
      after: "cursor-1",
    });
    expect(
      (await storedTotals()).find((r) => r.competence === "2026-12"),
    ).toMatchObject({ inflow: 300 });
  });

  it("CA8: ressincronizar com data igual ou posterior não duplica", async () => {
    await seedValidSet();
    const again = await run(txClient({}, transactionsFake(BASE)));
    expect(again.transactions).toEqual({ status: "unchanged", count: 4 });
    const later = await run(
      txClient({ lastUpdatedAt: T2 }, transactionsFake(BASE)),
    );
    expect(later.transactions).toEqual({ status: "ok", count: 4 });
    expect(withoutDates(await storedTotals())).toEqual(EXPECTED_BASE);
  });

  it("CA9: RN-29 pendente não conta e entra quando passa a lançada na sincronização seguinte", async () => {
    const pending = tx({
      id: "tx-p",
      type: "DEBIT",
      amount: 80,
      status: "PENDING",
    });
    const accountsOnlyA = vi.fn(async () => ({
      results: [deposit("acc-a")],
      total: 1,
      totalPages: 1,
    }));
    await run(
      txClient({}, transactionsFake({ "acc-a": [pending] }), accountsOnlyA),
    );
    expect(
      (await storedTotals()).find((r) => r.competence === "2026-12"),
    ).toMatchObject({ outflow: 0 });
    await run(
      txClient(
        { lastUpdatedAt: T2 },
        transactionsFake({ "acc-a": [{ ...pending, status: "POSTED" }] }),
        accountsOnlyA,
      ),
    );
    expect(
      (await storedTotals()).find((r) => r.competence === "2026-12"),
    ).toMatchObject({ outflow: 8_000 });
  });

  it.each([
    [
      "500",
      () => {
        throw new PluggyApiError("list transactions", 500);
      },
    ],
    ["transação rejeitada", [tx(), tx({ type: undefined })]],
    ["id duplicado", [tx({ id: "dup" }), tx({ id: "dup" })]],
  ] as const)(
    "CA10: %s dá failed e preserva os totais, sem afetar investimentos e contas",
    async (_label, entry) => {
      await seedValidSet();
      const result = await run(
        txClient(
          { lastUpdatedAt: T2 },
          transactionsFake({ ...BASE, "acc-b": entry as TxPages[string] }),
        ),
      );
      expect(result.transactions).toEqual({ status: "failed" });
      expect(result.investments).toBe(1);
      expect(result.accounts).toEqual({ status: "ok", count: 2 });
      expect((await txState())?.status).toBe("failed");
      await expectPreserved();
    },
  );

  it("CA10: cursor em laço dá failed e preserva os totais", async () => {
    await seedValidSet();
    let n = 0;
    const loop = vi.fn(async () => ({
      results: [tx({ id: `loop-${n++}` })],
      after: "sempre-o-mesmo",
    }));
    const result = await run(
      txClient(
        { lastUpdatedAt: T2 },
        loop as unknown as ReturnType<typeof transactionsFake>,
      ),
    );
    expect(result.transactions).toEqual({ status: "failed" });
    expect(loop).toHaveBeenCalledTimes(2);
    await expectPreserved();
  });

  it("CA10: PARTIAL_SUCCESS com transactions.isUpdated = false dá failed sem chamar /v2/transactions", async () => {
    await seedValidSet();
    const listTransactions = transactionsFake(BASE);
    const result = await run(
      txClient(
        {
          lastUpdatedAt: T2,
          executionStatus: "PARTIAL_SUCCESS",
          statusDetail: {
            investments: { isUpdated: true },
            accounts: { isUpdated: true },
            transactions: { isUpdated: false },
          },
        },
        listTransactions,
      ),
    );
    expect(result.transactions).toEqual({ status: "failed" });
    expect(result.accounts).toEqual({ status: "ok", count: 2 });
    expect(listTransactions).not.toHaveBeenCalled();
    await expectPreserved();
  });

  it("CA10: com /accounts falhando, usa o último conjunto válido de contas", async () => {
    await seedValidSet();
    const listTransactions = transactionsFake(BASE);
    const result = await run(
      txClient({ lastUpdatedAt: T2 }, listTransactions, async () => {
        throw new PluggyApiError("list accounts", 500);
      }),
    );
    expect(result.accounts).toEqual({ status: "failed" });
    expect(result.transactions).toEqual({ status: "ok", count: 4 });
    expect(listTransactions).toHaveBeenCalledTimes(2);
  });

  it("CA11: item.products sem TRANSACTIONS dá not_authorized sem chamar /v2/transactions", async () => {
    const listTransactions = transactionsFake(BASE);
    const result = await run(
      txClient({ products: ["INVESTMENTS", "ACCOUNTS"] }, listTransactions),
    );
    expect(result.transactions).toEqual({ status: "not_authorized" });
    expect(listTransactions).not.toHaveBeenCalled();
    expect(result.investments).toBe(1);
    expect(result.accounts).toEqual({ status: "ok", count: 2 });
    expect(result.connection.transactionsStatus).toBe("not_authorized");
  });

  it("CA11: 403 em /v2/transactions dá not_authorized e preserva os totais", async () => {
    await seedValidSet();
    const result = await run(
      txClient(
        { lastUpdatedAt: T2 },
        transactionsFake({
          "acc-a": () => {
            throw new PluggyApiError("list transactions", 403);
          },
        }),
      ),
    );
    expect(result.transactions).toEqual({ status: "not_authorized" });
    expect(result.investments).toBe(1);
    expect((await txState())?.status).toBe("not_authorized");
    await expectPreserved();
  });

  it("CA12: data da origem anterior à gravada é stale e não chama /v2/transactions", async () => {
    await run(txClient({ lastUpdatedAt: T2 }, transactionsFake(BASE)));
    const listTransactions = transactionsFake({});
    const result = await run(txClient({}, listTransactions));
    expect(result.transactions).toMatchObject({ status: "stale" });
    expect(listTransactions).not.toHaveBeenCalled();
    expect((await txState())?.syncedAt?.toISOString()).toBe(T2);
  });

  it("CA12: data igual com as competências gravadas não chama /v2/transactions e volta o estado a ok", async () => {
    await seedValidSet();
    await db.update(connections).set({ transactionsStatus: "failed" });
    const listTransactions = transactionsFake({});
    const result = await run(txClient({}, listTransactions));
    expect(result.transactions).toEqual({ status: "unchanged", count: 4 });
    expect(listTransactions).not.toHaveBeenCalled();
    expect((await txState())?.status).toBe("ok");
    await expectPreserved();
  });

  it("CA12: data igual depois da virada do mês apaga a competência que saiu e não inventa zeros na nova", async () => {
    await seedValidSet();
    const listTransactions = transactionsFake(BASE);
    const now = new Date("2027-01-02T12:00:00Z");
    const result = await run(txClient({}, listTransactions), now);
    expect(result.transactions).toEqual({ status: "unchanged", count: 2 });
    expect(listTransactions).toHaveBeenCalledTimes(2);
    expect(listTransactions.mock.calls[0]![1]).toMatchObject({
      dateFrom: "2026-11-30",
      dateTo: "2027-02-01",
    });
    // O conjunto é de 10/12: 2027-01 não é gravada (0/0 seria fato falso).
    const rows = await storedTotals();
    expect([...new Set(rows.map((r) => r.competence))]).toEqual(["2026-12"]);
    const { mes } = await loadFinances(db, USER, {
      environment: "sandbox",
      now,
    });
    expect(mes.current).toBeNull();
    expect(mes.previous).toMatchObject({ competence: "2026-12" });

    // Nova rodada com a mesma data: a cobertura esperada já está gravada.
    const again = transactionsFake(BASE);
    expect((await run(txClient({}, again), now)).transactions).toEqual({
      status: "unchanged",
      count: 2,
    });
    expect(again).not.toHaveBeenCalled();
  });

  it("CA13: item pendente ou em erro não chama /v2/transactions nem muda o estado", async () => {
    await seedValidSet();
    for (const item of [
      { status: "UPDATING", lastUpdatedAt: T2 },
      { status: "LOGIN_ERROR", lastUpdatedAt: T2 },
    ]) {
      const listTransactions = transactionsFake({});
      const result = await run(txClient(item, listTransactions));
      expect(result.transactions).toEqual({ status: "skipped" });
      expect(listTransactions).not.toHaveBeenCalled();
      expect((await txState())?.status).toBe("ok");
      await expectPreserved();
    }
  });

  it("CA13: 429 em /accounts deixa as transações skipped", async () => {
    const listTransactions = transactionsFake(BASE);
    const result = await run(
      txClient({}, listTransactions, async () => {
        throw new PluggyApiError("list accounts", 429);
      }),
    );
    expect(result.transactions).toEqual({ status: "skipped" });
    expect(listTransactions).not.toHaveBeenCalled();
    expect((await txState())?.status).toBeNull();
  });

  it("CA13: 429 em /loans também deixa as transações skipped", async () => {
    await seedValidSet();
    const listTransactions = transactionsFake(BASE);
    const result = await run(
      txClient({ lastUpdatedAt: T2 }, listTransactions, undefined, async () => {
        throw new PluggyApiError("list loans", 429);
      }),
    );
    expect(result.loans).toEqual({ status: "failed", rateLimited: true });
    expect(result.transactions).toEqual({ status: "skipped" });
    expect(listTransactions).not.toHaveBeenCalled();
    expect((await txState())?.status).toBe("ok");
    await expectPreserved();
  });

  it("CA14: 429 em /v2/transactions para as contas restantes e marca rateLimited", async () => {
    await seedValidSet();
    const listTransactions = transactionsFake({
      "acc-a": () => {
        throw new PluggyApiError("list transactions", 429);
      },
    });
    const result = await run(txClient({ lastUpdatedAt: T2 }, listTransactions));
    expect(result.transactions).toEqual({
      status: "failed",
      rateLimited: true,
    });
    expect(listTransactions).toHaveBeenCalledTimes(1);
    await expectPreserved();
  });

  it("sem conta de depósito elegível não chama /v2/transactions e fica ok com zero", async () => {
    const listTransactions = transactionsFake({});
    const result = await run(
      txClient(
        {},
        listTransactions,
        vi.fn(async () => ({
          results: [creditCard()],
          total: 1,
          totalPages: 1,
        })),
      ),
    );
    expect(result.transactions).toEqual({ status: "ok", count: 0 });
    expect(listTransactions).not.toHaveBeenCalled();
    expect(await storedTotals()).toEqual([]);
  });

  it("CA16: nenhuma descrição, contraparte, categoria, id ou valor individual vai para o banco ou para os logs", async () => {
    const logs: string[] = [];
    const spies = (["log", "info", "warn", "error", "debug"] as const).map(
      (level) =>
        vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
          logs.push(args.map(String).join(" "));
        }),
    );
    try {
      await run(
        txClient(
          {},
          transactionsFake({
            "acc-a": [
              tx({
                id: "tx-SEGREDO-ID",
                amount: 777.77,
                category: "SEGREDO-CATEGORIA",
              }),
              tx({ amount: 111.11 }),
            ],
            "acc-b": () => {
              throw new PluggyApiError("list transactions", 500);
            },
          }),
        ),
      );
      await run(
        txClient(
          { lastUpdatedAt: T2 },
          transactionsFake({
            "acc-a": [
              tx({ id: "tx-SEGREDO-ID-2", amount: 777.77 }),
              tx({ amount: 111.11 }),
            ],
          }),
        ),
      );
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
    const tables = await db.execute<{ table_name: string }>(
      sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    let dump = "";
    for (const { table_name } of tables.rows) {
      const rows = await db.execute(
        sql`SELECT row_to_json(t)::text AS row FROM ${sql.identifier(table_name)} t`,
      );
      dump += JSON.stringify(rows.rows);
    }
    expect(
      (await storedTotals()).find(
        (r) => r.source === "acc-a" && r.competence === "2026-12",
      ),
    ).toMatchObject({ inflow: 88_888 });
    const haystack = dump + logs.join("\n");
    // Valores isolados das duas transações (o total 88888 pode aparecer).
    for (const marker of [
      /SEGREDO/,
      /\b77777\b/,
      /777\.77/,
      /\b11111\b/,
      /111\.11/,
    ]) {
      expect(haystack).not.toMatch(marker);
    }
  });
});
