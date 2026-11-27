import Link from "next/link";
import { loadSessionLessons } from "../../../../server/lessons/session-lessons";
import {
  loadQuizBank,
  questionsForLessons,
} from "../../../../server/quiz/bank";
import styles from "../../screen.module.css";
import { QuizRound } from "./quiz-round";

export const metadata = { title: "Quiz de revisão · Ankyra" };
export const dynamic = "force-dynamic";

/** Quiz de revisão (`/aprender/quiz`): perguntas sobre as lições lidas. */
export default async function QuizPage() {
  const { lessons } = await loadSessionLessons();
  const readLessons = lessons.filter((lesson) => lesson.read);
  const pool = questionsForLessons(
    loadQuizBank(),
    readLessons.map((lesson) => lesson.slug),
  );

  if (pool.length === 0) {
    return (
      <>
        <section className={styles.opening}>
          <h1 className={styles.label}>Quiz de revisão</h1>
          <p className={styles.statement}>
            Marque uma lição como lida para ver as perguntas.
          </p>
        </section>
        <div className={styles.footer}>
          <Link href="/aprender" className={styles.back}>
            Voltar para Aprender
          </Link>
        </div>
      </>
    );
  }

  const lessonTitles = Object.fromEntries(
    readLessons.map((lesson) => [
      lesson.slug,
      `${lesson.order} · ${lesson.title}`,
    ]),
  );

  return <QuizRound questions={pool} lessonTitles={lessonTitles} />;
}
