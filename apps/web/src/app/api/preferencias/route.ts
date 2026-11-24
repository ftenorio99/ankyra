import { preferencesDeps } from "../../../server/preferences/deps";
import {
  handleGetPreferences,
  handlePatchPreferences,
} from "../../../server/preferences/handlers";

/** `GET /api/preferencias`: as preferências do usuário. */
export function GET(request: Request): Promise<Response> {
  return handleGetPreferences(preferencesDeps(request));
}

/** `PATCH /api/preferencias`: atualiza as preferências enviadas. */
export function PATCH(request: Request): Promise<Response> {
  return handlePatchPreferences(request, preferencesDeps(request));
}
