"use client";

import { useId } from "react";
import styles from "./ValueField.module.css";

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  prefix?: string;
};

/** Campo de valor: só uma linha inferior; o número aparece grande. */
export function ValueField({ label, value, onChange, prefix }: Props) {
  const id = useId();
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
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}
