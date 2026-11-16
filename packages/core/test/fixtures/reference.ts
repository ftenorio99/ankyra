/**
 * Leitura das fixtures da implementação de referência (SPEC-18). Só os testes
 * usam este arquivo: o núcleo recebe os dados já como objetos.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  ASSET_CLASSES,
  type AssetClass,
  type Competence,
  type MonthlyReturns,
  type SelicSeries,
} from "../../src";

export const FIXTURES_DIR = __dirname;

function lines(file: string): string[][] {
  return readFileSync(resolve(FIXTURES_DIR, file), "utf-8")
    .trim()
    .split("\n")
    .map((line) => line.split(","));
}

/** `dados_v1.csv`: retornos mensais por classe; a coluna `USD` é ignorada. */
export function loadReturns(): MonthlyReturns {
  const [header, ...rows] = lines("dados_v1.csv");
  const columns = header!;
  const returns: Record<Competence, Record<AssetClass, number>> = {};
  for (const row of rows) {
    const month = row[0]!;
    returns[month] = Object.fromEntries(
      ASSET_CLASSES.map((c) => [c, Number(row[columns.indexOf(c)])]),
    ) as Record<AssetClass, number>;
  }
  return returns;
}

/** `selic_meta_diaria.csv`: meta Selic diária (`AAAA-MM-DD`, % a.a.). */
export function loadSelicSeries(): SelicSeries {
  const [, ...rows] = lines("selic_meta_diaria.csv");
  return rows.map(([date, value]) => ({
    date: date!.slice(0, 10),
    value: Number(value),
  }));
}

export interface ReferenceMonth {
  start: Competence;
  month: Competence;
  wealth: number;
  quota: number;
  brazilOutside: boolean;
}

/** `cota_referencia.csv`: a cota mês a mês gerada pelo `simular` da referência. */
export function loadReferenceQuota(): ReferenceMonth[] {
  const [, ...rows] = lines("cota_referencia.csv");
  return rows.map(([start, month, wealth, quota, outside]) => {
    if (outside !== "True" && outside !== "False") {
      throw new Error(`bloco_brasil_fora inválido: ${String(outside)}`);
    }
    return {
      start: start!,
      month: month!,
      wealth: Number(wealth),
      quota: Number(quota),
      brazilOutside: outside === "True",
    };
  });
}
