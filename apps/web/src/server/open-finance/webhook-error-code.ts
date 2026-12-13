import { PluggyApiError, PluggyResponseError } from "./client";
import {
  EnvironmentIncompatibleError,
  ItemNotAuthorizedError,
  ItemNotFoundError,
} from "./connection";
import type { WebhookErrorCode } from "./repository";

/**
 * Traduz a exceção do processamento de um evento do webhook num código curto
 * (SPEC-119). A mensagem da exceção nunca é lida: ela pode conter o `itemId`
 * ou a URL da Pluggy.
 */
export function toWebhookErrorCode(error: unknown): WebhookErrorCode {
  if (error instanceof PluggyApiError) {
    return error.status === 429 ? "rate-limited" : "provider-error";
  }
  if (error instanceof PluggyResponseError) return "provider-error";
  if (error instanceof ItemNotFoundError) return "item-not-found";
  if (
    error instanceof ItemNotAuthorizedError ||
    error instanceof EnvironmentIncompatibleError
  ) {
    return "item-rejected";
  }
  return "sync-failed";
}
