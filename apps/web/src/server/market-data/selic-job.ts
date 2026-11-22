import { desc } from "drizzle-orm";
import {
  SgsError,
  type SelicTargetPoint,
  type SgsFetchOptions,
} from "@ankyra/market-data";
import type { Database } from "../../db/client";
import { selicTarget } from "../../db/schema";
import { civilDateInSaoPaulo } from "../../lib/civil-date";
import { freshnessErrorCode, recordFailure, recordSuccess } from "./freshness";
import { loadSelicTarget } from "./selic-target";

/** Mudança da Selic detectada pelo job (RN-21). Valores com duas casas. */
export type SelicChange = {
  date: string;
  previousValue: string;
  newValue: string;
};

export type SelicJobResult =
  | {
      ok: true;
      points: number;
      coversUntil: string | null;
      initialLoad: boolean;
      change: SelicChange | null;
    }
  | { ok: false; reason: "source" | "unexpected" };

/** Normaliza o texto do valor para duas casas (`15` → `15.00`), como o banco devolve. */
function normalizeValue(value: string): string {
  const [integer = "0", fraction = ""] = value.split(".");
  const digits = integer.replace(/^0+(?=\d)/, "");
  return `${digits}.${fraction.padEnd(2, "0")}`;
}

/**
 * RN-21: entre os pontos carregados com data estritamente posterior ao último
 * ponto gravado antes da carga, o primeiro (em ordem de data) com valor diferente.
 * Sem ponto anterior (carga inicial), sem ponto posterior ou sem diferença: `null`.
 * Revisão numa data igual ou anterior a `previous.date` não conta.
 */
export function detectSelicChange(
  previous: SelicTargetPoint | null,
  loaded: readonly SelicTargetPoint[],
): SelicChange | null {
  if (previous === null) return null;
  const previousValue = normalizeValue(previous.value);
  const later = loaded
    .filter((point) => point.date > previous.date)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const changed = later.find(
    (point) => normalizeValue(point.value) !== previousValue,
  );
  if (!changed) return null;
  return {
    date: changed.date,
    previousValue,
    newValue: normalizeValue(changed.value),
  };
}

async function readLatestPoint(db: Database): Promise<SelicTargetPoint | null> {
  const rows = await db
    .select({ date: selicTarget.date, value: selicTarget.value })
    .from(selicTarget)
    .orderBy(desc(selicTarget.date))
    .limit(1);
  return rows[0] ?? null;
}

function errorClass(error: unknown): string {
  if (error instanceof Error) return error.constructor.name || "Error";
  return typeof error;
}

/**
 * Job diário da Selic, sem HTTP: carrega a série até hoje (data civil de São
 * Paulo), grava o frescor da fonte `selic` e diz se a Selic mudou. Em falha,
 * grava só a tentativa e o código do erro; o último dado continua valendo.
 * O log leva só códigos e o nome da classe do erro, nunca a mensagem.
 */
export async function runSelicJob(
  input: {
    db: Database;
    now: Date;
    load?: typeof loadSelicTarget;
    log?: (line: string) => void;
  } & SgsFetchOptions,
): Promise<SelicJobResult> {
  const {
    db,
    now,
    load = loadSelicTarget,
    log = (line: string) => console.warn(line),
    ...options
  } = input;
  const today = civilDateInSaoPaulo(now);
  try {
    const previous = await readLatestPoint(db);
    const result = await load({ db, today, log, ...options });
    const coversUntil = (await readLatestPoint(db))?.date ?? null;
    await recordSuccess(db, { source: "selic", at: now, coversUntil });
    return {
      ok: true,
      points: result.points,
      coversUntil,
      initialLoad: previous === null,
      change: detectSelicChange(previous, result.loaded),
    };
  } catch (error) {
    const code = freshnessErrorCode(error);
    const source = error instanceof SgsError;
    log(
      source
        ? `job fonte=selic resultado=falha erro=${code}`
        : `job fonte=selic resultado=falha erro=${code} classe=${errorClass(error)}`,
    );
    try {
      await recordFailure(db, { source: "selic", at: now, error: code });
    } catch (recordError) {
      log(
        `job fonte=selic frescor=nao-gravado classe=${errorClass(recordError)}`,
      );
    }
    return { ok: false, reason: source ? "source" : "unexpected" };
  }
}
