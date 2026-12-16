// Cliente HTTP compartilhado pela CLI e pelo servidor MCP (SPEC-95, SPEC-96):
// lê a configuração e faz a requisição com a chave. Nunca registra a chave nem
// o corpo da resposta.

export type ApiConfig = { base: string; key: string };

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
export const DEFAULT_TIMEOUT_MS = 15_000;

/** Valida as variáveis; o erro cita só o nome da variável, nunca o valor. */
export function readApiConfig(
  env: Record<string, string | undefined>,
): ApiConfig | { error: string } {
  const rawUrl = env.ANKYRA_API_URL?.trim();
  const key = env.ANKYRA_API_KEY?.trim();
  if (!rawUrl) return { error: "falta a variável ANKYRA_API_URL." };
  if (!key) return { error: "falta a variável ANKYRA_API_KEY." };
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { error: "ANKYRA_API_URL não é uma URL válida." };
  }
  const secure =
    url.protocol === "https:" ||
    (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
  if (!secure) {
    return {
      error:
        "ANKYRA_API_URL precisa usar https:// (http:// só vale para localhost).",
    };
  }
  return { base: `${url.origin}${url.pathname.replace(/\/+$/, "")}`, key };
}

export type ApiRequest = {
  method: "GET" | "POST";
  route: string;
  /** Corpo JSON, só nas requisições `POST`. */
  body?: unknown;
  fetch: typeof fetch;
  /** Tempo máximo de espera por resposta; padrão de 15 segundos. */
  timeoutMs?: number;
};

export type ApiOutcome =
  | { kind: "response"; response: Response }
  | { kind: "timeout" }
  | { kind: "network" };

/** Uma requisição com a chave no `Authorization`, sem seguir redirecionamento. */
export async function requestApi(
  config: ApiConfig,
  request: ApiRequest,
): Promise<ApiOutcome> {
  const hasBody = request.body !== undefined;
  try {
    const response = await request.fetch(`${config.base}${request.route}`, {
      method: request.method,
      headers: {
        Authorization: `Bearer ${config.key}`,
        Accept: "application/json",
        ...(hasBody && { "Content-Type": "application/json" }),
      },
      ...(hasBody && { body: JSON.stringify(request.body) }),
      // Não segue redirecionamento: a chave não pode ir para outro endereço.
      redirect: "error",
      signal: AbortSignal.timeout(request.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    return { kind: "response", response };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return { kind: timedOut ? "timeout" : "network" };
  }
}
