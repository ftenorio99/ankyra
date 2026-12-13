import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { WebhookEventDto } from "../contracts/open-finance";
import { readPluggyConfig } from "./config";
import { listSessionWebhookEventDtos } from "./webhook-events";

/** Eventos do webhook do usuário da sessão para `/perfil/eventos` (SPEC-119). */
export async function loadSessionWebhookEvents(): Promise<WebhookEventDto[]> {
  const userId = await readSessionUserId(await headers());
  if (userId === null) redirect("/entrar");
  return listSessionWebhookEventDtos(
    { readConfig: () => readPluggyConfig(), db: getDb() },
    userId,
  );
}
