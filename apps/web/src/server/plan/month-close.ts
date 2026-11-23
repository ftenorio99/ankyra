import { ASSET_CLASSES, type PlanBlocker } from "@ankyra/core";
import type { MonthCloseValues } from "../contracts/month-close";
import {
  METHODOLOGY_VERSION,
  type PlanSimulationInput,
  buildPlanSimulation,
} from "./simulation";

export type MonthCloseBuild =
  { blocked: PlanBlocker[] } | { values: MonthCloseValues };

/**
 * Monta o que o fechamento grava (RN-24) a partir do mesmo cálculo da
 * simulação. Não calcula nada novo: só reúne o que o núcleo já devolveu.
 * Lança `RangeError` quando o núcleo recusa a entrada, como a simulação.
 */
export function buildMonthClose(input: PlanSimulationInput): MonthCloseBuild {
  const result = buildPlanSimulation(input);
  if (result.blocked !== undefined) return { blocked: result.blocked };

  const { simulation, workings } = result;
  const valueBeforeCents = ASSET_CLASSES.reduce(
    (sum, assetClass) => sum + workings.byClass[assetClass],
    0,
  );
  return {
    values: {
      competence: simulation.competence,
      methodologyVersion: METHODOLOGY_VERSION,
      signal: {
        state: workings.signal.state,
        lastChange: workings.signal.lastChange,
        changePp: workings.signal.changePp,
      },
      planType: simulation.planType,
      outsideCalendar: simulation.outsideCalendar,
      contributionCents: simulation.contributionCents,
      valueBeforeCents,
      positions: {
        items: input.positions.map((position) => ({
          code: position.code,
          assetClass: position.assetClass,
          mapping: position.mapping,
          valueCents: position.valueCents,
        })),
        byClass: workings.byClass,
      },
      computedOrders: workings.computed,
      executableOrders: workings.executable,
      preferences: {
        minOrderCents: input.preferences.minOrderCents,
        roundLotCents: input.preferences.roundLotCents,
      },
      concludedAt: input.now,
    },
  };
}
