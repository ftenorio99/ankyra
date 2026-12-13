import type { Competence, PlanBlocker } from "@ankyra/core";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "../../db/client";
import { readSessionUserId } from "../auth/session";
import type { MonthClose, MonthCloseList } from "../contracts/month-close";
import type {
  ContributionSuggestionDto,
  PlanSimulation,
} from "../contracts/plan";
import { readSelicSeries } from "../market-data/selic-target";
import { readPluggyEnvironment } from "../open-finance/config";
import { listPositions } from "../positions/repository";
import { loadContributionSuggestion } from "./contribution-suggestion";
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
      /** Aporte sugerido pelo saldo (SPEC-114); `null` sem conexão ou com falha. */
      suggestion: ContributionSuggestionDto | null;
    };

/**
 * Sugestão pelo saldo, sem derrubar o Plano: qualquer falha vira `null`, e o
 * log recebe só a classe do erro, nunca valores (SPEC-114).
 */
async function readSuggestion(
  db: ReturnType<typeof getDb>,
  userId: string,
  now: Date,
  log: (line: string) => void,
): Promise<ContributionSuggestionDto | null> {
  try {
    return await loadContributionSuggestion(db, userId, {
      environment: readPluggyEnvironment(),
      now,
    });
  } catch (error) {
    const name =
      error instanceof Error ? error.constructor.name || "Error" : typeof error;
    log(`plano sugestao=indisponivel classe=${name}`);
    return null;
  }
}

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
  log: (line: string) => void = (line) => console.warn(line),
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
    suggestion: await readSuggestion(db, userId, now, log),
  };
}

/** Todos os fechamentos do usuário, ativos e reabertos, para o histórico. */
export async function loadSessionMonthCloses(): Promise<MonthCloseList> {
  const userId = await requireSessionUserId();
  return {
    closes: await createMonthCloseRepository(getDb()).list(userId),
  };
}
