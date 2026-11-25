import type {
  AssetClass,
  Competence,
  PlanKind,
  RealQuotaClose,
  SignalState,
} from "@ankyra/core";
import { and, asc, desc, eq, gte, isNull } from "drizzle-orm";
import type { Database } from "../../db/client";
import { monthCloses } from "../../db/schema";
import type {
  MonthClose,
  MonthCloseOrders,
  MonthCloseValues,
} from "../contracts/month-close";

/** Já há fechamento ativo para a competência (índice único parcial). */
export class MonthCloseConflictError extends Error {
  constructor() {
    super("fechamento ativo já existe");
    this.name = "MonthCloseConflictError";
  }
}

/**
 * Fechamentos de um usuário. Não há função de alteração além de `reopen`, nem
 * de exclusão: o gatilho do banco (`0007`) recusa o resto (SPEC-47, CA8).
 */
export type MonthCloseRepository = {
  /** O fechamento ativo da competência, ou `null`. */
  findActive(userId: string, competence: string): Promise<MonthClose | null>;
  /** Ativos e reabertos, do mais novo para o mais antigo. */
  list(userId: string): Promise<MonthClose[]>;
  /**
   * Valores dos fechamentos ativos com competência `≥ from`, em ordem de
   * competência, para a cota real (RN-17).
   */
  listActiveValues(userId: string, from: Competence): Promise<RealQuotaClose[]>;
  /** Grava um fechamento novo; lança `MonthCloseConflictError` se já há um ativo. */
  insert(userId: string, values: MonthCloseValues): Promise<MonthClose>;
  /** Marca o ativo como reaberto em `now`; `null` se não há ativo com esse `id`. */
  reopen(userId: string, id: string, now: Date): Promise<MonthClose | null>;
};

type Row = typeof monthCloses.$inferSelect;

function toMonthClose(row: Row): MonthClose {
  return {
    id: row.id,
    competence: row.competence,
    methodologyVersion: row.methodologyVersion,
    signal: {
      state: row.signalState as SignalState,
      lastChange: row.signalLastChange,
      changePp: row.signalChangePp === null ? null : Number(row.signalChangePp),
    },
    planType: row.planType as PlanKind,
    outsideCalendar: row.outsideCalendar,
    contributionCents: row.contributionCents,
    valueBeforeCents: row.valueBeforeCents,
    // As colunas jsonb são gravadas só por `insert`, com o formato do tipo.
    positions: row.positions as MonthClose["positions"],
    computedOrders: row.computedOrders as MonthCloseOrders,
    executableOrders: row.executableOrders as MonthCloseOrders,
    preferences: {
      minOrderCents: row.minOrderCents,
      roundLotCents: row.roundLotCents,
    },
    concludedAt: row.concludedAt.toISOString(),
    reopenedAt: row.reopenedAt === null ? null : row.reopenedAt.toISOString(),
  };
}

/** Código `23505` do Postgres, direto ou dentro da causa do erro do Drizzle. */
function isUniqueViolation(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  const causeCode = (error as { cause?: { code?: unknown } } | null)?.cause
    ?.code;
  return code === "23505" || causeCode === "23505";
}

export function createMonthCloseRepository(db: Database): MonthCloseRepository {
  return {
    async findActive(userId, competence) {
      const [row] = await db
        .select()
        .from(monthCloses)
        .where(
          and(
            eq(monthCloses.userId, userId),
            eq(monthCloses.competence, competence),
            isNull(monthCloses.reopenedAt),
          ),
        );
      return row ? toMonthClose(row) : null;
    },

    async list(userId) {
      const rows = await db
        .select()
        .from(monthCloses)
        .where(eq(monthCloses.userId, userId))
        .orderBy(desc(monthCloses.competence), desc(monthCloses.concludedAt));
      return rows.map(toMonthClose);
    },

    async listActiveValues(userId, from) {
      return db
        .select({
          competence: monthCloses.competence,
          valueBeforeCents: monthCloses.valueBeforeCents,
          contributionCents: monthCloses.contributionCents,
        })
        .from(monthCloses)
        .where(
          and(
            eq(monthCloses.userId, userId),
            isNull(monthCloses.reopenedAt),
            gte(monthCloses.competence, from),
          ),
        )
        .orderBy(asc(monthCloses.competence));
    },

    async insert(userId, values) {
      try {
        const [row] = await db
          .insert(monthCloses)
          .values({
            userId,
            competence: values.competence,
            methodologyVersion: values.methodologyVersion,
            signalState: values.signal.state,
            signalLastChange: values.signal.lastChange,
            signalChangePp:
              values.signal.changePp === null
                ? null
                : values.signal.changePp.toFixed(2),
            planType: values.planType,
            outsideCalendar: values.outsideCalendar,
            contributionCents: values.contributionCents,
            valueBeforeCents: values.valueBeforeCents,
            positions: values.positions,
            computedOrders: values.computedOrders as Record<AssetClass, number>,
            executableOrders: values.executableOrders as Record<
              AssetClass,
              number
            >,
            minOrderCents: values.preferences.minOrderCents,
            roundLotCents: values.preferences.roundLotCents,
            concludedAt: values.concludedAt,
          })
          .returning();
        if (!row) throw new Error("insert sem linha devolvida");
        return toMonthClose(row);
      } catch (error) {
        if (isUniqueViolation(error)) throw new MonthCloseConflictError();
        throw error;
      }
    },

    async reopen(userId, id, now) {
      const [row] = await db
        .update(monthCloses)
        .set({ reopenedAt: now })
        .where(
          and(
            eq(monthCloses.userId, userId),
            eq(monthCloses.id, id),
            isNull(monthCloses.reopenedAt),
          ),
        )
        .returning();
      return row ? toMonthClose(row) : null;
    },
  };
}
