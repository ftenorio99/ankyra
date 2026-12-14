import { z } from "zod";

/**
 * Contrato de `/api/chaves` (SPEC-95). O corpo aceita só o nome: o escopo é
 * sempre `read` e o valor da chave é gerado no servidor.
 */
export const MAX_API_KEY_NAME_LENGTH = 60;

export const createApiKeySchema = z
  .object({
    name: z.string().trim().min(1).max(MAX_API_KEY_NAME_LENGTH),
  })
  .strict();

/** Chave como a API e a tela a recebem; nunca traz o valor nem o hash. */
export type ApiKeyDto = {
  id: string;
  name: string;
  /** Os 8 primeiros caracteres da chave. */
  prefix: string;
  scope: "read";
  createdAt: string;
  lastUsedAt: string | null;
};

/** Resposta de `POST /api/chaves`: a única vez em que o valor aparece. */
export type CreatedApiKeyDto = ApiKeyDto & { key: string };

export type ApiKeyListDto = { keys: ApiKeyDto[] };
