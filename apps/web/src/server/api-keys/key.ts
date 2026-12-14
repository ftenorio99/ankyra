import { createHash, randomBytes } from "node:crypto";

/** Prefixo fixo de toda chave: ajuda a reconhecê-la em varreduras de segredos. */
export const API_KEY_MARK = "ank_";
/** Tamanho do `prefix` guardado e mostrado na lista (inclui o `ank_`). */
export const API_KEY_PREFIX_LENGTH = 8;

// 32 bytes em base64url dão 43 caracteres, sem preenchimento.
const API_KEY_PATTERN = /^ank_[A-Za-z0-9_-]{43}$/;

/** Gera uma chave nova: `ank_` + 32 bytes aleatórios em base64url. */
export function generateApiKey(): string {
  return `${API_KEY_MARK}${randomBytes(32).toString("base64url")}`;
}

/** `true` se o texto tem o formato de uma chave; não diz se ela existe. */
export function isApiKeyFormat(value: string): boolean {
  return API_KEY_PATTERN.test(value);
}

/**
 * SHA-256 em hexadecimal. A chave tem 256 bits aleatórios, o que dispensa hash
 * lento (ADR 0012).
 */
export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** Os 8 primeiros caracteres da chave, para o usuário identificá-la. */
export function apiKeyPrefix(key: string): string {
  return key.slice(0, API_KEY_PREFIX_LENGTH);
}

/**
 * Valor do `Authorization: Bearer`. `undefined` quando o cabeçalho falta ou
 * usa outro esquema (então a sessão por cookie vale); texto vazio quando o
 * esquema é Bearer sem valor.
 */
export function readBearer(headers: Headers): string | undefined {
  const match = /^bearer(?:\s+(.*))?$/i.exec(
    headers.get("authorization")?.trim() ?? "",
  );
  if (match === null) return undefined;
  return (match[1] ?? "").trim();
}
