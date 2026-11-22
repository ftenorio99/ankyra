// Base comum dos clientes de fontes de mercado: erro com os mesmos `kind` do
// SGS (para o frescor tratar as fontes com uma regra só) e o laço de tentativas
// de docs/arquitetura/fontes-de-dados.md: tempo limite de 30 s por tentativa,
// até três tentativas com espera de 1 s e 2 s, nova tentativa só em 5xx, rede e
// tempo limite. Status 4xx falha na hora. Nunca carrega corpo de resposta nem
// valores de série na mensagem, no `detail` ou no log.

export type MarketDataErrorKind = "http" | "network" | "timeout" | "schema";

/** Falha de uma fonte de mercado. Nunca traz o corpo da resposta nem valores da série. */
export class MarketDataError extends Error {
  readonly kind: MarketDataErrorKind;
  readonly status?: number;
  readonly detail?: string;

  constructor(input: {
    kind: MarketDataErrorKind;
    message: string;
    status?: number;
    detail?: string;
    cause?: unknown;
  }) {
    super(input.message, { cause: input.cause });
    this.name = "MarketDataError";
    this.kind = input.kind;
    this.status = input.status;
    this.detail = input.detail;
  }
}

export interface FetchOptions {
  /** Padrão: `globalThis.fetch`. */
  fetch?: typeof fetch;
  /** Padrão: espera real com `setTimeout`. */
  sleep?: (ms: number) => Promise<void>;
  /** Padrão: `console.warn`. */
  log?: (line: string) => void;
  /** Tempo limite de cada tentativa, em milissegundos. Padrão: 30 s. */
  timeoutMs?: number;
}

/** Cabeçalho de navegador: as fontes recusam o `User-Agent` padrão de biblioteca. */
export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [1_000, 2_000] as const;

export function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

export interface RequestInput {
  /** Identifica a consulta no log, sem valores: ex. `anbima data=2026-10-30`. */
  label: string;
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  options?: FetchOptions;
  /** Status de 4xx que a chamada trata como resposta normal (ex.: 404 = sem dado). */
  allowStatus?: readonly number[];
  /** Monta o erro da fonte; a camada de cada cliente escolhe a classe. */
  createError: (
    kind: MarketDataErrorKind,
    extra: { status?: number; cause?: unknown },
  ) => MarketDataError;
}

/**
 * Faz a requisição com as tentativas da base. Devolve a resposta (2xx ou um
 * status de `allowStatus`) para quem chama ler o corpo e validar o esquema.
 */
export async function requestWithRetry(input: RequestInput): Promise<Response> {
  const fetchImpl = input.options?.fetch ?? globalThis.fetch;
  const sleep = input.options?.sleep ?? defaultSleep;
  const log = input.options?.log ?? ((line: string) => console.warn(line));
  const timeoutMs = input.options?.timeoutMs ?? 30_000;
  let last: MarketDataError | undefined;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    if (attempt > 1) {
      await sleep(RETRY_DELAYS_MS[attempt - 2] ?? 0);
    }
    try {
      const response = await fetchImpl(input.url, {
        method: input.method ?? "GET",
        headers: { "User-Agent": BROWSER_USER_AGENT, ...input.headers },
        body: input.body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (
        response.status < 400 ||
        input.allowStatus?.includes(response.status)
      ) {
        return response;
      }
      log(
        `${input.label} tentativa=${attempt} tipo=http status=${response.status}`,
      );
      const error = input.createError("http", { status: response.status });
      if (response.status < 500) throw error;
      last = error;
    } catch (error) {
      if (error instanceof MarketDataError) throw error;
      const kind = isTimeoutError(error) ? "timeout" : "network";
      log(`${input.label} tentativa=${attempt} tipo=${kind}`);
      last = input.createError(kind, { cause: error });
    }
  }
  throw last ?? input.createError("network", {});
}
