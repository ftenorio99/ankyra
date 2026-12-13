import {
  taxTreatment,
  type AggregatorClassification,
  type AggregatorMappingStatus,
  type AssetClass,
} from "@ankyra/core";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../../db/client";
import {
  connections,
  investments,
  openFinanceWebhookEvents,
  positions,
} from "../../db/schema";
import { MAX_QUANTITY, type FieldProvenance } from "../contracts/positions";

/** Conexão gravada, como o repositório a devolve. */
export type ConnectionRow = {
  id: string;
  itemId: string;
  environment: string;
  connectorId: string | null;
  connectorName: string | null;
  status: string;
  executionStatus: string | null;
  imported: boolean;
  lastAcquired: boolean;
  lastRejected: number;
  lastSyncedAt: Date | null;
  consentExpiresAt: Date | null;
  /** Estado da coleta das contas (SPEC-113); nulo = ainda não tentada. */
  accountsStatus: "ok" | "not_authorized" | "failed" | null;
  /** Data da origem do último conjunto válido de contas. */
  accountsSyncedAt: Date | null;
  /** Estado da coleta dos cartões (SPEC-115); nulo = ainda não tentada. */
  creditCardsStatus: "ok" | "not_authorized" | "failed" | null;
  /** Data da origem do último conjunto válido de cartões. */
  creditCardsSyncedAt: Date | null;
  /** Estado da coleta dos empréstimos (SPEC-116); nulo = ainda não tentada. */
  loansStatus: "ok" | "not_authorized" | "failed" | null;
  /** Data da origem do último conjunto válido de empréstimos. */
  loansSyncedAt: Date | null;
  /** Estado da coleta das transações (SPEC-117); nulo = ainda não tentada. */
  transactionsStatus: "ok" | "not_authorized" | "failed" | null;
  /** Data da origem dos últimos totais válidos do fluxo de caixa. */
  transactionsSyncedAt: Date | null;
};

/** Campos da conexão a gravar (o `itemId` é a chave do upsert). */
export type ConnectionValues = {
  environment: string;
  connectorId: string | null;
  connectorName: string | null;
  status: string;
  executionStatus: string | null;
  imported: boolean;
  lastAcquired: boolean;
  lastRejected: number;
  lastSyncedAt?: Date | null;
  consentExpiresAt: Date | null;
};

/**
 * Conflito de identidade no upsert: uma conexão com o mesmo `itemId` já foi
 * persistida com outro `userId` (propriedade) ou outro `environment` (origem).
 */
export class ConnectionConflictError extends Error {
  constructor() {
    super("conexão já pertence a outro usuário ou ambiente");
    this.name = "ConnectionConflictError";
  }
}

/** Investimento a gravar, já normalizado (centavos inteiros). */
export type InvestmentValues = {
  sourceInvestmentId: string;
  code: string | null;
  isin: string | null;
  name: string;
  type: string | null;
  subtype: string | null;
  quantity: number | null;
  balanceCents: number | null;
  amountOriginalCents: number | null;
  currencyCode: string | null;
  observedAt: Date;
  classification: AggregatorClassification;
};

const connectionColumns = {
  id: connections.id,
  itemId: connections.itemId,
  environment: connections.environment,
  connectorId: connections.connectorId,
  connectorName: connections.connectorName,
  status: connections.status,
  executionStatus: connections.executionStatus,
  imported: connections.imported,
  lastAcquired: connections.lastAcquired,
  lastRejected: connections.lastRejected,
  lastSyncedAt: connections.lastSyncedAt,
  consentExpiresAt: connections.consentExpiresAt,
  accountsStatus: connections.accountsStatus,
  accountsSyncedAt: connections.accountsSyncedAt,
  creditCardsStatus: connections.creditCardsStatus,
  creditCardsSyncedAt: connections.creditCardsSyncedAt,
  loansStatus: connections.loansStatus,
  loansSyncedAt: connections.loansSyncedAt,
  transactionsStatus: connections.transactionsStatus,
  transactionsSyncedAt: connections.transactionsSyncedAt,
};

const toConnection = (row: {
  [K in keyof typeof connectionColumns]: unknown;
}): ConnectionRow => row as unknown as ConnectionRow;

