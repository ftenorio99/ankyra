import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import { readPluggyEnvironment } from "../open-finance/config";
import type { FinancesDeps } from "./handlers";

/** Dependências reais de `GET /api/financas`: a sessão, o ambiente e o banco. */
export function financesDeps(request: Request): FinancesDeps {
  return {
    getUserId: () => readSessionUserId(request.headers),
    readEnvironment: () => readPluggyEnvironment(),
    db: getDb(),
  };
}
