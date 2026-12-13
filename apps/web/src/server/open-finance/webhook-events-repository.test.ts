import { createHmac } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "../../db/client";
import {
  investments,
  openFinanceWebhookEvents,
  positions,
} from "../../db/schema";
import { readFreshness } from "../market-data/freshness";
import type { PluggyClient, PluggyResource } from "./client";
import { PluggyApiError } from "./client";
import type { PluggyConfig } from "./config";
import { syncConnection } from "./connection";
import type { OpenFinanceDeps } from "./handlers";
import {
  claimWebhookEvent,
  completeWebhookEvent,
  failWebhookEvent,
} from "./repository";
import { handlePluggyWebhook } from "./webhook";
import {
  handleListWebhookEvents,
  handleReprocessWebhookEvent,
} from "./webhook-events";

// SPEC-119: eventos do webhook com falha gravada, listagem e reprocessamento,
// no banco de teste e com a Pluggy falsa (sem rede).

const db = getDb();
const USER = "webhook-events-user";
const OTHER_USER = "webhook-events-other";
const ITEM_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ITEM = "22222222-2222-4222-8222-222222222222";
const PRODUCTION_ITEM = "33333333-3333-4333-8333-333333333333";
const UNKNOWN_ITEM = "99999999-9999-4999-8999-999999999999";
const EVENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_USER_EVENT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PRODUCTION_EVENT = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const UNKNOWN_EVENT = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const MISSING_EVENT = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const SECRET = "whsec_0123456789abcdef0123456789abcdef";
const CONNECTOR_NAME = "Banco Exemplo";
const CONFIG: PluggyConfig = {
  environment: "sandbox",
  apiBaseUrl: "https://api.pluggy.ai",
  clientId: "c",
  clientSecret: "s",
};
const T0 = new Date("2026-12-13T17:00:00.000Z");

function at(seconds: number): Date {
  return new Date(T0.getTime() + seconds * 1000);
}

const INVESTMENTS: PluggyResource[] = [
  {
    id: "inv-1",
    code: "BOVA11",
    name: "BOVA11",
    type: "ETF",
    balance: 1000,
    amountOriginal: 1000,
    currencyCode: "BRL",
  },
];

type CountingClient = PluggyClient & { calls: () => number };

/** Pluggy falsa que responde bem; conta as chamadas a `getItem`. */
function okClient(delayMs = 0): CountingClient {
  let calls = 0;
  return {
    calls: () => calls,
    getItem: async (id: string) => {
      calls += 1;
      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
      return {
        id,
        clientUserId: USER,
        status: "UPDATED",
        executionStatus: "SUCCESS",
        lastUpdatedAt: "2026-12-12T12:00:00.000Z",
        connector: { id: 601, name: CONNECTOR_NAME, isSandbox: true },
      };
    },
    listInvestments: async () => ({
      results: INVESTMENTS,
      total: INVESTMENTS.length,
      totalPages: 1,
    }),
  } as unknown as CountingClient;
}

/** Pluggy falsa que não reconhece o item (404). */
function notFoundClient(): CountingClient {
  let calls = 0;
  return {
    calls: () => calls,
    getItem: async () => {
      calls += 1;
      throw new PluggyApiError("get item", 404);
    },
  } as unknown as CountingClient;
}

function deps(
  client: PluggyClient,
  overrides: Partial<OpenFinanceDeps> = {},
): OpenFinanceDeps {
  return {
    getUserId: async () => USER,
    readConfig: () => CONFIG,
    createClient: () => client,
    db,
    now: () => T0,
    ...overrides,
  };
}

async function insertEvent(values: {
  eventId: string;
  itemId?: string;
  event?: string;
  status: "processing" | "processed" | "failed";
  attempts?: number;
  lastError?: string | null;
  claimedAt?: Date;
  receivedAt?: Date;
  claimToken?: string;
}) {
  await db.insert(openFinanceWebhookEvents).values({
    eventId: values.eventId,
    event: values.event ?? "item/updated",
    itemId: values.itemId ?? ITEM_ID,
    status: values.status,
    claimToken: values.claimToken ?? "00000000-0000-4000-8000-000000000001",
    claimedAt: values.claimedAt ?? T0,
    receivedAt: values.receivedAt ?? T0,
    attempts: values.attempts ?? 1,
    lastError:
      values.lastError === undefined
        ? values.status === "failed"
          ? "provider-error"
          : null
        : values.lastError,
  });
}

