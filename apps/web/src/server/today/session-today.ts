import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { TodayView } from "../contracts/today";
import { readSelicSeries } from "../market-data/selic-target";
import { createMonthCloseRepository } from "../plan/month-close-repository";
import { readPlanPreferences } from "../plan/preferences";
import { alvoOf } from "../plan/simulation";
import { listPositions } from "../positions/repository";
import { copomCalendar } from "./copom-calendar";
import { buildToday } from "./today";

/** Sessão da página ou redireciona: o proxy já barra sem sessão. */
async function requireSessionUserId(): Promise<string> {
  const userId = await readSessionUserId(await headers());
  // A sessão pode ter expirado entre o proxy e a página.
  if (userId === null) redirect("/entrar");
  return userId;
}

/**
 * Dados da tela Hoje para o usuário da sessão, no servidor. Usa a mesma
 * montagem (`buildToday`) do handler de `GET /api/hoje`.
 */
export async function loadSessionToday(
  now: Date = new Date(),
): Promise<TodayView> {
  const userId = await requireSessionUserId();
  const db = getDb();
  const [active, positions, series, preferences] = await Promise.all([
    createMonthCloseRepository(db).findActive(userId, alvoOf(now)),
    listPositions(db, userId),
    readSelicSeries(db),
    readPlanPreferences(db, userId),
  ]);
  return buildToday({
    positions,
    series,
    preferences,
    now,
    hasActiveClose: active !== null,
    calendar: copomCalendar,
  });
}
