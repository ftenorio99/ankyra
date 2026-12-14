import {
  ASSET_CLASSES,
  type AggregatorMappingStatus,
  type AssetClass,
} from "@ankyra/core";
import { z } from "zod";

/**
 * Contratos das rotas de Open Finance (`/api/open-finance`). Os esquemas
 * validam o corpo no servidor; as mensagens de erro seguem o envelope de
 * `docs/arquitetura/api.md` (`erro.codigo`, `erro.mensagem`).
 */

export const postTokenSchema = z.object({
  itemId: z.uuid().optional(),
});

export const postConnectionsSchema = z.object({
  itemId: z.uuid(),
});

export const investmentIdParamSchema = z.uuid();

export const patchInvestmentMappingSchema = z
  .object({
    mappingStatus: z.enum(["mapped", "outside_strategy"]),
    assetClass: z.enum(ASSET_CLASSES).nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.mappingStatus === "mapped" && data.assetClass === null) {
      ctx.addIssue({
        code: "custom",
        path: ["assetClass"],
        message: "Escolha uma classe para mapear o investimento.",
      });
    }
    if (data.mappingStatus === "outside_strategy" && data.assetClass !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["assetClass"],
        message: "Fora da estratégia não aceita classe.",
      });
    }
  });

/** Conexão como sai da API, sem dados financeiros. */
export type ConnectionDto = {
  id: string;
  itemId: string;
  connectorName: string | null;
  status: string;
  executionStatus: string | null;
  imported: boolean;
  lastAcquired: boolean;
  lastRejected: number;
  lastSyncedAt: string | null;
  /** Estado da coleta das contas (SPEC-113); nulo = ainda não tentada. */
  accountsStatus: "ok" | "not_authorized" | "failed" | null;
  /** Data da origem do último conjunto válido de contas (ISO). */
  accountsSyncedAt: string | null;
  /** Estado da coleta dos cartões (SPEC-115); nulo = ainda não tentada. */
  creditCardsStatus: "ok" | "not_authorized" | "failed" | null;
  /** Data da origem do último conjunto válido de cartões (ISO). */
  creditCardsSyncedAt: string | null;
  /** Estado da coleta dos empréstimos (SPEC-116); nulo = ainda não tentada. */
  loansStatus: "ok" | "not_authorized" | "failed" | null;
  /** Data da origem do último conjunto válido de empréstimos (ISO). */
  loansSyncedAt: string | null;
  /** Estado da coleta das transações (SPEC-117); nulo = ainda não tentada. */
  transactionsStatus: "ok" | "not_authorized" | "failed" | null;
  /** Data da origem dos últimos totais do fluxo de caixa (ISO). */
  transactionsSyncedAt: string | null;
};

export const pluggyWebhookPayloadSchema = z.object({
  event: z.string().trim().min(1),
  eventId: z.uuid(),
  itemId: z.uuid(),
});

export type OpenFinanceSyncJobResponse = {
  processed: number;
  acquired: number;
  unchanged: number;
  pending: number;
  failed: number;
  skipped: number;
  rateLimited: boolean;
};

export type PluggyWebhookResponse = {
  ok: true;
  action: "synced" | "ignored" | "duplicate";
};

export type ConnectionCreatedResponse = {
  connection: ConnectionDto;
  imported: boolean;
  acquired: boolean;
  investments: number;
  rejected: number;
};

export type ConnectionsResponse = {
  connections: ConnectionDto[];
};

export type InvestmentReviewDto = {
  id: string;
  connectionId: string;
  connectorName: string | null;
  sourceInvestmentId: string;
  code: string | null;
  name: string;
  type: string | null;
  subtype: string | null;
  balanceCents: number | null;
  amountOriginalCents: number | null;
  currencyCode: string | null;
  mappingStatus: AggregatorMappingStatus;
  mappingSource: "automatic" | "manual";
  assetClass: AssetClass | null;
  suggestedAssetClass: AssetClass | null;
  observedAt: string;
};

export type InvestmentsReviewResponse = {
  investments: InvestmentReviewDto[];
  pendingCount: number;
};

export type InvestmentMappingUpdatedResponse = {
  investment: InvestmentReviewDto;
};

export type OpenFinanceErrorCode =
  | "nao-autenticado"
  | "agregador-nao-configurado"
  | "json-invalido"
  | "item-invalido"
  | "item-nao-autorizado"
  | "ambiente-incompativel"
  | "item-inexistente"
  | "aquisicao-falhou";

export type MappingErrorCode =
  | "nao-autenticado"
  | "json-invalido"
  | "investimento-invalido"
  | "investimento-nao-encontrado"
  | "mapeamento-invalido";

export type OpenFinanceError = {
  erro: {
    codigo: OpenFinanceErrorCode | MappingErrorCode | WebhookEventsErrorCode;
    mensagem: string;
  };
};

/** `eventId` da rota de reprocessamento (SPEC-119). */
export const webhookEventIdParamSchema = z.uuid();

/**
 * Motivo de um evento que falhou: os códigos gravados em `last_error` e
 * `processing-timeout`, que só existe na leitura (evento preso, SPEC-119).
 */
export type WebhookEventErrorCode =
  | "rate-limited"
  | "provider-error"
  | "item-not-found"
  | "item-rejected"
  | "sync-failed"
  | "processing-timeout";

/** Evento do webhook como sai da API: sem `itemId`, `claimToken` nem payload. */
export type WebhookEventDto = {
  eventId: string;
  event: string;
  connectorName: string | null;
  receivedAt: string;
  /** Estado efetivo: `processing` há 15 min ou mais conta como `failed`. */
  status: "processing" | "processed" | "failed";
  attempts: number;
  /** Motivo da falha; `null` fora de `failed`. */
  lastError: WebhookEventErrorCode | null;
};

export type WebhookEventsResponse = {
  events: WebhookEventDto[];
};

export type WebhookEventReprocessedResponse = {
  event: WebhookEventDto;
};

export type WebhookEventsErrorCode =
  | "nao-autenticado"
  | "evento-invalido"
  | "agregador-nao-configurado"
  | "evento-nao-encontrado"
  | "evento-nao-reprocessavel";
