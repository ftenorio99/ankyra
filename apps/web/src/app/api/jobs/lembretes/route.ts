import { getDb } from "../../../../db/client";
import { handleRemindersJob } from "./handler";

/**
 * Job dos lembretes pelo Telegram (SPEC-94). Público no `proxy.ts` (`/api/jobs`):
 * a autorização é feita aqui, pelo `JOBS_SECRET`. Outros métodos respondem 405.
 */
export async function POST(request: Request): Promise<Response> {
  return handleRemindersJob(request, {
    env: process.env,
    db: getDb,
    now: () => new Date(),
  });
}