/** Quantidade como a coluna `numeric` a recebe; ausente continua ausente. */
function quantityColumn(quantity: number | null): string | null {
  return quantity === null ? null : String(quantity);
}

/** Insere ou atualiza a conexão por `itemId` e devolve a linha gravada. */
function upsertConnection(
  db: Database,
  userId: string,
  itemId: string,
  values: ConnectionValues,
): Promise<ConnectionRow> {
  const syncedAt =
    values.lastAcquired && values.lastSyncedAt ? values.lastSyncedAt : null;
  const row = {
    userId,
    itemId,
    environment: values.environment,
    connectorId: values.connectorId,
    connectorName: values.connectorName,
    status: values.status,
    executionStatus: values.executionStatus,
    imported: values.imported,
    lastAcquired: values.lastAcquired,
    lastRejected: values.lastRejected,
    lastSyncedAt: syncedAt,
    consentExpiresAt: values.consentExpiresAt,
    updatedAt: new Date(),
  };
  return db
    .insert(connections)
    .values(row)
    .onConflictDoUpdate({
      target: connections.itemId,
      // `userId`, `itemId` e `environment` são imutáveis: num conflito, apenas
      // o estado e o resultado da tentativa são atualizados.
      set: {
        connectorId: values.connectorId,
        connectorName: values.connectorName,
        status: values.status,
        executionStatus: values.executionStatus,
        lastAcquired: values.lastAcquired,
        lastRejected: values.lastRejected,
        lastSyncedAt: sql`CASE WHEN excluded.last_acquired AND excluded.last_synced_at IS NOT NULL THEN excluded.last_synced_at ELSE ${connections.lastSyncedAt} END`,
        consentExpiresAt: values.consentExpiresAt,
        updatedAt: new Date(),
        // `imported` representa a existência do último conjunto válido: uma
        // tentativa parcial concorrente não pode apagá-lo.
        imported: sql`${connections.imported} OR excluded.imported`,
      },
      // Propriedade (userId) e ambiente incompatíveis não são sobrescritos,
      // nem sob concorrência: o conflito é rejeitado em vez de sobrescrever.
      setWhere: sql`${connections.userId} = excluded.user_id AND ${connections.environment} = excluded.environment`,
    })
    .returning(connectionColumns)
    .then((rows) => {
      const saved = rows[0];
      if (!saved) throw new ConnectionConflictError();
      return toConnection(saved);
    });
}

/** Conta os investimentos persistidos de uma conexão. */
async function countInvestments(
  db: Database,
  connectionId: string,
): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(investments)
    .where(eq(investments.connectionId, connectionId));
  return row?.total ?? 0;
}

type ExistingInvestmentRow = {
  id: string;
  sourceInvestmentId: string;
  mappingStatus: string;
  mappingSource: string;
  assetClass: string | null;
  suggestedAssetClass: string | null;
  positionId: string | null;
};

type EffectiveMapping = {
  mappingStatus: AggregatorMappingStatus;
  mappingSource: "automatic" | "manual";
  assetClass: AssetClass | null;
  suggestedAssetClass: AssetClass | null;
};

function normalizePositionCode(code: string | null, name: string): string {
  const raw = (code ?? "").trim() || name.trim() || "ATIVO";
  return raw.replace(/\s+/g, " ").slice(0, 60);
}

function resolveEffectiveMapping(
  existing: ExistingInvestmentRow | undefined,
  incoming: InvestmentValues,
): EffectiveMapping {
  if (existing?.mappingSource === "manual") {
    return {
      mappingStatus: existing.mappingStatus as AggregatorMappingStatus,
      mappingSource: "manual",
      assetClass: existing.assetClass as AssetClass | null,
      suggestedAssetClass: existing.suggestedAssetClass as AssetClass | null,
    };
  }
  return {
    mappingStatus: incoming.classification.status,
    mappingSource: "automatic",
    assetClass: incoming.classification.assetClass,
    suggestedAssetClass: incoming.classification.suggestedAssetClass,
  };
}

