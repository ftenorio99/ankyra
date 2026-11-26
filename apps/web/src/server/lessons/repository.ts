import { and, eq } from "drizzle-orm";
import type { getDb } from "../../db/client";
import { lessonReads } from "../../db/schema";

export type LessonRead = { slug: string; readAt: Date };

export type LessonReadsRepository = {
  listReads: (userId: string) => Promise<LessonRead[]>;
  /** Marca como lida; numa lição já lida, mantém o instante original. */
  markRead: (userId: string, slug: string, now: Date) => Promise<LessonRead>;
  /** Apaga a marca; sem marca, não faz nada. */
  unmarkRead: (userId: string, slug: string) => Promise<void>;
};

export function createLessonReadsRepository(
  db: ReturnType<typeof getDb>,
): LessonReadsRepository {
  const columns = {
    slug: lessonReads.lessonSlug,
    readAt: lessonReads.readAt,
  };
  const oneRead = (userId: string, slug: string) =>
    and(eq(lessonReads.userId, userId), eq(lessonReads.lessonSlug, slug));

  return {
    listReads: (userId) =>
      db
        .select(columns)
        .from(lessonReads)
        .where(eq(lessonReads.userId, userId)),

    async markRead(userId, slug, now) {
      await db
        .insert(lessonReads)
        .values({ userId, lessonSlug: slug, readAt: now })
        .onConflictDoNothing();
      const [row] = await db
        .select(columns)
        .from(lessonReads)
        .where(oneRead(userId, slug));
      // Sem linha só se um "desmarcar" simultâneo passou entre as duas consultas.
      return row ?? { slug, readAt: now };
    },

    async unmarkRead(userId, slug) {
      await db.delete(lessonReads).where(oneRead(userId, slug));
    },
  };
}
