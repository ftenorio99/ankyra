import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import { readLatestFocusSurvey } from "../market-data/focus-selic";
import { readLatestIndicators } from "../market-data/market-indicators";
import { readSelicSeries } from "../market-data/selic-target";
import { listPositions } from "../positions/repository";
import { copomCalendar } from "../today/copom-calendar";
import { type SignalView, buildSignalView } from "./signal-view";

/** Sessão da página ou redireciona: o proxy já barra sem sessão. */
async function requireSessionUserId(): Promise<string> {
  const userId = await readSessionUserId(await headers());
  // A sessão pode ter expirado entre o proxy e a página.
  if (userId === null) redirect("/entrar");
  return userId;
}

/** Vista da tela Sinais para o usuário da sessão, no servidor. */
export async function loadSessionSignal(
  now: Date = new Date(),
): Promise<SignalView> {
  const userId = await requireSessionUserId();
  const db = getDb();
  const [positions, series, focusSurvey, indicators] = await Promise.all([
    listPositions(db, userId),
    readSelicSeries(db),
    readLatestFocusSurvey(db),
    readLatestIndicators(db),
  ]);
  return buildSignalView({
    positions,
    series,
    calendar: copomCalendar,
    focusSurvey,
    indicators,
    now,
  });
}
