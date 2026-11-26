import {
  type AssetClass,
  type Competence,
  type CopomCalendar,
  type CopomMeeting,
  type CycleState,
  DEFAULT_PLAN_PREFERENCES,
  type MeetingDecision,
  NoUpcomingMeetingError,
  type Position,
  type SelicChange,
  type SelicSeries,
  type SignalState,
  addMonths,
  changeAfterClose,
  competenceFromDate,
  computePlan,
  cycleState,
  effectiveWeights,
  groupByClass,
  lastDay,
  loadMethodology,
  meetingDecision,
  nextMeeting,
  simulateChange,
} from "@ankyra/core";
import type { FocusOutlook, FocusSelicRow } from "@ankyra/market-data";
import methodologyJson from "../../../../../config/metodologia-v1.json";
import { civilDateInSaoPaulo } from "../../lib/civil-date";
import type { IndicatorPoint } from "../market-data/market-indicators";
import { type PlanPosition, planEnd } from "../plan/simulation";
import { upcomingFocusOutlook } from "./focus-outlook";

const methodology = loadMethodology(methodologyJson);

/** Alta hipotética da simulação, em pp (SPEC-49, RN-22). */
const SIMULATED_RISE_PP = 0.25;
/** Reuniões passadas mostradas em "Selic recente" (RF-32). */
const RECENT_MEETINGS = 3;
/** Meses de busca da janela da simulação: a janela da regra tem 3 (RN-04). */
const MAX_MONTHS_SCANNED = 12;

/** Simulação "e se o Copom subir?" (RN-22): só leitura, nada é gravado. */
export type SignalSimulation = {
  meeting: CopomMeeting;
  /** Data da alta hipotética: o dia seguinte ao último dia da reunião. */
  date: string;
  changePp: number;
  /** Primeiro e último mês fora, e o mês em que o bloco volta. */
  outsideFrom: Competence;
  outsideTo: Competence;
  returnsIn: Competence;
  /** Quanto iria do bloco Brasil para a Âncora; `null` sem posições. */
  amountToAnchorCents: number | null;
};

type SignalViewBase = {
  /** Último mês fechado (`fim`), `AAAA-MM`. */
  end: Competence;
  recent: Array<{ meeting: CopomMeeting; decision: MeetingDecision }>;
  next: CopomMeeting | null;
  nextInProgress: boolean;
  /** Expectativas do Focus, só como contexto (RN-20); `null` sem expectativa. */
  focus: FocusOutlook | null;
  /** Termômetro de câmbio e inflação, só como contexto (RN-20): o último ponto de cada um, ou `null`. */
  thermometer: SignalThermometer;
};

/** Último ponto gravado do dólar (PTAX de fim de mês) e do IPCA em 12 meses. */
export type SignalThermometer = {
  usdBrl: IndicatorPoint | null;
  ipca12m: IndicatorPoint | null;
};

/** Vista da tela Sinais (SPEC-49). Sem dados de exemplo e sem escrita. */
export type SignalView = SignalViewBase &
  (
    | { status: "stale" }
    | {
        status: "ready";
        state: CycleState;
        previousState: SignalState;
        /** Mudança depois do fim de `fim`, para o aviso de RN-21. */
        changeAfterClose: SelicChange | null;
        simulation: SignalSimulation | null;
      }
  );

export type SignalViewInput = {
  positions: readonly PlanPosition[];
  series: SelicSeries;
  calendar: CopomCalendar;
  /** Reuniões da pesquisa mais recente do Focus; vazia sem pesquisa gravada. */
  focusSurvey: readonly FocusSelicRow[];
  /** Últimos pontos do termômetro; só repassados à vista. */
  indicators: SignalThermometer;
  now: Date;
};

/** Data civil seguinte, só com aritmética UTC (sem relógio). */
function nextCivilDay(date: string): string {
  const [year, month, day] = date.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  return new Date(Date.UTC(year, month - 1, day + 1))
    .toISOString()
    .slice(0, 10);
}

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
 * Quanto iria do bloco Brasil para a Âncora (RN-22): o `computePlan` em
 * rebalanceamento sem aporte, com os pesos de fora. Sem nada no bloco Brasil,
 * é 0 sem chamar o cálculo.
 */
