import type { LessonsDto } from "../contracts/lessons";
import type { Lesson } from "./lesson-files";
import type { LessonRead } from "./repository";

/**
 * Progresso de leitura. Só contam as marcas de lições que existem: um arquivo
 * renomeado ou removido deixa a marca órfã, fora da conta.
 */
export function computeProgress(
  lessons: Lesson[],
  readSlugs: Iterable<string>,
): { readCount: number; total: number } {
  const read = new Set(readSlugs);
  return {
    readCount: lessons.filter((lesson) => read.has(lesson.slug)).length,
    total: lessons.length,
  };
}

/** Junta as lições dos arquivos com as marcas do usuário; o corpo fica de fora. */
export function buildLessonsOverview(
  lessons: Lesson[],
  reads: LessonRead[],
): LessonsDto {
  const readAt = new Map(reads.map((read) => [read.slug, read.readAt]));
  return {
    lessons: lessons.map(({ slug, order, title, summary }) => ({
      slug,
      order,
      title,
      summary,
      read: readAt.has(slug),
      readAt: readAt.get(slug)?.toISOString() ?? null,
    })),
    ...computeProgress(lessons, readAt.keys()),
  };
}
