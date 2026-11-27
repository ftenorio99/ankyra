import Link from "next/link";
import { ListRow, Section } from "../../../components";
import { loadSessionLessons } from "../../../server/lessons/session-lessons";
import styles from "../screen.module.css";
import lessonStyles from "./lessons.module.css";

export const metadata = { title: "Aprender · Ankyra" };

/** Aprender (`/aprender`): as lições e o progresso de leitura. */
export default async function LearnPage() {
  const { lessons, readCount, total } = await loadSessionLessons();
  const progress = `${readCount} de ${total} lições lidas.`;
  return (
    <>
      <section className={styles.opening}>
        <h1 className={styles.label}>Aprender</h1>
        <p className={styles.statement}>{progress}</p>
        <div className={styles.progress} role="img" aria-label={progress}>
          <div
            className={styles.progressFill}
            style={{ width: `${total === 0 ? 0 : (readCount / total) * 100}%` }}
          />
        </div>
      </section>

      <Section label="Lições">
        <ol className={styles.list}>
          {lessons.map((lesson) => (
            <li key={lesson.slug}>
              <ListRow
                label={
                  <Link
                    href={`/aprender/${lesson.slug}`}
                    className={lessonStyles.link}
                  >
                    {lesson.order} · {lesson.title}
                  </Link>
                }
                value={lesson.read ? "lida" : "não lida"}
                footnote={
                  <span className={styles.detail}>{lesson.summary}</span>
                }
              />
            </li>
          ))}
        </ol>
      </Section>

      <Section label="Mais">
        <p>
          <Link href="/aprender/glossario" className={lessonStyles.link}>
            Glossário
          </Link>
        </p>
        <p>
          <Link href="/aprender/quiz" className={lessonStyles.link}>
            Quiz
          </Link>
        </p>
      </Section>
    </>
  );
}