async function syncLinkedPosition(
  tx: Database,
  userId: string,
  existingPositionId: string | null,
  item: InvestmentValues,
  effective: EffectiveMapping,
  positionsToDelete: string[],
): Promise<string | null> {
  const shouldExpose =
    item.balanceCents !== null &&
    (effective.mappingStatus === "mapped" ||
      effective.mappingStatus === "outside_strategy");
  if (!shouldExpose) {
    if (existingPositionId) positionsToDelete.push(existingPositionId);
    return null;
  }

  const code = normalizePositionCode(item.code, item.name);
  const isEtf = taxTreatment(code) === "etf";
  const validInstitutionQuantity =
    isEtf &&
    item.quantity !== null &&
    Number.isSafeInteger(item.quantity) &&
    item.quantity >= 1 &&
    item.quantity <= MAX_QUANTITY
      ? item.quantity
      : null;

  let existingPos:
    | {
        id: string;
        quantity: string | null;
        quantitySource: string | null;
        averagePriceCents: number | null;
        averagePriceSource: string | null;
      }
    | undefined;
  if (existingPositionId) {
    [existingPos] = await tx
      .select({
        id: positions.id,
        quantity: positions.quantity,
        quantitySource: positions.quantitySource,
        averagePriceCents: positions.averagePriceCents,
        averagePriceSource: positions.averagePriceSource,
      })
      .from(positions)
      .where(
        and(eq(positions.id, existingPositionId), eq(positions.userId, userId)),
      )
      .for("update");
  }

  const finalQuantity =
    existingPos?.quantitySource === "manual" && existingPos.quantity !== null
      ? Number(existingPos.quantity)
      : validInstitutionQuantity;
  const finalQuantitySource: FieldProvenance | null =
    existingPos?.quantitySource === "manual" && existingPos.quantity !== null
      ? "manual"
      : validInstitutionQuantity !== null
        ? "institution"
        : null;

  const finalAveragePriceCents =
    existingPos?.averagePriceSource === "manual" &&
    existingPos.averagePriceCents !== null
      ? existingPos.averagePriceCents
      : null;
  const finalAveragePriceSource: FieldProvenance | null =
    existingPos?.averagePriceSource === "manual" &&
    existingPos.averagePriceCents !== null
      ? "manual"
      : null;

  const posValues = {
    code,
    description: item.name,
    assetClass:
      effective.mappingStatus === "mapped" ? effective.assetClass : null,
    mapping:
      effective.mappingStatus === "outside_strategy"
        ? "manual"
        : effective.mappingSource,
    valueCents: item.balanceCents!,
    quantity: quantityColumn(finalQuantity),
    quantitySource: finalQuantitySource,
    averagePriceCents: finalAveragePriceCents,
    averagePriceSource: finalAveragePriceSource,
    updatedAt: item.observedAt,
  };

  if (existingPos) {
    await tx
      .update(positions)
      .set(posValues)
      .where(
        and(eq(positions.id, existingPos.id), eq(positions.userId, userId)),
      );
    return existingPos.id;
  }

  const [inserted] = await tx
    .insert(positions)
    .values({
      userId,
      origin: "open_finance",
      ...posValues,
    })
    .returning({ id: positions.id });
  if (!inserted) {
    throw new Error("falha ao criar posição vinculada");
  }
  return inserted.id;
}

