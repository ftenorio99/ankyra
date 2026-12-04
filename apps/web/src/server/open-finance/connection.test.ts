import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { connections, investments } from "../../db/schema";
import {
  EnvironmentIncompatibleError,
  ItemNotAuthorizedError,
  ItemNotFoundError,
  syncConnection,
  type SyncInput,
} from "./connection";
import type { PluggyClient, PluggyResource } from "./client";
import type { PluggyConfig } from "./config";
import { saveAcquisition, type InvestmentValues } from "./repository";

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
    connector: { id: "601", name: "Itaú", isSandbox: true },
    ...overrides,
  };
}

function investmentResource(
  overrides: Record<string, unknown> = {},
): PluggyResource {
  return {
    id: "inv-1",
    code: "BOVA11",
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
});
