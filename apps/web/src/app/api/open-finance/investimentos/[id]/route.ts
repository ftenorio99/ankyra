import { openFinanceDeps } from "../../../../../server/open-finance/deps";
import { handlePatchInvestmentMapping } from "../../../../../server/open-finance/mapping-handlers";

/** `PATCH /api/open-finance/investimentos/[id]`: atualiza o mapeamento manual. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handlePatchInvestmentMapping(request, id, openFinanceDeps(request));
}
