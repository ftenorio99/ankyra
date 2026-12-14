import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { Database } from "../../db/client";
import {
  pluggyWebhookPayloadSchema,
  type PluggyWebhookResponse,
} from "../contracts/open-finance";
import {
  recordAttempt,
  recordFailure,
  recordSuccess,
} from "../market-data/freshness";
import { PluggyClient } from "./client";
import {
  readPluggyConfig,
  readPluggyWebhookSecret,
  type PluggyConfig,
} from "./config";
import { syncConnection } from "./connection";
import {
  claimWebhookEvent,
  completeWebhookEvent,
  failWebhookEvent,
  findConnectionByItemAndEnvironment,
  type WebhookErrorCode,
} from "./repository";
import { toWebhookErrorCode } from "./webhook-error-code";

const DEFAULT_TOLERANCE_SECONDS = 300;
const NO_STORE = { "Cache-Control": "no-store" };

const PENDING_STATUSES = new Set([
  "UPDATING",
  "WAITING_USER_INPUT",
  "WAITING_USER_ACTION",
]);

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

  const { event, eventId, itemId } = parsed.data;
  const claimToken = randomUUID();
  const claimed = await claimWebhookEvent(deps.db, {
    eventId,
    event,
    itemId,
    claimToken,
    now: now(),
    leaseSeconds: DEFAULT_TOLERANCE_SECONDS,
  });
  if (!claimed) {
    const duplicate: PluggyWebhookResponse = { ok: true, action: "duplicate" };
    return NextResponse.json(duplicate, { headers: NO_STORE });
  }

  const result = await processWebhookEvent(
    { config, createClient: deps.createClient, db: deps.db, now },
    { event, eventId, itemId, claimToken },
  );
  if (result.outcome === "failed") {
    return webhookError(
      503,
      "aquisicao-falhou",
      "Não foi possível adquirir os investimentos.",
    );
  }
  const response: PluggyWebhookResponse = { ok: true, action: result.outcome };
  return NextResponse.json(response, { headers: NO_STORE });
}

/** Dependências do processamento comum de um evento já reivindicado. */
export type ProcessWebhookDeps = {
  config: PluggyConfig;
  createClient: (config: PluggyConfig) => PluggyClient;
  db: Database;
  now: () => Date;
};

export type ProcessWebhookResult =
  | { outcome: "synced" | "ignored" }
  | { outcome: "failed"; errorCode: WebhookErrorCode };

/**
 * Processamento comum de um evento já reivindicado com `claimToken`, usado pelo
 * webhook e pelo reprocessamento (SPEC-119): busca a conexão por `itemId` e
 * ambiente, roda `syncConnection` (investimentos, contas, cartões, empréstimos
 * e transações), registra `source_freshness` e conclui o evento. Uma exceção
 * marca o evento como `failed` com o código curto, sem apagar a linha.
 */
export async function processWebhookEvent(
  deps: ProcessWebhookDeps,
  input: { event: string; eventId: string; itemId: string; claimToken: string },
): Promise<ProcessWebhookResult> {
  const { config, now } = deps;
  const { event, eventId, itemId, claimToken } = input;

  if (!HANDLED_ITEM_EVENTS.has(event)) {
    await completeWebhookEvent(deps.db, { eventId, claimToken, now: now() });
    return { outcome: "ignored" };
  }

  const connection = await findConnectionByItemAndEnvironment(
    deps.db,
    itemId,
    config.environment,
  );
  if (connection === null) {
    await completeWebhookEvent(deps.db, { eventId, claimToken, now: now() });
    return { outcome: "ignored" };
  }

  try {
    const client = deps.createClient(config);
    const result = await syncConnection({
      userId: connection.userId,
      itemId,
      config,
      client,
      db: deps.db,
      now,
    });
    const isPending =
      PENDING_STATUSES.has(result.connection.status) ||
      result.connection.executionStatus === "USER_AUTHORIZATION_PENDING";

    if (
      result.acquired &&
      !result.unchanged &&
      !result.stale &&
      result.syncedAt !== null
    ) {
      await recordSuccess(deps.db, {
        source: "open_finance",
        at: result.syncedAt,
        lastAttemptAt: now(),
        coversUntil: null,
      });
    } else if (
      result.unchanged ||
      result.stale ||
      (result.acquired && result.syncedAt === null) ||
      isPending
    ) {
      await recordAttempt(deps.db, {
        source: "open_finance",
        at: now(),
        clearError: result.unchanged,
      });
    } else {
      await recordFailure(deps.db, {
        source: "open_finance",
        at: now(),
        error: "webhook-sync-failed",
      });
    }

    await completeWebhookEvent(deps.db, { eventId, claimToken, now: now() });
  } catch (error) {
    const errorCode = toWebhookErrorCode(error);
    await failWebhookEvent(deps.db, { eventId, claimToken, errorCode }).catch(
      () => {
        // Melhor esforço: sem banco, o claim vence e a Pluggy tenta de novo.
      },
    );
    await recordFailure(deps.db, {
      source: "open_finance",
      at: now(),
      error: "webhook-sync-failed",
    }).catch(() => {
      // Melhor esforço.
    });
    return { outcome: "failed", errorCode };
  }

  return { outcome: "synced" };
}
