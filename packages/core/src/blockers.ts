/**
 * Bloqueios e avisos do plano (RN-14, RN-23) e a frase da tela Hoje (RN-25).
 *
 * Tudo é função pura: a data de hoje entra por parâmetro, e nenhuma função usa
 * o relógio. O núcleo devolve chaves e parâmetros; o texto é da interface.
 */
import type { PlanType } from "./calendar";
import {
  type CivilDate,
  type Competence,
  isCivilDate,
  lastDay,
  parseCompetence,
} from "./competence";
import { ASSET_CLASSES, type AssetClass } from "./methodology";
import type { Cents } from "./money";
import { type Position, assertPosition } from "./positions";
import type { SelicSeries, SignalState } from "./signal";

/** Bloqueios da RN-23, na ordem da tabela. */
export type PlanBlocker = "no-positions" | "stale-selic" | "month-closed";

/** Avisos que não bloqueiam (RN-14, RN-23). */
export type PlanWarning = "stale-positions" | "pending-positions";

export interface PlanBlockersInput {
  positions: readonly Position[];
  selicSeries: SelicSeries;
  /** Último mês fechado; o plano vale para `end + 1`. */
  end: Competence;
  /** Há fechamento para `alvo = end + 1`. */
  existingClose: boolean;
  today: CivilDate;
}

export interface PlanBlockersResult {
  blockers: readonly PlanBlocker[];
  warnings: readonly PlanWarning[];
}

export type MonthCompletion =
  | { key: "month-closed"; params: Record<string, never> }
  | { key: "blocked"; params: { blocker: PlanBlocker } }
  | { key: "brazil-out"; params: Record<string, never> }
  | { key: "brazil-in"; params: Record<string, never> }
  | { key: "rebalance"; params: { orderCount: number } }
  | { key: "contribution"; params: { contributionCents: Cents } };

export interface MonthCompletionInput {
  blockers: readonly PlanBlocker[];
  state: SignalState;
  previousState: SignalState;
  /** Obrigatório quando não há bloqueio. */
  plan?: {
    type: PlanType;
    executable: Readonly<Record<AssetClass, Cents>>;
    contributionCents: Cents;
  };
}

const BLOCKER_ORDER: readonly PlanBlocker[] = [
  "no-positions",
  "stale-selic",
  "month-closed",
];
const SIGNAL_STATES: readonly SignalState[] = ["inside", "outside"];

/** RN-14: posições atualizadas há mais de 7 dias geram aviso. */
const MAX_POSITION_AGE_DAYS = 7;

/** Dias desde 0000-03-01 no calendário gregoriano, só com aritmética. */
function dayNumber(date: CivilDate): number {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const shiftedYear = month <= 2 ? year - 1 : year;
  const shiftedMonth = month <= 2 ? month + 9 : month - 3;
  return (
    365 * shiftedYear +
    Math.floor(shiftedYear / 4) -
    Math.floor(shiftedYear / 100) +
    Math.floor(shiftedYear / 400) +
    Math.floor((153 * shiftedMonth + 2) / 5) +
    day
  );
}

function assertCivilDate(value: unknown, label: string): void {
  if (typeof value !== "string" || !isCivilDate(value)) {
    throw new RangeError(`${label} inválida: ${String(value)}`);
  }
}

/** RN-23 e RN-14: bloqueios do plano, na ordem da RN-23, e avisos. */
export function planBlockers(input: PlanBlockersInput): PlanBlockersResult {
  const { positions, selicSeries, existingClose, today } = input;
  if (!Array.isArray(positions)) {
    throw new RangeError("lista de posições inválida");
  }
  positions.forEach(assertPosition);
  if (!Array.isArray(selicSeries)) {
    throw new RangeError("série da Selic inválida");
  }
  const end = parseCompetence(input.end);
  if (typeof existingClose !== "boolean") {
    throw new RangeError(
      `fechamento existente inválido: ${String(existingClose)}`,
    );
  }
  assertCivilDate(today, "data de hoje");

  const blockers: PlanBlocker[] = [];
  if (positions.length === 0) blockers.push("no-positions");
  const lastPoint = selicSeries[selicSeries.length - 1];
  if (lastPoint !== undefined) {
    assertCivilDate(lastPoint.date, "data do último ponto da Selic");
  }
  if (lastPoint === undefined || lastPoint.date < lastDay(end)) {
    blockers.push("stale-selic");
  }
  if (existingClose) blockers.push("month-closed");

  const warnings: PlanWarning[] = [];
  if (positions.length > 0) {
    const latest = positions.reduce(
      (max, position) => (position.updatedAt > max ? position.updatedAt : max),
      positions[0]!.updatedAt,
    );
    if (dayNumber(today) - dayNumber(latest) > MAX_POSITION_AGE_DAYS) {
      warnings.push("stale-positions");
    }
  }
  if (positions.some((position) => position.mapping === "pending")) {
    warnings.push("pending-positions");
  }
  return { blockers, warnings };
}

/**
 * RN-25: chave da frase da tela Hoje e seus parâmetros, pela primeira
 * situação que valer: mês concluído, outro bloqueio, mudança de sinal,
 * rebalanceamento integral, aporte (SPEC-19).
 */
export function monthCompletion(input: MonthCompletionInput): MonthCompletion {
  const { blockers, state, previousState, plan } = input;
  if (!Array.isArray(blockers)) {
    throw new RangeError("lista de bloqueios inválida");
  }
  for (const blocker of blockers) {
    if (!BLOCKER_ORDER.includes(blocker)) {
      throw new RangeError(`bloqueio desconhecido: ${String(blocker)}`);
    }
  }
  if (
    !SIGNAL_STATES.includes(state) ||
    !SIGNAL_STATES.includes(previousState)
  ) {
    throw new RangeError(
      `estado do sinal desconhecido: ${String(previousState)} → ${String(state)}`,
    );
  }

  if (blockers.includes("month-closed"))
    return { key: "month-closed", params: {} };
  const firstBlocker = BLOCKER_ORDER.find((b) => blockers.includes(b));
  if (firstBlocker !== undefined) {
    return { key: "blocked", params: { blocker: firstBlocker } };
  }

  if (typeof plan !== "object" || plan === null) {
    throw new RangeError("sem bloqueio, a frase precisa do plano");
  }
  const kind = plan.type?.type;
  if (kind !== "contribution" && kind !== "rebalance") {
    throw new RangeError(`tipo do plano desconhecido: ${String(kind)}`);
  }
  for (const assetClass of ASSET_CLASSES) {
    const order = plan.executable?.[assetClass];
    if (typeof order !== "number" || !Number.isSafeInteger(order)) {
      throw new RangeError(
        `ordem executável inválida de ${assetClass}: ${String(order)}`,
      );
    }
  }
  const { contributionCents } = plan;
  if (
    typeof contributionCents !== "number" ||
    !Number.isSafeInteger(contributionCents) ||
    contributionCents < 0
  ) {
    throw new RangeError(`aporte inválido: ${String(contributionCents)}`);
  }

  if (state !== previousState) {
    if (kind !== "rebalance") {
      // RN-06: a mudança de estado sempre gera rebalanceamento integral.
      throw new RangeError("mudança de estado com plano de aporte");
    }
    return {
      key: state === "outside" ? "brazil-out" : "brazil-in",
      params: {},
    };
  }
  if (kind === "rebalance") {
    const orderCount = ASSET_CLASSES.filter(
      (assetClass) => plan.executable[assetClass] !== 0,
    ).length;
    return { key: "rebalance", params: { orderCount } };
  }
  return { key: "contribution", params: { contributionCents } };
}
