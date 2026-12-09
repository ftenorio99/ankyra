import type {
  AggregatorClassification,
  AggregatorMappingStatus,
  AssetClass,
} from "@ankyra/core";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../../db/client";
import { connections, investments, positions } from "../../db/schema";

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
  consentExpiresAt: Date | null;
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
  consentExpiresAt: connections.consentExpiresAt,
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

  const posValues = {
    code: normalizePositionCode(item.code, item.name),
    description: item.name,
    assetClass:
      effective.mappingStatus === "mapped" ? effective.assetClass : null,
    mapping:
      effective.mappingStatus === "outside_strategy"
        ? "manual"
        : effective.mappingSource,
    valueCents: item.balanceCents!,
    updatedAt: item.observedAt,
  };

  if (existingPositionId) {
    const updated = await tx
      .update(positions)
      .set(posValues)
      .where(
        and(eq(positions.id, existingPositionId), eq(positions.userId, userId)),
      )
      .returning({ id: positions.id });
    if (updated[0]) return updated[0].id;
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
    .where(eq(investments.connectionId, connectionId));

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
 * Persiste uma aquisição numa transação: a conexão (upsert por `itemId`) e,
 * quando `replaceInvestments`, a substituição dos investimentos da conexão,
 * preservando classificações manuais e sincronizando posições confirmadas.
 * Sem substituição (aquisição incompleta), o conjunto anterior permanece.
 * Devolve a conexão e a contagem final de investimentos.
 */
export async function saveAcquisition(
  db: Database,
  input: {
    userId: string;
    itemId: string;
    connection: ConnectionValues;
    replaceInvestments: boolean;
    investments: InvestmentValues[];
  },
): Promise<{ connection: ConnectionRow; investments: number }> {
  return db.transaction(async (tx) => {
    const connection = await upsertConnection(
      tx,
      input.userId,
      input.itemId,
      input.connection,
    );
    const count = input.replaceInvestments
      ? await replaceConnectionInvestments(
          tx,
          input.userId,
          connection.id,
          input.investments,
        )
      : await countInvestments(tx, connection.id);
    return { connection, investments: count };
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
  return upsertConnection(db, input.userId, input.itemId, input.connection);
}