function amountToAnchor(positions: readonly PlanPosition[]): number | null {
  if (positions.length === 0) return null;
  const { byClass } = groupByClass(positions.map(toCorePosition));
  const brazilClasses: readonly AssetClass[] = methodology.brazilBlock;
  const brazilTotal = brazilClasses.reduce((sum, c) => sum + byClass[c], 0);
  if (brazilTotal === 0) return 0;
  const plan = computePlan({
    current: byClass,
    contribution: 0,
    weights: effectiveWeights(methodology, "outside"),
    kind: "rebalance",
    preferences: DEFAULT_PLAN_PREFERENCES,
  });
  return -brazilClasses.reduce((sum, c) => sum + plan.computed[c], 0);
}

/**
 * Simulação da alta de 0,25 pp no dia seguinte ao fim da próxima reunião
 * (RN-22). `null` quando a série já passou dessa data, o que não acontece com
 * a série diária em dia.
 */
function simulate(
  series: SelicSeries,
  meeting: CopomMeeting,
  positions: readonly PlanPosition[],
): SignalSimulation | null {
  const date = nextCivilDay(meeting.end);
  const last = series.at(-1);
  if (last === undefined || last.date >= date) return null;
  const simulated = simulateChange(series, {
    date,
    changePp: SIMULATED_RISE_PP,
  });

  const outside: Competence[] = [];
  let month = competenceFromDate(date);
  const outsideFrom = month;
  for (
    let i = 0;
    i < MAX_MONTHS_SCANNED && cycleState(simulated, month).state === "outside";
    i += 1
  ) {
    outside.push(month);
    month = addMonths(month, 1);
  }
  return {
    meeting,
    date,
    changePp: SIMULATED_RISE_PP,
    outsideFrom,
    outsideTo: outside.at(-1) ?? outsideFrom,
    returnsIn: month,
    amountToAnchorCents: amountToAnchor(positions),
  };
}

/**
 * Vista da tela Sinais (SPEC-49) para o mês de `now`: estado do sinal, as três
 * últimas decisões do Copom, a próxima reunião, o aviso de RN-21, a simulação e
 * as expectativas do Focus e o termômetro de câmbio e inflação, que não
 * entram em nenhum outro campo (RN-20). Sem I/O e sem relógio: `now` entra por parâmetro.
 */
export function buildSignalView(input: SignalViewInput): SignalView {
  const { positions, series, calendar, focusSurvey, indicators, now } = input;
  const end = planEnd(now);
  const today = civilDateInSaoPaulo(now);

  const recent = calendar.meetings
    .filter((meeting) => meeting.end < today)
    .slice(-RECENT_MEETINGS)
    .map((meeting) => ({
      meeting,
      decision: meetingDecision(series, meeting),
    }));

  let next: CopomMeeting | null = null;
  try {
    next = nextMeeting(calendar, today);
  } catch (error) {
    if (!(error instanceof NoUpcomingMeetingError)) throw error;
  }
  const base: SignalViewBase = {
    end,
    recent,
    next,
    nextInProgress: next !== null && next.start <= today && today <= next.end,
    focus: upcomingFocusOutlook(focusSurvey, calendar, today),
    thermometer: { usdBrl: indicators.usdBrl, ipca12m: indicators.ipca12m },
  };

  // A série cobre `fim` quando o último ponto é do último dia de `fim` ou depois (RN-23).
  const lastPoint = series.at(-1);
  if (lastPoint === undefined || lastPoint.date < lastDay(end)) {
    return { ...base, status: "stale" };
  }

  return {
    ...base,
    status: "ready",
    state: cycleState(series, end),
    previousState: cycleState(series, addMonths(end, -1)).state,
    changeAfterClose: changeAfterClose(series, end),
    simulation: next === null ? null : simulate(series, next, positions),
  };
}
