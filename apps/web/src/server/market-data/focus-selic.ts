import { and, eq, max, notInArray, sql } from "drizzle-orm";
import {
  fetchFocusSelic,
  pickFocusOutlook,
  type FocusOutlook,
  type FocusSelicRow,
  type FocusSurvey,
  type SgsFetchOptions,
} from "@ankyra/market-data";
import type { Database } from "../../db/client";
import { focusSelic } from "../../db/schema";

/**
 * Busca a pesquisa Focus mais recente e grava numa transação só: upsert de cada
 * reunião por (`survey_date`, `meeting`) e remoção das reuniões da mesma data de
 * pesquisa que não vieram na resposta (revisão do Banco Central). Outras datas de
 * pesquisa não são tocadas. Se a busca falhar, nada é gravado e o erro sobe.
 */
export async function loadFocusSelic(
  input: { db: Database } & SgsFetchOptions,
): Promise<{ survey: FocusSurvey }> {
  const { db, ...options } = input;
  const survey = await fetchFocusSelic(options);
  const meetings = survey.rows.map((row) => row.meeting);
  await db.transaction(async (tx) => {
    await tx
      .insert(focusSelic)
      .values(
        survey.rows.map((row) => ({
          surveyDate: row.surveyDate,
          meeting: row.meeting,
          median: row.median,
        })),
      )
      .onConflictDoUpdate({
        target: [focusSelic.surveyDate, focusSelic.meeting],
        set: { median: sql`excluded.median` },
      });
    await tx
      .delete(focusSelic)
      .where(
        and(
          eq(focusSelic.surveyDate, survey.surveyDate),
          notInArray(focusSelic.meeting, meetings),
        ),
      );
  });
  return { survey };
}

/** Maior `survey_date` gravada, ou `null` com a tabela vazia. */
export async function readLatestFocusSurveyDate(
  db: Database,
): Promise<string | null> {
  const rows = await db
    .select({ latest: max(focusSelic.surveyDate) })
    .from(focusSelic);
  return rows[0]?.latest ?? null;
}

/**
 * Todas as reuniões da pesquisa mais recente gravada, sem ordem garantida.
 * Tabela vazia: lista vazia. A mediana sai com quatro casas, como o banco
 * devolve.
 */
export async function readLatestFocusSurvey(
  db: Database,
): Promise<FocusSelicRow[]> {
  const latest = await readLatestFocusSurveyDate(db);
  if (latest === null) return [];
  return db
    .select({
      surveyDate: focusSelic.surveyDate,
      meeting: focusSelic.meeting,
      median: focusSelic.median,
    })
    .from(focusSelic)
    .where(eq(focusSelic.surveyDate, latest));
}

/**
 * Próxima reunião e oitava à frente da pesquisa mais recente gravada, sem cruzar
 * com o calendário do Copom. Tabela vazia: `null`.
 */
export async function readFocusSelicOutlook(
  db: Database,
): Promise<FocusOutlook | null> {
  return pickFocusOutlook(await readLatestFocusSurvey(db));
}