async function replaceConnectionInvestments(
  tx: Database,
  userId: string,
  connectionId: string,
  items: InvestmentValues[],
): Promise<number> {
  const existingRows = await tx
    .select({
      id: investments.id,
      sourceInvestmentId: investments.sourceInvestmentId,
      mappingStatus: investments.mappingStatus,
      mappingSource: investments.mappingSource,
      assetClass: investments.assetClass,
      suggestedAssetClass: investments.suggestedAssetClass,
      positionId: investments.positionId,
    })
    .from(investments)
    .where(eq(investments.connectionId, connectionId))
    .orderBy(asc(investments.id))
    .for("update");

  const existingBySource = new Map(
    existingRows.map((row) => [row.sourceInvestmentId, row]),
  );
  const incomingSources = new Set(items.map((item) => item.sourceInvestmentId));
  const positionsToDelete: string[] = [];
  const removedInvestmentIds: string[] = [];

  for (const row of existingRows) {
    if (!incomingSources.has(row.sourceInvestmentId)) {
      removedInvestmentIds.push(row.id);
      if (row.positionId) positionsToDelete.push(row.positionId);
    }
  }

  if (removedInvestmentIds.length > 0) {
    await tx
      .delete(investments)
      .where(inArray(investments.id, removedInvestmentIds));
  }

  const now = new Date();
  for (const item of items) {
    const existing = existingBySource.get(item.sourceInvestmentId);
    const effective = resolveEffectiveMapping(existing, item);
    const positionId = await syncLinkedPosition(
      tx,
      userId,
      existing?.positionId ?? null,
      item,
      effective,
      positionsToDelete,
    );
    const rowValues = {
      code: item.code,
      isin: item.isin,
      name: item.name,
      type: item.type,
      subtype: item.subtype,
      quantity: quantityColumn(item.quantity),
      balanceCents: item.balanceCents,
      amountOriginalCents: item.amountOriginalCents,
      currencyCode: item.currencyCode,
      mappingStatus: effective.mappingStatus,
      mappingSource: effective.mappingSource,
      assetClass: effective.assetClass,
      suggestedAssetClass: effective.suggestedAssetClass,
      positionId,
      observedAt: item.observedAt,
      updatedAt: now,
    };

    if (existing) {
      await tx
        .update(investments)
        .set(rowValues)
        .where(eq(investments.id, existing.id));
    } else {
      await tx.insert(investments).values({
        connectionId,
        userId,
        sourceInvestmentId: item.sourceInvestmentId,
        ...rowValues,
      });
    }
  }

  if (positionsToDelete.length > 0) {
    await tx
      .delete(positions)
      .where(
        and(
          eq(positions.userId, userId),
          inArray(positions.id, positionsToDelete),
        ),
      );
  }

  return items.length;
}

/**
 * Persiste uma aquisição numa transação serializada por `itemId` (`pg_advisory_xact_lock`
 * + `FOR UPDATE`), garantindo monotonicidade temporal mesmo na primeira aquisição
 * concorrente: snapshots antigos ou sem timestamp após gravação válida são
 * descartados (`stale`), e timestamps idênticos já importados retornam `unchanged`.
 */
