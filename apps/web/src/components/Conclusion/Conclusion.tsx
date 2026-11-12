import styles from "./Conclusion.module.css";

/** Conclusão da tela: a primeira frase em destaque e a continuação em `--faint`. */
export function Conclusion({ lead, rest }: { lead: string; rest?: string }) {
  return (
    <h1 className={styles.conclusion}>
      {lead}
      {rest ? <span className={styles.rest}> {rest}</span> : null}
    </h1>
  );
}
