/**
 * Configuração do agregador Pluggy lida do ambiente. Credenciais nunca vão
 * para o cliente nem para logs; a ausência delas desliga a integração
 * (a rota responde "agregador não configurado") em vez de falhar a inicialização.
 */

export type PluggyEnvironment = "sandbox" | "production";

export type PluggyConfig = {
  environment: PluggyEnvironment;
  apiBaseUrl: string;
  clientId: string;
  clientSecret: string;
};

/** `true` quando há credenciais e ambiente válidos para falar com a Pluggy. */
export function readPluggyConfig(
  env: Record<string, string | undefined> = process.env,
): PluggyConfig | null {
  const clientId = env.PLUGGY_CLIENT_ID?.trim();
  const clientSecret = env.PLUGGY_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  const rawEnvironment = env.PLUGGY_ENVIRONMENT?.trim() || "sandbox";
  if (rawEnvironment !== "sandbox" && rawEnvironment !== "production") {
    return null;
  }
  const apiBaseUrl = (
    env.PLUGGY_API_BASE_URL?.trim() || "https://api.pluggy.ai"
  ).replace(/\/+$/, "");
  return {
    environment: rawEnvironment,
    apiBaseUrl,
    clientId,
    clientSecret,
  };
}

/**
 * Ambiente do agregador, independente das credenciais. Serve para o widget
 * exibir (ou não) os conectores de sandbox, de acordo com `PLUGGY_ENVIRONMENT`.
 * "production" é o único valor explícito; qualquer outro cai no padrão sandbox.
 */
export function readPluggyEnvironment(
  env: Record<string, string | undefined> = process.env,
): PluggyEnvironment {
  return env.PLUGGY_ENVIRONMENT?.trim() === "production"
    ? "production"
    : "sandbox";
}

/** Segredo HMAC-SHA256 para validar webhooks da Pluggy (`X-Pluggy-Signature`). */
export function readPluggyWebhookSecret(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const secret = env.PLUGGY_WEBHOOK_SECRET?.trim();
  return secret ? secret : null;
}
