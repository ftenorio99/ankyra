import { z } from "zod";
import { BROWSER_USER_AGENT, type SgsFetchOptions } from "./sgs";

// Cliente do Olinda (Banco Central) para as expectativas da Selic do Focus,
// por reunião do Copom. Só informativo (RN-20): nada daqui alimenta pesos,
// estado do sinal ou o plano. A mediana trafega como texto com quatro casas.

export type OlindaErrorKind = "http" | "network" | "timeout" | "schema";

/** Recurso consultado no Olinda; aparece no log e na mensagem do erro. */
const RESOURCE = "ExpectativasMercadoSelic";

/** Falha da consulta ao Olinda. Nunca carrega o corpo da resposta nem medianas. */
export class OlindaError extends Error {
  readonly kind: OlindaErrorKind;
  readonly status?: number;
  readonly detail?: string;

  constructor(input: {
    kind: OlindaErrorKind;
    status?: number;
    detail?: string;
    cause?: unknown;
  }) {
    super(`olinda: falha ${input.kind} no recurso ${RESOURCE}`, {
      cause: input.cause,
    });
    this.name = "OlindaError";
    this.kind = input.kind;
    this.status = input.status;
    this.detail = input.detail;
  }
}

/** Expectativa de uma reunião numa pesquisa. `median` com exatamente quatro casas. */
export type FocusSelicRow = {
  surveyDate: string;
  meeting: string;
  median: string;
};

/** A pesquisa mais recente devolvida pelo Olinda, com todas as reuniões dela. */
export type FocusSurvey = { surveyDate: string; rows: FocusSelicRow[] };

export type FocusMeetingExpectation = { meeting: string; median: string };

/** Próxima reunião e oitava à frente (cerca de 12 meses) de uma pesquisa. */
export type FocusOutlook = {
  surveyDate: string;
  next: FocusMeetingExpectation;
  eighthAhead: FocusMeetingExpectation | null;
};

const OLINDA_URL = `https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/${RESOURCE}`;

/** Parâmetros de `docs/arquitetura/fontes-de-dados.md`. */
const QUERY: ReadonlyArray<readonly [string, string]> = [
  ["$filter", "baseCalculo eq 0"],
  ["$orderby", "Data desc"],
  ["$top", "40"],
  ["$format", "json"],
  ["$select", "Data,Reuniao,Mediana"],
];

const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [1_000, 2_000] as const;
const MEETING_PATTERN = /^R([1-8])\/(\d{4})$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_MEDIAN = 9999.9999;

/**
 * URL da consulta. Os valores vão com `encodeURIComponent` (espaço como `%20`):
 * o Olinda recusa o `+` que o `URLSearchParams` usa para espaço.
 */
export function focusSelicUrl(): string {
  const query = QUERY.map(
    ([key, value]) => `${key}=${encodeURIComponent(value)}`,
  ).join("&");
  return `${OLINDA_URL}?${query}`;
}

/** `R8/2026` → `{ number: 8, year: 2026 }`. Formato inválido lança `RangeError`. */
export function parseMeeting(meeting: string): {
  number: number;
  year: number;
} {
  const match = MEETING_PATTERN.exec(meeting);
  if (!match) throw new RangeError(`reunião inválida: ${meeting}`);
  return { number: Number(match[1]), year: Number(match[2]) };
}

/** Ordena por ano e depois por número: `R8/2026` < `R1/2027` < `R2/2027`. */
export function compareMeetings(a: string, b: string): number {
  const left = parseMeeting(a);
  const right = parseMeeting(b);
  return left.year - right.year || left.number - right.number;
}

/**
 * Próxima reunião (a primeira em ordem) e oitava à frente (posição 8, contando a
 * próxima como 1) das linhas de uma pesquisa só. Menos de 8 reuniões:
 * `eighthAhead` nulo. Lista vazia: `null`. Não cruza com o calendário do Copom.
 */
export function pickFocusOutlook(
  rows: readonly FocusSelicRow[],
): FocusOutlook | null {
  const sorted = [...rows].sort((a, b) =>
    compareMeetings(a.meeting, b.meeting),
  );
  const first = sorted[0];
  if (!first) return null;
  const eighth = sorted[7];
  return {
    surveyDate: first.surveyDate,
    next: { meeting: first.meeting, median: first.median },
    eighthAhead: eighth
      ? { meeting: eighth.meeting, median: eighth.median }
      : null,
  };
}

function isCalendarDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/** Esquema do corpo: `{ value: [{ Data, Reuniao, Mediana }] }`; campos extras são ignorados. */
const responseSchema = z.object({
  value: z.array(
    z.object({
      Data: z.string().refine(isCalendarDate),
      Reuniao: z.string().regex(MEETING_PATTERN),
      Mediana: z
        .number()
        .min(0)
        .max(MAX_MEDIAN)
        .refine((value) => Number(value.toFixed(4)) === value),
    }),
  ),
});

function logLine(input: {
  attempt: number;
  kind: OlindaErrorKind;
  status?: number;
  detail?: string;
}): string {
  const parts = [
    "olinda",
    `recurso=${RESOURCE}`,
    `tentativa=${input.attempt}`,
    `tipo=${input.kind}`,
  ];
  if (input.status !== undefined) parts.push(`status=${input.status}`);
  if (input.detail !== undefined) parts.push(`detalhe=${input.detail}`);
  return parts.join(" ");
}

type AttemptContext = { attempt: number; log: (line: string) => void };

function schemaError(context: AttemptContext, detail: string): OlindaError {
  context.log(logLine({ attempt: context.attempt, kind: "schema", detail }));
  return new OlindaError({ kind: "schema", detail });
}

function parseSurvey(body: unknown, context: AttemptContext): FocusSurvey {
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join(".") || "corpo";
    throw schemaError(context, `${path}: ${issue?.code ?? "invalid"}`);
  }
  const raw = parsed.data.value;
  if (raw.length === 0) throw schemaError(context, "value: empty");
  const surveyDate = raw.reduce(
    (latest, row) => (row.Data > latest ? row.Data : latest),
    raw[0]?.Data ?? "",
  );
  const seen = new Set<string>();
  const rows: FocusSelicRow[] = [];
  raw.forEach((row, index) => {
    if (row.Data !== surveyDate) return;
    if (seen.has(row.Reuniao)) {
      throw schemaError(context, `${index}.Reuniao: duplicate`);
    }
    seen.add(row.Reuniao);
    rows.push({
      surveyDate,
      meeting: row.Reuniao,
      median: row.Mediana.toFixed(4),
    });
  });
  rows.sort((a, b) => compareMeetings(a.meeting, b.meeting));
  return { surveyDate, rows };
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

/**
 * Busca as expectativas da Selic do Focus e devolve só a pesquisa mais recente
 * da página, com as reuniões em ordem. Até três tentativas para 5xx, rede e
 * tempo esgotado; outro status e erro de esquema falham na hora.
 */
export async function fetchFocusSelic(
  options: SgsFetchOptions = {},
): Promise<FocusSurvey> {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const sleep = options.sleep ?? defaultSleep;
  const log = options.log ?? ((line: string) => console.warn(line));
  const timeoutMs = options.timeoutMs ?? 30_000;
  const url = focusSelicUrl();
  let last: OlindaError | undefined;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    if (attempt > 1) {
      await sleep(RETRY_DELAYS_MS[attempt - 2] ?? 0);
    }
    const context: AttemptContext = { attempt, log };
    try {
      const response = await fetchImpl(url, {
        headers: {
          "User-Agent": BROWSER_USER_AGENT,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status === 200) {
        let body: unknown;
        try {
          body = await response.json();
        } catch (error) {
          if (error instanceof SyntaxError) {
            throw schemaError(context, "corpo: invalid_json");
          }
          throw error;
        }
        return parseSurvey(body, context);
      }
      log(logLine({ attempt, kind: "http", status: response.status }));
      const httpError = new OlindaError({
        kind: "http",
        status: response.status,
      });
      if (response.status >= 500) {
        last = httpError;
        continue;
      }
      throw httpError;
    } catch (error) {
      if (error instanceof OlindaError) throw error;
      const kind: OlindaErrorKind = isTimeoutError(error)
        ? "timeout"
        : "network";
      last = new OlindaError({ kind, cause: error });
      log(logLine({ attempt, kind }));
    }
  }
  throw last ?? new OlindaError({ kind: "network" });
}
