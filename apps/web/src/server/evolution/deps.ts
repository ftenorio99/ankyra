import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import { readMonthlyReturns } from "../market-data/monthly-returns";
import { readSelicSeries } from "../market-data/selic-target";
import type { EvolutionDeps } from "./handlers";

/** Dependências reais de `GET /api/evolucao`: a sessão da requisição e o banco. */
export function evolutionDeps(request: Request): EvolutionDeps {
  const db = getDb();
  return {
    getUserId: () => readSessionUserId(request.headers),
    readReturns: (from, to) => readMonthlyReturns(db, from, to),
    readSeries: () => readSelicSeries(db),
  };
}
