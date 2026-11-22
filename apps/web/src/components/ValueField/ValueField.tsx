"use client";

import { useId } from "react";
import styles from "./ValueField.module.css";

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  prefix?: string;
  /** Somente leitura: mostra o valor sem deixar editar. */
  readOnly?: boolean;
  /** Frase de erro, mostrada logo abaixo do campo (DESIGN.md). */
  error?: string;
};

/** Campo de valor: só uma linha inferior; o número aparece grande. */
export function ValueField({
  label,
  value,
  onChange,
  prefix,
  readOnly = false,
  error,
}: Props) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <div className={styles.line}>
        {prefix ? (
          <span className={styles.prefix} aria-hidden="true">
            {prefix}
          </span>
        ) : null}
        <input
          id={id}
          className={styles.input}
          inputMode="decimal"
          value={value}
          readOnly={readOnly}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {error ? (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
