"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ActionLink, SecondaryButton } from "../../../../components";
import type {
  WebhookEventDto,
  WebhookEventReprocessedResponse,
} from "../../../../server/contracts/open-finance";
import styles from "./webhook-event-list.module.css";
import {
  WEBHOOK_EVENTS_TEXT,
  errorLabel,
  eventLabel,
  receivedLine,
  statusLabel,
} from "./webhook-events-text";

/**
 * Lista dos eventos do webhook (SPEC-119): tipo, instituição, estado, recebido
 * em, tentativas e motivo; "Reprocessar" só em evento que falhou.
 */
export function WebhookEventList({
  initialEvents,
}: {
  initialEvents: WebhookEventDto[];
}) {
  const router = useRouter();
  // Eventos devolvidos pelo reprocessamento, por cima da lista do servidor:
  // um `router.refresh()` traz a lista nova sem perder o que a tela já mostrou.
  const [updated, setUpdated] = useState<Record<string, WebhookEventDto>>({});
  const events = initialEvents.map((item) => updated[item.eventId] ?? item);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const inFlight = useRef(false);

  async function reprocess(eventId: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusyId(eventId);
    setMessages((current) => ({ ...current, [eventId]: "" }));
    let message = "";
    try {
      const response = await fetch(
        `/api/open-finance/eventos/${eventId}/reprocessar`,
        { method: "POST" },
      );
      if (response.ok) {
        const data = (await response.json()) as WebhookEventReprocessedResponse;
        setUpdated((current) => ({ ...current, [eventId]: data.event }));
      } else if (response.status === 409) {
        message = WEBHOOK_EVENTS_TEXT.notReprocessable;
        setUpdated((current) => {
          const next = { ...current };
          delete next[eventId];
          return next;
        });
        router.refresh();
      } else {
        message = WEBHOOK_EVENTS_TEXT.reprocessFailed;
      }
    } catch {
      message = WEBHOOK_EVENTS_TEXT.reprocessFailed;
    }
    setMessages((current) => ({ ...current, [eventId]: message }));
    setBusyId(null);
    inFlight.current = false;
  }

  if (events.length === 0) {
    return (
      <div className={styles.empty}>
        <p>{WEBHOOK_EVENTS_TEXT.empty}</p>
        <ActionLink href="/carteira#open-finance">
          {WEBHOOK_EVENTS_TEXT.connect}
        </ActionLink>
      </div>
    );
  }

  return (
    <ul className={styles.list} aria-label={WEBHOOK_EVENTS_TEXT.listLabel}>
      {events.map((item) => {
        const busy = busyId === item.eventId;
        return (
          <li key={item.eventId} className={styles.row}>
            <span className={styles.title}>
              {eventLabel(item.event)}
              <span className={styles.institution}>
                {item.connectorName ?? WEBHOOK_EVENTS_TEXT.unnamedInstitution}
              </span>
            </span>
            <span className={styles.status}>{statusLabel(item.status)}</span>
            <span className={styles.detail}>
              {receivedLine(item.receivedAt, item.attempts)}
            </span>
            {item.status === "failed" && item.lastError !== null && (
              <span className={styles.reason}>
                {errorLabel(item.lastError)}
              </span>
            )}
            {item.status === "failed" && (
              <span className={styles.action}>
                <SecondaryButton
                  disabled={busy}
                  onClick={() => reprocess(item.eventId)}
                >
                  {busy
                    ? WEBHOOK_EVENTS_TEXT.reprocessing
                    : WEBHOOK_EVENTS_TEXT.reprocess}
                </SecondaryButton>
              </span>
            )}
            <span className={styles.message} aria-live="polite">
              {messages[item.eventId] ?? ""}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
