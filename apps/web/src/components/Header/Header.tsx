import styles from "./Header.module.css";

export function Header({
  appName,
  period,
}: {
  appName: string;
  period?: string;
}) {
  return (
    <header className={styles.header}>
      <span className={styles.appName}>{appName}</span>
      {period ? <span className={styles.period}>{period}</span> : null}
    </header>
  );
}
