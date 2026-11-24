import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import {
  ASSET_CLASSES,
  type AssetClass,
  type CivilDate,
  type Competence,
  type ReturnSeries,
  lastDay,
} from "@ankyra/core";
import type { Database } from "../../db/client";
import { monthlyReturns } from "../../db/schema";

/** Fonte de uma série mensal: a que mantém as classes em `monthly_returns`. */
export type MonthlySource = "cdi" | "ptax" | "anbima" | "yahoo";

export type MonthlyReturnRow = {
  competence: Competence;
  assetClass: ReturnSeries;
  value: number;
  source: MonthlySource;
};

/**
 * Competências da janela em que falta linha em `monthly_returns` para alguma das
 * classes da fonte. Vazio quando a janela já está completa para a fonte.
 */
export async function missingCompetences(
  db: Database,
  window: readonly Competence[],
  classes: readonly ReturnSeries[],
): Promise<Competence[]> {
  if (window.length === 0) return [];
  const rows = await db
    .select({
      competence: monthlyReturns.competence,
      assetClass: monthlyReturns.assetClass,
    })
    .from(monthlyReturns)
    .where(inArray(monthlyReturns.competence, [...window]));
  const present = new Set(
    rows.map((row) => `${row.competence}|${row.assetClass}`),
  );
  return window.filter((competence) =>
    classes.some((assetClass) => !present.has(`${competence}|${assetClass}`)),
  );
}

/**
 * Grava os retornos com upsert por (`competence`, `asset_class`). Quem chama
 * abre a transação da fonte; sem linhas, não faz nada.
 */
export async function upsertMonthlyReturns(
  db: Pick<Database, "insert">,
  rows: readonly MonthlyReturnRow[],
): Promise<void> {
  if (rows.length === 0) return;
  await db
    .insert(monthlyReturns)
    .values(
      rows.map((row) => ({
        competence: row.competence,
        assetClass: row.assetClass,
        value: row.value,
        source: row.source,
      })),
    )
    .onConflictDoUpdate({
      target: [monthlyReturns.competence, monthlyReturns.assetClass],
      set: {
        value: sql`excluded.value`,
        source: sql`excluded.source`,
      },
    });
}

/** Valores já gravados de uma classe, por competência (usado pelo `GLOBAL`, que lê o dólar). */
export async function readReturnValues(
  db: Database,
  assetClass: ReturnSeries,
  competences: readonly Competence[],
): Promise<Map<Competence, number>> {
  if (competences.length === 0) return new Map();
  const rows = await db
    .select({
      competence: monthlyReturns.competence,
      value: monthlyReturns.value,
    })
    .from(monthlyReturns)
    .where(
      and(
        inArray(monthlyReturns.competence, [...competences]),
        eq(monthlyReturns.assetClass, assetClass),
      ),
    );
  return new Map(rows.map((row) => [row.competence, row.value]));
}

/**
 * Até quando a fonte cobre: o último dia da maior competência em que todas as
 * classes da fonte têm linha (a tabela inteira). `null` se nenhuma tiver.
 */
export async function sourceCoversUntil(
  db: Database,
  classes: readonly ReturnSeries[],
): Promise<CivilDate | null> {
  const rows = await db
    .select({
      competence: monthlyReturns.competence,
      assetClass: monthlyReturns.assetClass,
    })
    .from(monthlyReturns)
    .where(inArray(monthlyReturns.assetClass, [...classes]));
  const byCompetence = new Map<Competence, Set<string>>();
  for (const row of rows) {
    const set = byCompetence.get(row.competence) ?? new Set<string>();
    set.add(row.assetClass);
    byCompetence.set(row.competence, set);
  }
  let latest: Competence | null = null;
  for (const [competence, classesHere] of byCompetence) {
    if (classes.every((assetClass) => classesHere.has(assetClass))) {
      if (latest === null || competence > latest) latest = competence;
    }
  }
  return latest === null ? null : lastDay(latest);
}

/**
 * Linhas de `from` a `to`, inclusive, das classes da metodologia (sem o
 * `USD`), para as séries da evolução.
 */
export async function readMonthlyReturns(
  db: Database,
  from: Competence,
  to: Competence,
): Promise<
  Array<{ competence: Competence; assetClass: AssetClass; value: number }>
> {
  const rows = await db
    .select({
      competence: monthlyReturns.competence,
      assetClass: monthlyReturns.assetClass,
      value: monthlyReturns.value,
    })
    .from(monthlyReturns)
    .where(
      and(
        gte(monthlyReturns.competence, from),
        lte(monthlyReturns.competence, to),
        inArray(monthlyReturns.assetClass, [...ASSET_CLASSES]),
      ),
    );
  return rows.map((row) => ({
    competence: row.competence as Competence,
    assetClass: row.assetClass as AssetClass,
    value: row.value,
  }));
}
