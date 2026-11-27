import Link from "next/link";
import { readGlossary } from "../../../../server/glossary/glossary";
import styles from "../../screen.module.css";
import { GlossarySearch } from "./glossary-search";

export const metadata = { title: "Glossário · Ankyra" };

/** Glossário (`/aprender/glossario`): os termos de `docs/dominio/glossario.md`, com busca. */
export default async function GlossaryPage() {
  const terms = await readGlossary();
  return (
    <>
      <div>
        <Link href="/aprender" className={styles.back}>
          Aprender
        </Link>
      </div>
      <section className={styles.opening}>
        <h1 className={styles.label}>Glossário</h1>
        <p className={styles.statement}>
          Os termos do app e da Carteira Âncora.
        </p>
      </section>
      <GlossarySearch terms={terms} />
    </>
  );
}
