import {
  ASSET_CLASSES,
  type AssetClass,
  type BlockId,
  type CopomCalendar,
  type Cents,
  type MonthCompletion,
  NoUpcomingMeetingError,
  type Position,
  type SelicSeries,
  addMonths,
  cycleState,
  effectiveWeights,
  getBlocks,
  lastDay,
  loadMethodology,
  monthCompletion,
  nextMeeting,
  nextRebalancing,
  planBlockers,
  summarizePortfolio,
  windowMonth,
} from "@ankyra/core";
import methodologyJson from "../../../../../config/metodologia-v1.json";
import { civilDateInSaoPaulo } from "../../lib/civil-date";
import type { TodayView } from "../contracts/today";
import type { PlanPreferenceValues } from "../plan/preferences";
import {
  type PlanPosition,
  buildPlanSimulation,
  planEnd,
} from "../plan/simulation";

const methodology = loadMethodology(methodologyJson);
const blocks = getBlocks(methodology);

/** Ordem dos blocos na tela Hoje (RN-02). */
const BLOCK_ORDER: readonly BlockId[] = [
  "anchor",
  "inflation",
  "brazil",
  "world",
];

/** Meses da janela de avaliação (RN-18). */
const WINDOW_LENGTH = 36;

export type BuildTodayInput = {
  positions: readonly PlanPosition[];
  series: SelicSeries;
  preferences: PlanPreferenceValues;
  now: Date;
  /** Há fechamento ativo para o mês de `now` (RN-23, `month-closed`). */
  hasActiveClose: boolean;
  calendar: CopomCalendar;
};

/** Posição no formato do núcleo: a data de atualização vira data civil. */
function toCorePosition(position: PlanPosition): Position {
  return {
    code: position.code,
    assetClass: position.assetClass,
    mapping: position.mapping,
    valueCents: position.valueCents,
    updatedAt: civilDateInSaoPaulo(position.updatedAt),
  };
}

/**
 * Dados da tela Hoje (SPEC-48) para o mês de `now`: frase do mês, bloqueios,
 * patrimônio, blocos, sinal e datas. Junta as funções do núcleo sem regra
 * financeira nova. Não grava nada nem lê o relógio: `now` entra por parâmetro.
 */
export function buildToday(input: BuildTodayInput): TodayView {
  const { positions, series, preferences, now, hasActiveClose, calendar } =
    input;
  const fim = planEnd(now);
  const alvo = addMonths(fim, 1);
  const today = civilDateInSaoPaulo(now);
  const corePositions = positions.map(toCorePosition);
  const lastPoint = series.at(-1);

  // Sem série cobrindo `fim`, o sinal é indisponível e os alvos são os da metodologia.
  const signalCovered =
    lastPoint !== undefined && lastPoint.date >= lastDay(fim);
  const cycle = cycleState(series, fim);
  const previous = cycleState(series, addMonths(fim, -1));
  const weights = effectiveWeights(
    methodology,
    signalCovered ? cycle.state : "inside",
  );

  const { blockers, warnings } = planBlockers({
    positions: corePositions,
    selicSeries: series,
    end: fim,
    existingClose: hasActiveClose,
    today,
  });

  let completion: MonthCompletion;
  if (blockers.length > 0) {
    completion = monthCompletion({
      blockers,
      state: cycle.state,
      previousState: previous.state,
    });
  } else {
    const result = buildPlanSimulation({
      positions,
      series,
      preferences,
      now,
      contributionCents: preferences.defaultContributionCents,
      existingClose: false,
    });
    if (result.blocked !== undefined) {
      completion = monthCompletion({
        blockers: result.blocked,
        state: cycle.state,
        previousState: previous.state,
      });
    } else {
      const executable = Object.fromEntries(
        ASSET_CLASSES.map((assetClass) => [assetClass, 0]),
      ) as Record<AssetClass, Cents>;
      for (const order of result.simulation.orders) {
        executable[order.assetClass] = order.executableCents;
      }
      completion = monthCompletion({
        blockers: [],
        state: cycle.state,
        previousState: previous.state,
        plan: {
          type: result.workings.rule,
          executable,
          contributionCents: result.simulation.contributionCents,
        },
      });
    }
  }

  const summary = summarizePortfolio(corePositions, weights, methodology);
  const blocksView =
    summary.totalCents === 0
      ? null
      : BLOCK_ORDER.map((id) => ({
          id,
          currentWeight: summary.blockValues[id] / summary.totalCents,
          targetWeight: blocks[id].reduce(
            (sum, assetClass) => sum + weights[assetClass],
            0,
          ),
        }));

  let window: TodayView["window"] = null;
  try {
    window = { month: windowMonth(methodology, fim), of: WINDOW_LENGTH };
  } catch (error) {
    // Antes do início da janela, a legenda some (CA8); só o `RangeError` é esperado.
    if (!(error instanceof RangeError)) throw error;
  }

  let nextCopom: TodayView["nextCopom"] = null;
  try {
    const meeting = nextMeeting(calendar, today);
    nextCopom = {
      start: meeting.start,
      end: meeting.end,
      inProgress: meeting.start <= today && today <= meeting.end,
    };
  } catch (error) {
    if (!(error instanceof NoUpcomingMeetingError)) throw error;
  }

  const signal: TodayView["signal"] = signalCovered
    ? {
        state: cycle.state,
        lastChange: cycle.lastChange,
        changePp: cycle.changePp,
        monthsSince: cycle.monthsSince,
      }
    : {
        state: "unavailable",
        lastChange: null,
        changePp: null,
        monthsSince: null,
      };

  return {
    competence: alvo,
    end: fim,
    completion,
    blockers: [...blockers],
    warnings: [...warnings],
    totalCents: summary.totalCents,
    window,
    blocks: blocksView,
    signal,
    selicLastDate: lastPoint?.date ?? null,
    nextCopom,
    nextRebalancing: nextRebalancing(fim),
    hasPositions: positions.length > 0,
  };
}
