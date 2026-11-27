import { ActionLink } from "../../components";
import { findLesson } from "../../server/lessons/lesson-files";
import styles from "./screen.module.css";
import { WHY_LESSONS, type WhyScreen } from "./why-lessons";

/**
 * Link "Por quê? <título>" para a lição da tela. Sem a lição, não aparece:
 * a tela nunca quebra por um arquivo renomeado (o teste do mapa barra antes).
 */
export function WhyLink({ screen }: { screen: WhyScreen }) {
  const lesson = findLesson(WHY_LESSONS[screen]);
  if (lesson === null) return null;
  return (
    <div className={styles.footerAction}>
      <ActionLink href={`/aprender/${lesson.slug}`}>
        Por quê? {lesson.title}
      </ActionLink>
    </div>
  );
}
