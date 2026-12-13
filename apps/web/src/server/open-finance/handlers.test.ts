import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import type { PluggyClient } from "./client";
import type { PluggyConfig } from "./config";
import {
  handleCreateConnection,
  handleCreateToken,
  handleListConnections,
  type OpenFinanceDeps,
} from "./handlers";

const ITEM_ID = "11111111-1111-4111-8111-111111111111";

const config: PluggyConfig = {
  environment: "sandbox",
  apiBaseUrl: "https://api.pluggy.ai",
  clientId: "c",
  clientSecret: "s",
};

function deps(overrides: Partial<OpenFinanceDeps> = {}): OpenFinanceDeps {
  return {
    getUserId: async () => "user",
    readConfig: () => config,
    createClient: () =>
      ({
        getItem: async () => ({}),
        listInvestments: async () => ({ results: [], total: 0, totalPages: 1 }),
        createConnectToken: async () => "token",
      }) as unknown as PluggyClient,
    db: getDb(),
    ...overrides,
  };
}

function jsonRequest(body: unknown): Request {
  return new Request("http://localhost/api/open-finance/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === null ? undefined : JSON.stringify(body),
  });
}

describe("handlers de Open Finance", () => {
  it("sem sessão responde 401 em todas as rotas (CA16)", async () => {
    const noAuth = deps({ getUserId: async () => null });
    expect((await handleCreateToken(jsonRequest({}), noAuth)).status).toBe(401);
    expect(
      (await handleCreateConnection(jsonRequest({ itemId: "x" }), noAuth))
        .status,
    ).toBe(401);
    expect((await handleListConnections(noAuth)).status).toBe(401);
  });

  it("sem credenciais responde 503 agregador-nao-configurado (CA2)", async () => {
    const noConfig = deps({ readConfig: () => null });
    const response = await handleCreateToken(jsonRequest({}), noConfig);
    expect(response.status).toBe(503);
    const body = (await response.json()) as { erro: { codigo: string } };
    expect(body.erro.codigo).toBe("agregador-nao-configurado");
  });

  it("emite token com clientUserId da sessão (CA1/CA3)", async () => {
    const captured: Array<{ clientUserId?: string; itemId?: string }> = [];
    const d = deps({
      createClient: () =>
        ({
          createConnectToken: async (input: { clientUserId?: string }) => {
            captured.push(input);
            return "token";
          },
        }) as unknown as PluggyClient,
    });
    const response = await handleCreateToken(jsonRequest({}), d);
    expect(response.status).toBe(200);
    expect(
      ((await response.json()) as { connectToken: string }).connectToken,
    ).toBe("token");
    expect(captured[0]?.clientUserId).toBe("user");
  });

  it("reconexão de item não autorizado responde 422 antes de emitir (ressalva 1)", async () => {
    const d = deps({
      createClient: () =>
        ({
          getItem: async () => ({
            clientUserId: "outro",
            connector: { isSandbox: true },
          }),
          createConnectToken: async () => "token",
        }) as unknown as PluggyClient,
    });
    const response = await handleCreateToken(
      jsonRequest({ itemId: "11111111-1111-4111-8111-111111111111" }),
      d,
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { erro: { codigo: string } };
    expect(body.erro.codigo).toBe("item-nao-autorizado");
  });

  it("reconexão de item sem dono com mais de um usuário responde 422 (CA4)", async () => {
    const db = getDb();
    await db.execute(sql`DROP INDEX IF EXISTS "single_user"`);
    await db.execute(
      sql`INSERT INTO "user" (id, name, email) VALUES ('user', 'Teste', 'of-handlers@example.test'), ('segundo', 'Segundo', 'segundo@example.test') ON CONFLICT DO NOTHING`,
    );
    try {
      const d = deps({
        createClient: () =>
          ({
            getItem: async () => ({
              clientUserId: null,
              connector: { isSandbox: true },
            }),
            createConnectToken: async () => "token",
          }) as unknown as PluggyClient,
      });
      const response = await handleCreateToken(
        jsonRequest({ itemId: "11111111-1111-4111-8111-111111111111" }),
        d,
      );
      expect(response.status).toBe(422);
      const body = (await response.json()) as { erro: { codigo: string } };
      expect(body.erro.codigo).toBe("item-nao-autorizado");
    } finally {
      await db.execute(sql`DELETE FROM "user" WHERE id = 'segundo'`);
      await db.execute(
        sql`CREATE UNIQUE INDEX IF NOT EXISTS "single_user" ON "user" ((true))`,
      );
    }
  });

  it("reconexão de item em ambiente incompatível responde 422 (ressalva 1)", async () => {
    const incompatible = deps({
      createClient: () =>
        ({
          getItem: async () => ({
            clientUserId: "user",
            connector: { isSandbox: false },
          }),
          createConnectToken: async () => "token",
        }) as unknown as PluggyClient,
    });
    const response = await handleCreateToken(
      jsonRequest({ itemId: "11111111-1111-4111-8111-111111111111" }),
      incompatible,
    );
    expect(response.status).toBe(422);
    expect(
      ((await response.json()) as { erro: { codigo: string } }).erro.codigo,
    ).toBe("ambiente-incompativel");
  });

  it("reconexão com origem ausente, nula ou inválida responde 422 (CR01)", async () => {
    const cases = [
      { clientUserId: "user" }, // conector ausente
      { clientUserId: "user", connector: { isSandbox: null } },
      { clientUserId: "user", connector: { isSandbox: "true" } },
    ];
    for (const item of cases) {
      const d = deps({
        createClient: () =>
          ({
            getItem: async () => item,
            createConnectToken: async () => "token",
          }) as unknown as PluggyClient,
      });
      const response = await handleCreateToken(
        jsonRequest({ itemId: "11111111-1111-4111-8111-111111111111" }),
        d,
      );
      expect(response.status).toBe(422);
      expect(
        ((await response.json()) as { erro: { codigo: string } }).erro.codigo,
      ).toBe("ambiente-incompativel");
    }
  });

  it("itemId malformado responde 422 sem persistir (CA9)", async () => {
    const response = await handleCreateConnection(
      jsonRequest({ itemId: "nao-uuid" }),
      deps(),
    );
    expect(response.status).toBe(422);
  });
});

describe("erros do agregador nas rotas", () => {
  it("item que o agregador não reconhece responde 502 (CA9)", async () => {
    const d = deps({
      createClient: () =>
        ({
          getItem: async () => {
            throw Object.assign(new Error("x"), {
              name: "PluggyApiError",
              status: 404,
            });
          },
        }) as unknown as PluggyClient,
    });
    const response = await handleCreateConnection(
      jsonRequest({ itemId: ITEM_ID }),
      d,
    );
    expect(response.status).toBe(502);
  });

  it("falha ao falar com o agregador responde 503", async () => {
    const d = deps({
      createClient: () =>
        ({
          getItem: async () => {
            throw new Error("rede");
          },
        }) as unknown as PluggyClient,
    });
    const response = await handleCreateConnection(
      jsonRequest({ itemId: ITEM_ID }),
      d,
    );
    expect(response.status).toBe(503);
    const body = (await response.json()) as { erro: { codigo: string } };
    expect(body.erro.codigo).toBe("aquisicao-falhou");
  });
});

describe("conteúdo das respostas (CA19)", () => {
  const db = getDb();

  beforeAll(async () => {
    await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
    await db.execute(
      sql`INSERT INTO "user" (id, name, email) VALUES ('user', 'Teste', 'of-handlers@example.test')`,
    );
  });

  afterAll(async () => {
    await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  });

  it("POST devolve só contagens e GET só o estado de cada conexão", async () => {
    const d = deps({
      createClient: () =>
        ({
          getItem: async () => ({
            id: ITEM_ID,
            clientUserId: "user",
            status: "UPDATED",
            executionStatus: "SUCCESS",
            connector: { id: "601", name: "Itaú", isSandbox: true },
          }),
          listInvestments: async () => ({
            results: [],
            total: 0,
            totalPages: 1,
          }),
        }) as unknown as PluggyClient,
    });

    const created = await handleCreateConnection(
      jsonRequest({ itemId: ITEM_ID }),
      d,
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as Record<string, unknown>;
    expect(Object.keys(createdBody).sort()).toEqual([
      "acquired",
      "connection",
      "imported",
      "investments",
      "rejected",
    ]);
    expect(typeof createdBody.investments).toBe("number");

    const listed = await handleListConnections(d);
    expect(listed.status).toBe(200);
    const listedBody = (await listed.json()) as {
      connections: Array<Record<string, unknown>>;
    };
    expect(listedBody.connections).toHaveLength(1);
    expect(Object.keys(listedBody.connections[0]!).sort()).toEqual([
      "accountsStatus",
      "accountsSyncedAt",
      "connectorName",
      "creditCardsStatus",
      "creditCardsSyncedAt",
      "executionStatus",
      "id",
      "imported",
      "itemId",
      "lastAcquired",
      "lastRejected",
      "lastSyncedAt",
      "loansStatus",
      "loansSyncedAt",
      "status",
      "transactionsStatus",
      "transactionsSyncedAt",
    ]);
  });
});
