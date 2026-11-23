import {
  handleListPositions,
  handleReplacePositions,
} from "../../../server/positions/handlers";
import { positionsDeps } from "../../../server/positions/deps";

/** `GET /api/posicoes`: lista as posições do usuário. */
export function GET(request: Request): Promise<Response> {
  return handleListPositions(positionsDeps(request));
}

/** `PUT /api/posicoes`: substitui o conjunto de posições. */
export function PUT(request: Request): Promise<Response> {
  return handleReplacePositions(request, positionsDeps(request));
}
