import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  connections,
  investments,
  openFinanceWebhookEvents,
  positions,
} from "../../db/schema";
import { readFreshness } from "../market-data/freshness";
import {
  PluggyApiError,
  type PluggyClient,
  type PluggyResource,
} from "./client";
import type { PluggyConfig } from "./config";
import { syncConnection } from "./connection";
import {
  claimWebhookEvent,
  completeWebhookEvent,
  failWebhookEvent,
} from "./repository";
import { runOpenFinanceSyncJob } from "./sync-job";
import { handlePluggyWebhook } from "./webhook";

const db = getDb();
const USER = "sync-job-test-user";
const ITEM_ID = "11111111-1111-4111-8111-111111111111";
const ITEM_ID_2 = "22222222-2222-4222-8222-222222222222";
const ITEM_ID_3 = "33333333-3333-4333-8333-333333333333";
const UNKNOWN_ITEM_ID = "99999999-9999-4999-8999-999999999999";
const EVENT_ID_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EVENT_ID_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const EVENT_ID_3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const SECRET = "whsec_0123456789abcdef0123456789abcdef";
const CONFIG: PluggyConfig = {
  environment: "sandbox",
  apiBaseUrl: "https://api.pluggy.ai",
  clientId: "c",
  clientSecret: "s",
};

function sign(rawBody: string, ts: number): string {
  const v1 = createHmac("sha256", SECRET)
    .update(`${ts}.${rawBody}`)
    .digest("hex");
  return `t=${ts},v1=${v1}`;
}

