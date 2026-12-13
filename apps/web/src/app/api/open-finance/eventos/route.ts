import { openFinanceDeps } from "../../../../server/open-finance/deps";
import { handleListWebhookEvents } from "../../../../server/open-finance/webhook-events";

/** `GET /api/open-finance/eventos`: os 50 eventos do webhook mais recentes do usuário. */
export function GET(request: Request): Promise<Response> {
  return handleListWebhookEvents(openFinanceDeps(request));
}
