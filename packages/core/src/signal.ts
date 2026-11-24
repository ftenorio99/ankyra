/**
 * Sinal dos juros e pesos efetivos (RN-04, RN-05, RN-21, RN-22).
 *
 * Tudo é função pura: a série da Selic e o mês avaliado entram por parâmetro.
 * Nenhuma função confere se a série cobre o fim do mês; esse bloqueio é a
 * RN-23, fora deste módulo.
 */
import type { CopomMeeting } from "./copom";
import {
  type CivilDate,
  type Competence,
  competenceFromDate,
  isCivilDate,
  lastDay,
  monthsSince as monthsBetween,
  parseCompetence,
} from "./competence";
import {
  ASSET_CLASSES,
  type AssetClass,
  type Methodology,
} from "./methodology";

/** Meta Selic em % ao ano (ex.: `14.75`) que vale a partir de `date`. */
export interface SelicPoint {
  readonly date: CivilDate;
  readonly value: number;
}

/** Pontos em ordem crescente de data: um por dia ou só os dias de mudança. */
export type SelicSeries = readonly SelicPoint[];

/** Estado do bloco Brasil: dentro (`inside`) ou fora (`outside`). */
export type SignalState = "inside" | "outside";

/** Estado do ciclo num mês, com a justificativa (RN-04). */
export interface CycleState {
  state: SignalState;
  lastChange: CivilDate | null;
  changePp: number | null;
  monthsSince: number | null;
}

/** Mudança da meta: a data em que passa a valer e a variação em pp. */
export interface SelicChange {
  date: CivilDate;
  changePp: number;
}

/** Meses, contando o da mudança, em que uma alta deixa o bloco Brasil fora. */
const MAX_MONTHS_OUTSIDE = 2;

