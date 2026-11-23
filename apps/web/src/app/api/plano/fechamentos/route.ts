import { planDeps } from "../../../../server/plan/deps";
import { handleListMonthCloses } from "../../../../server/plan/handlers";

/** `GET /api/plano/fechamentos`: ativos e reabertos, do mais novo. */
export function GET(request: Request): Promise<Response> {
  return handleListMonthCloses(planDeps(request));
}
