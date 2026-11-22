import { getDb } from "../../../../db/client";
import { handleSelicJob } from "./handler";

/**
 * Job diário da Selic. Público no `proxy.ts` (`/api/jobs`): a autorização é
 * feita aqui, pelo `JOBS_SECRET`. Outros métodos respondem 405.
 */
export async function POST(request: Request): Promise<Response> {
  return handleSelicJob(request, {
    env: process.env,
    db: getDb,
    now: () => new Date(),
  });
}
