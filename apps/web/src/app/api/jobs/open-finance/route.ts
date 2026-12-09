import { getDb } from "../../../../db/client";
import { PluggyClient } from "../../../../server/open-finance/client";
import { readPluggyConfig } from "../../../../server/open-finance/config";
import { handleOpenFinanceSyncJob } from "../../../../server/open-finance/sync-job";
import { rejectJobRequest } from "../job-auth";

/**
 * `POST /api/jobs/open-finance`: sincronização periódica protegida por `JOBS_SECRET`.
 */
export async function POST(request: Request): Promise<Response> {
  const rejected = rejectJobRequest(request, process.env);
  if (rejected) return rejected;
  return handleOpenFinanceSyncJob({
    readConfig: () => readPluggyConfig(),
    createClient: (config) => new PluggyClient(config),
    db: getDb(),
    now: () => new Date(),
  });
}
