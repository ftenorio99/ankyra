import { ListRow, Section } from "../../../components";
import { EXAMPLE_LESSONS, EXAMPLE_LESSONS_READ } from "../../../example-data";
import { ExampleNotice } from "../example-notice";
import styles from "../screen.module.css";

export const metadata = { title: "Aprender · Ankyra" };

/** Aprender (`/aprender`): lista das lições. O conteúdo chega em issue própria. */
export default function LearnPage() {
  return (
    <>
      <ExampleNotice />
      <section className={styles.opening}>
        <h1 className={styles.label}>Aprender</h1>
        <p className={styles.statement}>
          {EXAMPLE_LESSONS_READ} de {EXAMPLE_LESSONS.length} lições lidas.
        </p>
      </section>

      <Section label="Lições">
        <ol className={styles.list}>
          {EXAMPLE_LESSONS.map((lesson) => (
            <li key={lesson.number}>
              <ListRow
                label={`${lesson.number} · ${lesson.title}`}
                value="não lida"
              />
            </li>
          ))}
        </ol>
      </Section>

      <Section label="Mais">
        <p className={styles.plain}>Glossário</p>
        <p className={styles.plain}>Quiz</p>
      </Section>
    </>
  );
}
