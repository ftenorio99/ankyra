import { planDeps } from "../../../../../server/plan/deps";
import { handleGetMonthClose } from "../../../../../server/plan/handlers";

type Context = { params: Promise<{ competence: string }> };

/** `GET /api/plano/fechamentos/:competence`: o fechamento ativo do mês. */
export async function GET(request: Request, { params }: Context) {
  const { competence } = await params;
  return handleGetMonthClose(competence, planDeps(request));
}
