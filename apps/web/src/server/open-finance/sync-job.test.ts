import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  connections,
  investments,
  positions,
  sourceFreshness,
} from "../../db/schema";
import { readFreshness } from "../market-data/freshness";
import type { PluggyClient, PluggyResource } from "./client";
import type { PluggyConfig } from "./config";
import { syncConnection } from "./connection";
import { runOpenFinanceSyncJob } from "./sync-job";
import { handlePluggyWebhook } from "./webhook";

const db = getDb();
const USER = "sync-job-test-user";
const ITEM_ID = "11111111-1111-4111-8111-111111111111";
const UNKNOWN_ITEM_ID = "99999999-9999-4999-8999-999999999999";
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
    updateItem: vi.fn(async () => ({ id: ITEM_ID })),
    getItem: async () => ({
      id: ITEM_ID,
      clientUserId: USER,
      status: "UPDATED",
      executionStatus: "SUCCESS",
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
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'sync@example.test')`,
  );
});

afterEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(sql`DELETE FROM source_freshness`);
});

describe("sync-job e webhook no banco (SPEC-85 CA3–CA6)", () => {
  it("webhook item/updated sincroniza, atualiza last_synced_at e source_freshness, e preserva mapeamento manual (CA3/CA6)", async () => {
    const t1 = new Date("2026-12-08T12:00:00Z");
    await syncConnection({
      userId: USER,
      itemId: ITEM_ID,
      config: CONFIG,
      db,
      client: makeClient(),
      now: () => t1,
    });

    // Marca manualmente como CDI para testar preservação em webhook posterior.
    await db
      .update(investments)
      .set({
        mappingStatus: "mapped",
        mappingSource: "manual",
        assetClass: "CDI",
      })
      .where(eq(investments.userId, USER));

    const t2 = new Date("2026-12-09T12:00:00Z");
    const t2Sec = Math.floor(t2.getTime() / 1000);
    const body = JSON.stringify({ event: "item/updated", itemId: ITEM_ID });

    const res = await handlePluggyWebhook(
      new Request("http://test", {
        method: "POST",
        body,
        headers: { "x-pluggy-signature": sign(body, t2Sec) },
      }),
      {
        readWebhookSecret: () => SECRET,
        readConfig: () => CONFIG,
        createClient: () =>
          makeClient({}, [
            {
              id: "inv-1",
              code: "BOVA11",
              name: "BOVA11",
              type: "ETF",
              balance: 1500,
              amountOriginal: 1500,
              currencyCode: "BRL",
            },
          ]),
        db,
        now: () => t2,
      },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, action: "synced" });

    const [conn] = await db.select().from(connections);
    expect(conn?.lastSyncedAt?.toISOString()).toBe(t2.toISOString());

    const [inv] = await db.select().from(investments);
    expect(inv?.mappingSource).toBe("manual");
    expect(inv?.assetClass).toBe("CDI");

    const [pos] = await db.select().from(positions);
    expect(pos?.valueCents).toBe(150_000);

    const freshness = await readFreshness(db);
    const ofFreshness = freshness.find((f) => f.source === "open_finance");
    expect(ofFreshness?.lastSuccessAt?.toISOString()).toBe(t2.toISOString());

    // itemId desconhecido retorna 200 ignorado sem criar conexão.
    const unknownBody = JSON.stringify({
      event: "item/updated",
      itemId: UNKNOWN_ITEM_ID,
    });
    const resUnknown = await handlePluggyWebhook(
      new Request("http://test", {
        method: "POST",
        body: unknownBody,
        headers: { "x-pluggy-signature": sign(unknownBody, t2Sec) },
      }),
      {
        readWebhookSecret: () => SECRET,
        readConfig: () => CONFIG,
        createClient: () => makeClient(),
        db,
        now: () => t2,
      },
    );
    expect(resUnknown.status).toBe(200);
    expect(await resUnknown.json()).toEqual({ ok: true, action: "ignored" });
    expect(await db.select().from(connections)).toHaveLength(1);
  });

  it("job periódico chama PATCH /items/{id} e preserva last_synced_at/last_success_at quando Pluggy responde UPDATING (CA4/CA5)", async () => {
    const t1 = new Date("2026-12-08T10:00:00Z");
    const firstClient = makeClient();
    await runOpenFinanceSyncJob({
      readConfig: () => CONFIG,
      createClient: () => firstClient,
      db,
      now: () => t1,
    });
    // Sem conexões ainda: processed 0.
    expect(await db.select().from(sourceFreshness)).toHaveLength(0);

    // Cria conexão com aquisição completa em t1.
    await syncConnection({
      userId: USER,
      itemId: ITEM_ID,
      config: CONFIG,
      db,
      client: firstClient,
      now: () => t1,
    });

    // Job em t2: atualiza e adquire.
    const t2 = new Date("2026-12-09T10:00:00Z");
    const okClient = makeClient();
    const okSummary = await runOpenFinanceSyncJob({
      readConfig: () => CONFIG,
      createClient: () => okClient,
      db,
      now: () => t2,
    });
    expect(okSummary).toEqual({
      processed: 1,
      acquired: 1,
      pending: 0,
      failed: 0,
    });
    expect(
      (okClient as unknown as { updateItem: ReturnType<typeof vi.fn> })
        .updateItem,
    ).toHaveBeenCalledWith(ITEM_ID);

    // Job em t3: Pluggy responde UPDATING (assíncrono) -> preserva t2 em last_synced_at e source_freshness.
    const t3 = new Date("2026-12-09T18:00:00Z");
    const updatingClient = makeClient({
      status: "UPDATING",
      executionStatus: "IN_PROGRESS",
    });
    const pendingSummary = await runOpenFinanceSyncJob({
      readConfig: () => CONFIG,
      createClient: () => updatingClient,
      db,
      now: () => t3,
    });
    expect(pendingSummary).toEqual({
      processed: 1,
      acquired: 0,
      pending: 1,
      failed: 0,
    });

    const [conn] = await db.select().from(connections);
    expect(conn?.status).toBe("UPDATING");
    expect(conn?.lastSyncedAt?.toISOString()).toBe(t2.toISOString());

    const freshness = await readFreshness(db);
    const ofFreshness = freshness.find((f) => f.source === "open_finance");
    expect(ofFreshness?.lastSuccessAt?.toISOString()).toBe(t2.toISOString());
  });
});
