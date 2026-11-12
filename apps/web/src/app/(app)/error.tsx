"use client";

import { PrimaryButton } from "../../components";
import styles from "./screen.module.css";

/** Erro genérico do grupo: frase em linguagem comum, sem código nem detalhe técnico. */
export default function ScreenError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <section className={styles.opening} role="alert">
      <h1 className={styles.statement}>Não foi possível abrir esta tela.</h1>
      <p className={styles.support}>
        Seus dados não foram alterados. Tente de novo em instantes.
      </p>
      <div>
        <PrimaryButton onClick={() => retry()}>Tentar de novo</PrimaryButton>
      </div>
    </section>
  );
}
