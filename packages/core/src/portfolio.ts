/**
 * Resumo da carteira por bloco (RN-02, RN-11, RN-13) e divisão do risco de
 * referência (RN-19, primeira versão).
 *
 * Tudo é função pura: posições, pesos e metodologia entram por parâmetro.
 */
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
 * calculados; a divisão com os pesos atuais é outra entrega.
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
