import styles from "./example-notice.module.css";

/** Rótulo obrigatório sempre que a tela mostra dados de exemplo (linguagem-e-avisos.md). */
export function ExampleNotice() {
  return <p className={styles.notice}>valores de exemplo</p>;
}
