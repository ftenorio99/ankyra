/**
 * Retornos mensais das classes da metodologia e do dólar (RN-16, RN-21).
 *
 * Funções puras: os níveis e os percentuais chegam já validados pelos clientes
 * das fontes; aqui só se calcula o retorno de cada competência fechada.
 */
import { ASSET_CLASSES } from "./methodology";
import {
  type CivilDate,
  type Competence,
  addMonths,
  competenceFromDate,
} from "./competence";

/** Séries gravadas em `monthly_returns`: as classes da metodologia e o dólar. */
export const RETURN_SERIES = [...ASSET_CLASSES, "USD"] as const;
export type ReturnSeries = (typeof RETURN_SERIES)[number];

/** Nível (número-índice, cotação ou fechamento) de uma competência. */
export type LevelPoint = { competence: Competence; level: number };

/** Retorno de uma competência, em fração (`0.0123` é 1,23%). */
export type ReturnPoint = { competence: Competence; value: number };

function assertLevel(level: number, competence: Competence): void {
  if (!Number.isFinite(level) || level <= 0) {
    throw new RangeError(`nível inválido em ${competence}: ${level}`);
  }
}

/**
 * Retorno de cada competência a partir dos níveis: `nível(m) / nível(m − 1) − 1`.
 * Sem o nível de `m − 1`, `m` não é calculado e não sai (sem erro). Competência
 * repetida lança `RangeError`. Devolve em ordem crescente.
 */
export function returnsFromLevels(
  points: readonly LevelPoint[],
): ReturnPoint[] {
  const byCompetence = new Map<Competence, number>();
  for (const point of points) {
    assertLevel(point.level, point.competence);
    if (byCompetence.has(point.competence)) {
      throw new RangeError(`competência repetida: ${point.competence}`);
    }
    byCompetence.set(point.competence, point.level);
  }
  const returns: ReturnPoint[] = [];
  for (const [competence, level] of byCompetence) {
    const previous = byCompetence.get(addMonths(competence, -1));
    if (previous === undefined) continue;
    returns.push({ competence, value: level / previous - 1 });
  }
  return returns.sort((a, b) => (a.competence < b.competence ? -1 : 1));
}

/**
 * Converte percentuais mensais (`1.07` é 1,07%) em fração (`0.0107`). Percentual
 * não finito ou igual ou menor que −100 lança `RangeError`. Retorno negativo é
 * válido.
 */
export function returnsFromMonthlyPercent(
  points: readonly { competence: Competence; percent: number }[],
): ReturnPoint[] {
  return points.map(({ competence, percent }) => {
    if (!Number.isFinite(percent) || percent <= -100) {
      throw new RangeError(`percentual inválido em ${competence}: ${percent}`);
    }
    return { competence, value: percent / 100 };
  });
}

/**
 * Retorno da classe Global em reais: `(1 + VT) × (1 + dólar) − 1`, com os dois
 * retornos mensais em fração.
 */
export function globalReturnInBrl(vtReturn: number, usdReturn: number): number {
  return (1 + vtReturn) * (1 + usdReturn) - 1;
}

/**
 * Janela de competências fechadas: `months` meses terminando no último mês
 * fechado de `today` (o mês anterior ao de `today`), em ordem crescente.
 * `closedWindow("2026-11-22", 12)` vai de `2025-11` a `2026-10`.
 */
export function closedWindow(today: CivilDate, months: number): Competence[] {
  if (!Number.isInteger(months) || months < 1) {
    throw new RangeError(`quantidade de meses inválida: ${months}`);
  }
  const lastClosed = addMonths(competenceFromDate(today), -1);
  const window: Competence[] = [];
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    window.push(addMonths(lastClosed, -offset));
  }
  return window;
}
