import { sgsFixture, sgsResponse } from "./fake-sgs";

type OlindaRow = { Data: string; Reuniao: string; Mediana: number };

/** Linhas gravadas do Olinda (`olinda-focus-selic.json`), opcionalmente de uma data só. */
export function recordedFocusRows(surveyDate?: string): OlindaRow[] {
  const body = sgsFixture("olinda-focus-selic.json") as { value: OlindaRow[] };
  return surveyDate === undefined
    ? body.value
    : body.value.filter((row) => row.Data === surveyDate);
}

/** Resposta do Olinda com as linhas dadas. */
export function olindaResponse(rows: unknown[], status = 200): Response {
  return sgsResponse({ value: rows }, status);
}

/** A resposta gravada inteira: pesquisas de 13/11 (16 reuniões), 12/11 e parte de 11/11. */
export function recordedFocusResponse(): Response {
  return olindaResponse(recordedFocusRows());
}
