import { getDb } from "../../../../db/client";
import { PluggyClient } from "../../../../server/open-finance/client";
import {
  readPluggyConfig,
  readPluggyWebhookSecret,
} from "../../../../server/open-finance/config";
import { handlePluggyWebhook } from "../../../../server/open-finance/webhook";

/**
 * `POST /api/open-finance/webhook`: receptor público no `proxy.ts`,
 * autenticado via HMAC-SHA256 (`X-Pluggy-Signature` + `PLUGGY_WEBHOOK_SECRET`).
 */
export function POST(request: Request): Promise<Response> {
  return handlePluggyWebhook(request, {
    readWebhookSecret: () => readPluggyWebhookSecret(),
    readConfig: () => readPluggyConfig(),
    createClient: (config) => new PluggyClient(config),
    db: getDb(),
    now: () => new Date(),
  });
}
