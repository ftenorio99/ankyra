/**
 * Resumo da carteira por bloco (RN-02, RN-11, RN-13) e divisão do risco
 * (RN-19): a de referência e a calculada com os pesos atuais.
 *
 * Tudo é função pura: posições, pesos, retornos e metodologia entram por
 * parâmetro.
 */
import { type Competence, addMonths, monthsSince } from "./competence";
import {
  ASSET_CLASSES,
  type AssetClass,
  type BlockId,
  type Methodology,
  getBlocks,
} from "./methodology";
import { type Cents, sumCents } from "./money";
import { type Deviations, deviations } from "./plan";
import { type Position, groupByClass } from "./positions";
import type { MonthlyReturns } from "./tracking";

export interface PortfolioSummary {
  /** Soma das posições com classe; as fora da estratégia ficam de fora (RN-13). */
  totalCents: Cents;
  blockValues: Record<BlockId, Cents>;
  /** `null` quando `totalCents` é 0: sem carteira, o desvio não está definido. */
  deviations: Deviations | null;
  /**
   * Peso de cada posição sobre `totalCents` (fração); `positionWeights[i]`
   * corresponde a `positions[i]`. `null` para as sem classe e quando o total é 0.
   */
  positionWeights: readonly (number | null)[];
}

/**
 * RN-02, RN-11, RN-13: valor e desvio por bloco, e o peso de cada posição.
 * Reaproveita `groupByClass` e `deviations`.
 */
export function summarizePortfolio(
  positions: readonly Position[],
  weights: Readonly<Record<AssetClass, number>>,
  methodology: Methodology,
): PortfolioSummary {
  const { byClass } = groupByClass(positions);
  const totalCents = sumCents(ASSET_CLASSES.map((c) => byClass[c]));
  const blocks = getBlocks(methodology);
  const blockValues = Object.fromEntries(
    (Object.keys(blocks) as BlockId[]).map((block) => [
      block,
      sumCents(blocks[block].map((c) => byClass[c])),
    ]),
  ) as Record<BlockId, Cents>;
  return {
    totalCents,
    blockValues,
    deviations:
      totalCents === 0 ? null : deviations(byClass, weights, methodology),
    positionWeights: positions.map((position) =>
      position.assetClass === null || totalCents === 0
        ? null
        : position.valueCents / totalCents,
    ),
  };
}

export type RiskGroup = "anchorInflation" | "brazil" | "world";

/**
 * RN-19, primeira versão: de onde vem o risco com os pesos-alvo da v1
 * (`docs/metodologia/carteira-ancora-v1.md`). Valores de referência, não
 * calculados; valem quando não dá para calcular com os pesos atuais.
 */
export const REFERENCE_RISK_V1: Readonly<{
  shares: Readonly<Record<RiskGroup, number>>;
  /** Volatilidade estimada, ao ano (fração). */
  volatility: number;
}> = Object.freeze({
  shares: Object.freeze({ anchorInflation: 0.06, brazil: 0.43, world: 0.52 }),
  volatility: 0.037,
});

/** RN-19: acima disto, Brasil ou Mundo pedem revisão. */
const RISK_CONCENTRATION_LIMIT = 0.7;

/** RN-19: os grupos, entre Brasil e Mundo, com parte maior que 70% do risco. */
export function riskConcentration(
  shares: Readonly<Record<RiskGroup, number>>,
): readonly ("brazil" | "world")[] {
  return (["brazil", "world"] as const).filter(
    (group) => shares[group] > RISK_CONCENTRATION_LIMIT,
  );
}

/** RN-19: primeira competência da janela da covariância. */
export const RISK_WINDOW_START: Competence = "2012-01";

const MONTHS_PER_YEAR = 12;
/** Folga de ponto flutuante na soma dos pesos. */
const WEIGHT_SUM_TOLERANCE = 1e-9;

/**
 * RN-13: peso de cada classe sobre o total das posições com classe; as fora da
 * estratégia não entram. `null` quando esse total é 0.
 */
export function currentClassWeights(
  positions: readonly Position[],
): Record<AssetClass, number> | null {
  const { byClass } = groupByClass(positions);
  const total = sumCents(ASSET_CLASSES.map((c) => byClass[c]));
  if (total === 0) return null;
  return Object.fromEntries(
    ASSET_CLASSES.map((c) => [c, byClass[c] / total]),
  ) as Record<AssetClass, number>;
}

/** Covariância amostral dos retornos mensais de uma janela. */
export type Covariance = Readonly<{
  /** Linhas e colunas na ordem de `ASSET_CLASSES`. */
  matrix: readonly (readonly number[])[];
  from: Competence;
  to: Competence;
  months: number;
}>;

