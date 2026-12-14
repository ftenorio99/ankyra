import { isApiKeyRouteAllowed } from "./access";
import type { ApiKeyAttempts } from "./attempts";
import { hashApiKey, isApiKeyFormat } from "./key";
import type { ApiKeysRepository } from "./repository";

/** Resultado da checagem de uma requisição com chave no `proxy.ts`. */
export type ApiKeyDecision =
  | { status: "ok" }
  | { status: "invalid" }
  | { status: "forbidden" }
  | { status: "blocked"; retryAfter: number }
  | { status: "unavailable" };

export type ApiKeyAuthDeps = {
  repository: ApiKeysRepository;
  attempts: ApiKeyAttempts;
  now?: () => Date;
};

export type ApiKeyRequest = {
  method: string;
  pathname: string;
  ip: string;
  /** Valor do `Bearer`, possivelmente vazio. */
  bearer: string;
};

/**
 * Ordem da checagem: limite do IP, chave, método e rota, último uso. O limite
 * conta só as chaves inválidas e vale mesmo para uma chave válida. Qualquer
 * falha do banco vira `unavailable`, sem repassar a mensagem (ela poderia
 * conter a chave ou o hash).
 */
export function createApiKeyAuthenticator(deps: ApiKeyAuthDeps) {
  return async function authenticate(
    request: ApiKeyRequest,
  ): Promise<ApiKeyDecision> {
    const now = (deps.now ?? (() => new Date()))();
    try {
      const retryAfter = await deps.attempts.blockedFor(request.ip, now);
      if (retryAfter !== null) return { status: "blocked", retryAfter };

      const found = isApiKeyFormat(request.bearer)
        ? await deps.repository.findActiveByHash(hashApiKey(request.bearer))
        : null;
      if (found === null) {
        await deps.attempts.recordFailure(request.ip, now);
        return { status: "invalid" };
      }

      if (!isApiKeyRouteAllowed(request.method, request.pathname)) {
        return { status: "forbidden" };
      }
      await deps.repository.touchLastUsed(found.id, now);
      return { status: "ok" };
    } catch {
      return { status: "unavailable" };
    }
  };
}
