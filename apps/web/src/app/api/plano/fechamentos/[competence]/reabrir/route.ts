import { planDeps } from "../../../../../../server/plan/deps";
import { handleReopenMonth } from "../../../../../../server/plan/handlers";

type Context = { params: Promise<{ competence: string }> };

/** `POST /api/plano/fechamentos/:competence/reabrir`: reabre o mês corrente. */
export async function POST(request: Request, { params }: Context) {
  const { competence } = await params;
  return handleReopenMonth(competence, planDeps(request));
}
