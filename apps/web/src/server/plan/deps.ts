import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import { readSelicSeries } from "../market-data/selic-target";
import { createPositionsRepository } from "../positions/repository";
import type { PlanDeps } from "./handlers";
import { createMonthCloseRepository } from "./month-close-repository";
import { readPlanPreferences } from "./preferences";

/** Dependências reais do handler: a sessão da requisição e o banco. */
export function planDeps(request: Request): PlanDeps {
  const db = getDb();
  return {
    getUserId: () => readSessionUserId(request.headers),
    positions: createPositionsRepository(db),
    readSeries: () => readSelicSeries(db),
    readPreferences: (userId) => readPlanPreferences(db, userId),
    monthCloses: createMonthCloseRepository(db),
  };
}
