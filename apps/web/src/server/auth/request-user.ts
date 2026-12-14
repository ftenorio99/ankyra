import { isApiKeyRouteAllowed } from "../api-keys/access";
import { hashApiKey, isApiKeyFormat, readBearer } from "../api-keys/key";
import { createApiKeysRepository } from "../api-keys/repository";
import { getDb } from "../../db/client";
import { readSessionUserId } from "./session";

/**
 * Usuário de uma requisição às rotas de leitura. Com `Authorization: Bearer`,
 * só vale a chave: o dono dela, se a chave está ativa e o método e a rota estão
 * liberados; em qualquer outro caso `null`, sem recorrer ao cookie. Sem
 * `Bearer`, vale a sessão. O `proxy.ts` já barrou o resto; esta é a segunda
 * checagem, caso o proxy seja contornado.
 */
export async function readRequestUserId(
  request: Request,
): Promise<string | null> {
  const bearer = readBearer(request.headers);
  if (bearer === undefined) return readSessionUserId(request.headers);
  if (
    !isApiKeyRouteAllowed(request.method, new URL(request.url).pathname) ||
    !isApiKeyFormat(bearer)
  ) {
    return null;
  }
  const found = await createApiKeysRepository(getDb()).findActiveByHash(
    hashApiKey(bearer),
  );
  return found?.userId ?? null;
}
