import { z } from "zod";

/** Contrato de `/api/aprender` (SPEC-78). */

/** Corpo do `POST /api/aprender/:licao/lida`: marca ou desmarca. */
export const lessonReadBodySchema = z.strictObject({ read: z.boolean() });

export type LessonDto = {
  slug: string;
  order: number;
  title: string;
  summary: string;
  read: boolean;
  /** Instante da marcação em ISO 8601, ou `null` quando não lida. */
  readAt: string | null;
};

export type LessonsDto = {
  lessons: LessonDto[];
  readCount: number;
  total: number;
};