/** A meta Selic tem 2 casas; evita restos de ponto flutuante como −0,0999…. */
function roundToHundredths(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

/**
 * A meta Selic e as suas variações têm no máximo 2 casas. Com mais casas, uma
 * alta de 0,001 pp sairia como `changePp` 0, e uma simulação de 0,004 pp não
 * mudaria a meta.
 */
function hasAtMostTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

function assertSeries(selicSeries: SelicSeries): void {
  selicSeries.forEach((point, index) => {
    const label = `série da Selic: ponto ${index + 1} (${String(point.date)})`;
    if (typeof point.date !== "string" || !isCivilDate(point.date)) {
      throw new RangeError(`${label} com data inválida`);
    }
    if (
      !Number.isFinite(point.value) ||
      point.value < 0 ||
      !hasAtMostTwoDecimals(point.value)
    ) {
      throw new RangeError(
        `${label} com valor inválido: ${String(point.value)}`,
      );
    }
    const previous = selicSeries[index - 1];
    if (previous === undefined) return;
    if (point.date === previous.date) {
      throw new RangeError(`${label} com dia repetido`);
    }
    if (point.date < previous.date) {
      throw new RangeError(`${label} fora de ordem`);
    }
  });
}

interface DetectedChange extends SelicChange {
  /** Sentido tirado dos valores originais, antes do arredondamento. */
  isRise: boolean;
}

/** Pontos cujo valor difere do ponto anterior. O primeiro nunca é mudança. */
function detectChanges(selicSeries: SelicSeries): DetectedChange[] {
  assertSeries(selicSeries);
  const changes: DetectedChange[] = [];
  for (let index = 1; index < selicSeries.length; index += 1) {
    const point = selicSeries[index]!;
    const previous = selicSeries[index - 1]!;
    if (point.value === previous.value) continue;
    changes.push({
      date: point.date,
      changePp: roundToHundredths(point.value - previous.value),
      isRise: point.value > previous.value,
    });
  }
  return changes;
}

/**
 * RN-04: estado do ciclo no mês. Considera as mudanças com data até o último
 * dia de `month`, inclusive. Fora quando a mais recente é alta e ocorreu há no
 * máximo 2 meses (mesmo mês = 0); nos outros casos, dentro.
 */
export function cycleState(
  selicSeries: SelicSeries,
  month: Competence,
): CycleState {
  const competence = parseCompetence(month);
  const end = lastDay(competence);
  const last = detectChanges(selicSeries)
    .filter((change) => change.date <= end)
    .at(-1);
  if (last === undefined) {
    return {
      state: "inside",
      lastChange: null,
      changePp: null,
      monthsSince: null,
    };
  }
  const months = monthsBetween(competence, competenceFromDate(last.date));
  return {
    state: last.isRise && months <= MAX_MONTHS_OUTSIDE ? "outside" : "inside",
    lastChange: last.date,
    changePp: last.changePp,
    monthsSince: months,
  };
}

/**
 * RN-05: pesos do mês. Fora: as classes do bloco Brasil ficam com 0 e o CDI
 * recebe a soma delas. Dentro: os pesos-alvo. Devolve sempre um objeto novo.
 */
export function effectiveWeights(
  methodology: Methodology,
  state: SignalState,
): Record<AssetClass, number> {
  if (state !== "inside" && state !== "outside") {
    throw new RangeError(`estado do sinal desconhecido: ${String(state)}`);
  }
  const weights = Object.fromEntries(
    ASSET_CLASSES.map((c) => [c, methodology.targetWeights[c]]),
  ) as Record<AssetClass, number>;
  if (state === "inside") return weights;

  let brazilWeight = 0;
  for (const assetClass of methodology.brazilBlock) {
    brazilWeight += weights[assetClass];
    weights[assetClass] = 0;
  }
  weights.CDI += brazilWeight;
  return weights;
}

/**
 * RN-21: mudança mais recente com data depois do último dia de `end`, ou
 * `null`. A mudança do próprio último dia já entrou no fechamento.
 */
export function changeAfterClose(
  selicSeries: SelicSeries,
  end: Competence,
): SelicChange | null {
  const closeDate = lastDay(parseCompetence(end));
  const last = detectChanges(selicSeries)
    .filter((change) => change.date > closeDate)
    .at(-1);
  return last === undefined
    ? null
    : { date: last.date, changePp: last.changePp };
}

/**
 * RN-22: série nova com uma mudança hipotética no fim. A original não muda, e
 * nada é gravado.
 */
export function simulateChange(
  selicSeries: SelicSeries,
  change: SelicChange,
): SelicSeries {
  assertSeries(selicSeries);
  const last = selicSeries.at(-1);
  if (last === undefined) {
    throw new RangeError("simulação: a série da Selic está vazia");
  }
  if (typeof change.date !== "string" || !isCivilDate(change.date)) {
    throw new RangeError(`simulação: data inválida ${String(change.date)}`);
  }
  if (change.date <= last.date) {
    throw new RangeError(
      `simulação: a data ${change.date} precisa ser posterior a ${last.date}`,
    );
  }
  if (
    !Number.isFinite(change.changePp) ||
    change.changePp === 0 ||
    !hasAtMostTwoDecimals(change.changePp)
  ) {
    throw new RangeError(
      `simulação: variação inválida ${String(change.changePp)}`,
    );
  }
  const value = roundToHundredths(last.value + change.changePp);
  if (value < 0) {
    throw new RangeError(`simulação: a meta resultante é negativa (${value})`);
  }
  return [...selicSeries, { date: change.date, value }];
}

/** Dias depois do fim da reunião em que a nova meta ainda conta como decisão (SPEC-49). */
const DECISION_WINDOW_DAYS = 7;

/** Data civil somada a `days` dias, só com aritmética UTC (sem relógio). */
function addCivilDays(date: CivilDate, days: number): CivilDate {
  const [year, month, day] = date.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

/**
 * Decisão de uma reunião do Copom, pela série (SPEC-49, RN-04): a primeira
 * mudança com data em (fim da reunião, fim + 7 dias] é `rise` (alta) ou `cut`
 * (corte). Sem ela, `hold` (manutenção) com a meta que valia no fim da
 * reunião. `pending` quando a série não tem dado antes nem depois do fim.
 */
export type MeetingDecision =
  | { kind: "rise" | "cut"; date: CivilDate; changePp: number; value: number }
  | { kind: "hold"; value: number }
  | { kind: "pending" };

export function meetingDecision(
  selicSeries: SelicSeries,
  meeting: CopomMeeting,
): MeetingDecision {
  assertSeries(selicSeries);
  const end = meeting.end;
  if (typeof end !== "string" || !isCivilDate(end)) {
    throw new RangeError(`reunião com data inválida: ${String(end)}`);
  }
  const before = selicSeries.filter((point) => point.date <= end).at(-1);
  const after = selicSeries.filter((point) => point.date > end);
  if (before === undefined || after.length === 0) return { kind: "pending" };

  const windowEnd = addCivilDays(end, DECISION_WINDOW_DAYS);
  for (const point of after) {
    if (point.date > windowEnd) break;
    if (point.value !== before.value) {
      return {
        kind: point.value > before.value ? "rise" : "cut",
        date: point.date,
        changePp: roundToHundredths(point.value - before.value),
        value: point.value,
      };
    }
  }
  return { kind: "hold", value: before.value };
}
