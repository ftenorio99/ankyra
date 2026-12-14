import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import { createApiKeyAttempts } from "./attempts";
import { createApiKeyAuthenticator } from "./authenticate";
import type { ApiKeysDeps } from "./handlers";
import { createApiKeysRepository } from "./repository";

/** Dependências reais de `/api/chaves`: só a sessão vale, nunca uma chave. */
export function apiKeysDeps(request: Request): ApiKeysDeps {
  return {
    getUserId: () => readSessionUserId(request.headers),
    repository: createApiKeysRepository(getDb()),
  };
}

/** Checagem de chave usada pelo `proxy.ts`, ligada ao banco. */
export function defaultApiKeyAuthenticator() {
  const db = getDb();
  return createApiKeyAuthenticator({
    repository: createApiKeysRepository(db),
    attempts: createApiKeyAttempts(db),
  });
}
