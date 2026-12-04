import { openFinanceDeps } from "../../../../server/open-finance/deps";
import {
  handleCreateConnection,
  handleListConnections,
} from "../../../../server/open-finance/handlers";

/** `POST /api/open-finance/conexoes`: valida e persiste conexão e investimentos. */
export function POST(request: Request): Promise<Response> {
  return handleCreateConnection(request, openFinanceDeps(request));
}

/** `GET /api/open-finance/conexoes`: lista as conexões do usuário. */
export function GET(request: Request): Promise<Response> {
  return handleListConnections(openFinanceDeps(request));
}
