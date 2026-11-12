import styles from "./BigNumber.module.css";

export function BigNumber({
  value,
  caption,
}: {
  value: string;
  caption?: string;
}) {
  return (
    <p className={styles.bigNumber}>
      <span className={styles.value}>{value}</span>
      {caption ? <span className={styles.caption}>{caption}</span> : null}
    </p>
  );
}
