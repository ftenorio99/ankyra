import {
  ASSET_CLASSES,
  type AssetClass,
  type Competence,
  type MonthlyReturns,
  type RealQuotaClose,
  type SelicSeries,
  addMonths,
  base100,
  loadMethodology,
  monthsSince,
  realQuota,
  simulate,
  windowEnd,
  windowMonth,
} from "@ankyra/core";
import methodologyJson from "../../../../../config/metodologia-v1.json";
import type { EvolutionPoint, EvolutionView } from "../contracts/evolution";
import { planEnd } from "../plan/simulation";

const methodology = loadMethodology(methodologyJson);

/**
 * Valores fixos da série teórica: a cota depende só da proporção entre eles,
 * e são os da prova de coincidência com a referência (SPEC-18). Nunca vêm do
 * usuário: a régua é a mesma para todos.
 */
const THEORETICAL_INITIAL = 100_000;
const THEORETICAL_CONTRIBUTION = 5_000;
const WINDOW_LENGTH = 36 as const;

export type EvolutionRow = {
  competence: Competence;
  assetClass: AssetClass;
  value: number;
};

/** Mês sem as seis classes no meio da série; leva só a competência. */
export class IncompleteSeriesError extends Error {
  constructor(readonly competence: Competence) {
    super(`faltam retornos em ${competence}`);
    this.name = "IncompleteSeriesError";
  }
}

/** Primeira competência lida: o `tracking_start` da metodologia. */
export const evolutionStart = (): Competence => methodology.trackingStart;

/** Último mês fechado de `now` (RN-03). */
export const evolutionEnd = (now: Date): Competence => planEnd(now);

/** RN-18: último mês da janela de avaliação. */
export const evolutionWindowEnd = (): Competence => windowEnd(methodology);

/**
 * RN-18: mês da janela de 36 no último mês fechado de `now`; `null` antes do
 * ponto-base. Não depende dos retornos.
 */
export function evolutionWindow(now: Date): EvolutionView["window"] {
  const start = methodology.trackingStart;
  const fim = planEnd(now);
  return fim < addMonths(start, -1)
    ? null
    : {
        month: windowMonth(methodology, fim),
        of: WINDOW_LENGTH,
        start,
        end: evolutionWindowEnd(),
      };
}

/**
 * RN-16, RN-17 e RN-18: janela e séries em base 100 desde o fechamento do mês
 * anterior ao `tracking_start`, com a cota real do usuário a partir dos
 * fechamentos ativos dele. Puro: banco e relógio entram por parâmetro.
 */
export function buildEvolution(input: {
  rows: ReadonlyArray<EvolutionRow>;
  selicSeries: SelicSeries;
  closes: readonly RealQuotaClose[];
  now: Date;
}): EvolutionView {
  const start = methodology.trackingStart;
  const base = addMonths(start, -1);
  const fim = planEnd(input.now);

  const window = evolutionWindow(input.now);

  const byMonth = new Map<Competence, Partial<Record<AssetClass, number>>>();
  for (const row of input.rows) {
    if (row.competence < start || row.competence > fim) continue;
    if (!ASSET_CLASSES.includes(row.assetClass)) continue;
    const month = byMonth.get(row.competence) ?? {};
    month[row.assetClass] = row.value;
    byMonth.set(row.competence, month);
  }
  const isComplete = (month: Competence): boolean => {
    const values = byMonth.get(month);
    return values !== undefined && ASSET_CLASSES.every((c) => c in values);
  };

  const months: Competence[] =
    fim < start
      ? []
      : Array.from({ length: monthsSince(fim, start) + 1 }, (_, i) =>
          addMonths(start, i),
        );
  let through: Competence | null = null;
  for (const month of months) if (isComplete(month)) through = month;

  // RN-17: `vb(start)` é o valor no fim do ponto-base; sem ele, não há cota real.
  const closes = input.closes.filter((close) => close.competence >= start);
  const startClose = closes.find((close) => close.competence === start);
  const hasRealBase =
    startClose !== undefined && startClose.valueBeforeCents > 0;
  const baseline: EvolutionPoint = {
    month: base,
    theoretical: 100,
    cdi: 100,
    lci: 100,
    real: hasRealBase ? 100 : null,
  };
  if (through === null) return { window, through, points: [baseline] };

  const series = months.slice(0, months.indexOf(through) + 1);
  for (const month of series) {
    if (!isComplete(month)) throw new IncompleteSeriesError(month);
  }

  const returns = Object.fromEntries(
    series.map((month) => [month, byMonth.get(month)]),
  ) as unknown as MonthlyReturns;
  const { months: quotas } = simulate({
    returns,
    selicSeries: input.selicSeries,
    start,
    end: through,
    initial: THEORETICAL_INITIAL,
    contribution: THEORETICAL_CONTRIBUTION,
    methodology,
  });
  const cdis = series.map((month) => byMonth.get(month)!.CDI!);
  const cdi = base100(cdis);
  const lci = base100(cdis, 0.92);
  const real = realQuota({ closes, start, end: through });

  return {
    window,
    through,
    points: [
      baseline,
      ...series.map((month, i) => ({
        month,
        theoretical: 100 * quotas[i]!.quota,
        cdi: cdi[i]!,
        lci: lci[i]!,
        real: real[i]?.value ?? null,
      })),
    ],
  };
}