export async function saveAcquisition(
  db: Database,
  input: {
    userId: string;
    itemId: string;
    connection: ConnectionValues;
    replaceInvestments: boolean;
    investments: InvestmentValues[];
    itemUpdatedAt?: Date | null;
  },
): Promise<{
  connection: ConnectionRow;
  investments: number;
  unchanged: boolean;
  stale: boolean;
}> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`open_finance:${input.itemId}`}, 0))`,
    );
    const [existing] = await tx
      .select({ userId: connections.userId, ...connectionColumns })
      .from(connections)
      .where(eq(connections.itemId, input.itemId))
      .for("update");

    if (
      existing &&
      (existing.userId !== input.userId ||
        existing.environment !== input.connection.environment)
    ) {
      throw new ConnectionConflictError();
    }

    if (input.replaceInvestments) {
      const incomingSyncedAt = input.connection.lastSyncedAt ?? null;
      if (incomingSyncedAt === null) {
        if (existing && (existing.imported || existing.lastSyncedAt !== null)) {
          return {
            connection: toConnection(existing),
            investments: await countInvestments(tx, existing.id),
            unchanged: false,
            stale: true,
          };
        }
        const connection = await upsertConnection(
          tx,
          input.userId,
          input.itemId,
          input.connection,
        );
        const total = await replaceConnectionInvestments(
          tx,
          input.userId,
          connection.id,
          input.investments,
        );
        return {
          connection,
          investments: total,
          unchanged: false,
          stale: false,
        };
      }

      if (
        existing?.lastSyncedAt &&
        incomingSyncedAt.getTime() < existing.lastSyncedAt.getTime()
      ) {
        return {
          connection: toConnection(existing),
          investments: await countInvestments(tx, existing.id),
          unchanged: false,
          stale: true,
        };
      }

      if (
        existing?.lastSyncedAt &&
        incomingSyncedAt.getTime() === existing.lastSyncedAt.getTime() &&
        existing.imported
      ) {
        const connection = await upsertConnection(
          tx,
          input.userId,
          input.itemId,
          {
            ...input.connection,
            lastSyncedAt: existing.lastSyncedAt,
          },
        );
        return {
          connection,
          investments: await countInvestments(tx, connection.id),
          unchanged: true,
          stale: false,
        };
      }

      const connection = await upsertConnection(
        tx,
        input.userId,
        input.itemId,
        input.connection,
      );
      const total = await replaceConnectionInvestments(
        tx,
        input.userId,
        connection.id,
        input.investments,
      );
      return {
        connection,
        investments: total,
        unchanged: false,
        stale: false,
      };
    }

    if (
      existing?.lastSyncedAt &&
      input.itemUpdatedAt &&
      input.itemUpdatedAt.getTime() < existing.lastSyncedAt.getTime()
    ) {
      return {
        connection: toConnection(existing),
        investments: await countInvestments(tx, existing.id),
        unchanged: false,
        stale: true,
      };
    }

    const connection = await upsertConnection(
      tx,
      input.userId,
      input.itemId,
      input.connection,
    );
    return {
      connection,
      investments: await countInvestments(tx, connection.id),
      unchanged: false,
      stale: false,
    };
  });
}

/** Lista as conexões do usuário, mais recentes primeiro. */
export async function listConnections(
  db: Database,
  userId: string,
): Promise<ConnectionRow[]> {
  const rows = await db
    .select(connectionColumns)
    .from(connections)
    .where(eq(connections.userId, userId));
  return rows.map(toConnection);
}

/** Uma conexão por id, como o repositório a devolve; `null` se não existe. */
export async function findConnectionById(
  db: Database,
  id: string,
): Promise<ConnectionRow | null> {
  const [row] = await db
    .select(connectionColumns)
    .from(connections)
    .where(eq(connections.id, id));
  return row ? toConnection(row) : null;
}

/** Lista conexões do ambiente configurado para sincronização periódica. */
export async function listConnectionsByEnvironment(
  db: Database,
  environment: string,
): Promise<
  Array<{ id: string; userId: string; itemId: string; environment: string }>
> {
  return db
    .select({
      id: connections.id,
      userId: connections.userId,
      itemId: connections.itemId,
      environment: connections.environment,
    })
    .from(connections)
    .where(eq(connections.environment, environment))
    .orderBy(asc(connections.id));
}

/** Busca uma conexão por `itemId` e ambiente para despacho de webhook. */
export async function findConnectionByItemAndEnvironment(
  db: Database,
  itemId: string,
  environment: string,
): Promise<{
  id: string;
  userId: string;
  itemId: string;
  environment: string;
} | null> {
  const [row] = await db
    .select({
      id: connections.id,
      userId: connections.userId,
      itemId: connections.itemId,
      environment: connections.environment,
    })
    .from(connections)
    .where(
      and(
        eq(connections.itemId, itemId),
        eq(connections.environment, environment),
      ),
    );
  return row ?? null;
}

/**
 * Registra o resultado malsucedido de uma tentativa de aquisição sem tocar nos
 * investimentos existentes (o último conjunto válido permanece). É uma operação
 * de melhor esforço, usada quando a gravação transacional falha mas o banco
 * continua operacional; com o banco indisponível, o chamador engole o erro.
 */
export async function recordFailedAcquisition(
  db: Database,
  input: {
    userId: string;
    itemId: string;
    connection: ConnectionValues;
  },
): Promise<ConnectionRow> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`open_finance:${input.itemId}`}, 0))`,
    );
    return upsertConnection(tx, input.userId, input.itemId, input.connection);
  });
}

const DEFAULT_WEBHOOK_LEASE_SECONDS = 300;

/** Códigos curtos gravados em `last_error` (lista fechada, SPEC-119). */
export type WebhookErrorCode =
  | "rate-limited"
  | "provider-error"
  | "item-not-found"
  | "item-rejected"
  | "sync-failed";

/** Evento do webhook como o repositório o devolve (SPEC-119). */
export type WebhookEventRow = {
  eventId: string;
  event: string;
  status: "processing" | "processed" | "failed";
  attempts: number;
  lastError: WebhookErrorCode | null;
  claimedAt: Date;
  receivedAt: Date;
  /** `itemId` como gravado na conexão do usuário (nunca vai para a API). */
  itemId: string;
  connectorName: string | null;
};

