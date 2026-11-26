import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { LessonsDto } from "../contracts/lessons";
import { findLesson, type Lesson, listLessons } from "./lesson-files";
import { buildLessonsOverview } from "./progress";
import { createLessonReadsRepository } from "./repository";

/** Usuário da sessão; redireciona para `/entrar` sem sessão. */
async function requireUserId(): Promise<string> {
  const userId = await readSessionUserId(await headers());
  // A sessão pode ter expirado entre o proxy e a página.
  if (userId === null) redirect("/entrar");
  return userId;
}

/** Lições e progresso do usuário da sessão, para a tela `/aprender`. */
export async function loadSessionLessons(): Promise<LessonsDto> {
  const userId = await requireUserId();
  const reads = await createLessonReadsRepository(getDb()).listReads(userId);
  return buildLessonsOverview(listLessons(), reads);
}

export type SessionLesson = { lesson: Lesson; total: number; read: boolean };

/**
 * Uma lição para a tela `/aprender/<slug>`. Slug desconhecido devolve `null`
 * sem consultar as leituras.
 */
export async function loadSessionLesson(
  slug: string,
): Promise<SessionLesson | null> {
  const userId = await requireUserId();
  const lesson = findLesson(slug);
  if (lesson === null) return null;
  const reads = await createLessonReadsRepository(getDb()).listReads(userId);
  return {
    lesson,
    total: listLessons().length,
    read: reads.some((read) => read.slug === lesson.slug),
  };
}
