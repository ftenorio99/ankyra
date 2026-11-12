import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./ActionLink.module.css";

/** Link de ação: texto em `--link` seguido de seta. */
export function ActionLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={styles.link}>
      {children}
      <span aria-hidden="true"> →</span>
    </Link>
  );
}
