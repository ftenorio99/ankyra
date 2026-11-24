"use client";

import { useState } from "react";
import { ActionLink, Conclusion } from "../../../components";
import type { SignalView } from "../../../server/signal/signal-view";
import styles from "../screen.module.css";
import {
  amountText,
  changeAfterCloseText,
  conclusionText,
  justificationText,
  simulationLinkText,
  simulationTexts,
  staleText,
} from "./signal-text";
import openingStyles from "./signal-opening.module.css";

/**
 * Abertura da tela Sinais: o sinal real e, ao clicar, a simulação "e se o
 * Copom subir?". A troca é só no cliente: nada é gravado nem pedido ao servidor.
 */
export function SignalOpening({ view }: { view: SignalView }) {
  const [simulating, setSimulating] = useState(false);

  if (view.status === "stale") {
    return (
      <section className={styles.opening}>
        <p className={styles.label}>Sinal dos juros</p>
        <p className={styles.statement}>{staleText(view.end)}</p>
      </section>
    );
  }

  if (simulating && view.simulation !== null) {
    const simulation = view.simulation;
    const texts = simulationTexts(simulation);
    const amount = amountText(simulation.amountToAnchorCents);
    return (
      <section className={styles.opening}>
        <p className={styles.label}>Simulação</p>
        <Conclusion lead={texts.conclusion} />
        <p className={styles.support}>{texts.support}</p>
        {amount === null ? (
          <ActionLink href="/carteira/posicoes">
            Informe suas posições para ver quanto iria para a Âncora
          </ActionLink>
        ) : (
          <p className={styles.support}>{amount}</p>
        )}
        <p className={styles.plain}>É uma simulação. Nada foi gravado.</p>
        <button
          type="button"
          className={openingStyles.linkButton}
          onClick={() => setSimulating(false)}
        >
          Voltar ao sinal atual
        </button>
      </section>
    );
  }

  const changeNote = changeAfterCloseText(view);
  return (
    <section className={styles.opening}>
      <p className={styles.label}>Sinal dos juros</p>
      <Conclusion lead={conclusionText(view.previousState, view.state.state)} />
      <p className={styles.support}>{justificationText(view)}</p>
      {changeNote === null ? null : (
        <p className={styles.support}>{changeNote}</p>
      )}
      {view.simulation === null ? null : (
        <button
          type="button"
          className={openingStyles.linkButton}
          onClick={() => setSimulating(true)}
        >
          {simulationLinkText(view.simulation)}
        </button>
      )}
    </section>
  );
}
