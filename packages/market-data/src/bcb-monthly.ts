import { type SgsFetchOptions, SgsError, fetchSgsSeries } from "./sgs";

// Séries mensais do SGS usadas pelas séries de retorno e pelo termômetro. Os pontos vêm datados
// no dia 1º da competência (`01/10/2026` é `2026-10`); outro dia é falha de
// esquema.

/** CDI acumulado no mês, em percentual (SGS 4391). */
export const CDI_MONTHLY_SERIES = 4391;

/** PTAX venda de fim de mês (SGS 3696), no dia 1º da competência. */
export const PTAX_MONTH_END_SERIES = 3696;

/** IPCA acumulado em 12 meses, em percentual (SGS 13522), no dia 1º da competência. */
export const IPCA_12M_SERIES = 13522;

/** Séries percentuais: precisam ser maiores que −100 e podem ser negativas. */
const PERCENT_SERIES: ReadonlySet<number> = new Set([
  CDI_MONTHLY_SERIES,
  IPCA_12M_SERIES,
]);

export interface MonthlySgsPoint {
  /** Competência `AAAA-MM`. */
  competence: string;
  /** Valor em texto, como o SGS devolve. */
  value: string;
}

/**
 * Busca uma série mensal do SGS de `start` (competência) até `end` (data civil).
 * Cada ponto precisa cair no dia 1º; outro dia lança `SgsError` `schema`.
 */
export async function fetchSgsMonthly(
  series: number,
  input: { start: string; end: string },
  options: SgsFetchOptions = {},
): Promise<MonthlySgsPoint[]> {
  const startDate = `${input.start}-01`;
  const points = await fetchSgsSeries(series, startDate, input.end, options);
  return points.map((point) => {
    const schemaFailure = (detail: string) =>
      new SgsError({
        kind: "schema",
        series,
        window: { start: startDate, end: input.end },
        detail,
      });
    if (!point.date.endsWith("-01")) throw schemaFailure("dia-diferente-de-01");
    // CDI e IPCA são percentuais, que precisam ser maiores que −100. PTAX é
    // nível, que precisa ser maior que zero.
    const value = Number(point.value);
    const floor = PERCENT_SERIES.has(series) ? -100 : 0;
    if (!Number.isFinite(value) || value <= floor) {
      throw schemaFailure("valor-fora-da-faixa");
    }
    return { competence: point.date.slice(0, 7), value: point.value };
  });
}
