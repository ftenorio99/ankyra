import { apiKeysDeps } from "../../../server/api-keys/deps";
import {
  handleCreateApiKey,
  handleListApiKeys,
} from "../../../server/api-keys/handlers";

/** `GET /api/chaves`: as chaves de API ativas. Só aceita sessão. */
export function GET(request: Request): Promise<Response> {
  return handleListApiKeys(apiKeysDeps(request));
}

/** `POST /api/chaves`: cria uma chave de API somente de leitura. */
export function POST(request: Request): Promise<Response> {
  return handleCreateApiKey(request, apiKeysDeps(request));
}