const webhookEventColumns = {
  eventId: openFinanceWebhookEvents.eventId,
  event: openFinanceWebhookEvents.event,
  status: openFinanceWebhookEvents.status,
  attempts: openFinanceWebhookEvents.attempts,
  lastError: openFinanceWebhookEvents.lastError,
  claimedAt: openFinanceWebhookEvents.claimedAt,
  receivedAt: openFinanceWebhookEvents.receivedAt,
  itemId: connections.itemId,
  connectorName: connections.connectorName,
};

const toWebhookEvent = (row: {
  [K in keyof typeof webhookEventColumns]: unknown;
}): WebhookEventRow => row as unknown as WebhookEventRow;

// O `item_id` do evento é `uuid`; o da conexão, `text`. A comparação é feita
// no texto canônico (minúsculo) do uuid.
const eventBelongsToConnection = sql`lower(${connections.itemId}) = ${openFinanceWebhookEvents.itemId}::text`;

/**
 * Tenta reivindicar atomicamente o processamento de `eventId` com `claimToken`.
 * Um evento novo entra com `attempts = 1`. Um evento existente é reivindicado
 * quando está `failed` ou em `processing` com o *claim* vencido
 * (`>= leaseSeconds`); nesse caso soma uma tentativa e limpa o último erro.
 * Retorna `false` quando outro executor detém o *claim* ou o evento já foi
 * `'processed'`.
 */
export async function claimWebhookEvent(
  db: Database,
  input: {
    eventId: string;
    event: string;
    itemId: string;
    claimToken: string;
    now: Date;
    leaseSeconds?: number;
  },
): Promise<boolean> {
  const leaseSeconds = input.leaseSeconds ?? DEFAULT_WEBHOOK_LEASE_SECONDS;
  const expiredBefore = new Date(input.now.getTime() - leaseSeconds * 1000);
  const rows = await db
    .insert(openFinanceWebhookEvents)
    .values({
      eventId: input.eventId,
      event: input.event,
      itemId: input.itemId,
      status: "processing",
      claimToken: input.claimToken,
      claimedAt: input.now,
      receivedAt: input.now,
      attempts: 1,
    })
    .onConflictDoUpdate({
      target: openFinanceWebhookEvents.eventId,
      set: {
        status: "processing",
        claimToken: input.claimToken,
        claimedAt: input.now,
        attempts: sql`${openFinanceWebhookEvents.attempts} + 1`,
        lastError: null,
      },
      setWhere: sql`${openFinanceWebhookEvents.status} = 'failed' OR (${openFinanceWebhookEvents.status} = 'processing' AND ${openFinanceWebhookEvents.claimedAt} <= ${expiredBefore})`,
    })
    .returning({ eventId: openFinanceWebhookEvents.eventId });
  return rows.length > 0;
}

/**
 * Reivindica um evento para o reprocessamento manual (SPEC-119): só quando ele
 * está `failed` ou preso em `processing` há `stuckAfterSeconds` ou mais. O
 * `UPDATE` é atômico; sem linha devolvida, o evento não é reprocessável.
 */
export async function claimWebhookEventForReprocess(
  db: Database,
  input: {
    eventId: string;
    claimToken: string;
    now: Date;
    stuckAfterSeconds: number;
  },
): Promise<boolean> {
  const stuckBefore = new Date(
    input.now.getTime() - input.stuckAfterSeconds * 1000,
  );
  const rows = await db
    .update(openFinanceWebhookEvents)
    .set({
      status: "processing",
      claimToken: input.claimToken,
      claimedAt: input.now,
      attempts: sql`${openFinanceWebhookEvents.attempts} + 1`,
      lastError: null,
    })
    .where(
      and(
        eq(openFinanceWebhookEvents.eventId, input.eventId),
        sql`(${openFinanceWebhookEvents.status} = 'failed' OR (${openFinanceWebhookEvents.status} = 'processing' AND ${openFinanceWebhookEvents.claimedAt} <= ${stuckBefore}))`,
      ),
    )
    .returning({ eventId: openFinanceWebhookEvents.eventId });
  return rows.length > 0;
}

/**
 * Conclui um evento de webhook somente se o chamador ainda detiver o `claimToken`
 * em `status = 'processing'` (*fencing*).
 */
