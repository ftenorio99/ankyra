import { getDb } from "../../../../db/client";
import { handleMonthlySeriesJob } from "./handler";

/**
 * Job das séries mensais. Público no `proxy.ts` (`/api/jobs`): a autorização é
 * feita aqui, pelo `JOBS_SECRET`. Outros métodos respondem 405.
 */
export async function POST(request: Request): Promise<Response> {
  return handleMonthlySeriesJob(request, {
    env: process.env,
    db: getDb,
    now: () => new Date(),
  });
}
