import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { PositionsDeps } from "./handlers";
import { createPositionsRepository } from "./repository";

/** Dependências reais dos handlers: a sessão da requisição e o banco. */
export function positionsDeps(request: Request): PositionsDeps {
  return {
    getUserId: () => readSessionUserId(request.headers),
    repository: createPositionsRepository(getDb()),
  };
}
