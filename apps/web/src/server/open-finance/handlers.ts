import { NextResponse } from "next/server";
import type { Database } from "../../db/client";
import type { PluggyConfig } from "./config";
import type { PluggyClient } from "./client";
import {
  EnvironmentIncompatibleError,
  ItemNotAuthorizedError,
  ItemNotFoundError,
  syncConnection,
  validateItemForToken,
  type SyncResult,
} from "./connection";
import {
  ConnectionConflictError,
  listConnections,
  type ConnectionRow,
} from "./repository";
import type { OpenFinanceErrorCode } from "../contracts/open-finance";
import {
  postConnectionsSchema,
  postTokenSchema,
  type ConnectionCreatedResponse,
  type ConnectionDto,
  type ConnectionsResponse,
} from "../contracts/open-finance";

/** Dependências dos handlers, injetadas pelas rotas e pelos testes. */
export type OpenFinanceDeps = {
  getUserId: () => Promise<string | null>;
  readConfig: () => PluggyConfig | null;
  createClient: (config: PluggyConfig) => PluggyClient;
  db: Database;
  now?: () => Date;
  log?: (line: string) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };

const ERRORS: Record<OpenFinanceErrorCode, [number, string]> = {
  "nao-autenticado": [401, "Entre para continuar."],
  "agregador-nao-configurado": [503, "O agregador não está configurado."],
  "json-invalido": [400, "O corpo da requisição não é um JSON válido."],
  "item-invalido": [422, "O item informado é inválido."],
  "item-nao-autorizado": [422, "O item não pertence a este usuário."],
  "ambiente-incompativel": [
    422,
    "O item é incompatível com o ambiente configurado.",
  ],
  "item-inexistente": [502, "O agregador não reconheceu o item."],
  "aquisicao-falhou": [503, "Não foi possível adquirir os investimentos."],
};

function errorResponse(code: OpenFinanceErrorCode): Response {
  const [status, mensagem] = ERRORS[code];
  return NextResponse.json(
    { erro: { codigo: code, mensagem } },
    { status, headers: NO_STORE },
  );
}

export function toConnectionDto(row: ConnectionRow): ConnectionDto {
  return {
    id: row.id,
    itemId: row.itemId,
    connectorName: row.connectorName,
    status: row.status,
    executionStatus: row.executionStatus,
    imported: row.imported,
    lastAcquired: row.lastAcquired,
    lastRejected: row.lastRejected,
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    accountsStatus: row.accountsStatus,
    accountsSyncedAt: row.accountsSyncedAt?.toISOString() ?? null,
    creditCardsStatus: row.creditCardsStatus,
    creditCardsSyncedAt: row.creditCardsSyncedAt?.toISOString() ?? null,
    loansStatus: row.loansStatus,
    loansSyncedAt: row.loansSyncedAt?.toISOString() ?? null,
    transactionsStatus: row.transactionsStatus,
    transactionsSyncedAt: row.transactionsSyncedAt?.toISOString() ?? null,
  };
}

function mapSyncError(error: unknown): Response {
  if (error instanceof ItemNotFoundError)
    return errorResponse("item-inexistente");
  if (error instanceof ItemNotAuthorizedError)
    return errorResponse("item-nao-autorizado");
  if (error instanceof EnvironmentIncompatibleError)
    return errorResponse("ambiente-incompativel");
  if (error instanceof ConnectionConflictError)
    return errorResponse("ambiente-incompativel");
  return errorResponse("aquisicao-falhou");
}

async function readJson(request: Request): Promise<unknown | null> {
  const text = await request.text();
  if (text.trim() === "") return null;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * `POST /api/open-finance/token`: cria um Connect Token. Com `itemId` (reconexão),
 * valida propriedade e ambiente do item antes de emitir.
 */
export async function handleCreateToken(
  request: Request,
  deps: OpenFinanceDeps,
): Promise<Response> {
  const userId = await deps.getUserId();
  if (userId === null) return errorResponse("nao-autenticado");
  const config = deps.readConfig();
  if (config === null) return errorResponse("agregador-nao-configurado");

  const body = await readJson(request);
  if (body === undefined) return errorResponse("json-invalido");
  const parsed = postTokenSchema.safeParse(body ?? {});
  if (!parsed.success) return errorResponse("item-invalido");
  const itemId = parsed.data.itemId;

  const client = deps.createClient(config);
  if (itemId !== undefined) {
    try {
      await validateItemForToken(client, config, userId, itemId, deps.db);
    } catch (error) {
      return mapSyncError(error);
    }
  }
  try {
    const connectToken = await client.createConnectToken({
      clientUserId: userId,
      ...(itemId !== undefined && { itemId }),
    });
    return NextResponse.json({ connectToken }, { headers: NO_STORE });
  } catch (error) {
    deps.log?.(
      `token agregador erro classe=${error instanceof Error ? error.constructor.name : "Error"}`,
    );
    return errorResponse("aquisicao-falhou");
  }
}

/**
 * `POST /api/open-finance/conexoes`: valida e persiste a conexão e, quando a
 * aquisição é completa, os investimentos do item.
 */
export async function handleCreateConnection(
  request: Request,
  deps: OpenFinanceDeps,
): Promise<Response> {
  const userId = await deps.getUserId();
  if (userId === null) return errorResponse("nao-autenticado");
  const config = deps.readConfig();
  if (config === null) return errorResponse("agregador-nao-configurado");

  const body = await readJson(request);
  if (body === undefined) return errorResponse("json-invalido");
  const parsed = postConnectionsSchema.safeParse(body);
  if (!parsed.success) return errorResponse("item-invalido");

  let result: SyncResult;
  try {
    result = await syncConnection({
      userId,
      itemId: parsed.data.itemId,
      config,
      client: deps.createClient(config),
      db: deps.db,
      now: deps.now,
    });
  } catch (error) {
    return mapSyncError(error);
  }

  const response: ConnectionCreatedResponse = {
    connection: toConnectionDto(result.connection),
    imported: result.imported,
    acquired: result.acquired,
    investments: result.investments,
    rejected: result.rejected,
  };
  return NextResponse.json(response, { status: 201, headers: NO_STORE });
}

/** `GET /api/open-finance/conexoes`: lista as conexões do usuário. */
export async function handleListConnections(
  deps: OpenFinanceDeps,
): Promise<Response> {
  const userId = await deps.getUserId();
  if (userId === null) return errorResponse("nao-autenticado");
  const rows = await listConnections(deps.db, userId);
  const response: ConnectionsResponse = {
    connections: rows.map(toConnectionDto),
  };
  return NextResponse.json(response, { headers: NO_STORE });
}
