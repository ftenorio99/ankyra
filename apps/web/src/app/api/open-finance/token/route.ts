import { openFinanceDeps } from "../../../../server/open-finance/deps";
import { handleCreateToken } from "../../../../server/open-finance/handlers";

/** `POST /api/open-finance/token`: cria um Connect Token. */
export function POST(request: Request): Promise<Response> {
  return handleCreateToken(request, openFinanceDeps(request));
}
