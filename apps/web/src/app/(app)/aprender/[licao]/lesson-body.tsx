import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import styles from "./lesson-body.module.css";

const components: Components = {
  // A tabela larga rola dentro da própria área, alcançável pelo teclado.
  table: ({ children }) => (
    <div
      className={styles.tableScroll}
      role="group"
      aria-label="Tabela"
      tabIndex={0}
    >
      <table>{children}</table>
    </div>
  ),
};

/**
 * Corpo de uma lição. O Markdown vira elementos React, sem
 * `dangerouslySetInnerHTML`; o HTML cru é ignorado (`skipHtml`).
 */
export function LessonBody({ markdown }: { markdown: string }) {
  return (
    <div className={styles.body}>
      <Markdown remarkPlugins={[remarkGfm]} components={components} skipHtml>
        {markdown}
      </Markdown>
    </div>
  );
}