async function eventRow(eventId: string) {
  const [row] = await db
    .select()
    .from(openFinanceWebhookEvents)
    .where(eq(openFinanceWebhookEvents.eventId, eventId));
  return row;
}

async function counts() {
  const inv = await db.select().from(investments);
  const pos = await db.select().from(positions);
  return { investments: inv.length, positions: pos.length };
}

async function seedConnections() {
  // Conexão do usuário com um investimento já importado.
  await syncConnection({
    userId: USER,
    itemId: ITEM_ID,
    config: CONFIG,
    db,
    client: okClient(),
    now: () => T0,
  });
  await db.execute(
    sql`INSERT INTO connections (user_id, item_id, environment, status, connector_name) VALUES (${OTHER_USER}, ${OTHER_USER_ITEM}, 'sandbox', 'UPDATED', 'Banco de Outro')`,
  );
  await db.execute(
    sql`INSERT INTO connections (user_id, item_id, environment, status, connector_name) VALUES (${USER}, ${PRODUCTION_ITEM}, 'production', 'UPDATED', 'Banco Produção')`,
  );
}

// O índice `single_user` garante um único usuário no produto; para o caso de
// "evento de outro usuário", o teste o remove e o recria no fim de cada caso.
beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(sql`DROP INDEX IF EXISTS "single_user"`);
  await db.execute(sql`DELETE FROM source_freshness`);
  await db.execute(sql`DELETE FROM open_finance_webhook_events`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'eventos@example.test'), (${OTHER_USER}, 'Outro', 'outro@example.test')`,
  );
  await seedConnections();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`CREATE UNIQUE INDEX IF NOT EXISTS "single_user" ON "user" ((true))`,
  );
  await db.execute(sql`DELETE FROM source_freshness`);
  await db.execute(sql`DELETE FROM open_finance_webhook_events`);
});

function sign(rawBody: string, ts: number): string {
  const v1 = createHmac("sha256", SECRET)
    .update(`${ts}.${rawBody}`)
    .digest("hex");
  return `t=${ts},v1=${v1}`;
}

describe("webhook grava a falha (SPEC-119 CA3, CA13)", () => {
  it("RF-75: syncConnection lançando erro grava failed com código e tentativa, mantém a linha e responde 503", async () => {
    const body = JSON.stringify({
      event: "item/updated",
      eventId: EVENT_ID,
      itemId: ITEM_ID,
    });
    const spies = (["log", "info", "warn", "error", "debug"] as const).map(
      (method) => vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const response = await handlePluggyWebhook(
      new Request("http://test", {
        method: "POST",
        body,
        headers: {
          "x-pluggy-signature": sign(body, Math.floor(T0.getTime() / 1000)),
        },
      }),
      {
        readWebhookSecret: () => SECRET,
        readConfig: () => CONFIG,
        createClient: () => notFoundClient(),
        db,
        now: () => T0,
      },
    );
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(text).toContain("aquisicao-falhou");
    expect(text).not.toContain(ITEM_ID);

    const row = await eventRow(EVENT_ID);
    expect(row).toMatchObject({
      status: "failed",
      attempts: 1,
      lastError: "item-not-found",
    });
    expect(
      (await readFreshness(db)).find((f) => f.source === "open_finance")?.error,
    ).toBe("webhook-sync-failed");
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe("listagem dos eventos (SPEC-119 CA5, CA10, CA13)", () => {
  it("RF-75: devolve no máximo 50 eventos do usuário no ambiente, do mais novo ao mais antigo, sem itemId nem claimToken", async () => {
    for (let index = 0; index < 55; index += 1) {
      const suffix = index.toString(16).padStart(12, "0");
      await insertEvent({
        eventId: `00000000-0000-4000-8000-${suffix}`,
        status: "processed",
        receivedAt: at(index * 60),
      });
    }
    await insertEvent({
      eventId: OTHER_USER_EVENT,
      itemId: OTHER_USER_ITEM,
      status: "failed",
      receivedAt: at(10_000),
    });
    await insertEvent({
      eventId: PRODUCTION_EVENT,
      itemId: PRODUCTION_ITEM,
      status: "failed",
      receivedAt: at(10_000),
    });
    await insertEvent({
      eventId: UNKNOWN_EVENT,
      itemId: UNKNOWN_ITEM,
      status: "failed",
      receivedAt: at(10_000),
    });

    const response = await handleListWebhookEvents(
      deps(okClient(), { now: () => at(4000) }),
    );
    expect(response.status).toBe(200);
    const text = await response.text();
    const { events } = JSON.parse(text) as {
      events: Array<Record<string, unknown>>;
    };
    expect(events).toHaveLength(50);
    expect(events[0]?.eventId).toBe("00000000-0000-4000-8000-000000000036");
    expect(events[0]).toEqual({
      eventId: "00000000-0000-4000-8000-000000000036",
      event: "item/updated",
      connectorName: CONNECTOR_NAME,
      receivedAt: at(54 * 60).toISOString(),
      status: "processed",
      attempts: 1,
      lastError: null,
    });
    const received = events.map((event) => String(event.receivedAt));
    expect([...received].sort().reverse()).toEqual(received);
    const ids = events.map((event) => event.eventId);
    for (const foreign of [OTHER_USER_EVENT, PRODUCTION_EVENT, UNKNOWN_EVENT]) {
      expect(ids).not.toContain(foreign);
    }
    for (const secret of [
      ITEM_ID,
      "itemId",
      "claimToken",
      "00000000-0000-4000-8000-000000000001",
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it("RF-75: processing há 15 min aparece como failed / processing-timeout; com 14 min 59 s, como processing", async () => {
    await insertEvent({ eventId: EVENT_ID, status: "processing" });
    const read = async (seconds: number) => {
      const response = await handleListWebhookEvents(
        deps(okClient(), { now: () => at(seconds) }),
      );
      const { events } = (await response.json()) as {
        events: Array<{ status: string; lastError: string | null }>;
      };
      return events[0];
    };
    expect(await read(899)).toMatchObject({
      status: "processing",
      lastError: null,
    });
    expect(await read(900)).toMatchObject({
      status: "failed",
      lastError: "processing-timeout",
    });
    // A regra é de leitura: o GET não escreve.
    expect((await eventRow(EVENT_ID))?.status).toBe("processing");
  });
});

describe("reprocessamento (SPEC-119 CA5–CA9, CA13)", () => {
  it("RF-75: reprocessar um evento failed roda o processamento do webhook e responde 200 com processed", async () => {
    await insertEvent({ eventId: EVENT_ID, status: "failed", attempts: 2 });
    const before = await counts();
    const client = okClient();
    const response = await handleReprocessWebhookEvent(
      EVENT_ID,
      deps(client, { now: () => at(60) }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      event: {
        eventId: EVENT_ID,
        event: "item/updated",
        connectorName: CONNECTOR_NAME,
        receivedAt: T0.toISOString(),
        status: "processed",
        attempts: 3,
        lastError: null,
      },
    });
    expect(client.calls()).toBe(1);
    const freshness = (await readFreshness(db)).find(
      (f) => f.source === "open_finance",
    );
    expect(freshness?.lastAttemptAt?.toISOString()).toBe(at(60).toISOString());
    expect(await counts()).toEqual(before);
    expect(JSON.stringify(body)).not.toContain(ITEM_ID);
  });

  it("RF-75: reprocessamento que falha de novo responde 200 com o evento failed e o código real", async () => {
    await insertEvent({ eventId: EVENT_ID, status: "failed" });
    const response = await handleReprocessWebhookEvent(
      EVENT_ID,
      deps(notFoundClient(), { now: () => at(60) }),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).event).toMatchObject({
      status: "failed",
      attempts: 2,
      lastError: "item-not-found",
    });
    expect(await eventRow(EVENT_ID)).toMatchObject({
      status: "failed",
      lastError: "item-not-found",
    });
  });

  it("RF-75: evento processed ou processing recente responde 409 sem chamar a Pluggy nem mudar a linha", async () => {
    await insertEvent({ eventId: EVENT_ID, status: "processed" });
    await insertEvent({
      eventId: OTHER_USER_EVENT,
      status: "processing",
      claimedAt: at(-899),
    });
    for (const eventId of [EVENT_ID, OTHER_USER_EVENT]) {
      const before = await eventRow(eventId);
      const client = okClient();
      const response = await handleReprocessWebhookEvent(eventId, deps(client));
      expect(response.status).toBe(409);
      expect((await response.json()).erro.codigo).toBe(
        "evento-nao-reprocessavel",
      );
      expect(client.calls()).toBe(0);
      expect(await eventRow(eventId)).toEqual(before);
    }
  });

  it("RF-75: evento preso há 15 min aceita reprocessamento; o executor antigo não muda o estado do novo", async () => {
    const oldToken = "00000000-0000-4000-8000-0000000000aa";
    expect(
      await claimWebhookEvent(db, {
        eventId: EVENT_ID,
        event: "item/updated",
        itemId: ITEM_ID,
        claimToken: oldToken,
        now: T0,
      }),
    ).toBe(true);
    const response = await handleReprocessWebhookEvent(
      EVENT_ID,
      deps(okClient(), { now: () => at(900) }),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).event).toMatchObject({
      status: "processed",
      attempts: 2,
      lastError: null,
    });
    // O executor antigo termina depois: o fencing por claim_token o barra.
    expect(
      await failWebhookEvent(db, {
        eventId: EVENT_ID,
        claimToken: oldToken,
        errorCode: "sync-failed",
      }),
    ).toBe(false);
    expect(
      await completeWebhookEvent(db, {
        eventId: EVENT_ID,
        claimToken: oldToken,
        now: at(901),
      }),
    ).toBe(false);
    expect(await eventRow(EVENT_ID)).toMatchObject({
      status: "processed",
      attempts: 2,
      lastError: null,
    });
  });

  it("RF-75: dois reprocessamentos simultâneos: um 200 e outro 409; de novo depois do sucesso, 409; sem duplicar dados", async () => {
    await insertEvent({ eventId: EVENT_ID, status: "failed" });
    const before = await counts();
    expect(before.investments).toBe(1);
    const client = okClient(50);
    const [first, second] = await Promise.all([
      handleReprocessWebhookEvent(EVENT_ID, deps(client)),
      handleReprocessWebhookEvent(EVENT_ID, deps(client)),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect(client.calls()).toBe(1);
    const again = await handleReprocessWebhookEvent(EVENT_ID, deps(client));
    expect(again.status).toBe(409);
    expect(await counts()).toEqual(before);
    expect(await eventRow(EVENT_ID)).toMatchObject({
      status: "processed",
      attempts: 2,
    });
  });

  it("RF-75: evento inexistente, de outro usuário ou de outro ambiente responde 404 igual", async () => {
    await insertEvent({
      eventId: OTHER_USER_EVENT,
      itemId: OTHER_USER_ITEM,
      status: "failed",
    });
    await insertEvent({
      eventId: PRODUCTION_EVENT,
      itemId: PRODUCTION_ITEM,
      status: "failed",
    });
    await insertEvent({
      eventId: UNKNOWN_EVENT,
      itemId: UNKNOWN_ITEM,
      status: "failed",
    });
    const bodies = new Set<string>();
    for (const eventId of [
      MISSING_EVENT,
      OTHER_USER_EVENT,
      PRODUCTION_EVENT,
      UNKNOWN_EVENT,
    ]) {
      const client = okClient();
      const response = await handleReprocessWebhookEvent(eventId, deps(client));
      expect(response.status).toBe(404);
      const text = await response.text();
      bodies.add(text);
      expect(client.calls()).toBe(0);
      for (const secret of [OTHER_USER_ITEM, PRODUCTION_ITEM, "Banco"]) {
        expect(text).not.toContain(secret);
      }
    }
    expect(bodies.size).toBe(1);
    expect(JSON.parse([...bodies][0]!).erro.codigo).toBe(
      "evento-nao-encontrado",
    );
    // A linha de outro usuário continua intacta.
    expect(await eventRow(OTHER_USER_EVENT)).toMatchObject({
      status: "failed",
      attempts: 1,
    });
  });

  it("RNF-04: last_error só aceita códigos da lista; nada de mensagem de exceção", async () => {
    await insertEvent({ eventId: EVENT_ID, status: "failed" });
    await expect(
      db.execute(
        sql`UPDATE open_finance_webhook_events SET last_error = 'Pluggy request failed for get item with status 500' WHERE event_id = ${EVENT_ID}`,
      ),
    ).rejects.toThrow();
    await handleReprocessWebhookEvent(
      EVENT_ID,
      deps(notFoundClient(), { now: () => at(60) }),
    );
    const row = await eventRow(EVENT_ID);
    expect(row?.lastError).toBe("item-not-found");
    expect(JSON.stringify(row)).not.toContain("Pluggy request failed");
  });
});