export async function completeWebhookEvent(
  db: Database,
  input: { eventId: string; claimToken: string; now: Date },
): Promise<boolean> {
  const rows = await db
    .update(openFinanceWebhookEvents)
    .set({ status: "processed", processedAt: input.now })
    .where(
      and(
        eq(openFinanceWebhookEvents.eventId, input.eventId),
        eq(openFinanceWebhookEvents.status, "processing"),
        eq(openFinanceWebhookEvents.claimToken, input.claimToken),
      ),
    )
    .returning({ eventId: openFinanceWebhookEvents.eventId });
  return rows.length > 0;
}

/**
 * Marca um evento como `failed` com o código curto da falha, somente se o
 * chamador ainda detiver o `claimToken` em `status = 'processing'` (*fencing*).
 * A linha não é apagada: o motivo e as tentativas ficam visíveis.
 */
export async function failWebhookEvent(
  db: Database,
  input: { eventId: string; claimToken: string; errorCode: WebhookErrorCode },
): Promise<boolean> {
  const rows = await db
    .update(openFinanceWebhookEvents)
    .set({ status: "failed", lastError: input.errorCode })
    .where(
      and(
        eq(openFinanceWebhookEvents.eventId, input.eventId),
        eq(openFinanceWebhookEvents.status, "processing"),
        eq(openFinanceWebhookEvents.claimToken, input.claimToken),
      ),
    )
    .returning({ eventId: openFinanceWebhookEvents.eventId });
  return rows.length > 0;
}

/**
 * Um evento do usuário: existe e o seu `item_id` pertence a uma conexão do
 * usuário no ambiente informado. Senão, `null` (inexistente, de outro usuário
 * ou de outro ambiente recebem a mesma resposta).
 */
export async function findWebhookEventForUser(
  db: Database,
  input: { eventId: string; userId: string; environment: string },
): Promise<WebhookEventRow | null> {
  const [row] = await db
    .select(webhookEventColumns)
    .from(openFinanceWebhookEvents)
    .innerJoin(connections, eventBelongsToConnection)
    .where(
      and(
        eq(openFinanceWebhookEvents.eventId, input.eventId),
        eq(connections.userId, input.userId),
        eq(connections.environment, input.environment),
      ),
    )
    .limit(1);
  return row ? toWebhookEvent(row) : null;
}

/**
 * Os eventos mais recentes do usuário no ambiente informado (`received_at`
 * decrescente, desempate por `event_id`).
 */
export async function listWebhookEventsForUser(
  db: Database,
  input: { userId: string; environment: string; limit?: number },
): Promise<WebhookEventRow[]> {
  const rows = await db
    .select(webhookEventColumns)
    .from(openFinanceWebhookEvents)
    .innerJoin(connections, eventBelongsToConnection)
    .where(
      and(
        eq(connections.userId, input.userId),
        eq(connections.environment, input.environment),
      ),
    )
    .orderBy(
      desc(openFinanceWebhookEvents.receivedAt),
      desc(openFinanceWebhookEvents.eventId),
    )
    .limit(input.limit ?? 50);
  return rows.map(toWebhookEvent);
}

/** Investimento sincronizado com dados da conexão para revisão de mapeamento. */
export type InvestmentReviewRow = {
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
  observedAt: Date;
};

const reviewColumns = {
  id: investments.id,
  connectionId: investments.connectionId,
  connectorName: connections.connectorName,
  sourceInvestmentId: investments.sourceInvestmentId,
  code: investments.code,
  name: investments.name,
  type: investments.type,
  subtype: investments.subtype,
  balanceCents: investments.balanceCents,
  amountOriginalCents: investments.amountOriginalCents,
  currencyCode: investments.currencyCode,
  mappingStatus: investments.mappingStatus,
  mappingSource: investments.mappingSource,
  assetClass: investments.assetClass,
  suggestedAssetClass: investments.suggestedAssetClass,
  observedAt: investments.observedAt,
};

const toReviewRow = (row: {
  [K in keyof typeof reviewColumns]: unknown;
}): InvestmentReviewRow => row as unknown as InvestmentReviewRow;

const statusPrioritySql = sql`CASE WHEN ${investments.mappingStatus} IN ('suggested', 'pending') THEN 0 ELSE 1 END`;

