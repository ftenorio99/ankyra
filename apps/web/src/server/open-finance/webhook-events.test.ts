import { afterEach, describe, expect, it, vi } from "vitest";
import type { Database } from "../../db/client";
import {
  PluggyApiError,
  PluggyResponseError,
  type PluggyClient,
} from "./client";
import type { PluggyConfig } from "./config";
import {
  AcquisitionFailedError,
  EnvironmentIncompatibleError,
  ItemNotAuthorizedError,
  ItemNotFoundError,
} from "./connection";
import type { OpenFinanceDeps } from "./handlers";
import { ConnectionConflictError, type WebhookEventRow } from "./repository";
import {
  WEBHOOK_STUCK_AFTER_SECONDS,
  effectiveWebhookEventStatus,
  handleListWebhookEvents,
  handleReprocessWebhookEvent,
  toWebhookErrorCode,
  toWebhookEventDto,
} from "./webhook-events";

const CONFIG: PluggyConfig = {
  environment: "sandbox",
  apiBaseUrl: "https://api.pluggy.ai",
  clientId: "c",
  clientSecret: "s",
};
const EVENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ITEM_ID = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-12-13T17:20:00.000Z");

/** Banco que falha em qualquer acesso: prova que a rota não tocou nele. */
function untouchableDb(): { db: Database; touched: () => boolean } {
  let touched = false;
  const db = new Proxy(
    {},
    {
      get() {
        touched = true;
        throw new Error("banco não deveria ser usado");
      },
    },
  ) as Database;
  return { db, touched: () => touched };
}

function makeDeps(overrides: Partial<OpenFinanceDeps> = {}): OpenFinanceDeps {
  return {
    getUserId: async () => "user-1",
    readConfig: () => CONFIG,
    createClient: () => ({}) as PluggyClient,
    db: untouchableDb().db,
    now: () => NOW,
    ...overrides,
  };
}

