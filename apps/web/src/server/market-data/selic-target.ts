import { asc, sql } from "drizzle-orm";
import type { SelicSeries } from "@ankyra/core";
import {
  SELIC_HISTORY_START,
  fetchSelicTarget,
  type SelicTargetPoint,
  type SgsFetchOptions,
} from "@ankyra/market-data";
import type { Database } from "../../db/client";
import { selicTarget } from "../../db/schema";

/** Tamanho do lote: 1.000 linhas × 2 parâmetros ficam longe do limite do Postgres. */
const BATCH_SIZE = 1_000;

/**
 * Grava os pontos em `selic_target` com upsert idempotente, numa transação só.
 * Uma data já gravada tem o valor atualizado (o Banco Central revisa a série);
 * datas fora dos pontos recebidos não são tocadas nem apagadas.
 */
export async function upsertSelicTarget(
  db: Database,
  points: readonly SelicTargetPoint[],
): Promise<number> {
  if (points.length === 0) return 0;
  await db.transaction(async (tx) => {
    for (let index = 0; index < points.length; index += BATCH_SIZE) {
      const batch = points.slice(index, index + BATCH_SIZE);
      await tx
        .insert(selicTarget)
        .values(
          batch.map((point) => ({ date: point.date, value: point.value })),
        )
        .onConflictDoUpdate({
          target: selicTarget.date,
          set: { value: sql`excluded.value` },
        });
    }
  });
  return points.length;
}

/**
 * Carrega a meta Selic de 01/01/2010 até `today` (data civil calculada pelo
 * chamador) e grava com upsert. Se a busca falhar, nada é gravado e o erro sobe.
 * Devolve também os pontos carregados, para o job detectar mudança (RN-21).
 */
export async function loadSelicTarget(
  input: { db: Database; today: string } & SgsFetchOptions,
): Promise<{
  points: number;
  lastDate: string | null;
  loaded: SelicTargetPoint[];
}> {
  const { db, today, ...options } = input;
  const loaded = await fetchSelicTarget(
    { start: SELIC_HISTORY_START, end: today },
    options,
  );
  await upsertSelicTarget(db, loaded);
  return {
    points: loaded.length,
    lastDate: loaded[loaded.length - 1]?.date ?? null,
    loaded,
  };
}

/** Toda a meta Selic gravada, em ordem crescente de data (`numeric` vira `number`). */
export async function readSelicSeries(db: Database): Promise<SelicSeries> {
  const rows = await db
    .select({ date: selicTarget.date, value: selicTarget.value })
    .from(selicTarget)
    .orderBy(asc(selicTarget.date));
  return rows.map((row) => ({ date: row.date, value: Number(row.value) }));
}