/** Lista investimentos do usuário ordenados com `suggested` e `pending` primeiro. */
export async function listInvestmentsForReview(
  db: Database,
  userId: string,
): Promise<InvestmentReviewRow[]> {
  const rows = await db
    .select(reviewColumns)
    .from(investments)
    .leftJoin(connections, eq(investments.connectionId, connections.id))
    .where(eq(investments.userId, userId))
    .orderBy(statusPrioritySql, asc(investments.name), asc(investments.id));
  return rows.map(toReviewRow);
}

/** Conta total de investimentos sincronizados e quantos aguardam revisão. */
export async function countInvestmentReviewSummary(
  db: Database,
  userId: string,
): Promise<{ totalCount: number; pendingCount: number }> {
  const [row] = await db
    .select({
      totalCount: count(),
      pendingCount: sql<number>`count(*) filter (where ${investments.mappingStatus} in ('suggested', 'pending'))::int`,
    })
    .from(investments)
    .where(eq(investments.userId, userId));
  return {
    totalCount: row?.totalCount ?? 0,
    pendingCount: row?.pendingCount ?? 0,
  };
}

/**
 * Atualiza o mapeamento manual de um investimento e sincroniza a linha
 * vinculada em `positions` na mesma transação (SPEC-84). Devolve `null` quando
 * o investimento não existe ou pertence a outro usuário.
 */
export async function updateInvestmentMapping(
  db: Database,
  input: {
    userId: string;
    investmentId: string;
    mappingStatus: "mapped" | "outside_strategy";
    assetClass: AssetClass | null;
  },
): Promise<InvestmentReviewRow | null> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: investments.id,
        connectionId: investments.connectionId,
        sourceInvestmentId: investments.sourceInvestmentId,
        code: investments.code,
        isin: investments.isin,
        name: investments.name,
        type: investments.type,
        subtype: investments.subtype,
        quantity: investments.quantity,
        balanceCents: investments.balanceCents,
        amountOriginalCents: investments.amountOriginalCents,
        currencyCode: investments.currencyCode,
        observedAt: investments.observedAt,
        positionId: investments.positionId,
      })
      .from(investments)
      .where(
        and(
          eq(investments.id, input.investmentId),
          eq(investments.userId, input.userId),
        ),
      )
      .for("update");
    if (!existing) return null;

    const effective: EffectiveMapping = {
      mappingStatus: input.mappingStatus,
      mappingSource: "manual",
      assetClass: input.mappingStatus === "mapped" ? input.assetClass : null,
      suggestedAssetClass: null,
    };

    const positionsToDelete: string[] = [];
    const itemForSync: InvestmentValues = {
      sourceInvestmentId: existing.sourceInvestmentId,
      code: existing.code,
      isin: existing.isin,
      name: existing.name,
      type: existing.type,
      subtype: existing.subtype,
      quantity: existing.quantity === null ? null : Number(existing.quantity),
      balanceCents: existing.balanceCents,
      amountOriginalCents: existing.amountOriginalCents,
      currencyCode: existing.currencyCode,
      observedAt: existing.observedAt,
      classification: {
        status: "pending",
        assetClass: null,
        suggestedAssetClass: null,
      },
    };
    const positionId = await syncLinkedPosition(
      tx,
      input.userId,
      existing.positionId,
      itemForSync,
      effective,
      positionsToDelete,
    );

    await tx
      .update(investments)
      .set({
        mappingStatus: effective.mappingStatus,
        mappingSource: effective.mappingSource,
        assetClass: effective.assetClass,
        suggestedAssetClass: null,
        positionId,
        updatedAt: new Date(),
      })
      .where(eq(investments.id, existing.id));

    if (positionsToDelete.length > 0) {
      await tx
        .delete(positions)
        .where(
          and(
            eq(positions.userId, input.userId),
            inArray(positions.id, positionsToDelete),
          ),
        );
    }

    const [updated] = await tx
      .select(reviewColumns)
      .from(investments)
      .leftJoin(connections, eq(investments.connectionId, connections.id))
      .where(eq(investments.id, existing.id));
    return updated ? toReviewRow(updated) : null;
  });
}
