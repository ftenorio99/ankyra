import type { Competence, PlanBlocker } from "@ankyra/core";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { MonthClose, MonthCloseList } from "../contracts/month-close";
import type { PlanSimulation } from "../contracts/plan";
import { readSelicSeries } from "../market-data/selic-target";
import { listPositions } from "../positions/repository";
import { createMonthCloseRepository } from "./month-close-repository";
import { readPlanPreferences } from "./preferences";
import { alvoOf, buildPlanSimulation } from "./simulation";

export type SessionPlan =
  | { status: "blocked"; blockers: PlanBlocker[]; end: Competence }
  /** Há fechamento ativo para o mês: mostra o fechamento, no lugar do bloqueio. */
  | { status: "closed"; close: MonthClose }
  | {
      status: "ready";
      simulation: PlanSimulation;
      /** Aporte padrão do usuário, que abre o campo (RF-26). */
      defaultContributionCents: number;
    };

/** Sessão da página ou redireciona: o proxy já barra sem sessão. */
async function requireSessionUserId(): Promise<string> {
  const userId = await readSessionUserId(await headers());
  // A sessão pode ter expirado entre o proxy e a página.
  if (userId === null) redirect("/entrar");
  return userId;
}

/**
 * Primeiro cálculo da tela `/plano`, no servidor: com o aporte padrão e o modo
 * da regra. Usa a mesma montagem do handler da rota. Com fechamento ativo para
 * o mês, devolve o fechamento sem calcular nada.
 */
export async function loadSessionPlan(
  now: Date = new Date(),
): Promise<SessionPlan> {
  const userId = await requireSessionUserId();
  const db = getDb();
  const active = await createMonthCloseRepository(db).findActive(
    userId,
    alvoOf(now),
  );
  if (active !== null) return { status: "closed", close: active };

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

/** Todos os fechamentos do usuário, ativos e reabertos, para o histórico. */
export async function loadSessionMonthCloses(): Promise<MonthCloseList> {
  const userId = await requireSessionUserId();
  return {
    closes: await createMonthCloseRepository(getDb()).list(userId),
  };
}
