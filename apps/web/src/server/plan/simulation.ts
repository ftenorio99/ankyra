import {
  ASSET_CLASSES,
  type AssetClass,
  type BlockId,
  type Competence,
  type PlanBlocker,
  type PlanKind,
  type Position,
  type SelicSeries,
  addMonths,
  competenceFromDate,
  computePlan,
  cycleState,
  effectiveWeights,
  getBlocks,
  groupByClass,
  loadMethodology,
  planBlockers,
  planType,
} from "@ankyra/core";
import methodologyJson from "../../../../../config/metodologia-v1.json";
import { civilDateInSaoPaulo } from "../../lib/civil-date";
import type { PlanSimulation } from "../contracts/plan";
import type { PlanPreferenceValues } from "./preferences";

const methodology = loadMethodology(methodologyJson);
const blocks = getBlocks(methodology);

const BLOCK_OF = Object.fromEntries(
  Object.entries(blocks).flatMap(([block, classes]) =>
    classes.map((assetClass) => [assetClass, block]),
  ),
) as Record<AssetClass, BlockId>;

/** Posição como o banco a devolve; só o que a simulação lê. */
export type PlanPosition = {
  code: string;
  assetClass: AssetClass | null;
  mapping: Position["mapping"];
  valueCents: number;
  updatedAt: Date;
};

export type PlanSimulationInput = {
  positions: readonly PlanPosition[];
  series: SelicSeries;
  preferences: PlanPreferenceValues;
  now: Date;
  contributionCents: number;
  /** Ausente: o modo indicado pela regra. */
  mode?: PlanKind;
};

export type PlanSimulationResult =
  | { blocked: PlanBlocker[]; end: Competence }
  | { blocked?: undefined; simulation: PlanSimulation; end: Competence };

/** Mês `fim` do plano: o anterior ao mês de `now` em São Paulo (RN-03). */
export function planEnd(now: Date): Competence {
  return addMonths(competenceFromDate(civilDateInSaoPaulo(now)), -1);
}

/**
 * Simulação do plano do mês (RF-20 a RF-22): junta posições, série da Selic,
 * preferências e a metodologia, e chama o núcleo. Não grava nada nem lê o
 * relógio. Lança `RangeError` quando o núcleo recusa a entrada.
 */
export function buildPlanSimulation(
  input: PlanSimulationInput,
): PlanSimulationResult {
  const { positions, series, preferences, now, contributionCents } = input;
  const end = planEnd(now);
  const corePositions: Position[] = positions.map((position) => ({
    code: position.code,
    assetClass: position.assetClass,
    mapping: position.mapping,
    valueCents: position.valueCents,
    updatedAt: civilDateInSaoPaulo(position.updatedAt),
  }));
  const { blockers, warnings } = planBlockers({
    positions: corePositions,
    selicSeries: series,
    end,
    // A tabela de fechamentos nasce na #47.
    existingClose: false,
    today: civilDateInSaoPaulo(now),
  });
  if (blockers.length > 0) return { blocked: [...blockers], end };

  const state = cycleState(series, end).state;
  const weights = effectiveWeights(methodology, state);
  const rule = planType(series, end);
  const kind = input.mode ?? rule.type;
  const current = groupByClass(corePositions).byClass;
  const plan = computePlan({
    current,
    contribution: contributionCents,
    weights,
    kind,
    preferences: {
      minimumOrder: preferences.minOrderCents,
      roundLot: preferences.roundLotCents,
    },
  });
  const orders = ASSET_CLASSES.filter(
    (c) => plan.computed[c] !== 0 || plan.executable[c] !== 0,
  ).map((assetClass) => ({
    assetClass,
    block: BLOCK_OF[assetClass],
    computedCents: plan.computed[assetClass],
    executableCents: plan.executable[assetClass],
  }));

  return {
    end,
    simulation: {
      competence: addMonths(end, 1),
      planType: kind,
      ruleIndicatedType: rule.type,
      ruleReasons: [...rule.reasons],
      outsideCalendar: kind !== rule.type,
      signalState: state,
      contributionCents,
      orders,
      explanation: {
        aboveTarget: [...plan.explanation.aboveTarget],
        zeroedByMinimum: [...plan.explanation.zeroedByMinimum],
        addedToAnchorCents: plan.explanation.addedToAnchorCents,
      },
      preferences: {
        minOrderCents: preferences.minOrderCents,
        roundLotCents: preferences.roundLotCents,
      },
      warnings: [...warnings],
      estimatedTaxCents: null,
    },
  };
}
