import Link from "next/link";
import type { MouseEventHandler, ReactNode } from "react";
import styles from "./ActionLink.module.css";

/** Link de ação: texto em `--link` seguido de seta. */
export function ActionLink({
  href,
  onClick,
  children,
}: {
  href: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={styles.link} onClick={onClick}>
      {children}
      <span aria-hidden="true"> →</span>
    </Link>
  );
}
