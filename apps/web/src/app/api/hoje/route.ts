import { todayDeps } from "../../../server/today/deps";
import { handleGetToday } from "../../../server/today/handlers";

/** `GET /api/hoje`: os dados da tela Hoje do mês corrente. Só lê. */
export function GET(request: Request): Promise<Response> {
  return handleGetToday(todayDeps(request));
}
