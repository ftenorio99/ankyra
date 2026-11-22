import { createHash, timingSafeEqual } from "node:crypto";

/** Mesmo mínimo do `BETTER_AUTH_SECRET`: segredo curto numa rota pública é fácil de adivinhar. */
const MIN_SECRET_LENGTH = 32;

/**
 * Lê `JOBS_SECRET` do ambiente. Ausente, vazio ou com menos de 32 caracteres
 * conta como não configurado (`null`). Fica fora do `readEnv` obrigatório para o
 * app subir sem ele.
 */
export function readJobsSecret(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const secret = env.JOBS_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) return null;
  return secret;
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Confere se o cabeçalho é exatamente `Bearer <segredo>`. Os dois valores passam
 * por SHA-256 antes de `timingSafeEqual`: os resumos têm sempre o mesmo tamanho,
 * então a comparação é em tempo constante e não vaza o tamanho do segredo.
 */
export function isAuthorizedJobRequest(
  authorization: string | null,
  secret: string,
): boolean {
  if (authorization === null) return false;
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`));
}
