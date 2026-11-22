import { getDb } from "../../../../db/client";
import { handleFocusJob } from "./handler";

/**
 * Job semanal do Focus. Público no `proxy.ts` (`/api/jobs`): a autorização é
 * feita aqui, pelo `JOBS_SECRET`. Outros métodos respondem 405.
 */
export async function POST(request: Request): Promise<Response> {
  return handleFocusJob(request, {
    env: process.env,
    db: getDb,
    now: () => new Date(),
  });
}
