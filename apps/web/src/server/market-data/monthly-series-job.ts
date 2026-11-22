import {
  type Competence,
  type LevelPoint,
  type ReturnSeries,
  addMonths,
  closedWindow,
  competenceFromDate,
  globalReturnInBrl,
  returnsFromLevels,
  returnsFromMonthlyPercent,
} from "@ankyra/core";
import {
  CDI_MONTHLY_SERIES,
  type FetchOptions,
  type ImaLevels,
  MarketDataError,
  PTAX_MONTH_END_SERIES,
  fetchImaMonthClose,
  fetchSgsMonthly,
  fetchYahooMonthly,
} from "@ankyra/market-data";
import type { Database } from "../../db/client";
import { civilDateInSaoPaulo } from "../../lib/civil-date";
import { freshnessErrorCode, recordFailure, recordSuccess } from "./freshness";
import {
  type MonthlyReturnRow,
  type MonthlySource,
  missingCompetences,
  readReturnValues,
  sourceCoversUntil,
  upsertMonthlyReturns,
} from "./monthly-returns";

/** Resultado de uma fonte: o que foi gravado nesta execução, ou a falha. */
export type SourceOutcome =
  | {
      source: MonthlySource;
      ok: true;
      written: string[];
      coversUntil: string | null;
    }
  | { source: MonthlySource; ok: false; reason: "source" | "unexpected" };

/** Ordem de execução: `ptax` antes de `yahoo`, porque `GLOBAL` lê o dólar gravado. */
const SOURCE_ORDER: readonly MonthlySource[] = [
  "cdi",
  "ptax",
  "anbima",
  "yahoo",
];

/** Classes que cada fonte grava em `monthly_returns`. */
const SOURCE_CLASSES: Record<MonthlySource, readonly ReturnSeries[]> = {
  cdi: ["CDI"],
  ptax: ["USD"],
  anbima: ["IRFM", "IMAB5", "IMAB5P"],
  yahoo: ["IBOV", "GLOBAL"],
};

type JobContext = {
  db: Database;
  today: string;
  current: Competence;
  fim: Competence;
  /** Competências da janela em que falta linha para a fonte. */
  missing: readonly Competence[];
  /** Primeira competência em falta: o início da gravação e da busca. */
  first: Competence;
  options: FetchOptions;
};

function inRange(
  rows: readonly { competence: Competence; value: number }[],
  first: Competence,
  last: Competence,
): { competence: Competence; value: number }[] {
  return rows.filter(
    (row) => row.competence >= first && row.competence <= last,
  );
}

/** CDI: o percentual mensal vira fração. Não precisa de base. */
async function cdiRows(ctx: JobContext): Promise<MonthlyReturnRow[]> {
  const points = await fetchSgsMonthly(
    CDI_MONTHLY_SERIES,
    { start: ctx.first, end: ctx.today },
    ctx.options,
  );
  const returns = returnsFromMonthlyPercent(
    points
      .filter((point) => point.competence < ctx.current)
      .map((point) => ({
        competence: point.competence,
        percent: Number(point.value),
      })),
  );
  return inRange(returns, ctx.first, ctx.fim).map((row) => ({
    competence: row.competence,
    assetClass: "CDI",
    value: row.value,
    source: "cdi",
  }));
}

/** PTAX de fim de mês: o retorno do dólar é a variação do nível entre competências. */
async function ptaxRows(ctx: JobContext): Promise<MonthlyReturnRow[]> {
  const points = await fetchSgsMonthly(
    PTAX_MONTH_END_SERIES,
    { start: addMonths(ctx.first, -1), end: ctx.today },
    ctx.options,
  );
  const levels: LevelPoint[] = points
    .filter((point) => point.competence < ctx.current)
    .map((point) => ({
      competence: point.competence,
      level: Number(point.value),
    }));
  return inRange(returnsFromLevels(levels), ctx.first, ctx.fim).map((row) => ({
    competence: row.competence,
    assetClass: "USD",
    value: row.value,
    source: "ptax",
  }));
}

/** IMA da Anbima: fechamento de cada competência necessária, e a anterior a ela. */
async function anbimaRows(ctx: JobContext): Promise<MonthlyReturnRow[]> {
  const needed = new Set<Competence>();
  for (const competence of ctx.missing) {
    needed.add(addMonths(competence, -1));
    needed.add(competence);
  }
  const closes = new Map<Competence, ImaLevels>();
  for (const competence of [...needed].sort()) {
    const close = await fetchImaMonthClose(competence, ctx.options);
    closes.set(competence, close.levels);
  }
  const series: Record<"IRFM" | "IMAB5" | "IMAB5P", LevelPoint[]> = {
    IRFM: [],
    IMAB5: [],
    IMAB5P: [],
  };
  for (const [competence, levels] of closes) {
    series.IRFM.push({ competence, level: levels.IRFM });
    series.IMAB5.push({ competence, level: levels.IMAB5 });
    series.IMAB5P.push({ competence, level: levels.IMAB5P });
  }
  const rows: MonthlyReturnRow[] = [];
  for (const [key, assetClass] of [
    ["IRFM", "IRFM"],
    ["IMAB5", "IMAB5"],
    ["IMAB5P", "IMAB5P"],
  ] as const) {
    for (const row of inRange(
      returnsFromLevels(series[key]),
      ctx.first,
      ctx.fim,
    )) {
      rows.push({
        competence: row.competence,
        assetClass,
        value: row.value,
        source: "anbima",
      });
    }
  }
  return rows;
}

