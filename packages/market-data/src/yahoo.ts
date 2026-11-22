import { z } from "zod";
import {
  type FetchOptions,
  MarketDataError,
  type MarketDataErrorKind,
  requestWithRetry,
} from "./http";

// Candles mensais do Yahoo (`chart`). A competência de um candle é a do seu
// `timestamp` em data civil de São Paulo. O fuso é fixo em −03:00: o Brasil não
// tem horário de verão desde 2019, e as datas pedidas são posteriores a isso.

export class YahooError extends MarketDataError {
  constructor(input: {
    kind: MarketDataErrorKind;
    status?: number;
    detail?: string;
    cause?: unknown;
  }) {
    super({
      kind: input.kind,
      message: `yahoo: falha ${input.kind}`,
      status: input.status,
      detail: input.detail,
      cause: input.cause,
    });
    this.name = "YahooError";
  }
}

const CHART_URL = "https://query1.finance.yahoo.com/v8/finance/chart";
const SAO_PAULO_OFFSET_S = 3 * 3600;

const chartSchema = z.object({
  chart: z.object({
    result: z
      .array(
        z.object({
          timestamp: z.array(z.number()),
          indicators: z.object({
            quote: z.array(z.object({ close: z.array(z.number().nullable()) })),
            adjclose: z
              .array(z.object({ adjclose: z.array(z.number().nullable()) }))
              .optional(),
          }),
        }),
      )
      .min(1),
  }),
});

/** Competência `AAAA-MM` de um `timestamp` em segundos, em São Paulo. */
function competenceOf(timestampS: number): string {
  return new Date((timestampS - SAO_PAULO_OFFSET_S) * 1000)
    .toISOString()
    .slice(0, 7);
}

/** Primeiro instante (segundos) do dia 1º da competência, às 00:00 de São Paulo. */
function firstDaySeconds(competence: string): number {
  const [year, month] = competence.split("-").map(Number);
  return Date.UTC(year ?? 0, (month ?? 1) - 1, 1, 3) / 1000;
}

/**
 * Candles mensais de `symbol` no campo `close` ou `adjclose`, para as
 * competências de `start` (inclusive) até `before` (exclusive). Devolve em
 * ordem crescente. Nulo numa competência pedida, duas entradas na mesma
 * competência fechada ou tamanhos diferentes entre `timestamp` e a série
 * lançam `YahooError` `schema`.
 */
export async function fetchYahooMonthly(
  symbol: "^BVSP" | "VT",
  field: "close" | "adjclose",
  input: { start: string; before: string },
  options: FetchOptions = {},
): Promise<{ competence: string; value: number }[]> {
  const url =
    `${CHART_URL}/${encodeURIComponent(symbol)}?interval=1mo` +
    `&period1=${firstDaySeconds(input.start)}` +
    `&period2=${firstDaySeconds(input.before)}`;
  const response = await requestWithRetry({
    label: `yahoo simbolo=${symbol} campo=${field}`,
    url,
    options,
    createError: (kind, extra) =>
      new YahooError({ kind, status: extra.status, cause: extra.cause }),
  });
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    throw new YahooError({
      kind: "schema",
      detail: "corpo-invalido",
      cause: error,
    });
  }
  const parsed = chartSchema.safeParse(body);
  if (!parsed.success) {
    throw new YahooError({ kind: "schema", detail: "esquema" });
  }
  const result = parsed.data.chart.result[0];
  if (!result) throw new YahooError({ kind: "schema", detail: "esquema" });
  const series =
    field === "close"
      ? result.indicators.quote[0]?.close
      : result.indicators.adjclose?.[0]?.adjclose;
  if (!series || series.length !== result.timestamp.length) {
    throw new YahooError({ kind: "schema", detail: "tamanhos-diferentes" });
  }

  const values = new Map<string, number>();
  result.timestamp.forEach((timestamp, index) => {
    const competence = competenceOf(timestamp);
    if (competence < input.start || competence >= input.before) return;
    const value = series[index];
    if (value === null || value === undefined || !(value > 0)) {
      throw new YahooError({ kind: "schema", detail: "valor-ausente" });
    }
    if (values.has(competence)) {
      throw new YahooError({ kind: "schema", detail: "competencia-repetida" });
    }
    values.set(competence, value);
  });
  return [...values.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([competence, value]) => ({ competence, value }));
}
