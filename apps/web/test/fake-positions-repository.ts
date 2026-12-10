import { randomUUID } from "node:crypto";
import {
  PositionNotFoundError,
  type PositionRow,
  type PositionsRepository,
} from "../src/server/positions/repository";

type StoredRow = PositionRow & { userId: string };

/** Repositório de posições em memória, com as mesmas regras do de banco. */
export function fakePositionsRepository(initial: StoredRow[] = []) {
  let rows: StoredRow[] = initial.map((row) => ({ ...row }));
  const calls: string[] = [];
  const strip = (stored: StoredRow): PositionRow => {
    const row: Partial<StoredRow> = { ...stored };
    delete row.userId;
    return row as PositionRow;
  };
  const ofUser = (userId: string) =>
    rows.filter((row) => row.userId === userId).map(strip);

  const repository: PositionsRepository = {
    async list(userId) {
      calls.push("list");
      return ofUser(userId);
    },
    async find(userId, id) {
      calls.push("find");
      const row = rows.find((r) => r.userId === userId && r.id === id);
      return row ? strip(row) : null;
    },
    async replace(userId, items, now) {
      calls.push("replace");
      const mine = new Map(
        rows.filter((r) => r.userId === userId).map((r) => [r.id, r]),
      );
      items.forEach((item, index) => {
        if (item.id !== undefined && !mine.has(item.id)) {
          throw new PositionNotFoundError(index);
        }
      });
      const next: StoredRow[] = items.map(({ id, ...values }) => {
        const existing = id === undefined ? undefined : mine.get(id);
        return {
          id: existing?.id ?? randomUUID(),
          origin: existing?.origin ?? "manual",
          userId,
          ...values,
          quantitySource:
            values.quantity === null
              ? null
              : existing?.origin === "open_finance" &&
                  existing.quantitySource === "institution" &&
                  existing.quantity === values.quantity
                ? "institution"
                : "manual",
          averagePriceSource:
            values.averagePriceCents === null
              ? null
              : existing?.origin === "open_finance" &&
                  existing.averagePriceSource === "institution" &&
                  existing.averagePriceCents === values.averagePriceCents
                ? "institution"
                : "manual",
          updatedAt: now,
        };
      });
      rows = [...rows.filter((r) => r.userId !== userId), ...next];
      return ofUser(userId);
    },
    async update(userId, id, values, now) {
      calls.push("update");
      const row = rows.find((r) => r.userId === userId && r.id === id);
      if (!row) return null;
      Object.assign(row, values, {
        ...(values.quantity !== undefined && {
          quantitySource: values.quantity === null ? null : "manual",
        }),
        ...(values.averagePriceCents !== undefined && {
          averagePriceSource:
            values.averagePriceCents === null ? null : "manual",
        }),
        updatedAt: now,
      });
      return strip(row);
    },
    async remove(userId, id) {
      calls.push("remove");
      const before = rows.length;
      rows = rows.filter((r) => !(r.userId === userId && r.id === id));
      return rows.length < before;
    },
  };
  return { repository, calls, rows: () => rows };
}
