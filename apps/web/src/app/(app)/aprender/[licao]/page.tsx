import Link from "next/link";
import { notFound } from "next/navigation";
import { findLesson } from "../../../../server/lessons/lesson-files";
import { loadSessionLesson } from "../../../../server/lessons/session-lessons";
import styles from "../../screen.module.css";
import { LessonBody } from "./lesson-body";
import lessonStyles from "./lesson-body.module.css";
import { ReadToggle } from "./read-toggle";

type Props = { params: Promise<{ licao: string }> };

export async function generateMetadata({ params }: Props) {
  const lesson = findLesson((await params).licao);
  return { title: lesson ? `${lesson.title} · Ankyra` : "Ankyra" };
}

/** Uma lição (`/aprender/<slug>`): o texto e a marca de leitura. */
export default async function LessonPage({ params }: Props) {
  const session = await loadSessionLesson((await params).licao);
  if (session === null) notFound();
  const { lesson, total, read } = session;
  return (
    <>
      <section className={styles.opening}>
        <p className={styles.label}>
          Lição {lesson.order} de {total}
        </p>
        <h1 className={lessonStyles.title}>{lesson.title}</h1>
        <p className={styles.support}>{lesson.summary}</p>
      </section>

      <LessonBody markdown={lesson.body} />

      <div className={styles.footer}>
        {/* A chave troca o estado do botão quando a lição muda. */}
        <ReadToggle key={lesson.slug} slug={lesson.slug} initialRead={read} />
        <div className={styles.footerAction}>
          <Link href="/aprender" className={styles.back}>
            Voltar para Aprender
          </Link>
        </div>
      </div>
    </>
  );
}
