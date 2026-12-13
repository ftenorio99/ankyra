import { openFinanceDeps } from "../../../../../../server/open-finance/deps";
import { handleReprocessWebhookEvent } from "../../../../../../server/open-finance/webhook-events";

/** `POST /api/open-finance/eventos/[eventId]/reprocessar`: reprocessa um evento que falhou. */
export async function POST(
  request: Request,
  context: { params: Promise<{ eventId: string }> },
): Promise<Response> {
  const { eventId } = await context.params;
  return handleReprocessWebhookEvent(eventId, openFinanceDeps(request));
}
