import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import { readSelicSeries } from "../market-data/selic-target";
import { createMonthCloseRepository } from "../plan/month-close-repository";
import { readPlanPreferences } from "../plan/preferences";
import { createPositionsRepository } from "../positions/repository";
import type { TodayDeps } from "./handlers";

/** Dependências reais de `GET /api/hoje`: a sessão da requisição e o banco. */
export function todayDeps(request: Request): TodayDeps {
  const db = getDb();
  return {
    getUserId: () => readSessionUserId(request.headers),
    positions: createPositionsRepository(db),
    readSeries: () => readSelicSeries(db),
    readPreferences: (userId) => readPlanPreferences(db, userId),
    monthCloses: createMonthCloseRepository(db),
  };
}
