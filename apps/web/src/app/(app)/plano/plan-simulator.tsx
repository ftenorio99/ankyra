"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { ListRow, Section, Selector, ValueField } from "../../../components";
import { formatBRL, parseBRL } from "../../../lib/format";
import type {
  ContributionSuggestionDto,
  PlanSimulation,
} from "../../../server/contracts/plan";
import styles from "../screen.module.css";
import { BLOCK_TEXT } from "../carteira/block-roles";
import { CompletionChecklist } from "./completion-checklist";
import { ContributionSuggestion } from "./contribution-suggestion";
import {
  CLOSE_TEXT,
  DESTINATIONS,
  MODE_OPTIONS,
  PLAN_MESSAGES,
  TAX_NOTE,
  explanationNote,
  modeSentence,
  suggestionFieldText,
  taxSentences,
} from "./plan-text";

/** Tempo sem tecla antes de pedir o recálculo. */
export const DEBOUNCE_MS = 250;

type Mode = "contribution" | "rebalance";
type Status = "ready" | "waiting" | "loading" | "failed";

const PLAN_URL = "/api/plano/simular";

/** Campo de aporte, modo e ordens do mês; recalcula ao digitar, sem gravar nada. */
export function PlanSimulator({
  initial,
  initialContributionText,
  notices,
  suggestion = null,
  now,
}: {
  initial: PlanSimulation;
  /** Aporte padrão já formatado, sem o "R$ ". */
  initialContributionText: string;
  /** Avisos de posições (RN-14), logo abaixo do título. */
  notices?: ReactNode;
  /** Aporte sugerido pelo saldo (SPEC-114), lido uma vez no servidor. */
  suggestion?: ContributionSuggestionDto | null;
  /** Instante ISO do servidor, para a data da sugestão sair igual na hidratação. */
  now?: string;
}) {
  const [text, setText] = useState(initialContributionText);
  const [mode, setMode] = useState<Mode>(initial.planType);
  const [simulation, setSimulation] = useState(initial);
  const [status, setStatus] = useState<Status>("ready");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controller = useRef<AbortController | null>(null);

  function cancelPending() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    controller.current?.abort();
    controller.current = null;
  }

  useEffect(() => cancelPending, []);

  async function request(cents: number, chosen: Mode) {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    try {
      const response = await fetch(PLAN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contributionCents: cents, mode: chosen }),
        signal: current.signal,
      });
      if (!response.ok) throw new Error("falha");
      const body = (await response.json()) as PlanSimulation;
      // Uma resposta já substituída por outra requisição é descartada.
      if (current.signal.aborted) return;
      setSimulation(body);
      setStatus("ready");
    } catch {
      if (current.signal.aborted) return;
      setStatus("failed");
    }
  }

  function schedule(cents: number, chosen: Mode, delay: number) {
    cancelPending();
    setStatus("loading");
    if (delay === 0) {
      void request(cents, chosen);
      return;
    }
    timer.current = setTimeout(() => {
      timer.current = null;
      void request(cents, chosen);
    }, delay);
  }

  const cents = parseBRL(text);
  const fieldError =
    text.trim() === ""
      ? PLAN_MESSAGES.empty
      : cents === null
        ? PLAN_MESSAGES.invalid
        : undefined;

  function changeTextWithDelay(next: string, delay: number) {
    setText(next);
    const parsed = parseBRL(next);
    if (parsed === null) {
      cancelPending();
      setStatus("waiting");
      return;
    }
    schedule(parsed, mode, delay);
  }

  function changeText(next: string) {
    changeTextWithDelay(next, DEBOUNCE_MS);
  }

  // "Usar" (SPEC-114): copia a sugestão para o campo e recalcula na hora. Só
  // o clique troca o campo; depois dele, a digitação segue normal.
  function applySuggestion(suggested: number) {
    changeTextWithDelay(suggestionFieldText(suggested), 0);
  }

  function changeMode(next: string) {
    const chosen = next as Mode;
    setMode(chosen);
    if (cents !== null) schedule(cents, chosen, 0);
  }

  const sentence = modeSentence(
    mode,
    simulation.ruleIndicatedType,
    simulation.ruleReasons,
  );
  const rows = simulation.orders.filter((order) => order.executableCents !== 0);
  const note = explanationNote(simulation, mode);
  const hasTaxEstimate = rows.some(
    (order) => order.tax !== null && order.tax.estimatedCents !== null,
  );

  return (
    <>
      <section className={styles.opening}>
        <h1 className={styles.label}>Plano do mês</h1>
        {notices}
        <ValueField
          label="Quanto você vai aplicar?"
          prefix="R$"
          value={text}
          onChange={changeText}
          error={fieldError}
        />
        <ContributionSuggestion
          suggestion={suggestion}
          now={now === undefined ? new Date() : new Date(now)}
          onUse={applySuggestion}
        />
        <Selector
          legend="Modo"
          name="plan-mode"
          options={MODE_OPTIONS}
          value={mode}
          onChange={changeMode}
        />
        <p className={sentence.warning ? styles.statement : styles.support}>
          {sentence.text}
        </p>
      </section>

      <Section label="Ordens">
        {status === "waiting" || cents === null ? (
          <p className={styles.plain}>{PLAN_MESSAGES.waitingValue}</p>
        ) : status === "failed" ? (
          <p className={styles.plain}>{PLAN_MESSAGES.failed}</p>
        ) : rows.length === 0 ? (
          <p className={styles.plain}>
            {status === "loading" ? "—" : PLAN_MESSAGES.noOrders}
          </p>
        ) : (
          rows.map((order) => (
            <ListRow
              key={order.assetClass}
              label={
                <>
                  {DESTINATIONS[order.assetClass]}
                  <span className={styles.detail}>
                    {order.executableCents > 0 ? "Comprar" : "Vender"} ·{" "}
                    {BLOCK_TEXT[order.block].name}
                  </span>
                </>
              }
              value={
                status === "loading"
                  ? "—"
                  : formatBRL(Math.abs(order.executableCents))
              }
              footnote={
                status === "loading" || order.tax === null
                  ? undefined
                  : taxSentences(order.tax).map((text) => (
                      <span key={text} className={styles.detail}>
                        {text}
                      </span>
                    ))
              }
            />
          ))
        )}
        {status === "ready" && cents !== null && note !== null && (
          <p className={styles.note}>{note}</p>
        )}
        {status === "ready" && cents !== null && hasTaxEstimate && (
          <p className={styles.note}>{TAX_NOTE}</p>
        )}
        <p className={styles.note}>{PLAN_MESSAGES.notice}</p>
      </Section>

      <Section label={CLOSE_TEXT.beforeConclude}>
        <CompletionChecklist
          competence={simulation.competence}
          ready={status === "ready" && cents !== null}
          contributionCents={cents}
          mode={mode}
        />
      </Section>
    </>
  );
}
