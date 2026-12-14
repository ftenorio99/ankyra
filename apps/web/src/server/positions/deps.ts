import { getDb } from "../../db/client";
import { readRequestUserId } from "../auth/request-user";
import type { PositionsDeps } from "./handlers";
import { createPositionsRepository } from "./repository";

/** Dependências reais dos handlers: a sessão da requisição e o banco. */
export function positionsDeps(request: Request): PositionsDeps {
  return {
    getUserId: () => readRequestUserId(request),
    repository: createPositionsRepository(getDb()),
  };
}
