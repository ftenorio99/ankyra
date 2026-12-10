import type { AssetClass, PositionMapping } from "@ankyra/core";
import { and, asc, eq, notInArray, sql } from "drizzle-orm";
import type { Database } from "../../db/client";
import { positions } from "../../db/schema";
import type { FieldProvenance, PositionOrigin } from "../contracts/positions";

/** Posição gravada, como o repositório a devolve. */
export type PositionRow = {
  id: string;
  code: string;
  description: string;
  assetClass: AssetClass | null;
  mapping: PositionMapping;
  valueCents: number;
  averagePriceCents: number | null;
  quantity: number | null;
  quantitySource: FieldProvenance | null;
  averagePriceSource: FieldProvenance | null;
  origin: PositionOrigin;
  updatedAt: Date;
};

/** Posição a gravar, com a classe e o mapeamento já resolvidos (RN-13). */
export type PositionValues = {
  code: string;
  description: string;
  assetClass: AssetClass | null;
  mapping: PositionMapping;
  valueCents: number;
  averagePriceCents: number | null;
  quantity: number | null;
};

export type ReplaceItem = PositionValues & { id?: string };

export type PositionUpdate = Partial<
  Pick<
    PositionValues,
    "assetClass" | "mapping" | "valueCents" | "averagePriceCents" | "quantity"
  >
>;

/** Um `id` do `PUT` não existe para o usuário; `index` é a posição na lista. */
export class PositionNotFoundError extends Error {
  constructor(readonly index: number) {
    super("posição inexistente");
    this.name = "PositionNotFoundError";
  }
}

/** Acesso às posições de um usuário; os handlers recebem esta interface. */
export type PositionsRepository = {
  list(userId: string): Promise<PositionRow[]>;
  find(userId: string, id: string): Promise<PositionRow | null>;
  /** Substitui o conjunto numa transação; lança `PositionNotFoundError`. */
  replace(
    userId: string,
    items: readonly ReplaceItem[],
    now: Date,
  ): Promise<PositionRow[]>;
  update(
    userId: string,
    id: string,
    values: PositionUpdate,
    now: Date,
  ): Promise<PositionRow | null>;
  remove(userId: string, id: string): Promise<boolean>;
};

const columns = {
  id: positions.id,
  code: positions.code,
  description: positions.description,
  assetClass: positions.assetClass,
  mapping: positions.mapping,
  valueCents: positions.valueCents,
  averagePriceCents: positions.averagePriceCents,
  quantity: positions.quantity,
  quantitySource: positions.quantitySource,
  averagePriceSource: positions.averagePriceSource,
  origin: positions.origin,
  updatedAt: positions.updatedAt,
};

// As listas de classe, mapeamento e origem são garantidas pelos CHECKs e pelo
// contrato na gravação; a leitura só ajusta o tipo. A quantidade é `numeric`,
// que o driver devolve como texto; a faixa (inteiro) é garantida pelo contrato.
const toRow = (row: { [K in keyof typeof columns]: unknown }): PositionRow =>
  ({
    ...row,
    quantity: row.quantity === null ? null : Number(row.quantity),
  }) as PositionRow;

/** Quantidade como a coluna `numeric` a recebe; ausente continua ausente. */
function toColumns<T extends { quantity?: number | null }>(values: T) {
  const { quantity, ...rest } = values;
  return {
    ...rest,
    ...(quantity !== undefined && {
      quantity: quantity === null ? null : String(quantity),
    }),
  };
}

type Executor = Pick<Database, "select">;

async function selectPositions(db: Executor, userId: string) {
  const rows = await db
    .select(columns)
    .from(positions)
    .where(eq(positions.userId, userId))
    .orderBy(sql`lower(${positions.code})`, asc(positions.id));
  return rows.map(toRow);
}

export async function listPositions(
  db: Database,
  userId: string,
): Promise<PositionRow[]> {
  return selectPositions(db, userId);
}

export async function findPosition(
  db: Database,
  userId: string,
  id: string,
): Promise<PositionRow | null> {
  const [row] = await db
    .select(columns)
    .from(positions)
    .where(and(eq(positions.userId, userId), eq(positions.id, id)));
  return row ? toRow(row) : null;
}

