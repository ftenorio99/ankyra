import { financesDeps } from "../../../server/finances/deps";
import { handleGetFinances } from "../../../server/finances/handlers";

/** `GET /api/financas`: caixa disponível e demais blocos do épico 9. Só lê. */
export function GET(request: Request): Promise<Response> {
  return handleGetFinances(financesDeps(request));
}
