/**
 * Tipo do plano e calendário (RN-06, RN-18).
 *
 * Tudo é função pura: a série da Selic, o mês `fim` e a metodologia entram por
 * parâmetro. `fim` é o último mês fechado; o plano calculado com ele vale para
 * o mês seguinte, `alvo` (RN-03).
 */
import {
  type Competence,
  addMonths,
  monthOfYear,
  monthsSince,
  parseCompetence,
} from "./competence";
import type { Methodology } from "./methodology";
import { type SelicSeries, cycleState } from "./signal";

/** Plano de aporte (`contribution`) ou de rebalanceamento integral. */
export type PlanKind = "contribution" | "full-rebalancing";

/** Por que o plano é de rebalanceamento integral (RN-06). */
export type PlanReason = "calendar" | "state-change";

/** Tipo do plano de `alvo`, com os motivos; aporte não tem motivo. */
export interface PlanType {
  type: PlanKind;
  reasons: readonly PlanReason[];
}

/** Meses de fechamento de trimestre: março, junho, setembro e dezembro. */
const QUARTER_SIZE = 3;

/** Duração da janela de avaliação, em meses (RN-18). */
const WINDOW_MONTHS = 36;

function isQuarterClose(competence: Competence): boolean {
  return monthOfYear(competence) % QUARTER_SIZE === 0;
}

/**
 * RN-06: o plano de `alvo` é de rebalanceamento integral quando `fim` fecha um
 * trimestre ou quando `estado(fim) ≠ estado(fim − 1)`; nos outros meses, de
 * aporte. Os dois motivos podem valer juntos.
 */
export function planType(selicSeries: SelicSeries, fim: Competence): PlanType {
  const end = parseCompetence(fim);
  const reasons: PlanReason[] = [];
  if (isQuarterClose(end)) reasons.push("calendar");
  const current = cycleState(selicSeries, end).state;
  const previous = cycleState(selicSeries, addMonths(end, -1)).state;
  if (current !== previous) reasons.push("state-change");
  return {
    type: reasons.length > 0 ? "full-rebalancing" : "contribution",
    reasons,
  };
}

/**
 * Próximo fechamento de trimestre depois de `fim`, sem contar o próprio `fim`:
 * `2026-10` → `2026-12`, `2026-12` → `2027-03`.
 */
export function nextRebalancing(fim: Competence): Competence {
  const end = parseCompetence(fim);
  const remainder = monthOfYear(end) % QUARTER_SIZE;
  return addMonths(end, QUARTER_SIZE - remainder);
}

/** RN-18: último mês da janela de 36 meses (`2029-10` na v1). */
export function windowEnd(methodology: Methodology): Competence {
  return addMonths(methodology.trackingStart, WINDOW_MONTHS - 1);
}

/**
 * RN-18: mês atual da janela = meses fechados desde o início + 1, limitado a
 * 36. Com `fim` no mês anterior ao `tracking_start`, nenhum mês fechou e o mês
 * da janela é 1. Antes disso a janela não existe e a função lança `RangeError`.
 */
export function windowMonth(methodology: Methodology, fim: Competence): number {
  const end = parseCompetence(fim);
  const closedMonths = monthsSince(end, methodology.trackingStart) + 1;
  if (closedMonths < 0) {
    throw new RangeError(
      `mês fechado ${end} é anterior à janela que começa em ${methodology.trackingStart}`,
    );
  }
  return Math.min(closedMonths + 1, WINDOW_MONTHS);
}
