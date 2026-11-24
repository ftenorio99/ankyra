import { evolutionDeps } from "../../../server/evolution/deps";
import { handleGetEvolution } from "../../../server/evolution/handlers";

/** `GET /api/evolucao`: janela e séries em base 100 da evolução. Só lê. */
export function GET(request: Request): Promise<Response> {
  return handleGetEvolution(evolutionDeps(request));
}
