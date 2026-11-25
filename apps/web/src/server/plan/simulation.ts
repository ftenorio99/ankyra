import {
  ASSET_CLASSES,
  type AssetClass,
  type BlockId,
  type Competence,
  type CycleState,
  type PlanBlocker,
  type PlanKind,
  type PlanType,
  type Position,
  type SelicSeries,
  addMonths,
  competenceFromDate,
  computePlan,
  cycleState,
  effectiveWeights,
  estimateSaleTax,
  getBlocks,
  groupByClass,
  loadMethodology,
  planBlockers,
  planType,
  sumCents,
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

/** Bloco de cada classe, para a interface (texto de ordem). */
export const blockOfClass = (assetClass: AssetClass): BlockId =>
  BLOCK_OF[assetClass];

/** Versão da metodologia usada no cálculo (`v1`), gravada no fechamento. */
export const METHODOLOGY_VERSION: string = methodology.version;

/** Posição como o banco a devolve; só o que a simulação lê. */
export type PlanPosition = {
  code: string;
  assetClass: AssetClass | null;
  mapping: Position["mapping"];
  valueCents: number;
  /** Quantidade e preço médio só servem à estimativa de imposto (RN-15). */
  quantity: number | null;
  averagePriceCents: number | null;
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
  /** Há fechamento ativo para o mês de `now` (RN-23, `month-closed`). */
  existingClose?: boolean;
};

/** Cálculo completo, sem o corte de ordens zeradas da simulação (SPEC-47). */
export type PlanWorkings = {
  computed: Record<AssetClass, number>;
  executable: Record<AssetClass, number>;
  /** Soma por classe das posições com classe, as usadas no cálculo. */
  byClass: Record<AssetClass, number>;
  rule: PlanType;
  signal: CycleState;
};

export type PlanSimulationResult =
  | { blocked: PlanBlocker[]; end: Competence }
  | {
      blocked?: undefined;
      simulation: PlanSimulation;
      end: Competence;
      workings: PlanWorkings;
    };

/** Mês `fim` do plano: o anterior ao mês de `now` em São Paulo (RN-03). */
export function planEnd(now: Date): Competence {
  return addMonths(competenceFromDate(civilDateInSaoPaulo(now)), -1);
}

/** Mês que o plano cobre: o de `now` em São Paulo (`alvo`). */
export function alvoOf(now: Date): Competence {
  return addMonths(planEnd(now), 1);
}

/**
 * Simulação do plano do mês (RF-20 a RF-22): junta posições, série da Selic,
 * preferências e a metodologia, e chama o núcleo. Não grava nada nem lê o
 * relógio. Lança `RangeError` quando o núcleo recusa a entrada.
 */
export function buildPlanSimulation(
  input: PlanSimulationInput,
): PlanSimulationResult {
  const {
    positions,
    series,
    preferences,
    now,
    contributionCents,
    existingClose = false,
  } = input;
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
    existingClose,
    today: civilDateInSaoPaulo(now),
  });
  if (blockers.length > 0) return { blocked: [...blockers], end };

  const signal = cycleState(series, end);
  const state = signal.state;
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
    // RN-15: só informa; não muda a ordem.
    tax:
      plan.executable[assetClass] < 0
        ? estimateSaleTax(
            -plan.executable[assetClass],
            positions.filter((p) => p.assetClass === assetClass),
          )
        : null,
  }));
  const estimates = orders.flatMap((order) => {
    const cents = order.tax?.estimatedCents ?? null;
    return cents === null ? [] : [cents];
  });

  return {
    end,
    workings: {
      computed: { ...plan.computed },
      executable: { ...plan.executable },
      byClass: { ...current },
      rule,
      signal,
    },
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
      estimatedTaxCents: estimates.length > 0 ? sumCents(estimates) : null,
    },
  };
}
