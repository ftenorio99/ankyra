import type { ReactNode } from "react";
import styles from "./Section.module.css";

export function Section({
  label,
  id,
  children,
}: {
  label: string;
  /** Âncora opcional (ex.: `/carteira#open-finance`). */
  id?: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.section} id={id}>
      <h2 className={styles.label}>{label}</h2>
      {children}
    </section>
  );
}
