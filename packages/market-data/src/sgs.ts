import { z } from "zod";

// Cliente do SGS (sistema de séries temporais do Banco Central). O valor da
// série continua texto do começo ao fim: nada aqui passa por `number`.
// Uma janela é consultada por vez, com validação de esquema, tempo limite e
// até três tentativas (docs/arquitetura/fontes-de-dados.md).

/** Janela de consulta, com as duas datas inclusivas no formato `AAAA-MM-DD`. */
export type SgsWindow = { start: string; end: string };

/** Ponto de uma série: a data e o valor em texto, como o SGS devolve. */
export type SgsPoint = { date: string; value: string };

export type SgsErrorKind = "http" | "network" | "timeout" | "schema";

/** Falha de uma janela do SGS. Nunca carrega o corpo da resposta nem valores da série. */
export class SgsError extends Error {
  readonly kind: SgsErrorKind;
  readonly series: number;
  readonly window: SgsWindow;
  readonly status?: number;
  readonly detail?: string;

  constructor(input: {
    kind: SgsErrorKind;
    series: number;
    window: SgsWindow;
    status?: number;
    detail?: string;
    cause?: unknown;
  }) {
    super(
      `sgs: falha ${input.kind} na série ${input.series} (${input.window.start}..${input.window.end})`,
      { cause: input.cause },
    );
    this.name = "SgsError";
    this.kind = input.kind;
    this.series = input.series;
    this.window = input.window;
    this.status = input.status;
    this.detail = input.detail;
  }
}

export interface SgsFetchOptions {
  /** Padrão: `globalThis.fetch`. */
  fetch?: typeof fetch;
  /** Padrão: espera real com `setTimeout`. */
  sleep?: (ms: number) => Promise<void>;
  /** Padrão: `console.warn`. */
  log?: (line: string) => void;
  /** Tempo limite de cada tentativa, em milissegundos. Padrão: 30 s. */
  timeoutMs?: number;
}

/** Cabeçalho de navegador: o SGS recusa o `User-Agent` padrão de biblioteca. */
export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const SGS_URL = "https://api.bcb.gov.br/dados/serie/bcdata.sgs";
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;
const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [1_000, 2_000] as const;