function makeClient(
  itemOverrides: Record<string, unknown> = {},
  investmentResults: PluggyResource[] = [
    {
      id: "inv-1",
      code: "BOVA11",
      name: "BOVA11",
      type: "ETF",
      balance: 1000,
      amountOriginal: 1000,
      currencyCode: "BRL",
    },
  ],
): PluggyClient {
  return {
    getItem: async (id: string) => ({
      id,
      clientUserId: USER,
      status: "UPDATED",
      executionStatus: "SUCCESS",
      lastUpdatedAt: "2026-12-08T12:00:00.000Z",
      connector: { id: 601, name: "Itaú", isSandbox: true },
      ...itemOverrides,
    }),
    listInvestments: async () => ({
      results: investmentResults,
      total: investmentResults.length,
      totalPages: 1,
    }),
  } as unknown as PluggyClient;
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(sql`DELETE FROM source_freshness`);
  await db.execute(sql`DELETE FROM open_finance_webhook_events`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'sync@example.test')`,
  );
});

afterEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(sql`DELETE FROM source_freshness`);
  await db.execute(sql`DELETE FROM open_finance_webhook_events`);
});

describe("sync-job e webhook no banco (SPEC-85 CA3–CA6, CA14–CA16)", () => {
  it("webhook item/updated sincroniza com frescor da origem, preserva mapeamento manual e deduplica eventId (CA3/CA6/CA15)", async () => {
    const providerT1 = new Date("2026-12-08T12:00:00Z");
    await syncConnection({
      userId: USER,
      itemId: ITEM_ID,
      config: CONFIG,
      db,
      client: makeClient({ lastUpdatedAt: providerT1.toISOString() }),
      now: () => new Date("2026-12-08T15:00:00Z"),
    });

    await db
      .update(investments)
      .set({
        mappingStatus: "mapped",
        mappingSource: "manual",
        assetClass: "CDI",
      })
      .where(eq(investments.userId, USER));

    // Coleta nova na origem: statusDetail.investments.lastUpdatedAt prevalece sobre item.lastUpdatedAt e sobre now().
    const providerInvT2 = new Date("2026-12-09T09:00:00Z");
    const requestNow = new Date("2026-12-09T12:00:00Z");
    const requestNowSec = Math.floor(requestNow.getTime() / 1000);
    const body = JSON.stringify({
      event: "item/updated",
      eventId: EVENT_ID_1,
      itemId: ITEM_ID,
    });

    const getItemSpy = vi.fn(async () => ({
      id: ITEM_ID,
      clientUserId: USER,
      status: "UPDATED",
      executionStatus: "PARTIAL_SUCCESS",
      lastUpdatedAt: "2026-12-09T11:59:00.000Z",
      statusDetail: {
        investments: {
          isUpdated: true,
          lastUpdatedAt: providerInvT2.toISOString(),
        },
      },
      connector: { id: 601, name: "Itaú", isSandbox: true },
    }));

    const res = await handlePluggyWebhook(
      new Request("http://test", {
        method: "POST",
        body,
        headers: { "x-pluggy-signature": sign(body, requestNowSec) },
      }),
      {
        readWebhookSecret: () => SECRET,
        readConfig: () => CONFIG,
        createClient: () =>
          ({
            getItem: getItemSpy,
            listInvestments: async () => ({
              results: [
                {
                  id: "inv-1",
                  code: "BOVA11",
                  name: "BOVA11",
                  type: "ETF",
                  balance: 1500,
                  amountOriginal: 1500,
                  currencyCode: "BRL",
                },
              ],
              total: 1,
              totalPages: 1,
            }),
          }) as unknown as PluggyClient,
        db,
        now: () => requestNow,
      },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, action: "synced" });

    const [conn] = await db.select().from(connections);
    expect(conn?.lastSyncedAt?.toISOString()).toBe(providerInvT2.toISOString());

    const [inv] = await db.select().from(investments);
    expect(inv?.mappingSource).toBe("manual");
    expect(inv?.assetClass).toBe("CDI");

    const [pos] = await db.select().from(positions);
    expect(pos?.valueCents).toBe(150_000);

    const freshness = await readFreshness(db);
    const ofFreshness = freshness.find((f) => f.source === "open_finance");
    expect(ofFreshness?.lastSuccessAt?.toISOString()).toBe(
      providerInvT2.toISOString(),
    );
    expect(ofFreshness?.lastAttemptAt?.toISOString()).toBe(
      requestNow.toISOString(),
    );

    // Retentativa do mesmo eventId com novo timestamp `t` responde duplicate sem rechamar getItem.
    const retryRes = await handlePluggyWebhook(
      new Request("http://test", {
        method: "POST",
        body,
        headers: { "x-pluggy-signature": sign(body, requestNowSec + 10) },
      }),
      {
        readWebhookSecret: () => SECRET,
        readConfig: () => CONFIG,
        createClient: () =>
          ({ getItem: getItemSpy }) as unknown as PluggyClient,
        db,
        now: () => new Date(requestNow.getTime() + 10_000),
      },
    );
    expect(retryRes.status).toBe(200);
    expect(await retryRes.json()).toEqual({ ok: true, action: "duplicate" });
    expect(getItemSpy).toHaveBeenCalledTimes(1);

    // itemId desconhecido retorna 200 ignored sem criar conexão.
    const unknownBody = JSON.stringify({
      event: "item/updated",
      eventId: EVENT_ID_2,
      itemId: UNKNOWN_ITEM_ID,
    });
    const resUnknown = await handlePluggyWebhook(
      new Request("http://test", {
        method: "POST",
        body: unknownBody,
        headers: { "x-pluggy-signature": sign(unknownBody, requestNowSec) },
      }),
      {
        readWebhookSecret: () => SECRET,
        readConfig: () => CONFIG,
        createClient: () => makeClient(),
        db,
        now: () => requestNow,
      },
    );
    expect(resUnknown.status).toBe(200);
    expect(await resUnknown.json()).toEqual({ ok: true, action: "ignored" });
    expect(await db.select().from(connections)).toHaveLength(1);
  });

  it("fencing por claim_token recupera claim expirado (>= 300s), impede executor antigo e libera em 503 (CA15/S01)", async () => {
    const t0 = new Date("2026-12-09T10:00:00Z");
    const claimed1 = await claimWebhookEvent(db, {
      eventId: EVENT_ID_3,
      event: "item/updated",
      itemId: ITEM_ID,
      claimToken: "10000000-0000-4000-8000-000000000001",
      now: t0,
    });
    expect(claimed1).toBe(true);

    // Com 299s (< 300s), outro executor não toma o claim.
    const blocked = await claimWebhookEvent(db, {
      eventId: EVENT_ID_3,
      event: "item/updated",
      itemId: ITEM_ID,
      claimToken: "20000000-0000-4000-8000-000000000002",
      now: new Date(t0.getTime() + 299_000),
    });
    expect(blocked).toBe(false);

    // Exatamente em 300s (>= 300s), novo executor recupera o claim com novo claim_token.
    const reclaimed = await claimWebhookEvent(db, {
      eventId: EVENT_ID_3,
      event: "item/updated",
      itemId: ITEM_ID,
      claimToken: "20000000-0000-4000-8000-000000000002",
      now: new Date(t0.getTime() + 300_000),
    });
    expect(reclaimed).toBe(true);

    // Executor antigo tenta concluir ou liberar -> bloqueado pelo claim_token!
    expect(
      await completeWebhookEvent(db, {
        eventId: EVENT_ID_3,
        claimToken: "10000000-0000-4000-8000-000000000001",
        now: new Date(t0.getTime() + 305_000),
      }),
    ).toBe(false);
    expect(
      await failWebhookEvent(db, {
        eventId: EVENT_ID_3,
        claimToken: "10000000-0000-4000-8000-000000000001",
        errorCode: "sync-failed",
      }),
    ).toBe(false);

    // Novo executor ainda detém o claim e consegue concluir.
    expect(
      await completeWebhookEvent(db, {
        eventId: EVENT_ID_3,
        claimToken: "20000000-0000-4000-8000-000000000002",
        now: new Date(t0.getTime() + 306_000),
      }),
    ).toBe(true);

    // Falha transitória (503) no webhook libera o claim permitindo retentativa posterior com sucesso.
    await syncConnection({
      userId: USER,
      itemId: ITEM_ID,
      config: CONFIG,
      db,
      client: makeClient({ lastUpdatedAt: "2026-12-08T10:00:00.000Z" }),
    });
    const retryBody = JSON.stringify({
      event: "item/updated",
      eventId: EVENT_ID_2,
      itemId: ITEM_ID,
    });
    const tSec = Math.floor(t0.getTime() / 1000);
    const r503 = await handlePluggyWebhook(
      new Request("http://test", {
        method: "POST",
        body: retryBody,
        headers: { "x-pluggy-signature": sign(retryBody, tSec) },
      }),
      {
        readWebhookSecret: () => SECRET,
        readConfig: () => CONFIG,
        createClient: () =>
          ({
            getItem: async () => {
              throw new PluggyApiError("get item", 500);
            },
          }) as unknown as PluggyClient,
        db,
        now: () => t0,
      },
    );
    expect(r503.status).toBe(503);
    expect((await r503.json()).erro.codigo).toBe("aquisicao-falhou");
    // SPEC-119 CA3: a falha não apaga a linha; grava `failed` com o código.
    const [failedRow] = await db
      .select()
      .from(openFinanceWebhookEvents)
      .where(eq(openFinanceWebhookEvents.eventId, EVENT_ID_2));
    expect(failedRow).toMatchObject({
      status: "failed",
      attempts: 1,
      // `syncConnection` embrulha o 500 do `getItem` em `AcquisitionFailedError`.
      lastError: "sync-failed",
    });
    expect(
      (await readFreshness(db)).find((row) => row.source === "open_finance")
        ?.error,
    ).toBe("webhook-sync-failed");

    const r200 = await handlePluggyWebhook(
      new Request("http://test", {
        method: "POST",
        body: retryBody,
        headers: { "x-pluggy-signature": sign(retryBody, tSec + 5) },
      }),
      {
        readWebhookSecret: () => SECRET,
        readConfig: () => CONFIG,
        createClient: () =>
          makeClient({ lastUpdatedAt: "2026-12-09T10:00:00.000Z" }),
        db,
        now: () => new Date(t0.getTime() + 5000),
      },
    );
    expect(r200.status).toBe(200);
    expect(await r200.json()).toEqual({ ok: true, action: "synced" });
    // SPEC-119 CA4: a nova entrega reivindica o evento `failed` e soma uma tentativa.
    const [retriedRow] = await db
      .select()
      .from(openFinanceWebhookEvents)
      .where(eq(openFinanceWebhookEvents.eventId, EVENT_ID_2));
    expect(retriedRow).toMatchObject({
      status: "processed",
      attempts: 2,
      lastError: null,
    });
  });

  it("reconsulta dados antigos não renova frescor e timestamp ausente não fabrica now() (CA14/S02)", async () => {
    const originT1 = new Date("2026-12-01T10:00:00Z");
    const runNow1 = new Date("2026-12-09T10:00:00Z");

    // Primeira importação sem timestamp na origem -> importa investimentos, mas last_synced_at = null e não grava recordSuccess.
    const noTsResult = await syncConnection({
      userId: USER,
      itemId: ITEM_ID_2,
      config: CONFIG,
      db,
      client: makeClient({ lastUpdatedAt: undefined }),
      now: () => runNow1,
    });
    expect(noTsResult.acquired).toBe(true);
    expect(noTsResult.syncedAt).toBeNull();
    expect(noTsResult.connection.lastSyncedAt).toBeNull();

    // Chega snapshot com timestamp válido da origem -> grava originT1 (nunca runNow1).
    const withTs = await syncConnection({
      userId: USER,
      itemId: ITEM_ID_2,
      config: CONFIG,
      db,
      client: makeClient({ lastUpdatedAt: originT1.toISOString() }),
      now: () => runNow1,
    });
    expect(withTs.connection.lastSyncedAt?.toISOString()).toBe(
      originT1.toISOString(),
    );

    // Reconsulta no job com o mesmo originT1 -> conta como unchanged e não renova last_synced_at nem last_success_at.
    const summary = await runOpenFinanceSyncJob({
      readConfig: () => CONFIG,
      createClient: () => makeClient({ lastUpdatedAt: originT1.toISOString() }),
      db,
      now: () => new Date("2026-12-10T10:00:00Z"),
    });
    expect(summary).toEqual({
      processed: 1,
      acquired: 0,
      unchanged: 1,
      pending: 0,
      failed: 0,
      skipped: 0,
      rateLimited: false,
    });

    // Novo snapshot sem timestamp após já existir gravação válida é descartado como stale.
    const staleAfterValid = await syncConnection({
      userId: USER,
      itemId: ITEM_ID_2,
      config: CONFIG,
      db,
      client: makeClient({ lastUpdatedAt: undefined }),
      now: () => new Date("2026-12-10T11:00:00Z"),
    });
    expect(staleAfterValid.stale).toBe(true);
    expect(staleAfterValid.acquired).toBe(false);
    expect(staleAfterValid.connection.lastSyncedAt?.toISOString()).toBe(
      originT1.toISOString(),
    );
  });

  it("monotonicidade sob concorrência inclusive na primeira aquisição (CA16/S02)", async () => {
    const olderTs = new Date("2026-12-08T10:00:00Z");
    const newerTs = new Date("2026-12-09T10:00:00Z");

    let releaseOlderFetch!: () => void;
    const olderGate = new Promise<void>((resolve) => {
      releaseOlderFetch = resolve;
    });

    const olderClient = {
      getItem: async (id: string) => ({
        id,
        clientUserId: USER,
        status: "UPDATED",
        executionStatus: "SUCCESS",
        lastUpdatedAt: olderTs.toISOString(),
        connector: { id: 601, name: "Itaú", isSandbox: true },
      }),
      listInvestments: async () => {
        await olderGate;
        return {
          results: [
            {
              id: "inv-1",
              code: "BOVA11",
              name: "BOVA11",
              type: "ETF",
              balance: 500,
              amountOriginal: 500,
              currencyCode: "BRL",
            },
          ],
          total: 1,
          totalPages: 1,
        };
      },
    } as unknown as PluggyClient;

    const newerClient = makeClient({ lastUpdatedAt: newerTs.toISOString() }, [
      {
        id: "inv-1",
        code: "BOVA11",
        name: "BOVA11",
        type: "ETF",
        balance: 2000,
        amountOriginal: 2000,
        currencyCode: "BRL",
      },
    ]);

    const olderPromise = syncConnection({
      userId: USER,
      itemId: ITEM_ID_3,
      config: CONFIG,
      db,
      client: olderClient,
    });
    const newerResult = await syncConnection({
      userId: USER,
      itemId: ITEM_ID_3,
      config: CONFIG,
      db,
      client: newerClient,
    });
    expect(newerResult.acquired).toBe(true);

    releaseOlderFetch();
    const olderResult = await olderPromise;
    expect(olderResult.stale).toBe(true);
    expect(olderResult.acquired).toBe(false);

    const [conn] = await db.select().from(connections);
    expect(conn?.lastSyncedAt?.toISOString()).toBe(newerTs.toISOString());
    const [pos] = await db.select().from(positions);
    expect(pos?.valueCents).toBe(200_000);
  });

  it("job reconcilia sem PATCH, trata 429 após sucesso parcial e diferencia source_freshness (CA4/CA5/CA6/S03)", async () => {
    const t1 = new Date("2026-12-08T10:00:00Z");
    await syncConnection({
      userId: USER,
      itemId: ITEM_ID,
      config: CONFIG,
      db,
      client: makeClient({ lastUpdatedAt: t1.toISOString() }),
    });
    await syncConnection({
      userId: USER,
      itemId: ITEM_ID_2,
      config: CONFIG,
      db,
      client: makeClient({ lastUpdatedAt: t1.toISOString() }),
    });
    await syncConnection({
      userId: USER,
      itemId: ITEM_ID_3,
      config: CONFIG,
      db,
      client: makeClient({ lastUpdatedAt: t1.toISOString() }),
    });

    const t2 = new Date("2026-12-09T10:00:00Z");
    const runNow = new Date("2026-12-09T15:00:00Z");

    const rows = await db
      .select({ itemId: connections.itemId })
      .from(connections)
      .orderBy(connections.id);
    const firstId = rows[0]!.itemId;
    const secondId = rows[1]!.itemId;

    const rateLimitClient = {
      getItem: async (id: string) => {
        if (id === firstId) {
          return {
            id,
            clientUserId: USER,
            status: "UPDATED",
            executionStatus: "SUCCESS",
            lastUpdatedAt: t2.toISOString(),
            connector: { id: 601, name: "Itaú", isSandbox: true },
          };
        }
        if (id === secondId) {
          throw new PluggyApiError("get item", 429);
        }
        throw new Error("não deveria tentar o terceiro item após 429");
      },
      listInvestments: async () => ({
        results: [
          {
            id: "inv-1",
            code: "BOVA11",
            name: "BOVA11",
            type: "ETF",
            balance: 1800,
            amountOriginal: 1800,
            currencyCode: "BRL",
          },
        ],
        total: 1,
        totalPages: 1,
      }),
    } as unknown as PluggyClient;

    const partialSummary = await runOpenFinanceSyncJob({
      readConfig: () => CONFIG,
      createClient: () => rateLimitClient,
      db,
      now: () => runNow,
    });
    expect(partialSummary).toEqual({
      processed: 2,
      acquired: 1,
      unchanged: 0,
      pending: 0,
      failed: 1,
      skipped: 1,
      rateLimited: true,
    });

    // Sucesso parcial antes de 429: avança lastSuccessAt para t2 E marca error = "rate-limited".
    const freshness = await readFreshness(db);
    const ofFreshness = freshness.find((f) => f.source === "open_finance");
    expect(ofFreshness?.lastSuccessAt?.toISOString()).toBe(t2.toISOString());
    expect(ofFreshness?.lastAttemptAt?.toISOString()).toBe(
      runNow.toISOString(),
    );
    expect(ofFreshness?.error).toBe("rate-limited");
  });

  it.each([
    ["contas e cartões (SPEC-113 CA11)", {}, "failed"],
    [
      "só cartões autorizados (SPEC-115 CA9)",
      { products: ["INVESTMENTS", "CREDIT_CARDS"] },
      "not_authorized",
    ],
  ] as const)(
    "429 em /accounts com %s interrompe o lote e conta a conexão pelos investimentos",
    async (_, itemExtra, expectedAccountsStatus) => {
      const t1 = new Date("2026-12-08T10:00:00Z");
      for (const itemId of [ITEM_ID, ITEM_ID_2, ITEM_ID_3]) {
        await syncConnection({
          userId: USER,
          itemId,
          config: CONFIG,
          db,
          client: makeClient({ lastUpdatedAt: t1.toISOString() }),
        });
      }
      const rows = await db
        .select({ itemId: connections.itemId })
        .from(connections)
        .orderBy(connections.id);
      const firstId = rows[0]!.itemId;

      const t2 = new Date("2026-12-09T10:00:00Z");
      const getItem = vi.fn(async (id: string) => ({
        id,
        clientUserId: USER,
        status: "UPDATED",
        executionStatus: "SUCCESS",
        lastUpdatedAt: t2.toISOString(),
        connector: { id: 601, name: "Itaú", isSandbox: true },
        ...itemExtra,
      }));
      const client = {
        getItem,
        listInvestments: async () => ({
          results: [
            {
              id: "inv-1",
              code: "BOVA11",
              name: "BOVA11",
              type: "ETF",
              balance: 1800,
              amountOriginal: 1800,
              currencyCode: "BRL",
            },
          ],
          total: 1,
          totalPages: 1,
        }),
        listAccounts: async () => {
          throw new PluggyApiError("list accounts", 429);
        },
      } as unknown as PluggyClient;

      const summary = await runOpenFinanceSyncJob({
        readConfig: () => CONFIG,
        createClient: () => client,
        db,
        now: () => new Date("2026-12-09T15:00:00Z"),
      });
      expect(summary).toEqual({
        processed: 1,
        acquired: 1,
        unchanged: 0,
        pending: 0,
        failed: 0,
        skipped: 2,
        rateLimited: true,
      });
      expect(getItem).toHaveBeenCalledTimes(1);
      expect(getItem).toHaveBeenCalledWith(firstId);

      const [first] = await db
        .select({
          accountsStatus: connections.accountsStatus,
          creditCardsStatus: connections.creditCardsStatus,
        })
        .from(connections)
        .where(eq(connections.itemId, firstId));
      expect(first?.accountsStatus).toBe(expectedAccountsStatus);
      expect(first?.creditCardsStatus).toBe("failed");
      const freshness = await readFreshness(db);
      expect(freshness.find((f) => f.source === "open_finance")?.error).toBe(
        "rate-limited",
      );
    },
  );

  it("SPEC-116 CA11: 429 em /loans interrompe o lote e conta a conexão pelos investimentos", async () => {
    const t1 = new Date("2026-12-08T10:00:00Z");
    for (const itemId of [ITEM_ID, ITEM_ID_2, ITEM_ID_3]) {
      await syncConnection({
        userId: USER,
        itemId,
        config: CONFIG,
        db,
        client: makeClient({ lastUpdatedAt: t1.toISOString() }),
      });
    }
    const rows = await db
      .select({ itemId: connections.itemId })
      .from(connections)
      .orderBy(connections.id);
    const firstId = rows[0]!.itemId;

    const t2 = new Date("2026-12-09T10:00:00Z");
    const getItem = vi.fn(async (id: string) => ({
      id,
      clientUserId: USER,
      status: "UPDATED",
      executionStatus: "SUCCESS",
      lastUpdatedAt: t2.toISOString(),
      connector: { id: 601, name: "Itaú", isSandbox: true },
    }));
    const client = {
      getItem,
      listInvestments: async () => ({ results: [], total: 0, totalPages: 1 }),
      listAccounts: async () => ({ results: [], total: 0, totalPages: 1 }),
      listLoans: async () => {
        throw new PluggyApiError("list loans", 429);
      },
    } as unknown as PluggyClient;

    const summary = await runOpenFinanceSyncJob({
      readConfig: () => CONFIG,
      createClient: () => client,
      db,
      now: () => new Date("2026-12-09T15:00:00Z"),
    });
    expect(summary).toMatchObject({
      processed: 1,
      skipped: 2,
      rateLimited: true,
    });
    expect(getItem).toHaveBeenCalledTimes(1);
    expect(getItem).toHaveBeenCalledWith(firstId);
    const [first] = await db
      .select({
        accountsStatus: connections.accountsStatus,
        loansStatus: connections.loansStatus,
      })
      .from(connections)
      .where(eq(connections.itemId, firstId));
    expect(first).toEqual({ accountsStatus: "ok", loansStatus: "failed" });
  });

  it("SPEC-117 CA14: 429 em /v2/transactions interrompe o lote e conta a conexão pelos investimentos", async () => {
    const t1 = new Date("2026-12-08T10:00:00Z");
    for (const itemId of [ITEM_ID, ITEM_ID_2, ITEM_ID_3]) {
      await syncConnection({
        userId: USER,
        itemId,
        config: CONFIG,
        db,
        client: makeClient({ lastUpdatedAt: t1.toISOString() }),
      });
    }
    const rows = await db
      .select({ itemId: connections.itemId })
      .from(connections)
      .orderBy(connections.id);
    const firstId = rows[0]!.itemId;

    const t2 = new Date("2026-12-09T10:00:00Z");
    const getItem = vi.fn(async (id: string) => ({
      id,
      clientUserId: USER,
      status: "UPDATED",
      executionStatus: "SUCCESS",
      lastUpdatedAt: t2.toISOString(),
      connector: { id: 601, name: "Itaú", isSandbox: true },
    }));
    const listTransactions = vi.fn(async () => {
      throw new PluggyApiError("list transactions", 429);
    });
    const client = {
      getItem,
      listInvestments: async () => ({ results: [], total: 0, totalPages: 1 }),
      listAccounts: async () => ({
        results: [
          {
            id: "acc-1",
            type: "BANK",
            subtype: "CHECKING_ACCOUNT",
            name: "Conta",
            balance: 10,
            currencyCode: "BRL",
          },
          {
            id: "acc-2",
            type: "BANK",
            subtype: "SAVINGS_ACCOUNT",
            name: "Poupança",
            balance: 10,
            currencyCode: "BRL",
          },
        ],
        total: 2,
        totalPages: 1,
      }),
      listLoans: async () => ({ results: [], total: 0, totalPages: 1 }),
      listTransactions,
    } as unknown as PluggyClient;

    const summary = await runOpenFinanceSyncJob({
      readConfig: () => CONFIG,
      createClient: () => client,
      db,
      now: () => new Date("2026-12-09T15:00:00Z"),
    });
    expect(summary).toEqual({
      processed: 1,
      acquired: 1,
      unchanged: 0,
      pending: 0,
      failed: 0,
      skipped: 2,
      rateLimited: true,
    });
    expect(getItem).toHaveBeenCalledTimes(1);
    expect(getItem).toHaveBeenCalledWith(firstId);
    // O `429` na primeira conta interrompe também a segunda.
    expect(listTransactions).toHaveBeenCalledTimes(1);
    const [first] = await db
      .select({
        accountsStatus: connections.accountsStatus,
        transactionsStatus: connections.transactionsStatus,
      })
      .from(connections)
      .where(eq(connections.itemId, firstId));
    expect(first).toEqual({
      accountsStatus: "ok",
      transactionsStatus: "failed",
    });
    const freshness = await readFreshness(db);
    expect(freshness.find((f) => f.source === "open_finance")?.error).toBe(
      "rate-limited",
    );
  });
});

describe("claim do webhook com falhas gravadas (SPEC-119 CA4)", () => {
  async function rowOf(eventId: string) {
    const [row] = await db
      .select()
      .from(openFinanceWebhookEvents)
      .where(eq(openFinanceWebhookEvents.eventId, eventId));
    return row;
  }

  function claim(eventId: string, token: string, now: Date) {
    return claimWebhookEvent(db, {
      eventId,
      event: "item/updated",
      itemId: ITEM_ID,
      claimToken: token,
      now,
    });
  }

  it("RF-75: evento novo entra com attempts = 1; failed é reivindicado de novo e soma uma tentativa", async () => {
    const t0 = new Date("2026-12-13T10:00:00Z");
    const token1 = "10000000-0000-4000-8000-000000000011";
    const token2 = "10000000-0000-4000-8000-000000000012";
    expect(await claim(EVENT_ID_1, token1, t0)).toBe(true);
    expect(await rowOf(EVENT_ID_1)).toMatchObject({
      status: "processing",
      attempts: 1,
      lastError: null,
    });
    expect(
      await failWebhookEvent(db, {
        eventId: EVENT_ID_1,
        claimToken: token1,
        errorCode: "rate-limited",
      }),
    ).toBe(true);
    // Uma nova entrega logo depois já reivindica o evento `failed`.
    expect(await claim(EVENT_ID_1, token2, new Date(t0.getTime() + 1000))).toBe(
      true,
    );
    expect(await rowOf(EVENT_ID_1)).toMatchObject({
      status: "processing",
      attempts: 2,
      lastError: null,
      claimToken: token2,
    });
  });

  it("RF-75: processing dentro dos 300 s e processed continuam duplicate; processing vencido é reivindicado", async () => {
    const t0 = new Date("2026-12-13T10:00:00Z");
    const token1 = "10000000-0000-4000-8000-000000000021";
    const token2 = "10000000-0000-4000-8000-000000000022";
    const token3 = "10000000-0000-4000-8000-000000000023";
    expect(await claim(EVENT_ID_2, token1, t0)).toBe(true);
    expect(
      await claim(EVENT_ID_2, token2, new Date(t0.getTime() + 299_000)),
    ).toBe(false);
    expect((await rowOf(EVENT_ID_2))?.attempts).toBe(1);
    expect(
      await claim(EVENT_ID_2, token2, new Date(t0.getTime() + 300_000)),
    ).toBe(true);
    expect((await rowOf(EVENT_ID_2))?.attempts).toBe(2);
    expect(
      await completeWebhookEvent(db, {
        eventId: EVENT_ID_2,
        claimToken: token2,
        now: new Date(t0.getTime() + 301_000),
      }),
    ).toBe(true);
    expect(
      await claim(EVENT_ID_2, token3, new Date(t0.getTime() + 3_600_000)),
    ).toBe(false);
    expect(await rowOf(EVENT_ID_2)).toMatchObject({
      status: "processed",
      attempts: 2,
      lastError: null,
    });
  });
});
