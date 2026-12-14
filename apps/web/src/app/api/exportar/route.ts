import { planDeps } from "../../../server/plan/deps";
import { handleExportMonthCloses } from "../../../server/plan/handlers";

/** `GET /api/exportar`: CSV dos fechamentos do usuário da sessão (RF-65). */
export function GET(request: Request): Promise<Response> {
  return handleExportMonthCloses(planDeps(request));
}
