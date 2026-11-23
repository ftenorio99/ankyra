import { planDeps } from "../../../../server/plan/deps";
import { handleCompleteMonth } from "../../../../server/plan/handlers";

/** `POST /api/plano/concluir`: grava o fechamento do mês (RN-24). */
export function POST(request: Request): Promise<Response> {
  return handleCompleteMonth(request, planDeps(request));
}
