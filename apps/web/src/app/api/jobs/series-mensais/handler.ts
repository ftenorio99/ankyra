import { NextResponse } from "next/server";
import type { FetchOptions } from "@ankyra/market-data";
import type { Database } from "../../../../db/client";
import {
  type SourceOutcome,
  runMonthlySeriesJob,
} from "../../../../server/market-data/monthly-series-job";
import { rejectJobRequest } from "../job-auth";

export type MonthlySeriesJobDeps = {
  env: Record<string, string | undefined>;
  /** Só é chamado depois da autorização: sem segredo ou sem acesso, nada toca o banco. */
  db: () => Database;
  now: () => Date;
  log?: (line: string) => void;
} & FetchOptions;

function outcomeBody(outcome: SourceOutcome) {
  return outcome.ok
    ? {
        fonte: outcome.source,
        ok: true,
        gravadas: outcome.written,
        cobreAte: outcome.coversUntil,
      }
    : { fonte: outcome.source, ok: false };
}

/**
 * `POST /api/jobs/series-mensais`: confere o segredo, autoriza pelo cabeçalho
 * `Authorization: Bearer <JOBS_SECRET>` e roda o job. 200 com todas as fontes
 * bem; 502 se alguma falhou por fonte; 500 se alguma falhou de forma inesperada
 * (a inesperada vence). Nem o segredo nem valores das séries aparecem na resposta.
 */
export async function handleMonthlySeriesJob(
  request: Request,
  deps: MonthlySeriesJobDeps,
): Promise<Response> {
  const rejected = rejectJobRequest(request, deps.env);
  if (rejected) return rejected;

  const result = await runMonthlySeriesJob({
    db: deps.db(),
    now: deps.now(),
    log: deps.log,
    fetch: deps.fetch,
    sleep: deps.sleep,
    timeoutMs: deps.timeoutMs,
  });
  const body = {
    fim: result.end,
    fontes: result.sources.map(outcomeBody),
  };
  const failed = result.sources.filter((outcome) => !outcome.ok);
  if (
    failed.some((outcome) => !outcome.ok && outcome.reason === "unexpected")
  ) {
    return NextResponse.json(
      {
        ...body,
        erro: {
          codigo: "erro-interno",
          mensagem: "Erro interno ao atualizar as séries mensais.",
        },
      },
      { status: 500 },
    );
  }
  if (failed.length > 0) {
    return NextResponse.json(
      {
        ...body,
        erro: {
          codigo: "fonte-indisponivel",
          mensagem:
            "Não foi possível atualizar todas as séries mensais agora. O que já estava gravado continua valendo.",
        },
      },
      { status: 502 },
    );
  }
  return NextResponse.json(body);
}
