import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { Database } from "../../db/client";
import {
  pluggyWebhookPayloadSchema,
  type PluggyWebhookResponse,
} from "../contracts/open-finance";
import { recordFailure, recordSuccess } from "../market-data/freshness";
import { PluggyClient } from "./client";
import {
  readPluggyConfig,
  readPluggyWebhookSecret,
  type PluggyConfig,
} from "./config";
import { syncConnection } from "./connection";
import { findConnectionByItemAndEnvironment } from "./repository";

const DEFAULT_TOLERANCE_SECONDS = 300;
const NO_STORE = { "Cache-Control": "no-store" };

const HANDLED_ITEM_EVENTS = new Set([
  "item/updated",
  "item/created",
  "item/error",
  "item/waiting_user_input",
  "item/login_succeeded",
]);

export type VerifySignatureInput = {
  rawBody: string;
  signatureHeader: string | null;
  secret: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
};

/**
 * Valida a assinatura HMAC-SHA256 da Pluggy (`X-Pluggy-Signature: t=<unix>,v1=<hex>`),
 * aplicando janela anti-replay de 5 minutos (`300s`, limite inclusivo).
 */
export function verifyPluggyWebhookSignature(
  input: VerifySignatureInput,
): boolean {
  const { rawBody, signatureHeader, secret } = input;
  if (!signatureHeader || !secret) return false;

  let timestampStr: string | null = null;
  let signatureHex: string | null = null;
  for (const part of signatureHeader.split(",")) {
    const trimmed = part.trim();
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    if (key === "t") timestampStr = value;
    else if (key === "v1") signatureHex = value;
  }

  if (!timestampStr || !signatureHex) return false;
  if (!/^\d+$/.test(timestampStr)) return false;
  if (!/^[0-9a-f]+$/i.test(signatureHex)) return false;

  const timestamp = Number(timestampStr);
  const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = input.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  if (Math.abs(nowSeconds - timestamp) > tolerance) return false;

  const expectedHex = createHmac("sha256", secret)
    .update(`${timestampStr}.${rawBody}`)
    .digest("hex");

  const actualBuf = Buffer.from(signatureHex.toLowerCase(), "utf8");
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

export type WebhookDeps = {
  readWebhookSecret: () => string | null;
  readConfig: () => PluggyConfig | null;
  createClient: (config: PluggyConfig) => PluggyClient;
  db: Database;
  now?: () => Date;
};

function webhookError(
  status: number,
  codigo: string,
  mensagem: string,
): Response {
  return NextResponse.json(
    { erro: { codigo, mensagem } },
    { status, headers: NO_STORE },
  );
}

export function defaultWebhookDeps(): WebhookDeps {
  return {
    readWebhookSecret: () => readPluggyWebhookSecret(),
    readConfig: () => readPluggyConfig(),
    createClient: (config) => new PluggyClient(config),
    db: undefined as unknown as Database,
    now: () => new Date(),
  };
}

/**
 * `POST /api/open-finance/webhook`: autentica via HMAC-SHA256 com o corpo bruto,
 * valida o payload e dispara reconsulta segura via `syncConnection`.
 */
export async function handlePluggyWebhook(
  request: Request,
  deps: WebhookDeps,
): Promise<Response> {
  const secret = deps.readWebhookSecret();
  if (secret === null) {
    return webhookError(
      503,
      "webhook-nao-configurado",
      "O segredo do webhook não está configurado.",
    );
  }

  const rawBody = await request.text();
  const now = deps.now ?? (() => new Date());
  const nowSeconds = Math.floor(now().getTime() / 1000);

  if (
    !verifyPluggyWebhookSignature({
      rawBody,
      signatureHeader: request.headers.get("x-pluggy-signature"),
      secret,
      nowSeconds,
    })
  ) {
    return webhookError(401, "assinatura-invalida", "Assinatura inválida.");
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(rawBody);
  } catch {
    return webhookError(
      400,
      "json-invalido",
      "O corpo da requisição não é um JSON válido.",
    );
  }

  const parsed = pluggyWebhookPayloadSchema.safeParse(rawJson);
  if (!parsed.success) {
    return webhookError(
      400,
      "payload-invalido",
      "O payload do webhook é inválido.",
    );
  }

  const config = deps.readConfig();
  if (config === null) {
    return webhookError(
      503,
      "agregador-nao-configurado",
      "O agregador não está configurado.",
    );
  }

  const { event, itemId } = parsed.data;
  if (!HANDLED_ITEM_EVENTS.has(event)) {
    const ignored: PluggyWebhookResponse = { ok: true, action: "ignored" };
    return NextResponse.json(ignored, { headers: NO_STORE });
  }

  const connection = await findConnectionByItemAndEnvironment(
    deps.db,
    itemId,
    config.environment,
  );
  if (connection === null) {
    const ignored: PluggyWebhookResponse = { ok: true, action: "ignored" };
    return NextResponse.json(ignored, { headers: NO_STORE });
  }

  const client = deps.createClient(config);
  try {
    const result = await syncConnection({
      userId: connection.userId,
      itemId,
      config,
      client,
      db: deps.db,
      now,
    });
    if (result.acquired) {
      await recordSuccess(deps.db, {
        source: "open_finance",
        at: now(),
        coversUntil: null,
      });
    }
  } catch {
    await recordFailure(deps.db, {
      source: "open_finance",
      at: now(),
      error: "webhook-sync-failed",
    }).catch(() => {
      // Melhor esforço.
    });
    return webhookError(
      503,
      "aquisicao-falhou",
      "Não foi possível adquirir os investimentos.",
    );
  }

  const synced: PluggyWebhookResponse = { ok: true, action: "synced" };
  return NextResponse.json(synced, { headers: NO_STORE });
}
