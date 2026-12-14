import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  webhookEventIdParamSchema,
  type WebhookEventDto,
  type WebhookEventErrorCode,
  type WebhookEventReprocessedResponse,
  type WebhookEventsErrorCode,
  type WebhookEventsResponse,
} from "../contracts/open-finance";
import type { OpenFinanceDeps } from "./handlers";
import {
  claimWebhookEventForReprocess,
  findWebhookEventForUser,
  listWebhookEventsForUser,
  type WebhookEventRow,
} from "./repository";
import { processWebhookEvent } from "./webhook";

export { toWebhookErrorCode } from "./webhook-error-code";

/**
 * Um evento em `processing` há 15 min ou mais conta como falha
 * (`processing-timeout`), na leitura. Fica acima do *lease* de 300 s do claim:
 * nesse ponto nenhum executor ainda detém o claim de forma legítima.
 */
export const WEBHOOK_STUCK_AFTER_SECONDS = 900;

/** Quantos eventos a lista mostra. */
export const WEBHOOK_EVENTS_LIMIT = 50;

const NO_STORE = { "Cache-Control": "no-store" };

const ERRORS: Record<WebhookEventsErrorCode, [number, string]> = {
  "nao-autenticado": [401, "Entre para continuar."],
  "evento-invalido": [400, "O identificador do evento é inválido."],
  "agregador-nao-configurado": [503, "O agregador não está configurado."],
  "evento-nao-encontrado": [404, "Evento não encontrado."],
  "evento-nao-reprocessavel": [409, "Este evento não pode ser reprocessado."],
};

function errorResponse(code: WebhookEventsErrorCode): Response {
  const [status, mensagem] = ERRORS[code];
  return NextResponse.json(
    { erro: { codigo: code, mensagem } },
    { status, headers: NO_STORE },
  );
}

/**
 * Estado efetivo do evento: `processing` com o claim há
 * `WEBHOOK_STUCK_AFTER_SECONDS` ou mais vira `failed` / `processing-timeout`.
 * `lastError` é `null` fora de `failed`.
 */
export function effectiveWebhookEventStatus(
  row: Pick<WebhookEventRow, "status" | "lastError" | "claimedAt">,
  now: Date,
): {
  status: WebhookEventDto["status"];
  lastError: WebhookEventErrorCode | null;
} {
  if (row.status === "failed") {
    return { status: "failed", lastError: row.lastError ?? "sync-failed" };
  }
  if (
    row.status === "processing" &&
    now.getTime() - row.claimedAt.getTime() >=
      WEBHOOK_STUCK_AFTER_SECONDS * 1000
  ) {
    return { status: "failed", lastError: "processing-timeout" };
  }
  return { status: row.status, lastError: null };
}

/** Evento como sai da API: sem `itemId`, `claimToken` nem payload. */
export function toWebhookEventDto(
  row: WebhookEventRow,
  now: Date,
): WebhookEventDto {
  const { status, lastError } = effectiveWebhookEventStatus(row, now);
  return {
    eventId: row.eventId,
    event: row.event,
    connectorName: row.connectorName,
    receivedAt: row.receivedAt.toISOString(),
    status,
    attempts: row.attempts,
    lastError,
  };
}

/** Os eventos do usuário no ambiente configurado; sem credenciais, nenhum. */
export async function listSessionWebhookEventDtos(
  deps: Pick<OpenFinanceDeps, "readConfig" | "db" | "now">,
  userId: string,
): Promise<WebhookEventDto[]> {
  const config = deps.readConfig();
  if (config === null) return [];
  const rows = await listWebhookEventsForUser(deps.db, {
    userId,
    environment: config.environment,
    limit: WEBHOOK_EVENTS_LIMIT,
  });
  const now = (deps.now ?? (() => new Date()))();
  return rows.map((row) => toWebhookEventDto(row, now));
}

/** `GET /api/open-finance/eventos`: os 50 eventos mais recentes do usuário. */
export async function handleListWebhookEvents(
  deps: OpenFinanceDeps,
): Promise<Response> {
  const userId = await deps.getUserId();
  if (userId === null) return errorResponse("nao-autenticado");
  const response: WebhookEventsResponse = {
    events: await listSessionWebhookEventDtos(deps, userId),
  };
  return NextResponse.json(response, { headers: NO_STORE });
}

/**
 * `POST /api/open-finance/eventos/[eventId]/reprocessar`: reivindica de forma
 * atômica um evento `failed` (ou preso) do usuário e roda o mesmo processamento
 * do webhook. Responde 200 com o evento relido, tenha ele terminado
 * `processed` ou `failed`.
 */
export async function handleReprocessWebhookEvent(
  eventIdParam: string,
  deps: OpenFinanceDeps,
): Promise<Response> {
  const userId = await deps.getUserId();
  if (userId === null) return errorResponse("nao-autenticado");

  const parsed = webhookEventIdParamSchema.safeParse(eventIdParam);
  if (!parsed.success) return errorResponse("evento-invalido");
  const eventId = parsed.data;

  const config = deps.readConfig();
  if (config === null) return errorResponse("agregador-nao-configurado");

  const lookup = { eventId, userId, environment: config.environment };
  const found = await findWebhookEventForUser(deps.db, lookup);
  if (found === null) return errorResponse("evento-nao-encontrado");

  const now = deps.now ?? (() => new Date());
  const claimToken = randomUUID();
  const claimed = await claimWebhookEventForReprocess(deps.db, {
    eventId: found.eventId,
    claimToken,
    now: now(),
    stuckAfterSeconds: WEBHOOK_STUCK_AFTER_SECONDS,
  });
  if (!claimed) return errorResponse("evento-nao-reprocessavel");

  await processWebhookEvent(
    { config, createClient: deps.createClient, db: deps.db, now },
    {
      event: found.event,
      eventId: found.eventId,
      itemId: found.itemId,
      claimToken,
    },
  );

  const reread = await findWebhookEventForUser(deps.db, lookup);
  if (reread === null) return errorResponse("evento-nao-encontrado");
  const response: WebhookEventReprocessedResponse = {
    event: toWebhookEventDto(reread, now()),
  };
  return NextResponse.json(response, { headers: NO_STORE });
}