/**
 * Yahoo: `IBOV` pelo fechamento e `GLOBAL` pelo `VT` ajustado e pelo dólar
 * gravado. `GLOBAL(m)` só sai com `VT(m)` calculado e `USD(m)` em `monthly_returns`.
 */
async function yahooRows(ctx: JobContext): Promise<MonthlyReturnRow[]> {
  const start = addMonths(ctx.first, -1);
  const ibov = await fetchYahooMonthly(
    "^BVSP",
    "close",
    { start, before: ctx.current },
    ctx.options,
  );
  const vt = await fetchYahooMonthly(
    "VT",
    "adjclose",
    { start, before: ctx.current },
    ctx.options,
  );
  const rows: MonthlyReturnRow[] = [];
  for (const row of inRange(
    returnsFromLevels(
      ibov.map((p) => ({ competence: p.competence, level: p.value })),
    ),
    ctx.first,
    ctx.fim,
  )) {
    rows.push({
      competence: row.competence,
      assetClass: "IBOV",
      value: row.value,
      source: "yahoo",
    });
  }
  const vtReturns = inRange(
    returnsFromLevels(
      vt.map((p) => ({ competence: p.competence, level: p.value })),
    ),
    ctx.first,
    ctx.fim,
  );
  const usd = await readReturnValues(
    ctx.db,
    "USD",
    vtReturns.map((row) => row.competence),
  );
  for (const row of vtReturns) {
    const usdReturn = usd.get(row.competence);
    if (usdReturn === undefined) continue;
    rows.push({
      competence: row.competence,
      assetClass: "GLOBAL",
      value: globalReturnInBrl(row.value, usdReturn),
      source: "yahoo",
    });
  }
  return rows;
}

const ROWS_BY_SOURCE: Record<
  MonthlySource,
  (ctx: JobContext) => Promise<MonthlyReturnRow[]>
> = {
  cdi: cdiRows,
  ptax: ptaxRows,
  anbima: anbimaRows,
  yahoo: yahooRows,
};

function errorClass(error: unknown): string {
  if (error instanceof Error) return error.constructor.name || "Error";
  return typeof error;
}

/**
 * Job das séries mensais. Para cada fonte, em ordem: busca o que falta na janela
 * de 12 competências fechadas, calcula, grava numa transação e registra o
 * frescor. Falha de uma fonte não derruba as outras. O mês corrente nunca é
 * gravado. O log leva só códigos e o nome da classe do erro.
 */
export async function runMonthlySeriesJob(
  input: {
    db: Database;
    now: Date;
    log?: (line: string) => void;
    upsert?: typeof upsertMonthlyReturns;
  } & FetchOptions,
): Promise<{ end: Competence; sources: SourceOutcome[] }> {
  const {
    db,
    now,
    log = (line: string) => console.warn(line),
    upsert = upsertMonthlyReturns,
    ...fetchOptions
  } = input;
  // O `log` injetado também vai aos clientes, para que as tentativas saiam por ele.
  const options: FetchOptions = { ...fetchOptions, log };
  const today = civilDateInSaoPaulo(now);
  const current = competenceFromDate(today);
  const fim = addMonths(current, -1);
  const windowMonths = closedWindow(today, 12);
  const sources: SourceOutcome[] = [];

  for (const source of SOURCE_ORDER) {
    try {
      const missing = await missingCompetences(
        db,
        windowMonths,
        SOURCE_CLASSES[source],
      );
      let written: string[] = [];
      if (missing.length > 0) {
        const ctx: JobContext = {
          db,
          today,
          current,
          fim,
          missing,
          first: missing[0] ?? fim,
          options,
        };
        const rows = await ROWS_BY_SOURCE[source](ctx);
        if (rows.length > 0) {
          await db.transaction(async (tx) => upsert(tx, rows));
        }
        written = [...new Set(rows.map((row) => row.competence))].sort();
      }
      const coversUntil = await sourceCoversUntil(db, SOURCE_CLASSES[source]);
      await recordSuccess(db, { source, at: now, coversUntil });
      sources.push({ source, ok: true, written, coversUntil });
    } catch (error) {
      const code = freshnessErrorCode(error);
      const fromSource = error instanceof MarketDataError;
      log(
        fromSource
          ? `job fonte=${source} resultado=falha erro=${code}`
          : `job fonte=${source} resultado=falha erro=${code} classe=${errorClass(error)}`,
      );
      try {
        await recordFailure(db, { source, at: now, error: code });
      } catch (recordError) {
        log(
          `job fonte=${source} frescor=nao-gravado classe=${errorClass(recordError)}`,
        );
      }
      sources.push({
        source,
        ok: false,
        reason: fromSource ? "source" : "unexpected",
      });
    }
  }
  return { end: fim, sources };
}
