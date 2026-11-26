import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { EvolutionView } from "../contracts/evolution";
import { readMonthlyReturns } from "../market-data/monthly-returns";
import { readSelicSeries } from "../market-data/selic-target";
import { createMonthCloseRepository } from "../plan/month-close-repository";
import {
  IncompleteSeriesError,
  buildEvolution,
  evolutionEnd,
  evolutionStart,
  evolutionWindow,
} from "./evolution";

/** Vista da tela Evolução; `incomplete` quando falta um mês no meio da série. */
export type SessionEvolution =
  | { status: "ready"; view: EvolutionView }
  | { status: "incomplete"; window: EvolutionView["window"] };

/** Sessão da página ou redireciona: o proxy já barra sem sessão. */
async function requireSessionUserId(): Promise<string> {
  const userId = await readSessionUserId(await headers());
  // A sessão pode ter expirado entre o proxy e a página.
  if (userId === null) redirect("/entrar");
  return userId;
}

/** Vista da tela Evolução para o usuário da sessão, no servidor. Só lê. */
export async function loadSessionEvolution(
  now: Date = new Date(),
): Promise<SessionEvolution> {
  const userId = await requireSessionUserId();
  const db = getDb();
  const [rows, selicSeries, closes] = await Promise.all([
    readMonthlyReturns(db, evolutionStart(), evolutionEnd(now)),
    readSelicSeries(db),
    createMonthCloseRepository(db).listActiveValues(userId, evolutionStart()),
  ]);
  try {
    return {
      status: "ready",
      view: buildEvolution({ rows, selicSeries, closes, now }),
    };
  } catch (error) {
    // As outras seções da tela não dependem dos retornos; o resto sobe.
    if (error instanceof IncompleteSeriesError) {
      return { status: "incomplete", window: evolutionWindow(now) };
    }
    throw error;
  }
}
