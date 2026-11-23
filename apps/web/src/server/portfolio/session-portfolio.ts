import {
  type AssetClass,
  type BlockId,
  type PortfolioSummary,
  type Position,
  type SelicSeries,
  addMonths,
  competenceFromDate,
  cycleState,
  effectiveWeights,
  getBlocks,
  lastDay,
  loadMethodology,
  summarizePortfolio,
} from "@ankyra/core";
import methodologyJson from "../../../../../config/metodologia-v1.json";
import { getDb } from "../../db/client";
import { civilDateInSaoPaulo } from "../../lib/civil-date";
import type { PositionDto } from "../contracts/positions";
import { readSelicSeries } from "../market-data/selic-target";
import { loadSessionPositions } from "../positions/session-positions";

const methodology = loadMethodology(methodologyJson);

/** Estado do sinal dos juros; `unavailable` quando a série não cobre o mês (RN-23). */
export type PortfolioSignal = "inside" | "outside" | "unavailable";

export type SessionPortfolio = {
  positions: PositionDto[];
  updatedAt: string | null;
  summary: PortfolioSummary;
  weights: Record<AssetClass, number>;
  /** Classes de cada bloco (RN-02). */
  blocks: Readonly<Record<BlockId, readonly AssetClass[]>>;
  signal: PortfolioSignal;
};

/**
 * Junta as posições, a série da Selic e a metodologia, no mês de `now`.
 * `fim` é o mês anterior (RN-03); o estado vale para o mês corrente (RN-04).
 */
export function buildPortfolio(input: {
  positions: PositionDto[];
  updatedAt: string | null;
  series: SelicSeries;
  now: Date;
}): SessionPortfolio {
  const { positions, updatedAt, series, now } = input;
  const fim = addMonths(competenceFromDate(civilDateInSaoPaulo(now)), -1);
  const lastPoint = series.at(-1);
  const signal: PortfolioSignal =
    lastPoint === undefined || lastPoint.date < lastDay(fim)
      ? "unavailable"
      : cycleState(series, fim).state;
  const weights = effectiveWeights(
    methodology,
    signal === "outside" ? "outside" : "inside",
  );
  const corePositions: Position[] = positions.map((position) => ({
    code: position.code,
    assetClass: position.assetClass,
    mapping: position.mapping,
    valueCents: position.valueCents,
    updatedAt: civilDateInSaoPaulo(new Date(position.updatedAt)),
  }));
  return {
    positions,
    updatedAt,
    summary: summarizePortfolio(corePositions, weights, methodology),
    weights,
    blocks: getBlocks(methodology),
    signal,
  };
}

/** Carteira do usuário da sessão, pronta para a tela: posições, sinal e resumo. */
export async function loadSessionPortfolio(
  now: Date = new Date(),
): Promise<SessionPortfolio> {
  const { positions, updatedAt } = await loadSessionPositions();
  const series = await readSelicSeries(getDb());
  return buildPortfolio({ positions, updatedAt, series, now });
}
