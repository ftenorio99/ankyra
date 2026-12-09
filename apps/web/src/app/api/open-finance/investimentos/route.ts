import { openFinanceDeps } from "../../../../server/open-finance/deps";
import { handleGetInvestments } from "../../../../server/open-finance/mapping-handlers";

/** `GET /api/open-finance/investimentos`: lista investimentos sincronizados para revisão. */
export function GET(request: Request): Promise<Response> {
  return handleGetInvestments(openFinanceDeps(request));
}
