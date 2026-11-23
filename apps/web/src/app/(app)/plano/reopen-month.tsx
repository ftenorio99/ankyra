"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { PrimaryButton, SecondaryButton } from "../../../components";
import styles from "../screen.module.css";
import { CLOSE_TEXT } from "./plan-text";

/**
 * "Reabrir o mês" (SPEC-47): pede confirmação antes de enviar. A reabertura é
 * a única alteração que um fechamento aceita.
 */
export function ReopenMonth({ competence }: { competence: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);

  async function reopen() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setFailed(false);
    try {
      const response = await fetch(
        `/api/plano/fechamentos/${competence}/reabrir`,
        { method: "POST" },
      );
      if (response.ok) {
        router.refresh();
        return;
      }
      setFailed(true);
    } catch {
      setFailed(true);
    }
    inFlight.current = false;
    setSending(false);
  }

  if (!confirming) {
    return (
      <SecondaryButton onClick={() => setConfirming(true)}>
        {CLOSE_TEXT.reopenButton}
      </SecondaryButton>
    );
  }

  return (
    <section>
      <p className={styles.plain}>{CLOSE_TEXT.reopenWarning}</p>
      <PrimaryButton disabled={sending} onClick={reopen}>
        {CLOSE_TEXT.reopenConfirm}
      </PrimaryButton>{" "}
      <SecondaryButton disabled={sending} onClick={() => setConfirming(false)}>
        {CLOSE_TEXT.reopenCancel}
      </SecondaryButton>
      {failed && <p className={styles.plain}>{CLOSE_TEXT.reopenFailed}</p>}
    </section>
  );
}
