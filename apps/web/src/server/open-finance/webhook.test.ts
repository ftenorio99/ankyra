import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "../../db/client";
import type { PluggyClient } from "./client";
import type { PluggyConfig } from "./config";
import {
  handlePluggyWebhook,
  verifyPluggyWebhookSignature,
  type WebhookDeps,
} from "./webhook";

const SECRET = "whsec_0123456789abcdef0123456789abcdef";
const ITEM_ID = "11111111-1111-4111-8111-111111111111";
const EVENT_ID = "22222222-2222-4222-8222-222222222222";
const NOW_SEC = 1_765_000_000;
const CONFIG: PluggyConfig = {
  environment: "sandbox",
  apiBaseUrl: "https://api.pluggy.ai",
  clientId: "c",
  clientSecret: "s",
};

function sign(rawBody: string, ts = NOW_SEC, secret = SECRET): string {
  const v1 = createHmac("sha256", secret)
    .update(`${ts}.${rawBody}`)
    .digest("hex");
  return `t=${ts},v1=${v1}`;
}

function makeDeps(overrides: Partial<WebhookDeps> = {}): WebhookDeps {
  return {
    readWebhookSecret: () => SECRET,
    readConfig: () => CONFIG,
    createClient: () => ({}) as unknown as PluggyClient,
    db: {} as Database,
    now: () => new Date(NOW_SEC * 1000),
    ...overrides,
  };
}

describe("verifyPluggyWebhookSignature (SPEC-85 CA1)", () => {
  it("aceita assinatura HMAC-SHA256 válida dentro de 300s (limite inclusivo)", () => {
    const rawBody = JSON.stringify({ event: "item/updated", itemId: ITEM_ID });
    expect(
      verifyPluggyWebhookSignature({
        rawBody,
        signatureHeader: sign(rawBody, NOW_SEC),
        secret: SECRET,
        nowSeconds: NOW_SEC,
      }),
    ).toBe(true);

    // Exatamente 300s de diferença é aceito.
    expect(
      verifyPluggyWebhookSignature({
        rawBody,
        signatureHeader: sign(rawBody, NOW_SEC - 300),
        secret: SECRET,
        nowSeconds: NOW_SEC,
      }),
    ).toBe(true);
  });

  it("rejeita assinatura inválida, header ausente/malformado ou diferença > 300s", () => {
    const rawBody = JSON.stringify({ event: "item/updated", itemId: ITEM_ID });
    expect(
      verifyPluggyWebhookSignature({
        rawBody,
        signatureHeader: null,
        secret: SECRET,
        nowSeconds: NOW_SEC,
      }),
    ).toBe(false);
    expect(
      verifyPluggyWebhookSignature({
        rawBody,
        signatureHeader: "invalido",
        secret: SECRET,
        nowSeconds: NOW_SEC,
      }),
    ).toBe(false);
    expect(
      verifyPluggyWebhookSignature({
        rawBody,
        signatureHeader: sign(rawBody, NOW_SEC - 301),
        secret: SECRET,
        nowSeconds: NOW_SEC,
      }),
    ).toBe(false);
    expect(
      verifyPluggyWebhookSignature({
        rawBody,
        signatureHeader: sign(`${rawBody} `, NOW_SEC),
        secret: SECRET,
        nowSeconds: NOW_SEC,
      }),
    ).toBe(false);
  });
});

describe("handlePluggyWebhook (SPEC-85 CA2)", () => {
  it("responde 503 sem segredo, 401 sem assinatura válida e 400 com payload inválido (inclusive sem eventId)", async () => {
    const body = JSON.stringify({
      event: "item/updated",
      eventId: EVENT_ID,
      itemId: ITEM_ID,
    });

    const r503 = await handlePluggyWebhook(
      new Request("http://test", { method: "POST", body }),
      makeDeps({ readWebhookSecret: () => null }),
    );
    expect(r503.status).toBe(503);

    const r401 = await handlePluggyWebhook(
      new Request("http://test", {
        method: "POST",
        body,
        headers: { "x-pluggy-signature": sign(body, NOW_SEC, "wrong") },
      }),
      makeDeps(),
    );
    expect(r401.status).toBe(401);

    const badJson = "{";
    const r400Json = await handlePluggyWebhook(
      new Request("http://test", {
        method: "POST",
        body: badJson,
        headers: { "x-pluggy-signature": sign(badJson) },
      }),
      makeDeps(),
    );
    expect(r400Json.status).toBe(400);

    for (const invalidObj of [
      { event: "item/updated", itemId: ITEM_ID }, // sem eventId
      {
        event: "item/updated",
        eventId: "nao-uuid",
        itemId: ITEM_ID,
      },
      {
        event: "item/updated",
        eventId: EVENT_ID,
        itemId: "<script>alert(1)</script>",
      },
    ]) {
      const badPayload = JSON.stringify(invalidObj);
      const r400Payload = await handlePluggyWebhook(
        new Request("http://test", {
          method: "POST",
          body: badPayload,
          headers: { "x-pluggy-signature": sign(badPayload) },
        }),
        makeDeps(),
      );
      expect(r400Payload.status).toBe(400);
    }
  });

  it("ignora evento não tratado com 200 após claim sem chamar cliente Pluggy", async () => {
    const body = JSON.stringify({
      event: "connector/status",
      eventId: EVENT_ID,
      itemId: ITEM_ID,
    });
    const spy = vi.fn();
    const fakeDb = {
      insert: () => ({
        values: () => ({
          onConflictDoUpdate: () => ({
            returning: async () => [{ eventId: EVENT_ID }],
          }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [{ eventId: EVENT_ID }],
          }),
        }),
      }),
    } as unknown as Database;
    const res = await handlePluggyWebhook(
      new Request("http://test", {
        method: "POST",
        body,
        headers: { "x-pluggy-signature": sign(body) },
      }),
      makeDeps({
        db: fakeDb,
        createClient: spy as unknown as WebhookDeps["createClient"],
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, action: "ignored" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("retorna 200 duplicate imediatamente quando claimWebhookEvent retorna falso (CA11/CA15)", async () => {
    const body = JSON.stringify({
      event: "item/updated",
      eventId: EVENT_ID,
      itemId: ITEM_ID,
    });
    const spy = vi.fn();
    const fakeDb = {
      insert: () => ({
        values: () => ({
          onConflictDoUpdate: () => ({
            returning: async () => [],
          }),
        }),
      }),
    } as unknown as Database;
    const res = await handlePluggyWebhook(
      new Request("http://test", {
        method: "POST",
        body,
        headers: { "x-pluggy-signature": sign(body) },
      }),
      makeDeps({
        db: fakeDb,
        createClient: spy as unknown as WebhookDeps["createClient"],
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, action: "duplicate" });
    expect(spy).not.toHaveBeenCalled();
  });
});
