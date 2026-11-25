import type { ReactNode } from "react";
import styles from "./ListRow.module.css";

export function ListRow({
  label,
  value,
  footnote,
}: {
  label: ReactNode;
  value: ReactNode;
  /** Frases que ocupam a largura toda, abaixo do texto e do número. */
  footnote?: ReactNode;
}) {
  return (
    <div
      className={footnote ? `${styles.row} ${styles.withFootnote}` : styles.row}
    >
      <span className={styles.label}>{label}</span>
      <span className={styles.value}>{value}</span>
      {footnote ? <span className={styles.footnote}>{footnote}</span> : null}
    </div>
  );
}
