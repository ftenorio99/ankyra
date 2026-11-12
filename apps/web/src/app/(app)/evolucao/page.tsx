import Link from "next/link";
import { Conclusion, ListRow, Section } from "../../../components";
import { EXAMPLE_WINDOW } from "../../../example-data";
import { ExampleNotice } from "../example-notice";
import styles from "../screen.module.css";

export const metadata = { title: "Evolução · Âncora" };

/** Evolução (`/evolucao`), aberta a partir de Hoje. Só texto: o gráfico vem em issue própria. */
export default function EvolutionPage() {
  const progress = `${(EXAMPLE_WINDOW.month / EXAMPLE_WINDOW.of) * 100}%`;
  return (
    <>
      <Link href="/" className={styles.back}>
        <span aria-hidden="true">←&nbsp;</span>Hoje
      </Link>
      <ExampleNotice />
      <section className={styles.opening}>
        <h2 className={styles.label}>Evolução</h2>
        <Conclusion
          lead={`Mês ${EXAMPLE_WINDOW.month} de ${EXAMPLE_WINDOW.of}.`}
          rest={`Julgamento em ${EXAMPLE_WINDOW.judgement}.`}
        />
        <div
          className={styles.progress}
          role="img"
          aria-label={`Mês ${EXAMPLE_WINDOW.month} de ${EXAMPLE_WINDOW.of} da janela`}
        >
          <div className={styles.progressFill} style={{ width: progress }} />
        </div>
        <p className={styles.plain}>
          O gráfico aparece quando houver o primeiro mês fechado.
        </p>
      </section>

      <Section label="O que os testes mostraram">
        <ListRow label="Carteira Âncora" value="12,7% a.a." />
        <ListRow label="LCI/LCA" value="—" />
        <ListRow label="CDI" value="—" />
        <p className={styles.note}>
          De jan 2012 a out 2026, com R$ 100 mil iniciais e R$ 5 mil por mês.
          Resultados de testes históricos. O que vale é o acompanhamento a
          partir de nov/2026.
        </p>
      </Section>

      <Section label="Nos piores momentos do teste">
        <ListRow label="Pior mês" value="—" />
        <ListRow label="Pior janela de 12 meses" value="—" />
      </Section>

      <Section label="Combinado da v1">
        <ListRow label="Régua" value="CDI" />
        <ListRow label="Janela" value="36 meses" />
        <p className={styles.plain}>
          Não mexer nas regras durante a janela. Mudança de regra é uma nova
          versão.
        </p>
      </Section>
    </>
  );
}
