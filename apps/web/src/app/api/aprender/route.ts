import { lessonsDeps } from "../../../server/lessons/deps";
import { handleGetLessons } from "../../../server/lessons/handlers";

/** `GET /api/aprender`: lições e progresso. */
export function GET(request: Request): Promise<Response> {
  return handleGetLessons(lessonsDeps(request));
}
