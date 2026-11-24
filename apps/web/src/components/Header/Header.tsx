import Link from "next/link";
import styles from "./Header.module.css";

/** Cabeçalho das telas. Com `href`, o nome do app leva a essa rota (o Perfil, SPEC-50). */
export function Header({
  appName,
  period,
  href,
}: {
  appName: string;
  period?: string;
  href?: string;
}) {
  return (
    <header className={styles.header}>
      {href ? (
        <Link className={styles.appName} href={href}>
          {appName}
        </Link>
      ) : (
        <span className={styles.appName}>{appName}</span>
      )}
      {period ? <span className={styles.period}>{period}</span> : null}
    </header>
  );
}
