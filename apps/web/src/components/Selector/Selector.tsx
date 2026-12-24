"use client";

import styles from "./Selector.module.css";

export type SelectorOption = { value: string; label: string };

type Props = {
  legend: string;
  /** Quando true, mantém o legend só para tecnologia assistiva. */
  legendHidden?: boolean;
  name: string;
  options: SelectorOption[];
  value: string;
  onChange: (value: string) => void;
  /** Desabilita o grupo inteiro (somente leitura). */
  disabled?: boolean;
};

/** Opções em texto, lado a lado; a ativa fica sublinhada. É um grupo de rádios de verdade. */
export function Selector({
  legend,
  legendHidden = false,
  name,
  options,
  value,
  onChange,
  disabled = false,
}: Props) {
  return (
    <fieldset className={styles.selector} disabled={disabled}>
      <legend className={legendHidden ? styles.srOnly : styles.legend}>
        {legend}
      </legend>
      <div className={styles.options}>
        {options.map((option) => (
          <label key={option.value} className={styles.option}>
            <input
              className={styles.input}
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span className={styles.text}>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
