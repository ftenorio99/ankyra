import {
  type AssetClass,
  type BlockId,
  type Competence,
  type MonthlyReturns,
  type PortfolioSummary,
  type Position,
  type RiskBreakdown,
  type SelicSeries,
  ASSET_CLASSES,
  RISK_WINDOW_START,
  addMonths,
  competenceFromDate,
  currentClassWeights,
  cycleState,
  effectiveWeights,
  getBlocks,
  lastDay,
  loadMethodology,
  riskBreakdown,
  riskCovariance,
  summarizePortfolio,
} from "@ankyra/core";
import methodologyJson from "../../../../../config/metodologia-v1.json";
import { getDb } from "../../db/client";
import { civilDateInSaoPaulo } from "../../lib/civil-date";
import type { PositionDto } from "../contracts/positions";
import { readMonthlyReturns } from "../market-data/monthly-returns";
import { readSelicSeries } from "../market-data/selic-target";
import { loadSessionPositions } from "../positions/session-positions";

const methodology = loadMethodology(methodologyJson);

/** Estado do sinal dos juros; `unavailable` quando a série não cobre o mês (RN-23). */
export type PortfolioSignal = "inside" | "outside" | "unavailable";

/** Divisão do risco (RN-19): com os pesos atuais ou a de referência, com o motivo. */
export type PortfolioRisk =
  | {
      kind: "current";
      breakdown: RiskBreakdown;
      from: Competence;
      to: Competence;
    }
  | { kind: "reference"; reason: "no-positions" | "no-returns" };

type ReturnRow = {
  competence: Competence;
  assetClass: AssetClass;
  value: number;
};

export type SessionPortfolio = {
  positions: PositionDto[];
  updatedAt: string | null;
  summary: PortfolioSummary;
  weights: Record<AssetClass, number>;
  /** Classes de cada bloco (RN-02). */
  blocks: Readonly<Record<BlockId, readonly AssetClass[]>>;
  signal: PortfolioSignal;
  risk: PortfolioRisk;
};

/** RN-03: o último mês fechado, no fuso de São Paulo. */
const portfolioEnd = (now: Date): Competence =>
  addMonths(competenceFromDate(civilDateInSaoPaulo(now)), -1);

/** Só as competências com as seis classes; a janela é regra do núcleo. */
function completeReturns(rows: ReadonlyArray<ReturnRow>): MonthlyReturns {
  const byMonth = new Map<Competence, Partial<Record<AssetClass, number>>>();
  for (const row of rows) {
    const month = byMonth.get(row.competence) ?? {};
    month[row.assetClass] = row.value;
    byMonth.set(row.competence, month);
  }
  return Object.fromEntries(
    [...byMonth].filter(([, values]) =>
      ASSET_CLASSES.every((assetClass) => assetClass in values),
    ),
  ) as MonthlyReturns;
}

/**
 * RN-19 e RN-13: usa só o que a carteira tem; o sinal dos juros não entra.
 * Sem posição com classe, o motivo é esse, mesmo que faltem retornos.
 */
function portfolioRisk(
  positions: readonly Position[],
  rows: ReadonlyArray<ReturnRow>,
  fim: Competence,
): PortfolioRisk {
  const current = currentClassWeights(positions);
  if (current === null) return { kind: "reference", reason: "no-positions" };
  const covariance = riskCovariance(completeReturns(rows), fim);
  const breakdown =
    covariance && riskBreakdown(current, covariance, methodology);
  if (!covariance || !breakdown) {
    return { kind: "reference", reason: "no-returns" };
  }
  return {
    kind: "current",
    breakdown,
    from: covariance.from,
    to: covariance.to,
  };
}

/**
 * Junta as posições, a série da Selic, os retornos mensais e a metodologia,
 * no mês de `now`.
 * `fim` é o mês anterior (RN-03); o estado vale para o mês corrente (RN-04).
 */
export function buildPortfolio(input: {
  positions: PositionDto[];
  updatedAt: string | null;
  series: SelicSeries;
  returns: ReadonlyArray<ReturnRow>;
  now: Date;
}): SessionPortfolio {
  const { positions, updatedAt, series, returns, now } = input;
  const fim = portfolioEnd(now);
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
    risk: portfolioRisk(corePositions, returns, fim),
  };
}

/** Carteira do usuário da sessão, pronta para a tela: posições, sinal, resumo e risco. */
export async function loadSessionPortfolio(
  now: Date = new Date(),
): Promise<SessionPortfolio> {
  const { positions, updatedAt } = await loadSessionPositions();
  const db = getDb();
  const [series, returns] = await Promise.all([
    readSelicSeries(db),
    readMonthlyReturns(db, RISK_WINDOW_START, portfolioEnd(now)),
  ]);
  return buildPortfolio({ positions, updatedAt, series, returns, now });
}
