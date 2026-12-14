import { getDb } from "../../db/client";
import { readRequestUserId } from "../auth/request-user";
import { readMonthlyReturns } from "../market-data/monthly-returns";
import { readSelicSeries } from "../market-data/selic-target";
import { createMonthCloseRepository } from "../plan/month-close-repository";
import type { EvolutionDeps } from "./handlers";

/** Dependências reais de `GET /api/evolucao`: a sessão da requisição e o banco. */
export function evolutionDeps(request: Request): EvolutionDeps {
  const db = getDb();
  return {
    getUserId: () => readRequestUserId(request),
    readReturns: (from, to) => readMonthlyReturns(db, from, to),
    readSeries: () => readSelicSeries(db),
    readCloses: (userId, from) =>
      createMonthCloseRepository(db).listActiveValues(userId, from),
  };
}
