import { NextResponse } from "next/server";
import type {
  FocusMeetingExpectation,
  SgsFetchOptions,
} from "@ankyra/market-data";
import type { Database } from "../../../../db/client";
import { runFocusJob } from "../../../../server/market-data/focus-job";
import type { loadFocusSelic } from "../../../../server/market-data/focus-selic";
import { jobError, rejectJobRequest } from "../job-auth";

export type FocusJobDeps = {
  env: Record<string, string | undefined>;
  /** Só é chamado depois da autorização: sem segredo ou sem acesso, nada toca o banco. */
  db: () => Database;
  now: () => Date;
  load?: typeof loadFocusSelic;
  log?: (line: string) => void;
} & SgsFetchOptions;

function meetingBody(expectation: FocusMeetingExpectation) {
  return { reuniao: expectation.meeting, mediana: expectation.median };
}

/**
 * `POST /api/jobs/focus`: confere o segredo, autoriza pelo cabeçalho
 * `Authorization: Bearer <JOBS_SECRET>` e roda o job do Focus. Nem o segredo
 * nem o cabeçalho recebido aparecem em resposta ou log.
 */
export async function handleFocusJob(
  request: Request,
  deps: FocusJobDeps,
): Promise<Response> {
  const rejected = rejectJobRequest(request, deps.env);
  if (rejected) return rejected;

  const result = await runFocusJob({
    db: deps.db(),
    now: deps.now(),
    load: deps.load,
    log: deps.log,
    fetch: deps.fetch,
    sleep: deps.sleep,
    timeoutMs: deps.timeoutMs,
  });
  if (result.ok) {
    return NextResponse.json({
      fonte: "focus",
      dataPesquisa: result.surveyDate,
      reunioes: result.meetings,
      cobreAte: result.coversUntil,
      proximaReuniao: meetingBody(result.outlook.next),
      oitavaReuniao: result.outlook.eighthAhead
        ? meetingBody(result.outlook.eighthAhead)
        : null,
    });
  }
  if (result.reason === "source") {
    return jobError(
      502,
      "fonte-indisponivel",
      "Não foi possível atualizar o Focus agora. O último dado continua valendo.",
    );
  }
  return jobError(500, "erro-interno", "Erro interno ao atualizar o Focus.");
}
