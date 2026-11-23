import { planDeps } from "../../../../server/plan/deps";
import { handleSimulatePlan } from "../../../../server/plan/handlers";

/** `POST /api/plano/simular`: simula as ordens do mês, sem gravar nada. */
export function POST(request: Request): Promise<Response> {
  return handleSimulatePlan(request, planDeps(request));
}
