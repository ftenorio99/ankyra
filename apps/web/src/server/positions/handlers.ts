import { type MappingChoice, resolveMapping } from "@ankyra/core";
import { NextResponse } from "next/server";
import type { z } from "zod";
import {
  type FieldError,
  type PositionDto,
  type PositionsResponse,
  duplicateCodeIndexes,
  positionPatchSchema,
  putPositionsSchema,
} from "../contracts/positions";
import {
  PositionNotFoundError,
  type PositionRow,
  type PositionsRepository,
  type ReplaceItem,
} from "./repository";

/** Dependências dos handlers de posições, injetadas pelas rotas e pelos testes. */
export type PositionsDeps = {
  /** Usuário da sessão; `null` sem sessão. */
  getUserId: () => Promise<string | null>;
  repository: PositionsRepository;
  now?: () => Date;
  log?: (line: string) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// As mensagens nunca repetem código, descrição ou valor de posição.
const ERRORS = {
  "nao-autenticado": [401, "Entre para continuar."],
  "json-invalido": [400, "O corpo da requisição não é um JSON válido."],
  "dados-invalidos": [422, "Há campos inválidos nas posições."],
  "codigo-duplicado": [422, "Há códigos repetidos na lista de posições."],
  "id-duplicado": [422, "Há ids repetidos na lista de posições."],
  "posicao-inexistente": [404, "Posição não encontrada."],
  "banco-indisponivel": [503, "O banco de dados não está respondendo."],
} as const;

type ErrorCode = keyof typeof ERRORS;

function errorResponse(
  code: ErrorCode,
  options: { status?: number; campos?: FieldError[] } = {},
): Response {
  const [status, mensagem] = ERRORS[code];
  return NextResponse.json(
    {
      erro: {
        codigo: code,
        mensagem,
        ...(options.campos && { campos: options.campos }),
      },
    },
    { status: options.status ?? status, headers: NO_STORE },
  );
}

/** Sinaliza uma resposta de erro pronta, que interrompe o handler. */
class HandlerStop {
  constructor(readonly response: Response) {}
}

function toDto(row: PositionRow): PositionDto {
  return { ...row, updatedAt: row.updatedAt.toISOString() };
}

function compareRows(a: PositionRow, b: PositionRow): number {
  const left = a.code.toLowerCase();
  const right = b.code.toLowerCase();
  if (left !== right) return left < right ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Corpo de lista: posições por código, sem caixa, e o maior `updatedAt`. */
export function toPositionsResponse(
  rows: readonly PositionRow[],
): PositionsResponse {
  const sorted = [...rows].sort(compareRows);
  const latest = sorted.reduce<Date | null>(
    (max, row) => (max === null || row.updatedAt > max ? row.updatedAt : max),
    null,
  );
  return {
    positions: sorted.map(toDto),
    updatedAt: latest?.toISOString() ?? null,
  };
}

/** Campos apontados pelo Zod, sem os valores enviados. */
function fieldErrors(issues: readonly z.core.$ZodIssue[]): FieldError[] {
  const seen = new Set<string>();
  const result: FieldError[] = [];
  for (const issue of issues) {
    const [root, index, field] = issue.path;
    if (root !== "positions" || typeof index !== "number") continue;
    const campo = typeof field === "string" ? field : "mapping";
    const key = `${index}:${campo}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ indice: index, campo });
  }
  return result;
}

async function run(
  deps: PositionsDeps,
  action: (userId: string) => Promise<Response>,
): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  try {
    const userId = await deps.getUserId();
    if (userId === null) return errorResponse("nao-autenticado");
    return await action(userId);
  } catch (error) {
    if (error instanceof HandlerStop) return error.response;
    // Só a classe do erro: a mensagem do banco pode conter dados da posição.
    const name =
      error instanceof Error ? error.constructor.name || "Error" : typeof error;
    log(`posicoes banco=indisponivel classe=${name}`);
    return errorResponse("banco-indisponivel");
  }
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HandlerStop(errorResponse("json-invalido"));
  }
}

function assertUuid(id: string): void {
  if (!UUID.test(id)) {
    throw new HandlerStop(errorResponse("posicao-inexistente"));
  }
}

/** `GET /api/posicoes`: as posições do usuário da sessão. */
export function handleListPositions(deps: PositionsDeps): Promise<Response> {
  return run(deps, async (userId) =>
    NextResponse.json(toPositionsResponse(await deps.repository.list(userId)), {
      headers: NO_STORE,
    }),
  );
}

/** `PUT /api/posicoes`: substitui o conjunto de posições numa transação. */
export function handleReplacePositions(
  request: Request,
  deps: PositionsDeps,
): Promise<Response> {
  const now = deps.now ?? (() => new Date());
  return run(deps, async (userId) => {
    const parsed = putPositionsSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return errorResponse("dados-invalidos", {
        campos: fieldErrors(parsed.error.issues),
      });
    }
    const items = parsed.data.positions;
    const duplicates = duplicateCodeIndexes(items);
    if (duplicates.length > 0) {
      return errorResponse("codigo-duplicado", {
        campos: duplicates.map((indice) => ({ indice, campo: "code" })),
      });
    }
    // Dois itens com o mesmo `id` disputariam a mesma posição: o último venceria em silêncio.
    const idIndexes = new Map<string, number[]>();
    items.forEach((item, index) => {
      if (item.id === undefined) return;
      const key = item.id.toLowerCase();
      idIndexes.set(key, [...(idIndexes.get(key) ?? []), index]);
    });
    const repeatedIds = [...idIndexes.values()]
      .filter((indexes) => indexes.length > 1)
      .flat()
      .sort((a, b) => a - b);
    if (repeatedIds.length > 0) {
      return errorResponse("id-duplicado", {
        campos: repeatedIds.map((indice) => ({ indice, campo: "id" })),
      });
    }
    const values: ReplaceItem[] = items.map((item) => {
      const choice: MappingChoice =
        item.mapping === "manual"
          ? { mapping: "manual", assetClass: item.assetClass }
          : { mapping: "automatic" };
      return {
        ...(item.id !== undefined && { id: item.id }),
        code: item.code,
        description: item.description ?? "",
        valueCents: item.valueCents,
        averagePriceCents: item.averagePriceCents ?? null,
        quantity: item.quantity ?? null,
        ...resolveMapping(item.code, choice),
      };
    });
    try {
      const rows = await deps.repository.replace(userId, values, now());
      return NextResponse.json(toPositionsResponse(rows), {
        headers: NO_STORE,
      });
    } catch (error) {
      if (error instanceof PositionNotFoundError) {
        return errorResponse("posicao-inexistente", {
          status: 422,
          campos: [{ indice: error.index, campo: "id" }],
        });
      }
      throw error;
    }
  });
}

/** `PATCH /api/posicoes/:id`: altera valor, preço médio, quantidade ou classe. */
export function handlePatchPosition(
  request: Request,
  id: string,
  deps: PositionsDeps,
): Promise<Response> {
  const now = deps.now ?? (() => new Date());
  return run(deps, async (userId) => {
    assertUuid(id);
    const parsed = positionPatchSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      const quantity = parsed.error.issues.some(
        (issue) => issue.path[0] === "quantity",
      );
      return errorResponse("dados-invalidos", {
        ...(quantity && { campos: [{ indice: 0, campo: "quantity" }] }),
      });
    }
    const { choice, ...values } = parsed.data;
    const current = await deps.repository.find(userId, id);
    if (current === null) return errorResponse("posicao-inexistente");
    const updated = await deps.repository.update(
      userId,
      id,
      { ...values, ...(choice && resolveMapping(current.code, choice)) },
      now(),
    );
    if (updated === null) return errorResponse("posicao-inexistente");
    return NextResponse.json(
      { position: toDto(updated) },
      { headers: NO_STORE },
    );
  });
}

/** `DELETE /api/posicoes/:id`: apaga a posição. */
export function handleDeletePosition(
  id: string,
  deps: PositionsDeps,
): Promise<Response> {
  return run(deps, async (userId) => {
    assertUuid(id);
    if (!(await deps.repository.remove(userId, id))) {
      return errorResponse("posicao-inexistente");
    }
    return new Response(null, { status: 204, headers: NO_STORE });
  });
}
