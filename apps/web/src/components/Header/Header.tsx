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
  // O logotipo do pacote de marca: um arquivo por tema, trocado por CSS (sem script).
  const logo = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático do pacote de marca */}
      <img
        className={`${styles.logo} ${styles.logoLight}`}
        src="/ankyra-logo.svg"
        alt=""
        aria-hidden="true"
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático do pacote de marca */}
      <img
        className={`${styles.logo} ${styles.logoDark}`}
        src="/ankyra-logo-escuro.svg"
        alt=""
        aria-hidden="true"
      />
      <span className={styles.srOnly}>{appName}</span>
    </>
  );
  return (
    <header className={styles.header}>
      {href ? (
        <Link className={styles.appName} href={href}>
          {logo}
        </Link>
      ) : (
        <span className={styles.appName}>{logo}</span>
      )}
      {period ? <span className={styles.period}>{period}</span> : null}
    </header>
  );
}
