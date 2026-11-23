"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { PrimaryButton } from "../../../components";
import type { PlanKind } from "@ankyra/core";
import styles from "../screen.module.css";
import { CLOSE_TEXT } from "./plan-text";

const CONCLUDE_URL = "/api/plano/concluir";

/**
 * "Antes de concluir" (SPEC-47): três caixas que não são gravadas e o botão
 * que envia o fechamento. O botão só habilita com as três marcadas e a
 * simulação pronta, e um clique envia uma única requisição.
 */
export function CompletionChecklist({
  competence,
  ready,
  contributionCents,
  mode,
}: {
  competence: string;
  /** Campo válido e simulação pronta, sem carregamento nem erro. */
  ready: boolean;
  contributionCents: number | null;
  mode: PlanKind;
}) {
  const router = useRouter();
  const [checks, setChecks] = useState<boolean[]>(
    CLOSE_TEXT.checks.map(() => false),
  );
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Uma ref impede o segundo envio antes de o estado de `sending` chegar à tela.
  const inFlight = useRef(false);

  const allChecked = checks.every(Boolean);
  const canConclude =
    ready && allChecked && contributionCents !== null && !sending;

  function toggle(index: number) {
    setChecks((current) =>
      current.map((value, position) => (position === index ? !value : value)),
    );
  }

  async function conclude() {
    if (!canConclude || inFlight.current || contributionCents === null) return;
    inFlight.current = true;
    setSending(true);
    setMessage(null);
    try {
      const response = await fetch(CONCLUDE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          competence,
          contributionCents,
          mode,
        }),
      });
      if (response.ok) {
        // Mantém o botão desabilitado até a página trazer o fechamento.
        router.refresh();
        return;
      }
      const body = (await response.json().catch(() => null)) as {
        erro?: { codigo?: string };
      } | null;
      if (body?.erro?.codigo === "plano-bloqueado") {
        router.refresh();
        return;
      }
      setMessage(
        body?.erro?.codigo === "competencia-diferente"
          ? CLOSE_TEXT.competenceChanged
          : CLOSE_TEXT.concludeFailed,
      );
    } catch {
      setMessage(CLOSE_TEXT.concludeFailed);
    }
    inFlight.current = false;
    setSending(false);
  }

  return (
    <>
      {CLOSE_TEXT.checks.map((label, index) => (
        <label key={label} className={styles.check}>
          <input
            type="checkbox"
            checked={checks[index]}
            onChange={() => toggle(index)}
          />
          {label}
        </label>
      ))}
      <PrimaryButton disabled={!canConclude} onClick={conclude}>
        {CLOSE_TEXT.concludeButton}
      </PrimaryButton>
      {message !== null && <p className={styles.plain}>{message}</p>}
    </>
  );
}
