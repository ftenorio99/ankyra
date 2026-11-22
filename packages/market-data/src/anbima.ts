import {
  type FetchOptions,
  MarketDataError,
  type MarketDataErrorKind,
  requestWithRetry,
} from "./http";

// IMA da Anbima (docs/arquitetura/fontes-de-dados.md). O CSV vem em Latin-1,
// com separador `;` e números no formato brasileiro. Uma data sem pregão ou sem
// publicação responde 200 sem as três linhas: isso é "sem dado", não falha.

export class AnbimaError extends MarketDataError {
  constructor(input: {
    kind: MarketDataErrorKind;
    status?: number;
    detail?: string;
    cause?: unknown;
  }) {
    super({
      kind: input.kind,
      message: `anbima: falha ${input.kind}`,
      status: input.status,
      detail: input.detail,
      cause: input.cause,
    });
    this.name = "AnbimaError";
  }
}

const IMA_URL = "https://www.anbima.com.br/informacoes/ima/ima-sh-down.asp";
const MAX_LOOKBACK_DAYS = 10;

/** Níveis do IMA numa data: IRF-M, IMA-B 5 e IMA-B 5+. */
export type ImaLevels = { IRFM: number; IMAB5: number; IMAB5P: number };

const INDEX_NAMES: Record<keyof ImaLevels, string> = {
  IRFM: "IRF-M",
  IMAB5: "IMA-B 5",
  IMAB5P: "IMA-B 5+",
};

/** Número brasileiro (`1.234,567890`) em número JS. Outro formato é falha. */
function parseBrazilianNumber(text: string): number {
  if (!/^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+(,\d+)?$/.test(text)) {
    throw new AnbimaError({ kind: "schema", detail: "numero-invalido" });
  }
  const value = Number(text.replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(value)) {
    throw new AnbimaError({ kind: "schema", detail: "numero-invalido" });
  }
  return value;
}

/**
 * Lê o CSV do IMA. Devolve `null` quando nenhuma das três linhas existe (sem
 * dado nessa data). Com só algumas, com linha repetida ou com número inválido,
 * lança `AnbimaError` `schema`. A linha de cada índice tem o nome na 1ª ou na 2ª
 * célula, e o nível é a 3ª.
 */
export function parseImaCsv(text: string): ImaLevels | null {
  const found: Record<keyof ImaLevels, string[]> = {
    IRFM: [],
    IMAB5: [],
    IMAB5P: [],
  };
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split(";");
    const names = [cells[0]?.trim(), cells[1]?.trim()];
    for (const key of Object.keys(INDEX_NAMES) as (keyof ImaLevels)[]) {
      if (names.includes(INDEX_NAMES[key])) {
        found[key].push(cells[2]?.trim() ?? "");
      }
    }
  }
  const counts = Object.values(found).map((values) => values.length);
  if (counts.every((count) => count === 0)) return null;
  if (counts.some((count) => count !== 1)) {
    throw new AnbimaError({
      kind: "schema",
      detail: "linha-ausente-ou-repetida",
    });
  }
  // Nível do IMA precisa ser maior que zero (SPEC-24, "Regras do cálculo").
  const level = (text: string | undefined): number => {
    const value = parseBrazilianNumber(text ?? "");
    if (value <= 0)
      throw new AnbimaError({ kind: "schema", detail: "nivel-invalido" });
    return value;
  };
  return {
    IRFM: level(found.IRFM[0]),
    IMAB5: level(found.IMAB5[0]),
    IMAB5P: level(found.IMAB5P[0]),
  };
}

function brazilianDate(date: string): string {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

/** Níveis do IMA na data civil `AAAA-MM-DD`, ou `null` quando não há dado. */
export async function fetchImaLevels(
  date: string,
  options: FetchOptions = {},
): Promise<ImaLevels | null> {
  const body = new URLSearchParams({
    Tipo: "",
    DataRef: "",
    Pai: "ima",
    escolha: "2",
    Idioma: "PT",
    saida: "csv",
    Dt_Ref_Ver: date.replace(/-/g, ""),
    Dt_Ref: brazilianDate(date),
  }).toString();
  const response = await requestWithRetry({
    label: `anbima data=${date}`,
    url: IMA_URL,
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    options,
    createError: (kind, extra) =>
      new AnbimaError({ kind, status: extra.status, cause: extra.cause }),
  });
  const text = new TextDecoder("latin1").decode(await response.arrayBuffer());
  return parseImaCsv(text);
}

/** Dia civil `AAAA-MM-DD` de uma data UTC, sem horário. */
function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Fechamento do IMA de uma competência `AAAA-MM`: tenta o último dia do mês e
 * recua dia a dia até 10 dias antes (11 datas no máximo), pulando sábado e
 * domingo sem fazer requisição. A primeira data com as três linhas é o
 * fechamento. Nenhuma data com dado lança `AnbimaError` `schema` (`no-close`).
 */
export async function fetchImaMonthClose(
  competence: string,
  options: FetchOptions = {},
): Promise<{ date: string; levels: ImaLevels }> {
  const [year, month] = competence.split("-").map(Number);
  const lastDayMs = Date.UTC(year ?? 0, month ?? 1, 0);
  for (let back = 0; back <= MAX_LOOKBACK_DAYS; back += 1) {
    const ms = lastDayMs - back * 86_400_000;
    const weekday = new Date(ms).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    const date = isoDay(ms);
    const levels = await fetchImaLevels(date, options);
    if (levels) return { date, levels };
  }
  throw new AnbimaError({ kind: "schema", detail: "no-close" });
}
