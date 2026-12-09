import { NextResponse } from "next/server";
import type { Database } from "../../db/client";
import {
  investmentIdParamSchema,
  patchInvestmentMappingSchema,
  type InvestmentMappingUpdatedResponse,
  type InvestmentReviewDto,
  type InvestmentsReviewResponse,
  type MappingErrorCode,
} from "../contracts/open-finance";
import {
  listInvestmentsForReview,
  updateInvestmentMapping,
  type InvestmentReviewRow,
} from "./repository";

/** Dependências mínimas dos handlers de revisão de mapeamento. */
export type MappingHandlerDeps = {
  getUserId: () => Promise<string | null>;
  db: Database;
};

const NO_STORE = { "Cache-Control": "no-store" };

const ERRORS: Record<MappingErrorCode, [number, string]> = {
  "nao-autenticado": [401, "Entre para continuar."],
  "json-invalido": [400, "O corpo da requisição não é um JSON válido."],
  "investimento-invalido": [400, "O identificador do investimento é inválido."],
  "investimento-nao-encontrado": [404, "Investimento não encontrado."],
  "mapeamento-invalido": [400, "Os dados do mapeamento são inválidos."],
};

function errorResponse(code: keyof typeof ERRORS): Response {
  const [status, mensagem] = ERRORS[code];
  return NextResponse.json(
    { erro: { codigo: code, mensagem } },
    { status, headers: NO_STORE },
  );
}

export function toInvestmentReviewDto(
  row: InvestmentReviewRow,
): InvestmentReviewDto {
  return {
    id: row.id,
    connectionId: row.connectionId,
    connectorName: row.connectorName,
    sourceInvestmentId: row.sourceInvestmentId,
    code: row.code,
    name: row.name,
    type: row.type,
    subtype: row.subtype,
    balanceCents: row.balanceCents,
    amountOriginalCents: row.amountOriginalCents,
    currencyCode: row.currencyCode,
    mappingStatus: row.mappingStatus,
    mappingSource: row.mappingSource,
    assetClass: row.assetClass,
    suggestedAssetClass: row.suggestedAssetClass,
    observedAt: row.observedAt.toISOString(),
  };
}

export function countPendingReview(
  rows: readonly { mappingStatus: string }[],
): number {
  return rows.filter(
    (row) =>
      row.mappingStatus === "suggested" || row.mappingStatus === "pending",
  ).length;
}

/** `GET /api/open-finance/investimentos`: lista investimentos para revisão. */
export async function handleGetInvestments(
  deps: MappingHandlerDeps,
): Promise<Response> {
  const userId = await deps.getUserId();
  if (userId === null) return errorResponse("nao-autenticado");

  const rows = await listInvestmentsForReview(deps.db, userId);
  const investments = rows.map(toInvestmentReviewDto);
  const body: InvestmentsReviewResponse = {
    investments,
    pendingCount: countPendingReview(investments),
  };
  return NextResponse.json(body, { headers: NO_STORE });
}

/** `PATCH /api/open-finance/investimentos/[id]`: confirma ou altera o mapeamento. */
export async function handlePatchInvestmentMapping(
  request: Request,
  investmentId: string,
  deps: MappingHandlerDeps,
): Promise<Response> {
  const userId = await deps.getUserId();
  if (userId === null) return errorResponse("nao-autenticado");

  const idParsed = investmentIdParamSchema.safeParse(investmentId);
  if (!idParsed.success) return errorResponse("investimento-invalido");

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return errorResponse("json-invalido");
  }

  const parsed = patchInvestmentMappingSchema.safeParse(rawBody);
  if (!parsed.success) return errorResponse("mapeamento-invalido");

  const updated = await updateInvestmentMapping(deps.db, {
    userId,
    investmentId: idParsed.data,
    mappingStatus: parsed.data.mappingStatus,
    assetClass: parsed.data.assetClass,
  });
  if (updated === null) return errorResponse("investimento-nao-encontrado");

  const body: InvestmentMappingUpdatedResponse = {
    investment: toInvestmentReviewDto(updated),
  };
  return NextResponse.json(body, { headers: NO_STORE });
}
