import { sql } from "drizzle-orm";
import { MarketDataError, OlindaError, SgsError } from "@ankyra/market-data";
import type { Database } from "../../db/client";
import { sourceFreshness } from "../../db/schema";

/** Fontes de dados de mercado do modelo de dados, na ordem em que a saúde as lista. */
export const DATA_SOURCES = [
  "selic",
  "cdi",
  "ptax",
  "focus",
  "anbima",
  "yahoo",
  "ipca",
  "open_finance",
] as const;

export type DataSource = (typeof DATA_SOURCES)[number];

/** Frescor de uma fonte. `error` guarda só um código curto de `freshnessErrorCode`. */
export type FreshnessRow = {
  source: DataSource;
  lastSuccessAt: Date | null;
  lastAttemptAt: Date | null;
  coversUntil: string | null;
  error: string | null;
};

/** Sucesso: grava o sucesso (monotônico), a tentativa, até quando a série cobre e o erro opcional. */
export async function recordSuccess(
  db: Database,
  input: {
    source: DataSource;
    at: Date;
    coversUntil: string | null;
    lastAttemptAt?: Date;
    error?: string | null;
  },
): Promise<void> {
  const attemptAt = input.lastAttemptAt ?? input.at;
  const error = input.error ?? null;
  await db
    .insert(sourceFreshness)
    .values({
      source: input.source,
      lastSuccessAt: input.at,
      lastAttemptAt: attemptAt,
      coversUntil: input.coversUntil,
      error,
    })
    .onConflictDoUpdate({
      target: sourceFreshness.source,
      set: {
        lastSuccessAt: sql`CASE WHEN ${sourceFreshness.lastSuccessAt} IS NULL THEN excluded.last_success_at ELSE GREATEST(${sourceFreshness.lastSuccessAt}, excluded.last_success_at) END`,
        lastAttemptAt: attemptAt,
        coversUntil: input.coversUntil,
        error,
      },
    });
}

/** Tentativa sem nova aquisição: grava `lastAttemptAt`, preserva `lastSuccessAt` e opcionalmente limpa `error`. */
export async function recordAttempt(
  db: Database,
  input: { source: DataSource; at: Date; clearError?: boolean },
): Promise<void> {
  await db
    .insert(sourceFreshness)
    .values({
      source: input.source,
      lastAttemptAt: input.at,
      error: null,
    })
    .onConflictDoUpdate({
      target: sourceFreshness.source,
      set: {
        lastAttemptAt: input.at,
        ...(input.clearError ? { error: null } : {}),
      },
    });
}

/** Falha: grava só a tentativa e o erro; o último sucesso e `covers_until` ficam como estavam. */
export async function recordFailure(
  db: Database,
  input: { source: DataSource; at: Date; error: string },
): Promise<void> {
  const values = { lastAttemptAt: input.at, error: input.error };
  await db
    .insert(sourceFreshness)
    .values({ source: input.source, ...values })
    .onConflictDoUpdate({ target: sourceFreshness.source, set: values });
}

/**
 * Lê o frescor de todas as fontes: uma entrada por fonte de `DATA_SOURCES`, na
 * ordem, com os campos nulos para a fonte que nunca rodou. Linhas de fontes fora
 * da lista são ignoradas.
 */
export async function readFreshness(db: Database): Promise<FreshnessRow[]> {
  const rows = await db.select().from(sourceFreshness);
  const bySource = new Map(rows.map((row) => [row.source, row]));
  return DATA_SOURCES.map((source) => {
    const row = bySource.get(source);
    return {
      source,
      lastSuccessAt: row?.lastSuccessAt ?? null,
      lastAttemptAt: row?.lastAttemptAt ?? null,
      coversUntil: row?.coversUntil ?? null,
      error: row?.error ?? null,
    };
  });
}

/**
 * Código curto gravado em `error`. Nunca a mensagem do erro, o corpo da resposta
 * nem valores da série.
 */
export function freshnessErrorCode(error: unknown): string {
  if (
    error instanceof MarketDataError ||
    error instanceof SgsError ||
    error instanceof OlindaError
  ) {
    if (error.kind === "http") {
      // Sem status não há código da tabela da spec: cai em "unexpected".
      return error.status === undefined ? "unexpected" : `http ${error.status}`;
    }
    return error.kind;
  }
  return "unexpected";
}
