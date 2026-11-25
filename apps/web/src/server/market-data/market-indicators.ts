import { and, desc, eq, inArray, max, sql } from "drizzle-orm";
import { type CivilDate, type Competence, lastDay } from "@ankyra/core";
import type { Database } from "../../db/client";
import { marketIndicators } from "../../db/schema";

/**
 * Indicadores do termômetro (RF-36), só informativos (RN-20): `USD_BRL` é a
 * PTAX de venda de fim de mês, em R$ por US$; `IPCA_12M` é o IPCA acumulado em
 * 12 meses, em percentual.
 */
export const MARKET_INDICATORS = ["USD_BRL", "IPCA_12M"] as const;

export type MarketIndicator = (typeof MARKET_INDICATORS)[number];

/** Fonte do job que grava cada indicador. */
export type IndicatorSource = "ptax" | "ipca";

/** Último ponto de um indicador: a competência e o valor em texto. */
export type IndicatorPoint = { competence: Competence; value: string };

export type MarketIndicatorRow = {
  competence: Competence;
  indicator: MarketIndicator;
  /** Texto, como a SGS devolve; nunca passa por ponto flutuante. */
  value: string;
  source: IndicatorSource;
};

/** Competências da janela em que falta linha do indicador. */
export async function missingIndicatorCompetences(
  db: Database,
  window: readonly Competence[],
  indicator: MarketIndicator,
): Promise<Competence[]> {
  if (window.length === 0) return [];
  const rows = await db
    .select({ competence: marketIndicators.competence })
    .from(marketIndicators)
    .where(
      and(
        inArray(marketIndicators.competence, [...window]),
        eq(marketIndicators.indicator, indicator),
      ),
    );
  const present = new Set(rows.map((row) => row.competence));
  return window.filter((competence) => !present.has(competence));
}

/**
 * Grava os pontos com upsert por (`competence`, `indicator`). Quem chama abre a
 * transação da fonte; sem linhas, não faz nada.
 */
export async function upsertMarketIndicators(
  db: Pick<Database, "insert">,
  rows: readonly MarketIndicatorRow[],
): Promise<void> {
  if (rows.length === 0) return;
  await db
    .insert(marketIndicators)
    .values(rows.map((row) => ({ ...row })))
    .onConflictDoUpdate({
      target: [marketIndicators.competence, marketIndicators.indicator],
      set: {
        value: sql`excluded.value`,
        source: sql`excluded.source`,
      },
    });
}

/** Último dia da maior competência gravada do indicador, ou `null` sem nenhuma. */
export async function indicatorCoversUntil(
  db: Database,
  indicator: MarketIndicator,
): Promise<CivilDate | null> {
  const [row] = await db
    .select({ latest: max(marketIndicators.competence) })
    .from(marketIndicators)
    .where(eq(marketIndicators.indicator, indicator));
  const latest = row?.latest ?? null;
  return latest === null ? null : lastDay(latest as Competence);
}

async function latestPoint(
  db: Database,
  indicator: MarketIndicator,
): Promise<IndicatorPoint | null> {
  const [row] = await db
    .select({
      competence: marketIndicators.competence,
      value: marketIndicators.value,
    })
    .from(marketIndicators)
    .where(eq(marketIndicators.indicator, indicator))
    .orderBy(desc(marketIndicators.competence))
    .limit(1);
  return row === undefined
    ? null
    : { competence: row.competence as Competence, value: row.value };
}

/**
 * Último ponto de cada indicador do termômetro: a maior competência gravada,
 * por mais antiga que seja, ou `null` para o indicador sem linha.
 */
export async function readLatestIndicators(db: Database): Promise<{
  usdBrl: IndicatorPoint | null;
  ipca12m: IndicatorPoint | null;
}> {
  const [usdBrl, ipca12m] = await Promise.all([
    latestPoint(db, "USD_BRL"),
    latestPoint(db, "IPCA_12M"),
  ]);
  return { usdBrl, ipca12m };
}