/**
 * RN-19: covariância (divisor `n − 1`) de `RISK_WINDOW_START` até a maior
 * competência completa que não passa de `end`. Competência sem alguma classe
 * conta como ausente. `null` quando falta o início, há buraco no meio ou a
 * janela tem menos de 2 competências.
 */
export function riskCovariance(
  returns: MonthlyReturns,
  end: Competence,
): Covariance | null {
  const isComplete = (month: Competence): boolean => {
    const row = returns[month];
    return (
      row !== undefined && ASSET_CLASSES.every((c) => row[c] !== undefined)
    );
  };
  const present = (Object.keys(returns) as Competence[])
    .filter((m) => m >= RISK_WINDOW_START && m <= end && isComplete(m))
    .sort();
  const to = present.at(-1);
  if (to === undefined) return null;
  const length = monthsSince(to, RISK_WINDOW_START) + 1;
  // Com menos competências presentes que o intervalo, falta o início ou há buraco.
  if (length < 2 || present.length !== length) return null;

  const series = ASSET_CLASSES.map((assetClass) =>
    Array.from({ length }, (_, i) => {
      const month = addMonths(RISK_WINDOW_START, i);
      const value = returns[month]![assetClass];
      if (!Number.isFinite(value)) {
        throw new RangeError(
          `retorno inválido de ${assetClass} em ${month}: ${String(value)}`,
        );
      }
      return value;
    }),
  );
  const centered = series.map((values) => {
    const mean = values.reduce((sum, value) => sum + value, 0) / length;
    return values.map((value) => value - mean);
  });
  const matrix = centered.map((row) =>
    centered.map(
      (column) =>
        row.reduce((sum, value, i) => sum + value * column[i]!, 0) /
        (length - 1),
    ),
  );
  return { matrix, from: RISK_WINDOW_START, to, months: length };
}

export type RiskBreakdown = Readonly<{
  /** Parte do risco de cada classe (fração); somam 1 e podem ser negativas. */
  classShares: Readonly<Record<AssetClass, number>>;
  /** Parte do risco de cada grupo (fração). */
  shares: Readonly<Record<RiskGroup, number>>;
  /** Parte × volatilidade: as três somam a volatilidade. */
  contributions: Readonly<Record<RiskGroup, number>>;
  /** Volatilidade estimada, ao ano (fração). */
  volatility: number;
}>;

/**
 * RN-19: a parte da classe `i` é `w[i] × (Σw)[i] / (wᵀ Σ w)`, agrupada por
 * bloco, com Âncora e Inflação juntas. `null` quando a carteira não oscila na
 * janela (`wᵀ Σ w ≤ 0`).
 */
export function riskBreakdown(
  weights: Readonly<Record<AssetClass, number>>,
  covariance: Covariance,
  methodology: Methodology,
): RiskBreakdown | null {
  const w = ASSET_CLASSES.map((assetClass) => {
    const weight = weights[assetClass];
    if (!Number.isFinite(weight) || weight < 0) {
      throw new RangeError(`peso inválido de ${assetClass}: ${String(weight)}`);
    }
    return weight;
  });
  const weightSum = w.reduce((sum, weight) => sum + weight, 0);
  if (Math.abs(weightSum - 1) > WEIGHT_SUM_TOLERANCE) {
    throw new RangeError(`os pesos devem somar 1 (somam ${weightSum})`);
  }

  const marginal = covariance.matrix.map((row) =>
    row.reduce((sum, value, j) => sum + value * w[j]!, 0),
  );
  const variance = w.reduce((sum, weight, i) => sum + weight * marginal[i]!, 0);
  if (!(variance > 0)) return null;

  const classShares = Object.fromEntries(
    ASSET_CLASSES.map((assetClass, i) => [
      assetClass,
      (w[i]! * marginal[i]!) / variance,
    ]),
  ) as Record<AssetClass, number>;
  const blocks = getBlocks(methodology);
  const blockShare = (...ids: BlockId[]) =>
    ids
      .flatMap((id) => blocks[id])
      .reduce((sum, assetClass) => sum + classShares[assetClass], 0);
  const shares: Record<RiskGroup, number> = {
    anchorInflation: blockShare("anchor", "inflation"),
    brazil: blockShare("brazil"),
    world: blockShare("world"),
  };
  const volatility = Math.sqrt(variance * MONTHS_PER_YEAR);
  return {
    classShares,
    shares,
    contributions: {
      anchorInflation: shares.anchorInflation * volatility,
      brazil: shares.brazil * volatility,
      world: shares.world * volatility,
    },
    volatility,
  };
}
