import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { PreferencesDeps } from "./handlers";
import { createPreferencesRepository } from "./repository";

/** Dependências reais de `/api/preferencias`: a sessão da requisição e o banco. */
export function preferencesDeps(request: Request): PreferencesDeps {
  return {
    getUserId: () => readSessionUserId(request.headers),
    repository: createPreferencesRepository(getDb()),
  };
}
