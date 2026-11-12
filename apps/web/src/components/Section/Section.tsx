import type { ReactNode } from "react";
import styles from "./Section.module.css";

export function Section({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.section}>
      <h2 className={styles.label}>{label}</h2>
      {children}
    </section>
  );
}
