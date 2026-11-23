import type { Competence, PlanBlocker } from "@ankyra/core";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { PlanSimulation } from "../contracts/plan";
import { readSelicSeries } from "../market-data/selic-target";
import { listPositions } from "../positions/repository";
import { readPlanPreferences } from "./preferences";
import { buildPlanSimulation } from "./simulation";

export type SessionPlan =
  | { status: "blocked"; blockers: PlanBlocker[]; end: Competence }
  | {
      status: "ready";
      simulation: PlanSimulation;
      /** Aporte padrão do usuário, que abre o campo (RF-26). */
      defaultContributionCents: number;
    };

/**
 * Primeiro cálculo da tela `/plano`, no servidor: com o aporte padrão e o modo
 * da regra. Usa a mesma montagem do handler da rota.
 */
export async function loadSessionPlan(
  now: Date = new Date(),
): Promise<SessionPlan> {
  const userId = await readSessionUserId(await headers());
  // O proxy já barra sem sessão; aqui a sessão pode ter expirado no meio.
  if (userId === null) redirect("/entrar");
  const db = getDb();
  const [positions, series, preferences] = await Promise.all([
    listPositions(db, userId),
    readSelicSeries(db),
    readPlanPreferences(db, userId),
  ]);
  const result = buildPlanSimulation({
    positions,
    series,
    preferences,
    now,
    contributionCents: preferences.defaultContributionCents,
  });
  if (result.blocked !== undefined) {
    return { status: "blocked", blockers: result.blocked, end: result.end };
  }
  return {
    status: "ready",
    simulation: result.simulation,
    defaultContributionCents: preferences.defaultContributionCents,
  };
}
