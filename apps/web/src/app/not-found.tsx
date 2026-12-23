import Link from "next/link";
import styles from "./not-found.module.css";

/** Página 404: rota inexistente ou lição não encontrada, em português. */
export default function NotFound() {
  return (
    <main className={styles.screen}>
      <p className={styles.label}>Erro 404</p>
      <h1 className={styles.title}>Página não encontrada.</h1>
      <p className={styles.support}>O endereço não existe ou foi movido.</p>
      <Link href="/" className={styles.back}>
        Voltar para o início <span aria-hidden="true">→</span>
      </Link>
    </main>
  );
}