function resolveFieldSource(
  incomingValue: number | null,
  existing:
    { origin: string; value: number | null; source: string | null } | undefined,
): FieldProvenance | null {
  if (incomingValue === null) return null;
  if (
    existing?.origin === "open_finance" &&
    existing.source === "institution" &&
    existing.value === incomingValue
  ) {
    return "institution";
  }
  return "manual";
}

/**
 * Substitui as posições do usuário numa transação: atualiza as que vêm com
 * `id` (mantém `id` e `origin`), insere as sem `id` com `origin = manual` e
 * apaga as que não vêm. Todas ficam com `updatedAt = now` (RN-14). Um `id` que
 * não é do usuário desfaz tudo com `PositionNotFoundError`.
 */
export async function replacePositions(
  db: Database,
  userId: string,
  items: readonly ReplaceItem[],
  now: Date,
): Promise<PositionRow[]> {
  return db.transaction(async (tx) => {
    const existing = await tx
      .select({
        id: positions.id,
        origin: positions.origin,
        quantity: positions.quantity,
        quantitySource: positions.quantitySource,
        averagePriceCents: positions.averagePriceCents,
        averagePriceSource: positions.averagePriceSource,
      })
      .from(positions)
      .where(eq(positions.userId, userId))
      .for("update");
    const existingById = new Map(existing.map((row) => [row.id, row]));
    items.forEach((item, index) => {
      if (item.id !== undefined && !existingById.has(item.id)) {
        throw new PositionNotFoundError(index);
      }
    });
    const keptIds = items.flatMap((item) => (item.id ? [item.id] : []));
    await tx
      .delete(positions)
      .where(
        keptIds.length > 0
          ? and(eq(positions.userId, userId), notInArray(positions.id, keptIds))
          : eq(positions.userId, userId),
      );
    for (const { id, ...values } of items) {
      if (id === undefined) continue;
      const current = existingById.get(id);
      const quantitySource = resolveFieldSource(
        values.quantity,
        current && {
          origin: current.origin,
          value: current.quantity === null ? null : Number(current.quantity),
          source: current.quantitySource,
        },
      );
      const averagePriceSource = resolveFieldSource(
        values.averagePriceCents,
        current && {
          origin: current.origin,
          value: current.averagePriceCents,
          source: current.averagePriceSource,
        },
      );
      await tx
        .update(positions)
        .set({
          ...toColumns(values),
          quantitySource,
          averagePriceSource,
          updatedAt: now,
        })
        .where(and(eq(positions.userId, userId), eq(positions.id, id)));
    }
    const inserts = items
      .filter((item) => item.id === undefined)
      .map((item) => ({
        ...toColumns(item),
        quantitySource: item.quantity !== null ? ("manual" as const) : null,
        averagePriceSource:
          item.averagePriceCents !== null ? ("manual" as const) : null,
        userId,
        origin: "manual",
        updatedAt: now,
      }));
    if (inserts.length > 0) await tx.insert(positions).values(inserts);
    return selectPositions(tx, userId);
  });
}

/** Altera uma posição do usuário e grava `updatedAt = now` (RN-14). */
export async function updatePosition(
  db: Database,
  userId: string,
  id: string,
  values: PositionUpdate,
  now: Date,
): Promise<PositionRow | null> {
  const [row] = await db
    .update(positions)
    .set({
      ...toColumns(values),
      ...(values.quantity !== undefined && {
        quantitySource: values.quantity === null ? null : "manual",
      }),
      ...(values.averagePriceCents !== undefined && {
        averagePriceSource: values.averagePriceCents === null ? null : "manual",
      }),
      updatedAt: now,
    })
    .where(and(eq(positions.userId, userId), eq(positions.id, id)))
    .returning(columns);
  return row ? toRow(row) : null;
}

/** Apaga uma posição do usuário; `false` se ela não existe para ele. */
export async function deletePosition(
  db: Database,
  userId: string,
  id: string,
): Promise<boolean> {
  const deleted = await db
    .delete(positions)
    .where(and(eq(positions.userId, userId), eq(positions.id, id)))
    .returning({ id: positions.id });
  return deleted.length > 0;
}

export function createPositionsRepository(db: Database): PositionsRepository {
  return {
    list: (userId) => listPositions(db, userId),
    find: (userId, id) => findPosition(db, userId, id),
    replace: (userId, items, now) => replacePositions(db, userId, items, now),
    update: (userId, id, values, now) =>
      updatePosition(db, userId, id, values, now),
    remove: (userId, id) => deletePosition(db, userId, id),
  };
}
