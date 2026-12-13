import Link from "next/link";
import { loadSessionWebhookEvents } from "../../../../server/open-finance/session-webhook-events";
import screen from "../../screen.module.css";
import { WebhookEventList } from "./webhook-event-list";
import { WEBHOOK_EVENTS_TEXT } from "./webhook-events-text";

export const metadata = { title: WEBHOOK_EVENTS_TEXT.title };

/** Eventos do Open Finance (`/perfil/eventos`, RF-75 / SPEC-119). */
export default async function WebhookEventsPage() {
  const events = await loadSessionWebhookEvents();
  return (
    <>
      <section className={screen.opening}>
        <Link href="/perfil" className={screen.back}>
          {WEBHOOK_EVENTS_TEXT.back}
        </Link>
        <h1 className={screen.label}>{WEBHOOK_EVENTS_TEXT.heading}</h1>
        <p className={screen.support}>{WEBHOOK_EVENTS_TEXT.intro}</p>
      </section>
      <WebhookEventList initialEvents={events} />
    </>
  );
}
