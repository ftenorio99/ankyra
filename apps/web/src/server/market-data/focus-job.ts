import {
  OlindaError,
  type FocusOutlook,
  type SgsFetchOptions,
} from "@ankyra/market-data";
import type { Database } from "../../db/client";
import { freshnessErrorCode, recordFailure, recordSuccess } from "./freshness";
import {
  loadFocusSelic,
  readFocusSelicOutlook,
  readLatestFocusSurveyDate,
} from "./focus-selic";

export type FocusJobResult =
  | {
      ok: true;
      surveyDate: string;
      meetings: number;
      coversUntil: string;
      outlook: FocusOutlook;
    }
  | { ok: false; reason: "source" | "unexpected" };

function errorClass(error: unknown): string {
  if (error instanceof Error) return error.constructor.name || "Error";
  return typeof error;
}

/**
 * Job do Focus, sem HTTP: grava a pesquisa mais recente em `focus_selic` e o
 * frescor da fonte `focus`. `coversUntil` e a leitura saem da pesquisa mais
 * recente da tabela, para não recuar se o Olinda devolver uma pesquisa antiga.
 * Em falha, grava só a tentativa e o código do erro; o último dado continua
 * valendo. Só informativo (RN-20): não toca Selic, plano nem preferências.
 */
export async function runFocusJob(
  input: {
    db: Database;
    now: Date;
    load?: typeof loadFocusSelic;
    log?: (line: string) => void;
  } & SgsFetchOptions,
): Promise<FocusJobResult> {
  const {
    db,
    now,
    load = loadFocusSelic,
    log = (line: string) => console.warn(line),
    ...options
  } = input;
  try {
    const { survey } = await load({ db, log, ...options });
    const coversUntil = await readLatestFocusSurveyDate(db);
    const outlook = await readFocusSelicOutlook(db);
    if (coversUntil === null || outlook === null) {
      throw new Error("focus_selic vazia depois da carga");
    }
    await recordSuccess(db, { source: "focus", at: now, coversUntil });
    return {
      ok: true,
      surveyDate: survey.surveyDate,
      meetings: survey.rows.length,
      coversUntil,
      outlook,
    };
  } catch (error) {
    const code = freshnessErrorCode(error);
    const source = error instanceof OlindaError;
    log(
      source
        ? `job fonte=focus resultado=falha erro=${code}`
        : `job fonte=focus resultado=falha erro=${code} classe=${errorClass(error)}`,
    );
    try {
      await recordFailure(db, { source: "focus", at: now, error: code });
    } catch (recordError) {
      log(
        `job fonte=focus frescor=nao-gravado classe=${errorClass(recordError)}`,
      );
    }
    return { ok: false, reason: source ? "source" : "unexpected" };
  }
}