/** Converte `AAAA-MM-DD` em milissegundos UTC, recusando data de calendário inexistente. */
function parseDate(date: string): number {
  const match = DATE_PATTERN.exec(date);
  if (!match) throw new RangeError(`data inválida: ${date}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const parsed = new Date(ms);
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new RangeError(`data inválida: ${date}`);
  }
  return ms;
}

function formatDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function formatBrDate(ms: number): string {
  const iso = formatDate(ms);
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

/**
 * Divide o intervalo em janelas consecutivas de até dez anos, sem sobreposição
 * e sem buraco. A janela vai da data inicial até o dia anterior ao mesmo dia e
 * mês dez anos depois (ou até a data final) — `29/02` cai no `01/03` seguinte
 * quando o ano de destino não é bissexto.
 */
export function splitWindows(start: string, end: string): SgsWindow[] {
  const startMs = parseDate(start);
  const endMs = parseDate(end);
  if (startMs > endMs) {
    throw new RangeError(`intervalo invertido: ${start} > ${end}`);
  }
  const windows: SgsWindow[] = [];
  let cursor = startMs;
  while (cursor <= endMs) {
    const current = new Date(cursor);
    const exclusiveMs = Date.UTC(
      current.getUTCFullYear() + 10,
      current.getUTCMonth(),
      current.getUTCDate(),
    );
    const windowEnd = Math.min(exclusiveMs - DAY_MS, endMs);
    windows.push({ start: formatDate(cursor), end: formatDate(windowEnd) });
    cursor = windowEnd + DAY_MS;
  }
  return windows;
}

function windowUrl(series: number, window: SgsWindow): string {
  const initial = formatBrDate(parseDate(window.start));
  const final = formatBrDate(parseDate(window.end));
  return `${SGS_URL}.${series}/dados?formato=json&dataInicial=${initial}&dataFinal=${final}`;
}

function logLine(input: {
  series: number;
  window: SgsWindow;
  attempt: number;
  kind: SgsErrorKind;
  status?: number;
  detail?: string;
}): string {
  const parts = [
    "sgs",
    `serie=${input.series}`,
    `janela=${input.window.start}..${input.window.end}`,
    `tentativa=${input.attempt}`,
    `tipo=${input.kind}`,
  ];
  if (input.status !== undefined) parts.push(`status=${input.status}`);
  if (input.detail !== undefined) parts.push(`detalhe=${input.detail}`);
  return parts.join(" ");
}

/** Esquema da resposta: lista (possivelmente vazia) de `{ data, valor }`. */
const rawSeriesSchema = z.array(
  z.object({
    data: z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/),
    valor: z.string().regex(/^-?\d+(\.\d+)?$/),
  }),
);

type WindowContext = {
  series: number;
  window: SgsWindow;
  attempt: number;
  log: (line: string) => void;
};

function schemaError(context: WindowContext, detail: string): SgsError {
  context.log(logLine({ ...context, kind: "schema", detail }));
  return new SgsError({
    kind: "schema",
    series: context.series,
    window: context.window,
    detail,
  });
}

function parsePoints(body: unknown, context: WindowContext): SgsPoint[] {
  const parsed = rawSeriesSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join(".") ?? "corpo";
    throw schemaError(context, `${path}: ${issue?.code ?? "invalid"}`);
  }
  const startMs = parseDate(context.window.start);
  const endMs = parseDate(context.window.end);
  const seen = new Set<string>();
  const points: SgsPoint[] = [];
  parsed.data.forEach((raw, index) => {
    const [day, month, year] = raw.data.split("/");
    const iso = `${year}-${month}-${day}`;
    let ms: number;
    try {
      ms = parseDate(iso);
    } catch {
      throw schemaError(context, `${index}.data: invalid_calendar`);
    }
    if (ms < startMs || ms > endMs) {
      throw schemaError(context, `${index}.data: out_of_window`);
    }
    if (seen.has(iso)) {
      throw schemaError(context, `${index}.data: duplicate`);
    }
    seen.add(iso);
    points.push({ date: iso, value: raw.valor });
  });
  return points;
}

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWindow(
  series: number,
  window: SgsWindow,
  fetchImpl: typeof fetch,
  sleep: (ms: number) => Promise<void>,
  log: (line: string) => void,
  timeoutMs: number,
): Promise<SgsPoint[]> {
  let last: SgsError | undefined;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    if (attempt > 1) {
      await sleep(RETRY_DELAYS_MS[attempt - 2] ?? 0);
    }
    const context: WindowContext = { series, window, attempt, log };
    try {
      const response = await fetchImpl(windowUrl(series, window), {
        headers: {
          "User-Agent": BROWSER_USER_AGENT,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status === 404) return [];
      if (response.status === 200) {
        let body: unknown;
        try {
          body = await response.json();
        } catch (error) {
          if (isTimeoutError(error)) {
            last = new SgsError({
              kind: "timeout",
              series,
              window,
              cause: error,
            });
            log(logLine({ ...context, kind: "timeout" }));
            continue;
          }
          if (!(error instanceof SyntaxError)) {
            last = new SgsError({
              kind: "network",
              series,
              window,
              cause: error,
            });
            log(logLine({ ...context, kind: "network" }));
            continue;
          }
          throw schemaError(context, "corpo: invalid_json");
        }
        return parsePoints(body, context);
      }
      if (response.status >= 500) {
        last = new SgsError({
          kind: "http",
          series,
          window,
          status: response.status,
        });
        log(logLine({ ...context, kind: "http", status: response.status }));
        continue;
      }
      log(logLine({ ...context, kind: "http", status: response.status }));
      throw new SgsError({
        kind: "http",
        series,
        window,
        status: response.status,
      });
    } catch (error) {
      if (error instanceof SgsError) throw error;
      const kind: SgsErrorKind = isTimeoutError(error) ? "timeout" : "network";
      last = new SgsError({ kind, series, window, cause: error });
      log(logLine({ ...context, kind }));
    }
  }
  throw last ?? new SgsError({ kind: "network", series, window });
}

/**
 * Busca uma série do SGS entre duas datas inclusivas e devolve os pontos em
 * ordem crescente. Falha de uma janela derruba a consulta inteira: nenhum ponto
 * parcial é devolvido.
 */
export async function fetchSgsSeries(
  series: number,
  start: string,
  end: string,
  options: SgsFetchOptions = {},
): Promise<SgsPoint[]> {
  const windows = splitWindows(start, end);
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const sleep = options.sleep ?? defaultSleep;
  const log = options.log ?? ((line: string) => console.warn(line));
  const timeoutMs = options.timeoutMs ?? 30_000;
  const points: SgsPoint[] = [];
  for (const window of windows) {
    const windowPoints = await fetchWindow(
      series,
      window,
      fetchImpl,
      sleep,
      log,
      timeoutMs,
    );
    points.push(...windowPoints);
  }
  return points.sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  );
}
