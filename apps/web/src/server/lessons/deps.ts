import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { LessonsDeps } from "./handlers";
import { createLessonReadsRepository } from "./repository";

/** Dependências reais de `/api/aprender`: a sessão da requisição e o banco. */
export function lessonsDeps(request: Request): LessonsDeps {
  return {
    getUserId: () => readSessionUserId(request.headers),
    repository: createLessonReadsRepository(getDb()),
  };
}