function row(overrides: Partial<WebhookEventRow> = {}): WebhookEventRow {
  return {
    eventId: EVENT_ID,
    event: "item/updated",
    status: "processed",
    attempts: 1,
    lastError: null,
    claimedAt: new Date(NOW.getTime() - 60_000),
    receivedAt: new Date("2026-12-13T17:05:00.000Z"),
    itemId: ITEM_ID,
    connectorName: "Banco Exemplo",
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("toWebhookErrorCode (SPEC-119 CA2)", () => {
  it("RF-75: traduz cada exceção no código curto da tabela", () => {
    expect(toWebhookErrorCode(new PluggyApiError("get item", 429))).toBe(
      "rate-limited",
    );
    expect(toWebhookErrorCode(new PluggyApiError("get item", 500))).toBe(
      "provider-error",
    );
    expect(toWebhookErrorCode(new PluggyApiError("get item", 404))).toBe(
      "provider-error",
    );
    expect(toWebhookErrorCode(new PluggyResponseError("get item"))).toBe(
      "provider-error",
    );
    expect(toWebhookErrorCode(new ItemNotFoundError())).toBe("item-not-found");
    expect(toWebhookErrorCode(new ItemNotAuthorizedError())).toBe(
      "item-rejected",
    );
    expect(toWebhookErrorCode(new EnvironmentIncompatibleError())).toBe(
      "item-rejected",
    );
  });

  it("RF-75: qualquer outra exceção vira sync-failed", () => {
    for (const error of [
      new AcquisitionFailedError(429),
      new ConnectionConflictError(),
      new TypeError("fetch failed https://api.pluggy.ai/items/" + ITEM_ID),
      new Error("connection refused"),
      "texto",
      null,
      undefined,
    ]) {
      expect(toWebhookErrorCode(error)).toBe("sync-failed");
    }
  });
});

describe("estado efetivo do evento (SPEC-119 CA5)", () => {
  it("RF-75: processing há 15 min ou mais conta como failed / processing-timeout", () => {
    const stuck = row({
      status: "processing",
      claimedAt: new Date(NOW.getTime() - WEBHOOK_STUCK_AFTER_SECONDS * 1000),
    });
    expect(effectiveWebhookEventStatus(stuck, NOW)).toEqual({
      status: "failed",
      lastError: "processing-timeout",
    });
    const recent = row({
      status: "processing",
      claimedAt: new Date(NOW.getTime() - 899_000),
    });
    expect(effectiveWebhookEventStatus(recent, NOW)).toEqual({
      status: "processing",
      lastError: null,
    });
  });

  it("RF-75: failed mantém o código gravado e processed não tem motivo", () => {
    expect(
      effectiveWebhookEventStatus(
        row({ status: "failed", lastError: "provider-error" }),
        NOW,
      ),
    ).toEqual({ status: "failed", lastError: "provider-error" });
    expect(
      effectiveWebhookEventStatus(
        row({ claimedAt: new Date(NOW.getTime() - 86_400_000) }),
        NOW,
      ),
    ).toEqual({ status: "processed", lastError: null });
  });

  it("RF-75 / RNF-04: o DTO não traz itemId nem claimToken", () => {
    const dto = toWebhookEventDto(
      row({ status: "failed", lastError: "provider-error", attempts: 2 }),
      NOW,
    );
    expect(dto).toEqual({
      eventId: EVENT_ID,
      event: "item/updated",
      connectorName: "Banco Exemplo",
      receivedAt: "2026-12-13T17:05:00.000Z",
      status: "failed",
      attempts: 2,
      lastError: "provider-error",
    });
    expect(JSON.stringify(dto)).not.toContain(ITEM_ID);
  });
});

describe("rotas de eventos com dependências falsas (SPEC-119 CA9, CA13)", () => {
  it("RF-75: sem sessão, as duas rotas respondem 401 sem tocar no banco", async () => {
    const fake = untouchableDb();
    const deps = makeDeps({ getUserId: async () => null, db: fake.db });
    const list = await handleListWebhookEvents(deps);
    expect(list.status).toBe(401);
    expect((await list.json()).erro.codigo).toBe("nao-autenticado");
    const reprocess = await handleReprocessWebhookEvent(EVENT_ID, deps);
    expect(reprocess.status).toBe(401);
    expect((await reprocess.json()).erro.codigo).toBe("nao-autenticado");
    expect(fake.touched()).toBe(false);
  });

  it("RF-75: eventId que não é UUID responde 400 evento-invalido", async () => {
    const fake = untouchableDb();
    for (const value of ["nao-uuid", "", "1; DROP TABLE x", ITEM_ID + "x"]) {
      const response = await handleReprocessWebhookEvent(
        value,
        makeDeps({ db: fake.db }),
      );
      expect(response.status).toBe(400);
      expect((await response.json()).erro.codigo).toBe("evento-invalido");
    }
    expect(fake.touched()).toBe(false);
  });

  it("RF-75: sem credenciais da Pluggy, o reprocessamento responde 503 e a lista vem vazia", async () => {
    const fake = untouchableDb();
    const deps = makeDeps({ readConfig: () => null, db: fake.db });
    const reprocess = await handleReprocessWebhookEvent(EVENT_ID, deps);
    expect(reprocess.status).toBe(503);
    expect((await reprocess.json()).erro.codigo).toBe(
      "agregador-nao-configurado",
    );
    const list = await handleListWebhookEvents(deps);
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ events: [] });
    expect(fake.touched()).toBe(false);
  });

  it("RNF-04: nenhuma rota escreve em console", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map(
      (method) => vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const deps = makeDeps({ getUserId: async () => null });
    await handleListWebhookEvents(deps);
    await handleReprocessWebhookEvent("x", makeDeps());
    await handleReprocessWebhookEvent(
      EVENT_ID,
      makeDeps({ readConfig: () => null }),
    );
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
