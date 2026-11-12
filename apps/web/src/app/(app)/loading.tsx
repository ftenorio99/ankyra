import { BigNumber, ListRow, Section } from "../../components";
import styles from "./screen.module.css";

/** Carregando: mantém a estrutura e troca os números por traços (DESIGN.md). */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Carregando">
      <section className={styles.opening}>
        <p className={styles.label}>Carregando</p>
        <BigNumber value="—" />
      </section>
      <Section label="Blocos">
        <ListRow label="Âncora" value="—" />
        <ListRow label="Inflação" value="—" />
        <ListRow label="Brasil" value="—" />
        <ListRow label="Mundo" value="—" />
      </Section>
    </div>
  );
}
