import { NextResponse } from "next/server";
import {
  type ApiKeyDto,
  type CreatedApiKeyDto,
  createApiKeySchema,
} from "../contracts/api-keys";
import { apiKeyPrefix, generateApiKey, hashApiKey } from "./key";
import type { ApiKeyRow, ApiKeysRepository } from "./repository";

/** Dependências de `/api/chaves`, injetadas pelas rotas e pelos testes. */
export type ApiKeysDeps = {
  /** Usuário da sessão; `null` sem sessão. Uma chave de API nunca vale aqui. */
  getUserId: () => Promise<string | null>;
  repository: ApiKeysRepository;
  generateKey?: () => string;
  now?: () => Date;
  log?: (line: string) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// As mensagens nunca repetem o corpo, o nome nem a chave.
const ERRORS = {
  "nao-autenticado": [401, "Entre para continuar."],
  "json-invalido": [400, "O corpo da requisição não é um JSON válido."],
  "dados-invalidos": [422, "Há campos inválidos na chave."],
  "chave-inexistente": [404, "Chave não encontrada."],
  "banco-indisponivel": [503, "O banco de dados não está respondendo."],
} as const;

type ErrorCode = keyof typeof ERRORS;

function errorResponse(
  code: ErrorCode,
  campos?: Array<{ campo: string }>,
): Response {
  const [status, mensagem] = ERRORS[code];
  return NextResponse.json(
    { erro: { codigo: code, mensagem, ...(campos && { campos }) } },
    { status, headers: NO_STORE },
  );
}

function toDto(row: ApiKeyRow): ApiKeyDto {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scope: "read",
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}

/** Converte qualquer falha em 503; só a classe do erro vai para o log. */
async function guarded(
  deps: ApiKeysDeps,
  run: () => Promise<Response>,
): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  try {
    return await run();
  } catch (error) {
    const name =
      error instanceof Error ? error.constructor.name || "Error" : typeof error;
    log(`chaves banco=indisponivel classe=${name}`);
    return errorResponse("banco-indisponivel");
  }
}

/** `POST /api/chaves`: cria a chave e devolve o valor completo uma única vez. */
export function handleCreateApiKey(
  request: Request,
  deps: ApiKeysDeps,
): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse("json-invalido");
    }
    const parsed = createApiKeySchema.safeParse(body);
    if (!parsed.success) {
      const campos = parsed.error.issues.flatMap((issue) =>
        issue.code === "unrecognized_keys"
          ? issue.keys.map((key) => ({ campo: key }))
          : [{ campo: String(issue.path[0] ?? "corpo") }],
      );
      return errorResponse("dados-invalidos", campos);
    }

    const key = (deps.generateKey ?? generateApiKey)();
    const row = await deps.repository.create({
      userId,
      name: parsed.data.name,
      prefix: apiKeyPrefix(key),
      keyHash: hashApiKey(key),
      now: (deps.now ?? (() => new Date()))(),
    });
    const created: CreatedApiKeyDto = { ...toDto(row), key };
    return NextResponse.json(created, { status: 201, headers: NO_STORE });
  });
}

/** `GET /api/chaves`: as chaves ativas, sem o valor nem o hash. */
export function handleListApiKeys(deps: ApiKeysDeps): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");
    const rows = await deps.repository.listActive(userId);
    return NextResponse.json(
      { keys: rows.map(toDto) },
      { status: 200, headers: NO_STORE },
    );
  });
}

/** `DELETE /api/chaves/:id`: revoga a chave; ela deixa de valer na hora. */
export function handleRevokeApiKey(
  id: string,
  deps: ApiKeysDeps,
): Promise<Response> {
  return guarded(deps, async () => {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");
    if (!UUID.test(id)) return errorResponse("chave-inexistente");
    const revoked = await deps.repository.revoke(
      userId,
      id,
      (deps.now ?? (() => new Date()))(),
    );
    if (!revoked) return errorResponse("chave-inexistente");
    return new Response(null, { status: 204, headers: NO_STORE });
  });
}
